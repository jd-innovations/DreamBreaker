-- Admin signup alerts: a push for every new player, and a daily email summary.
--
-- Asked for 2026-12-01 after a new Apple sign-up (2026-11-28) was only noticed
-- by chance, days later, with an empty profile.
--
--   admin_new_signup     push + in-app to every role='admin' profile when a
--                        profiles row is inserted. Category 'critical' so it
--                        is never eaten by the marketing caps (1/day, 3/week)
--                        — every signup arrives. That also means it ignores
--                        quiet hours; switch it off in the automations admin
--                        if late-night pushes become a nuisance.
--   admin_signup_digest  email each morning (admin's local time) listing
--                        yesterday's signups and whether each one finished
--                        their profile. Nothing is sent on a day with no
--                        signups.
--
-- Signup safety: the alert trigger runs inside the signup transaction
-- (auth.users → fn_handle_new_user → profiles insert). A failure here would
-- 500 every signup (see project memory "signup trigger coupling"), so the
-- whole body is wrapped and any error is downgraded to a WARNING.
--
-- Both functions live in `private`, which PostgREST does not expose, so no
-- client can call them through the API.
--
-- Seed/test accounts on fake domains are skipped by private.is_seed_email(),
-- the same rule send_profile_incomplete uses.

-- ── Helper ──────────────────────────────────────────────────────────────────

create or replace function private.is_seed_email(p_email text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select p_email is not null and (
    p_email ~* '@([^@]+\.)?(test|example|invalid|localhost|pb)$'
    or lower(split_part(p_email, '@', 2)) in ('test.com', 'example.com')
  );
$$;

-- ── Catalog ─────────────────────────────────────────────────────────────────

insert into public.notification_automations
  (key, name, description, category, pref_column, channels,
   title_template, body_template, link_template, timing, throttle_hours,
   enabled, wired, sort_order)
values
  ('admin_new_signup', 'Admin: new signup',
   'Sent to every admin the moment a new player signs up. Critical category so it is never capped; that also means it ignores quiet hours.',
   'critical', null, array['push', 'in_app'],
   'New player: {{name}}', '{{summary}}', '/match/profile/{{user_id}}',
   '{}'::jsonb, null, true, true, 900),
  ('admin_signup_digest', 'Admin: daily signup summary',
   'Email to every admin each morning listing yesterday''s signups and whether each finished their profile. Skipped on days with no signups.',
   'critical', null, array['email'],
   'New players yesterday', '{{count}} new players yesterday', null,
   '{"send_local_hour": 8}'::jsonb, null, true, true, 901)
on conflict (key) do nothing;

insert into public.email_templates (key, name, subject, preheader, html_body, layout, enabled, variables)
values
  ('admin_signup_digest', 'Admin: daily signup summary',
   '{{count}} new {{noun}} on {{day}}',
   '{{finished}} of {{count}} finished their profile.',
   '<h2>New players</h2><p>Hi {{first_name}},</p><p><strong>{{count}}</strong> new {{noun}} signed up on {{day}}. <strong>{{finished}}</strong> finished their profile.</p><p style="white-space:pre-line;">{{signup_list}}</p><p>Total players: <strong>{{total}}</strong></p><p><a href="{{link_url}}" style="background:#C9A84C;color:#0A1228;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:700;display:inline-block;">Open admin</a></p>',
   'transactional', true,
   array['first_name','count','noun','day','finished','signup_list','total','link_url'])
on conflict (key) do nothing;

-- ── Per-signup push ─────────────────────────────────────────────────────────

create or replace function private.fn_notify_admins_new_signup()
returns trigger
language plpgsql security definer set search_path = 'public', 'pg_temp' as $$
declare
  v_enabled  boolean;
  v_provider text;
  v_method   text;
  v_name     text;
  v_summary  text;
begin
  begin
    select enabled into v_enabled from public.notification_automations where key = 'admin_new_signup';
    if not coalesce(v_enabled, false) or private.is_seed_email(new.email) then
      return new;
    end if;

    select u.raw_app_meta_data ->> 'provider' into v_provider from auth.users u where u.id = new.id;
    v_method := case v_provider when 'apple' then 'Apple' when 'google' then 'Google'
                                when 'email' then 'email' else coalesce(v_provider, 'unknown') end;
    v_name := coalesce(nullif(trim(new.full_name), ''), 'Unnamed player');

    v_summary := 'Signed up with ' || v_method || ' · '
      || coalesce(nullif(concat_ws(', ', new.location_city, new.location_state), ''), 'no location yet')
      || coalesce(' · ' || coalesce(new.skill_level, new.self_rating), '');

    insert into public.notifications (user_id, type, title, body, link, idempotency_key)
    select a.id, 'admin_new_signup', 'New player: ' || v_name, v_summary,
           '/match/profile/' || new.id,
           'admin-new-signup/' || new.id || '/' || a.id
      from public.profiles a
     where a.role = 'admin' and a.deleted_at is null and a.id <> new.id
    on conflict (idempotency_key) where idempotency_key is not null do nothing;
  exception when others then
    raise warning '[admin_new_signup] skipped for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

create trigger trg_notify_admins_new_signup
  after insert on public.profiles
  for each row execute function private.fn_notify_admins_new_signup();

-- ── Daily digest ────────────────────────────────────────────────────────────

create table if not exists private.admin_digest_log (
  admin_id    uuid not null,
  digest_key  text not null,
  local_date  date not null,
  sent_at     timestamptz not null default now(),
  primary key (admin_id, digest_key, local_date)
);

create or replace function private.send_admin_signup_digest()
returns integer
language plpgsql security definer set search_path = 'public', 'pg_temp' as $$
declare
  a        public.notification_automations%rowtype;
  v_hour   integer;
  adm      record;
  v_today  date;
  v_day    date;
  v_count  integer;
  v_done   integer;
  v_list   text;
  v_total  integer;
  v_sent   integer := 0;
begin
  select * into a from public.notification_automations where key = 'admin_signup_digest';
  if not found or not a.enabled or not ('email' = any(a.channels)) then
    return 0;
  end if;
  v_hour := coalesce((a.timing ->> 'send_local_hour')::int, 8);

  for adm in
    select p.id, p.email, coalesce(p.timezone, 'America/New_York') tz,
           coalesce(nullif(split_part(p.full_name, ' ', 1), ''), 'there') first_name
      from public.profiles p
     where p.role = 'admin' and p.deleted_at is null and p.email is not null
  loop
    v_today := (now() at time zone adm.tz)::date;
    continue when extract(hour from (now() at time zone adm.tz))::int < v_hour;
    continue when exists (select 1 from private.admin_digest_log l
                           where l.admin_id = adm.id and l.digest_key = 'admin_signup_digest'
                             and l.local_date = v_today);

    v_day := v_today - 1;

    select count(*),
           count(*) filter (where (s.location_lat is not null or s.location_city is not null)
                              and (s.dupr is not null or s.self_rating is not null or s.skill_level is not null)),
           string_agg(
             '• ' || coalesce(nullif(trim(s.full_name), ''), 'Unnamed player')
             || ' — ' || case u.raw_app_meta_data ->> 'provider'
                           when 'apple' then 'Apple' when 'google' then 'Google' when 'email' then 'Email'
                           else coalesce(u.raw_app_meta_data ->> 'provider', 'unknown') end
             || ' — ' || coalesce(nullif(concat_ws(', ', s.location_city, s.location_state), ''), 'no location')
             || ' — ' || case when (s.location_lat is not null or s.location_city is not null)
                                and (s.dupr is not null or s.self_rating is not null or s.skill_level is not null)
                              then 'profile done' else 'profile incomplete' end,
             E'\n' order by s.created_at)
      into v_count, v_done, v_list
      from public.profiles s
      join auth.users u on u.id = s.id
     where s.deleted_at is null
       and not private.is_seed_email(s.email)
       and (s.created_at at time zone adm.tz)::date = v_day;

    -- Mark the day handled even when there is nothing to send, so the check
    -- above stops re-scanning every hour.
    insert into private.admin_digest_log (admin_id, digest_key, local_date)
    values (adm.id, 'admin_signup_digest', v_today)
    on conflict do nothing;

    continue when v_count = 0;

    select count(*) into v_total
      from public.profiles p
     where p.deleted_at is null and p.role = 'player' and not private.is_seed_email(p.email);

    perform public.fn_send_transactional_email(jsonb_build_object(
      'to', adm.email,
      'templateKey', 'admin_signup_digest',
      'variables', jsonb_build_object(
        'first_name',  adm.first_name,
        'count',       v_count::text,
        'noun',        case when v_count = 1 then 'player' else 'players' end,
        'day',         to_char(v_day, 'FMDay, FMMonth FMDD'),
        'finished',    v_done::text,
        'signup_list', v_list,
        'total',       v_total::text,
        'link_url',    'https://pickleballapp.app/admin'
      ),
      'idempotencyKey', 'admin-signup-digest/' || adm.id || '/' || v_today
    ));
    v_sent := v_sent + 1;
  end loop;

  return v_sent;
end;
$$;

select cron.schedule('admin-signup-digest', '5 * * * *', 'select private.send_admin_signup_digest();');

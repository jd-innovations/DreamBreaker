-- Follow-up to 20261129164237_profile_incomplete_email: keep the new email
-- channel off seeded test accounts.
--
-- Before the first send (Dec 1) 35 profiles matched the automation, and 19 of
-- them were seed accounts on fake domains (coach.dreambreaker.test,
-- dreambreaker.test, test.com, mockplayer.pb). Every hard bounce counts
-- against the Resend sending domain. The in-app notification row is
-- unchanged; only the email is skipped.
--
-- Scoped to this sender. fn_send_transactional_email has no such guard, so
-- other senders still mail whatever address is on the profile.

create or replace function public.send_profile_incomplete()
returns integer
language plpgsql security definer set search_path = 'public', 'pg_temp' as $$
declare
  a          public.notification_automations%rowtype;
  v_after    integer;
  v_hour     integer;
  v_email_on boolean;
  r          record;
  v_copy     record;
  v_key      text;
  v_count    integer := 0;
begin
  select * into a from public.notification_automations where key = 'profile_incomplete';
  if not found or not a.enabled then
    return 0;
  end if;

  v_after    := coalesce((a.timing ->> 'after_days')::int, 3);
  v_hour     := coalesce((a.timing ->> 'send_local_hour')::int, 18);
  v_email_on := 'email' = any(a.channels);

  for r in
    select p.id user_id, p.email, p.notif_email_enabled, p.notif_announcements,
           coalesce(nullif(split_part(p.full_name, ' ', 1), ''), 'there') first_name
      from public.profiles p
     where p.deleted_at is null
       -- The two fields that actually change what the app can do for them:
       -- matchmaking needs a skill level, discovery needs a location.
       and (p.skill_level is null or p.home_court_id is null)
       and p.created_at < now() - make_interval(days => v_after)
       and extract(hour from (now() at time zone coalesce(p.timezone, 'UTC')))::int >= v_hour
       and not exists (
         select 1 from public.notifications n
          where n.idempotency_key = 'profile-incomplete/' || p.id || '/' || to_char(now(), 'YYYY-MM')
       )
  loop
    if private.automation_push_blocked_reason(r.user_id, 'profile_incomplete')
       in ('quiet_hours', 'daily_cap', 'weekly_cap', 'throttled') then
      continue;
    end if;

    v_key := 'profile-incomplete/' || r.user_id || '/' || to_char(now(), 'YYYY-MM');

    select * into v_copy from private.render_automation('profile_incomplete', '{}'::jsonb);

    insert into public.notifications (user_id, type, title, body, link, idempotency_key)
    values (r.user_id, 'profile_incomplete',
            coalesce(v_copy.title, 'Get better matches'),
            coalesce(v_copy.body, 'Add your skill level and home court.'),
            coalesce(v_copy.link, '/profile'),
            v_key)
    on conflict (idempotency_key) where idempotency_key is not null do nothing;

    if found then
      v_count := v_count + 1;

      -- Email follows the notification row, so the monthly idempotency key
      -- caps both channels together. Honours the master email switch and this
      -- automation's own preference column (notif_announcements).
      if v_email_on
         and r.email is not null
         -- Seeded test accounts use fake domains. Mailing them bounces and
         -- costs sender reputation for every real email. Reserved TLDs
         -- (RFC 2606/6761), .pb (the mock seed, not a real TLD), and two
         -- literal placeholder domains.
         and r.email !~* '@([^@]+\.)?(test|example|invalid|localhost|pb)$'
         and lower(split_part(r.email, '@', 2)) not in ('test.com', 'example.com')
         and coalesce(r.notif_email_enabled, true)
         and coalesce(r.notif_announcements, true) then
        perform public.fn_send_transactional_email(jsonb_build_object(
          'to', r.email,
          'templateKey', 'profile_incomplete',
          'variables', jsonb_build_object(
            'first_name', r.first_name,
            'link_url',   'https://pickleballapp.app/get-app?ct=profile_incomplete_email'
          ),
          'idempotencyKey', v_key
        ));
      end if;
    end if;
  end loop;

  return v_count;
end;
$$;

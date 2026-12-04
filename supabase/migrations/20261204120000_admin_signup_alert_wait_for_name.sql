-- Admin new-signup push: wait for the real name.
--
-- Problem (2026-12-04): Apple sign-in creates auth.users with no full_name in
-- the metadata; the app writes the name about a second later.
-- fn_handle_new_user falls back to the email's local part, which for Apple's
-- Hide My Email is a random relay id. The push from 20261201142450 fired at
-- that moment, so admins got "New player: y7vnyhc2ng" instead of the real
-- name. The body was early too ("no location yet" 40 s before onboarding set it).
--
-- Fix:
--   * Insert: send only if the name is already real (email/password signups
--     carry full_name in metadata).
--   * Update of full_name: send when a placeholder becomes a real name, for
--     accounts created in the last day only (so old accounts renaming
--     themselves never alert).
--   * Sweep (every 5 min): anyone created 10 min – 1 day ago who never got the
--     alert gets it anyway, as "New player (no name yet)".
--   The per-admin idempotency key from the original migration keeps it to one
--   push per signup across all three paths.
--
-- Signup safety unchanged: every path is exception-wrapped and downgraded to a
-- WARNING, because the insert path runs inside the signup transaction.

-- ── Helpers ─────────────────────────────────────────────────────────────────

create or replace function private.is_placeholder_name(p_name text, p_email text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select nullif(trim(p_name), '') is null
      or (p_email is not null and lower(trim(p_name)) = lower(split_part(p_email, '@', 1)));
$$;

create or replace function private.send_admin_new_signup(p_id uuid)
returns void
language plpgsql security definer set search_path = 'public', 'pg_temp' as $$
declare
  s          public.profiles%rowtype;
  v_enabled  boolean;
  v_provider text;
  v_method   text;
  v_name     text;
  v_summary  text;
begin
  select enabled into v_enabled from public.notification_automations where key = 'admin_new_signup';
  if not coalesce(v_enabled, false) then
    return;
  end if;

  select * into s from public.profiles where id = p_id;
  if not found or s.deleted_at is not null or private.is_seed_email(s.email) then
    return;
  end if;

  select u.raw_app_meta_data ->> 'provider' into v_provider from auth.users u where u.id = s.id;
  v_method := case v_provider when 'apple' then 'Apple' when 'google' then 'Google'
                              when 'email' then 'email' else coalesce(v_provider, 'unknown') end;
  v_name := case when private.is_placeholder_name(s.full_name, s.email)
                 then '(no name yet)' else trim(s.full_name) end;

  v_summary := 'Signed up with ' || v_method || ' · '
    || coalesce(nullif(concat_ws(', ', s.location_city, s.location_state), ''), 'no location yet')
    || coalesce(' · ' || coalesce(s.skill_level, s.self_rating), '');

  insert into public.notifications (user_id, type, title, body, link, idempotency_key)
  select a.id, 'admin_new_signup', 'New player: ' || v_name, v_summary,
         '/match/profile/' || s.id,
         'admin-new-signup/' || s.id || '/' || a.id
    from public.profiles a
   where a.role = 'admin' and a.deleted_at is null and a.id <> s.id
  on conflict (idempotency_key) where idempotency_key is not null do nothing;
end;
$$;

-- ── Trigger ─────────────────────────────────────────────────────────────────

create or replace function private.fn_notify_admins_new_signup()
returns trigger
language plpgsql security definer set search_path = 'public', 'pg_temp' as $$
begin
  begin
    if tg_op = 'INSERT' then
      if not private.is_placeholder_name(new.full_name, new.email) then
        perform private.send_admin_new_signup(new.id);
      end if;
    elsif new.deleted_at is null
      and new.created_at > now() - interval '1 day'
      and private.is_placeholder_name(old.full_name, old.email)
      and not private.is_placeholder_name(new.full_name, new.email) then
      perform private.send_admin_new_signup(new.id);
    end if;
  exception when others then
    raise warning '[admin_new_signup] skipped for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

drop trigger if exists trg_notify_admins_new_signup on public.profiles;
create trigger trg_notify_admins_new_signup
  after insert or update of full_name on public.profiles
  for each row execute function private.fn_notify_admins_new_signup();

-- ── Sweep for accounts that never set a name ────────────────────────────────

create or replace function private.sweep_admin_new_signup()
returns integer
language plpgsql security definer set search_path = 'public', 'pg_temp' as $$
declare
  r      record;
  v_sent integer := 0;
begin
  for r in
    select p.id
      from public.profiles p
     where p.deleted_at is null
       and p.created_at between now() - interval '1 day' and now() - interval '10 minutes'
       and not exists (
         select 1 from public.notifications n
          where n.type = 'admin_new_signup'
            and n.created_at > now() - interval '2 days'
            and n.idempotency_key like 'admin-new-signup/' || p.id || '/%')
  loop
    begin
      perform private.send_admin_new_signup(r.id);
      v_sent := v_sent + 1;
    exception when others then
      raise warning '[admin_new_signup sweep] skipped for %: %', r.id, sqlerrm;
    end;
  end loop;
  return v_sent;
end;
$$;

select cron.schedule('admin-new-signup-sweep', '*/5 * * * *', 'select private.sweep_admin_new_signup();');

-- "Finish your profile" gets an Email channel.
--
-- Until now profile_incomplete was push-only. A player who quit onboarding
-- usually never reached the notification-permission prompt, so they have no
-- push token and the nudge reached nobody it was meant for. Found 2026-11-29:
-- an Apple sign-up quit at the first onboarding step, with no push token, so
-- this automation's only output for them was an in-app row they will never open.
--
-- Layout 'notification': this is account mail about their own profile, not a
-- broadcast, so it carries the unsubscribe + preferences footer and no
-- postal address (see send-transactional-email's wrap gate).
--
-- The CTA goes to /get-app, not /profile. The web app has no Sign in with
-- Apple, so a web profile link would strand exactly the users most likely to
-- get this email (Apple sign-ups) at a login they cannot complete. /get-app
-- redirects to the App Store, which shows "Open" when the app is installed.
--
-- Apple "Hide My Email" relay addresses only forward mail from senders
-- registered in Apple Developer → Sign in with Apple for Email Communication.
-- Until that is done, those sends will bounce at the relay; email_log shows it.

insert into public.email_templates (key, name, subject, preheader, html_body, layout, enabled, variables)
values
  ('profile_incomplete', 'Finish your profile',
   'Finish your profile so players can find you',
   'Two quick details and you show up in Partner Finder.',
   '<h2>You are almost set up</h2><p>Hi {{first_name}},</p><p>Thanks for joining. Your profile is still missing a couple of details, so you are not showing up in Partner Finder yet.</p><p>Add your skill level and where you play. It takes under a minute, and it is how the right players near you find you.</p><p><a href="{{link_url}}" style="background:#C9A84C;color:#0A1228;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:700;display:inline-block;">Open the app</a></p>',
   'notification', true, array['first_name','link_url'])
on conflict (key) do nothing;

update public.notification_automations
   set channels = array_append(channels, 'email')
 where key = 'profile_incomplete'
   and not ('email' = any(channels));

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

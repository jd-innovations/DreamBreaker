-- Home Court Check, phase 2: the `home_court_check` automation.
-- Design: docs/HOME_COURT_CHECK_DESIGN.md (decisions approved 2026-12-05).
--
-- Asks a player whose profile names a home court to confirm or fix that
-- court's listing. The check itself (card, confirm_home_court, the edit sheet)
-- shipped in phase 1 (20261205180000_facility_confirmations).
--
-- Who:   home_court_id set; account at least timing.after_days old; no
--        confirmation of that court and no edit sent for it within
--        timing.recheck_days; no earlier home_court_check within
--        timing.recheck_days. Seeded test accounts are skipped entirely.
-- When:  hourly cron, from timing.send_local_hour in the player's timezone.
--        Quiet hours and the daily/weekly marketing caps are respected through
--        private.automation_push_blocked_reason, like send_profile_incomplete.
-- Where: in-app row + push (fn_dispatch_automation_push on insert) + email.
--
-- SHIPS SWITCHED OFF (enabled = false). Preview first with
--   select public.send_home_court_check('<your user id>');
-- which sends to that one player whatever the switch, timing or history says,
-- using the 'automation-test/' key so it does not count as a real send. Then
-- turn it on from the admin notifications page.
--
-- Email CTA: https://pickleballapp.app/facility/<id>?check=1. The live AASA
-- covers /facility/*, so it opens the court page in the app; without the app,
-- web /facility/<id> redirects to the public court directory page. A push tap
-- needs the 'facility' deep-link root, shipped over the air alongside this.

-- ── Catalog row ──────────────────────────────────────────────────────────────

insert into public.notification_automations
  (key, name, description, category, channels, timing, throttle_hours,
   title_template, body_template, link_template, pref_column, enabled, wired, sort_order)
values
  ('home_court_check', 'Check your home court',
   'A player with a home court, asked to confirm or fix its listing (courts, lights, access, open play, surface, hours). At most once every recheck_days, and not after they confirmed or sent a fix within that window.',
   'marketing', array['push', 'email'],
   '{"after_days": 2, "send_local_hour": 18, "recheck_days": 90}'::jsonb,
   2160,
   'Is {{court_name}} listed right?',
   'Courts, lights, hours: 10 seconds to check, and every player who plays there benefits.',
   '/facility/{{facility_id}}?check=1',
   'notif_announcements', false, true, 192)
on conflict (key) do nothing;

-- ── Email template ───────────────────────────────────────────────────────────
-- Layout 'notification': account mail about the player's own court, so it gets
-- the unsubscribe + preferences footer. Variables are HTML-escaped by
-- send-transactional-email's substitute().

insert into public.email_templates (key, name, subject, preheader, html_body, layout, enabled, variables)
values
  ('home_court_check', 'Check your home court',
   'Is {{court_name}} listed right?',
   'Courts, lights, hours: 10 seconds to check.',
   '<h2>Is {{court_name}} listed right?</h2><p>Hi {{first_name}},</p><p>You call {{court_name}} home, so you know it better than anyone. Take a quick look at the listing: number of courts, lights, open play, surface and hours.</p><p>If it is right, tap <strong>All correct</strong>. If something is off, tap <strong>Fix something</strong> and we will update it after a quick review. Every player who checks the court before heading out benefits.</p><p><a href="{{link_url}}" style="background:#C9A84C;color:#0A1228;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:700;display:inline-block;">Check {{court_name}}</a></p>',
   'notification', true, array['first_name', 'court_name', 'link_url'])
on conflict (key) do nothing;

-- ── Sample values for the admin "Send test" button ──────────────────────────
-- Same object as before plus court_name and facility_id, so a test push from
-- the admin page shows real-looking copy instead of raw {{placeholders}}.

create or replace function private.automation_sample_vars()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'tournament_name', 'Sample Open (test)',
    'tournament_id',   '00000000-0000-0000-0000-000000000000',
    'hours_left',      '2',
    'hours_word',      'hours',
    'event_date',      to_char(now() + interval '7 days', 'FMDay, FMMonth FMDD'),
    'venue_name',      'Sample Courts',
    'checkin_time',    '8:00 AM',
    'reason',          'The venue could not be confirmed.',
    'spots_left',      '2',
    'closes_at',       'Friday',
    'distance',        '8',
    'facility_name',   'Sample Courts',
    'start_time',      '6:30 PM',
    'reservation_id',  '00000000-0000-0000-0000-000000000000',
    'coach_name',      'Sample Coach',
    'item_name',       'Sample Lesson (test)',
    'item_id',         '00000000-0000-0000-0000-000000000000',
    'expiry_date',     to_char(now() + interval '14 days', 'FMMonth FMDD'),
    'amount',          '$25.00',
    'renewal_date',    to_char(now() + interval '30 days', 'FMMonth FMDD'),
    'player_name',     'Sample Player',
    'inviter_name',    'Sample Player',
    'author_name',     'Sample Player',
    'recorder_name',   'Sample Player',
    'event_name',      'Sample Game (test)',
    'event_id',        '00000000-0000-0000-0000-000000000000',
    'group_name',      'Sample Group (test)',
    'group_id',        '00000000-0000-0000-0000-000000000000',
    'post_preview',    'Anyone up for doubles on Saturday?',
    'rating',          '3.8',
    'direction',       'up',
    'change',          '0.2',
    'games',           '5',
    'count',           '3',
    'games_word',      'games',
    'message_preview', 'Thanks for reaching out — here is what we found.',
    'conversation_id', '00000000-0000-0000-0000-000000000000',
    'subject_label',   'Sample Coach',
    'token',           'sample-token-test',
    'deal_title',      'Sample Deal (test)',
    'deal_summary',    '20% off your next lesson',
    'ends_at',         'tonight',
    'court_name',      'Sample Courts',
    'facility_id',     '00000000-0000-0000-0000-000000000000'
  );
$$;

-- ── Sender ───────────────────────────────────────────────────────────────────

create or replace function public.send_home_court_check(p_only_user uuid default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  a          public.notification_automations%rowtype;
  v_after    integer;
  v_hour     integer;
  v_recheck  integer;
  v_email_on boolean;
  v_test     boolean := p_only_user is not null;
  r          record;
  v_copy     record;
  v_key      text;
  v_id       uuid;
  v_count    integer := 0;
begin
  select * into a from public.notification_automations where key = 'home_court_check';
  if not found then
    return 0;
  end if;
  -- A preview (p_only_user) runs while the automation is still switched off.
  if not a.enabled and not v_test then
    return 0;
  end if;

  v_after    := coalesce((a.timing ->> 'after_days')::int, 2);
  v_hour     := coalesce((a.timing ->> 'send_local_hour')::int, 18);
  v_recheck  := coalesce((a.timing ->> 'recheck_days')::int, 90);
  v_email_on := 'email' = any(a.channels);

  for r in
    select p.id user_id, p.email, p.notif_email_enabled, p.notif_announcements,
           coalesce(nullif(split_part(p.full_name, ' ', 1), ''), 'there') first_name,
           f.id facility_id, f.name court_name
      from public.profiles p
      join public.facilities f on f.id = p.home_court_id
     where p.deleted_at is null
       and not private.is_seed_email(p.email)
       and (
         p.id = p_only_user
         or (
           p_only_user is null
           and p.created_at < now() - make_interval(days => v_after)
           and extract(hour from (now() at time zone coalesce(p.timezone, 'UTC')))::int >= v_hour
           -- Already confirmed this court recently.
           and not exists (
             select 1 from public.facility_confirmations c
              where c.user_id = p.id and c.facility_id = f.id
                and c.confirmed_at > now() - make_interval(days => v_recheck)
           )
           -- Already sent a fix for this court recently.
           and not exists (
             select 1 from public.facility_submissions s
              where s.submitted_by = p.id and s.facility_id = f.id and s.kind = 'edit'
                and s.created_at > now() - make_interval(days => v_recheck)
           )
           -- Already asked recently (any court: changing home court does not
           -- restart the clock).
           and not exists (
             select 1 from public.notifications n
              where n.user_id = p.id and n.type = 'home_court_check'
                and n.idempotency_key like 'home-court-check/%'
                and n.created_at > now() - make_interval(days => v_recheck)
           )
         )
       )
  loop
    if not v_test
       and private.automation_push_blocked_reason(r.user_id, 'home_court_check')
           in ('quiet_hours', 'daily_cap', 'weekly_cap', 'throttled') then
      continue;
    end if;

    select * into v_copy from private.render_automation('home_court_check', jsonb_build_object(
      'court_name',  r.court_name,
      'facility_id', r.facility_id::text
    ));

    -- 'automation-test/' keys are skipped by fn_dispatch_automation_push, so a
    -- preview is pushed explicitly below with test = true (as
    -- admin_test_automation does) and never enters notification_push_log.
    v_key := case when v_test
                  then 'automation-test/home_court_check/' || gen_random_uuid()
                  else 'home-court-check/' || r.user_id || '/' || to_char(now(), 'YYYY-MM-DD')
             end;

    insert into public.notifications (user_id, type, title, body, link, idempotency_key)
    values (r.user_id, 'home_court_check',
            coalesce(v_copy.title, 'Is your home court listed right?'),
            coalesce(v_copy.body, 'Take 10 seconds to check it.'),
            coalesce(v_copy.link, '/facility/' || r.facility_id),
            v_key)
    on conflict (idempotency_key) where idempotency_key is not null do nothing
    returning id into v_id;

    if v_id is null then
      continue;
    end if;
    v_count := v_count + 1;

    if v_test and exists (select 1 from public.push_tokens pt where pt.user_id = r.user_id) then
      perform net.http_post(
        url     := 'https://fbzetvkbhneptvfruilw.supabase.co/functions/v1/send-message-push',
        headers := private.push_dispatch_headers(),
        body    := jsonb_build_object('kind', 'automation', 'notificationId', v_id, 'test', true)
      );
    end if;

    -- Email follows the notification row, so the idempotency key caps both
    -- channels together. Honours the master email switch and this
    -- automation's preference column (notif_announcements).
    if v_email_on
       and r.email is not null
       and coalesce(r.notif_email_enabled, true)
       and coalesce(r.notif_announcements, true) then
      perform public.fn_send_transactional_email(jsonb_build_object(
        'to', r.email,
        'templateKey', 'home_court_check',
        'variables', jsonb_build_object(
          'first_name', r.first_name,
          'court_name', r.court_name,
          'link_url',   'https://pickleballapp.app/facility/' || r.facility_id || '?check=1&ct=home_court_check_email'
        ),
        'idempotencyKey', v_key
      ));
    end if;

    v_id := null;
  end loop;

  return v_count;
end;
$$;

-- Cron and the SQL editor only. Not callable through the API: p_only_user
-- would let any caller mail any player.
revoke all on function public.send_home_court_check(uuid) from public, anon, authenticated;

select cron.schedule('home-court-check', '0 * * * *', $$select public.send_home_court_check();$$);

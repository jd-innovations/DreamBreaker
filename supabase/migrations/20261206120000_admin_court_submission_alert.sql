-- Admin alert when a player sends a court fix or a new court.
--
-- Asked for 2026-12-06: a Home Court Check fix (2026-12-05) and an edit from
-- 2026-11-25 sat in /admin/facility-submissions with nothing telling an admin
-- they were there. Until now the only notifications around submissions were
-- the approved/rejected ones to the submitter (fn_notify_facility_submission).
--
--   admin_court_submission  push + in-app to every role='admin' profile when
--                           a facility_submissions row is inserted. Modelled
--                           on admin_new_signup: category 'critical' so the
--                           marketing caps never eat it (which also means it
--                           ignores quiet hours; switch it off in the
--                           automations admin if that becomes a nuisance).
--
-- Submission safety: the trigger runs inside submit_facility_submission's
-- transaction, so the body is wrapped and any error becomes a WARNING. A
-- broken alert must never stop a player's fix from being saved.
--
-- The push opens the court page in the app for an edit (the 'facility'
-- deep-link root, OTA 2026-12-05); a new court has no page yet, so no link.
-- Review itself happens on web /admin/facility-submissions.
--
-- Lives in `private`, which PostgREST does not expose. Seed/test submitters
-- are skipped by private.is_seed_email().

insert into public.notification_automations
  (key, name, description, category, pref_column, channels,
   title_template, body_template, link_template, timing, throttle_hours,
   enabled, wired, sort_order)
values
  ('admin_court_submission', 'Admin: court submission',
   'Sent to every admin when a player sends a fix to a court listing or suggests a new court. Review in /admin/facility-submissions. Critical category so it is never capped; that also means it ignores quiet hours.',
   'critical', null, array['push', 'in_app'],
   '{{title}}', '{{summary}}', '/facility/{{facility_id}}',
   '{}'::jsonb, null, true, true, 902)
on conflict (key) do nothing;

create or replace function private.fn_notify_admins_court_submission()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_enabled boolean;
  v_email   text;
  v_who     text;
  v_court   text;
  v_fields  text;
  v_title   text;
  v_summary text;
begin
  begin
    select enabled into v_enabled from public.notification_automations where key = 'admin_court_submission';
    if not coalesce(v_enabled, false) then
      return new;
    end if;

    select p.email, coalesce(nullif(btrim(p.full_name), ''), 'A player')
      into v_email, v_who
      from public.profiles p where p.id = new.submitted_by;
    if private.is_seed_email(v_email) then
      return new;
    end if;

    if new.kind = 'edit' then
      select f.name into v_court from public.facilities f where f.id = new.facility_id;
      v_court := coalesce(v_court, 'a court');

      -- "lighting, court count, surface type" from the proposed keys.
      select string_agg(replace(k, '_', ' '), ', ' order by k)
        into v_fields
        from jsonb_object_keys(coalesce(new.proposed, '{}'::jsonb)) k;

      v_title   := 'Court fix: ' || v_court;
      v_summary := v_who || ' · '
        || coalesce('changed ' || v_fields, 'sent a note')
        || case when v_fields is not null and nullif(btrim(coalesce(new.note, '')), '') is not null
                then ' + a note' else '' end;
    else
      v_court := coalesce(nullif(btrim(coalesce(new.proposed ->> 'name', '')), ''), 'Unnamed court');
      v_title   := 'New court suggested: ' || v_court;
      v_summary := v_who || ' · '
        || coalesce(nullif(concat_ws(', ',
             nullif(btrim(coalesce(new.proposed ->> 'city', '')), ''),
             nullif(btrim(coalesce(new.proposed ->> 'state', '')), '')), ''), 'no location given');
    end if;

    insert into public.notifications (user_id, type, title, body, link, idempotency_key)
    select a.id, 'admin_court_submission', left(v_title, 120), left(v_summary, 300),
           case when new.kind = 'edit' and new.facility_id is not null
                then '/facility/' || new.facility_id::text end,
           'admin-court-submission/' || new.id || '/' || a.id
      from public.profiles a
     where a.role = 'admin' and a.deleted_at is null
    on conflict (idempotency_key) where idempotency_key is not null do nothing;
  exception when others then
    raise warning '[admin_court_submission] skipped for %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

revoke all on function private.fn_notify_admins_court_submission() from public, anon, authenticated;

drop trigger if exists trg_notify_admins_court_submission on public.facility_submissions;
create trigger trg_notify_admins_court_submission
  after insert on public.facility_submissions
  for each row execute function private.fn_notify_admins_court_submission();

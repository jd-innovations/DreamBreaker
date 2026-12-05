-- Home Court Check, phase 1: player confirmations of their home court listing.
--
-- Design + security review: docs/HOME_COURT_CHECK_DESIGN.md (approved 2026-12-05).
--
-- A player can confirm only the court that is their CURRENT home court, and the
-- public count only includes confirmations whose court is still the player's
-- home court, so hopping home courts cannot pad counts. The count is 0 below 2
-- (decision 2) and the date is cut to the month, so a single confirmation never
-- points at a person. Confirmations never touch facilities.verified or
-- last_verified_date: those stay the admin's Court Check signals (decision 5).

create table public.facility_confirmations (
  facility_id  uuid not null references public.facilities(id) on delete cascade,
  user_id      uuid not null references public.profiles(id)   on delete cascade,
  confirmed_at timestamptz not null default now(),
  -- The listing as it stood when the player confirmed it, built server-side.
  snapshot     jsonb not null,
  primary key (facility_id, user_id)
);

create index facility_confirmations_user_idx on public.facility_confirmations (user_id);

alter table public.facility_confirmations enable row level security;

-- Supabase's default privileges grant everything on new tables to anon and
-- authenticated; take that back and give players read access to their own rows.
revoke all on public.facility_confirmations from anon, authenticated;
grant select on public.facility_confirmations to authenticated;

create policy facility_confirmations_select_own
  on public.facility_confirmations for select
  to authenticated
  using (user_id = auth.uid());
-- No insert / update / delete policies: every write goes through confirm_home_court().

-- ── Confirm ─────────────────────────────────────────────────────────────────

create or replace function public.confirm_home_court(p_facility_id uuid, p_seen_updated_at timestamptz)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_f   public.facilities%rowtype;
  v_at  timestamptz := now();
begin
  if v_uid is null then raise exception 'sign_in_required'; end if;

  if not exists (
    select 1 from public.profiles
     where id = v_uid and deleted_at is null and home_court_id = p_facility_id
  ) then
    raise exception 'not_home_court';
  end if;

  select * into v_f from public.facilities where id = p_facility_id;
  if not found then raise exception 'facility_not_found'; end if;

  -- The player must have seen the listing as it is now. The millisecond of
  -- slack covers clients that round the timestamp they were sent.
  if p_seen_updated_at is null
     or v_f.updated_at > p_seen_updated_at + interval '1 millisecond' then
    raise exception 'listing_changed';
  end if;

  insert into public.facility_confirmations (facility_id, user_id, confirmed_at, snapshot)
  values (p_facility_id, v_uid, v_at, jsonb_build_object(
    'court_count',         v_f.court_count,
    'indoor_courts',       v_f.indoor_courts,
    'outdoor_courts',      v_f.outdoor_courts,
    'lighting',            v_f.lighting,
    'public_access',       v_f.public_access,
    'open_play_available', v_f.open_play_available,
    'surface_type',        v_f.surface_type,
    'hours_summary',       v_f.hours_summary,
    'updated_at',          v_f.updated_at))
  on conflict (facility_id, user_id) do update
    set confirmed_at = excluded.confirmed_at,
        snapshot     = excluded.snapshot;

  return v_at;
end;
$$;

revoke execute on function public.confirm_home_court(uuid, timestamptz) from public, anon;
grant execute on function public.confirm_home_court(uuid, timestamptz) to authenticated;

-- ── Public count ────────────────────────────────────────────────────────────

create or replace function public.facility_local_confirmations(p_facility_id uuid)
returns table (confirmed_count integer, last_confirmed_month date)
language sql
stable
security definer
set search_path = ''
as $$
  with c as (
    select fc.confirmed_at
      from public.facility_confirmations fc
      join public.profiles p on p.id = fc.user_id
     where fc.facility_id = p_facility_id
       and fc.confirmed_at > now() - interval '180 days'
       and p.home_court_id = fc.facility_id
       and p.deleted_at is null
       and not private.is_seed_email(p.email)
  )
  select case when count(*) >= 2 then count(*)::integer else 0 end,
         case when count(*) >= 2 then date_trunc('month', max(confirmed_at))::date end
    from c;
$$;

revoke execute on function public.facility_local_confirmations(uuid) from public;
grant execute on function public.facility_local_confirmations(uuid) to anon, authenticated;

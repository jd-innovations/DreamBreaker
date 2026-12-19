-- Skinny Singles tour: series, tour directors, and which tournaments are tour events.
--
-- Security design (rafter-secure-design, 2026-12-19):
--   * The tour tag lives in its own table, not a tournaments column: directors
--     may UPDATE their own tournaments, so a column would let any director tag
--     themselves into the tour.
--   * tour_directors: only admins add/remove (tour_director_add/remove, plus
--     the is_admin() policy). A user may read their own row (so the app can
--     show the tour option); nobody else sees the list.
--   * tour_events: no direct writes for non-admins. The only write path is
--     tour_event_tag()/tour_event_untag(), which allow
--       - admins, any tournament, any time;
--       - a tour director of that series, only for a tournament they direct,
--         and only before an admin has approved it (level drives points, so it
--         is frozen once approved).
--   * Public reads go through tour_events_public(), which returns listing
--     fields only for tournaments already public (not draft, pending or
--     cancelled). No director contact details, no registrant data.
--   * Tour players are not stored: a player is on the tour when they hold a
--     registration in a tour event.

create table public.tour_series (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 80),
  created_at timestamptz not null default now()
);

insert into public.tour_series (slug, name)
values ('skinny-singles', 'Skinny Singles Pickleball Tour');

create table public.tour_directors (
  series text not null references public.tour_series (slug) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (series, user_id)
);

create index tour_directors_user_idx on public.tour_directors (user_id);

create table public.tour_events (
  tournament_id uuid primary key references public.tournaments (id) on delete cascade,
  series text not null references public.tour_series (slug) on delete cascade,
  level text not null check (level in ('Regional', 'Sectional', 'National')),
  region text not null check (region in (
    'SoCal', 'Pacific Northwest', 'Great Lakes', 'Plains',
    'Texas', 'Florida', 'New England', 'Mid-Atlantic'
  )),
  tagged_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tour_events_series_idx on public.tour_events (series);

-- ── Grants + RLS ─────────────────────────────────────────────────────────────

alter table public.tour_series enable row level security;
alter table public.tour_directors enable row level security;
alter table public.tour_events enable row level security;

revoke all on public.tour_series, public.tour_directors, public.tour_events from anon, authenticated;
grant select on public.tour_series to anon, authenticated;
grant select, insert, update, delete on public.tour_series to authenticated;
grant select, insert, update, delete on public.tour_directors to authenticated;
grant select, insert, update, delete on public.tour_events to authenticated;

create policy "tour_series: public read" on public.tour_series
  for select to anon, authenticated using (true);
create policy "tour_series: admin write" on public.tour_series
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "tour_directors: read own" on public.tour_directors
  for select to authenticated using (user_id = (select auth.uid()));
create policy "tour_directors: admin all" on public.tour_directors
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "tour_events: director reads own" on public.tour_events
  for select to authenticated using (exists (
    select 1 from public.tournaments t
     where t.id = tour_events.tournament_id and t.director_id = (select auth.uid())
  ));
create policy "tour_events: admin all" on public.tour_events
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ── Tour directors (admin only) ──────────────────────────────────────────────

create or replace function public.tour_director_add(p_user uuid, p_series text default 'skinny-singles')
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles
     where id = p_user
       and (role = 'director' or is_director = true)
       and director_status = 'approved'
  ) then
    raise exception 'not_approved_director' using errcode = '22023';
  end if;
  insert into public.tour_directors (series, user_id, granted_by)
  values (p_series, p_user, auth.uid())
  on conflict (series, user_id) do nothing;
end;
$$;

create or replace function public.tour_director_remove(p_user uuid, p_series text default 'skinny-singles')
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  delete from public.tour_directors where series = p_series and user_id = p_user;
end;
$$;

-- ── Tagging ──────────────────────────────────────────────────────────────────

create or replace function public.tour_event_tag(
  p_tournament uuid,
  p_level text,
  p_region text,
  p_series text default 'skinny-singles'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_director uuid;
  v_approved timestamptz;
begin
  select director_id, approved_at into v_director, v_approved
    from public.tournaments where id = p_tournament;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if not public.is_admin() then
    if v_director is distinct from auth.uid()
       or not exists (select 1 from public.tour_directors
                       where series = p_series and user_id = auth.uid())
       or v_approved is not null then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  end if;

  insert into public.tour_events (tournament_id, series, level, region, tagged_by)
  values (p_tournament, p_series, p_level, p_region, auth.uid())
  on conflict (tournament_id) do update
    set series = excluded.series,
        level = excluded.level,
        region = excluded.region,
        tagged_by = excluded.tagged_by,
        updated_at = now();
end;
$$;

create or replace function public.tour_event_untag(p_tournament uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_director uuid;
  v_approved timestamptz;
  v_series text;
begin
  select t.director_id, t.approved_at, e.series into v_director, v_approved, v_series
    from public.tour_events e
    join public.tournaments t on t.id = e.tournament_id
   where e.tournament_id = p_tournament;
  if not found then
    return;
  end if;

  if not public.is_admin() then
    if v_director is distinct from auth.uid()
       or not exists (select 1 from public.tour_directors
                       where series = v_series and user_id = auth.uid())
       or v_approved is not null then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  end if;

  delete from public.tour_events where tournament_id = p_tournament;
end;
$$;

-- ── Public read for the tour site ────────────────────────────────────────────

create or replace function public.tour_events_public(p_series text default 'skinny-singles')
returns table (
  id uuid,
  name text,
  slug text,
  event_date date,
  start_time time,
  venue_name text,
  city text,
  state text,
  cover_img_url text,
  entry_fee_cents integer,
  draw_size integer,
  spots_filled integer,
  status text,
  registration_closes_at timestamptz,
  level text,
  region text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select t.id, t.name, t.slug, t.event_date, t.start_time, t.venue_name, t.city, t.state,
         t.cover_img_url, t.entry_fee_cents, t.draw_size, t.spots_filled, t.status::text,
         t.registration_closes_at, e.level, e.region
    from public.tour_events e
    join public.tournaments t on t.id = e.tournament_id
   where e.series = p_series
     and t.status not in ('draft', 'pending_approval', 'cancelled')
   order by t.event_date asc nulls last
   limit 200;
$$;

revoke all on function public.tour_director_add(uuid, text) from public, anon;
revoke all on function public.tour_director_remove(uuid, text) from public, anon;
revoke all on function public.tour_event_tag(uuid, text, text, text) from public, anon;
revoke all on function public.tour_event_untag(uuid) from public, anon;
revoke all on function public.tour_events_public(text) from public;

grant execute on function public.tour_director_add(uuid, text) to authenticated;
grant execute on function public.tour_director_remove(uuid, text) to authenticated;
grant execute on function public.tour_event_tag(uuid, text, text, text) to authenticated;
grant execute on function public.tour_event_untag(uuid) to authenticated;
grant execute on function public.tour_events_public(text) to anon, authenticated;

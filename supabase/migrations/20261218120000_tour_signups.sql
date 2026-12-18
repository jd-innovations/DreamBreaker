-- Skinny Singles tour: Join-form sign-ups (tour.pickleballapp.app/get-involved).
--
-- Security design (rafter-secure-design, 2026-12-18):
--   * Personal data (name, email, notes) lives only in this table.
--   * anon/authenticated get NO insert/update/delete on the table. The only
--     write path is tour_signup_submit(), which validates every field.
--   * Public reads go through tour_signup_board(), which returns counts and
--     an opt-in list of first name + last initial, city, region, roles.
--     Email and notes never leave the database except to admins.
--   * Admins read full rows through the is_admin() RLS policy.
--   * Spam: hidden honeypot field (silently dropped), one row per email per
--     series, and a per-network-address cap.
--   * A repeat email is ignored (not updated), so nobody can overwrite another
--     person's entry by typing their address. The reply is the same either
--     way, so the form doesn't reveal who has signed up.

create table public.tour_signups (
  id uuid primary key default gen_random_uuid(),
  series text not null default 'skinny-singles'
    check (series in ('skinny-singles')),
  user_id uuid references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 2 and 80),
  email text not null check (char_length(email) between 5 and 254),
  city text not null check (char_length(city) between 2 and 80),
  region text not null check (region in (
    'SoCal', 'Pacific Northwest', 'Great Lakes', 'Plains',
    'Texas', 'Florida', 'New England', 'Mid-Atlantic'
  )),
  roles text[] not null check (
    cardinality(roles) between 1 and 3
    and roles <@ array['player', 'director', 'facility']::text[]
  ),
  notes text not null default '' check (char_length(notes) <= 1000),
  show_public boolean not null default false,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index tour_signups_series_email_key
  on public.tour_signups (series, lower(email));
create index tour_signups_ip_recent_idx on public.tour_signups (ip_hash, updated_at);
create index tour_signups_series_created_idx on public.tour_signups (series, created_at desc);

alter table public.tour_signups enable row level security;

revoke all on public.tour_signups from anon, authenticated;
grant select, update, delete on public.tour_signups to authenticated;

create policy tour_signups_admin_select on public.tour_signups
  for select to authenticated using (public.is_admin());
create policy tour_signups_admin_update on public.tour_signups
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy tour_signups_admin_delete on public.tour_signups
  for delete to authenticated using (public.is_admin());

-- ── Submit ──────────────────────────────────────────────────────────────────
create or replace function public.tour_signup_submit(
  p_name text,
  p_email text,
  p_city text,
  p_region text,
  p_roles text[],
  p_notes text default '',
  p_show_public boolean default false,
  p_website text default '',   -- honeypot: real visitors never see or fill it
  p_series text default 'skinny-singles'
) returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name  text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_city  text := btrim(regexp_replace(coalesce(p_city, ''), '\s+', ' ', 'g'));
  v_notes text := btrim(coalesce(p_notes, ''));
  v_roles text[];
  v_ip    text;
  v_hash  text;
begin
  -- Bots fill every field; pretend it worked and store nothing.
  if coalesce(p_website, '') <> '' then
    return 'ok';
  end if;

  if char_length(v_name) not between 2 and 80 then raise exception 'invalid_name'; end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email';
  end if;
  if char_length(v_city) not between 2 and 80 then raise exception 'invalid_city'; end if;
  if char_length(v_notes) > 1000 then raise exception 'invalid_notes'; end if;

  select array_agg(distinct r order by r) into v_roles
  from unnest(coalesce(p_roles, '{}'::text[])) r;
  if v_roles is null or not (v_roles <@ array['player', 'director', 'facility']::text[]) then
    raise exception 'invalid_roles';
  end if;
  -- region and series are enforced by the table's CHECK constraints.

  -- Client address from the request headers PostgREST passes. Prefer headers
  -- the edge sets itself; X-Forwarded-For's first entry can be client-supplied,
  -- so take its LAST entry (added by the proxy). Best effort: it only rate-limits.
  v_ip := coalesce(
    nullif(nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip', ''),
    nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-real-ip', ''),
    nullif(btrim(regexp_replace(coalesce(
      nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''),
      '^.*,', '')), ''),
    '');
  v_hash := case when btrim(v_ip) = '' then null else md5('tour-signup:' || btrim(v_ip)) end;

  if v_hash is not null and (
    select count(*) from public.tour_signups
    where ip_hash = v_hash and updated_at > now() - interval '1 hour'
  ) >= 5 then
    raise exception 'rate_limited';
  end if;

  insert into public.tour_signups
    (series, user_id, name, email, city, region, roles, notes, show_public, ip_hash)
  values
    (p_series, auth.uid(), v_name, v_email, v_city, p_region, v_roles, v_notes,
     coalesce(p_show_public, false), v_hash)
  on conflict (series, lower(email)) do nothing;

  return 'ok';
end;
$$;

revoke all on function public.tour_signup_submit(text, text, text, text, text[], text, boolean, text, text) from public;
grant execute on function public.tour_signup_submit(text, text, text, text, text[], text, boolean, text, text) to anon, authenticated;

-- ── Public scoreboard ───────────────────────────────────────────────────────
create or replace function public.tour_signup_board(p_series text default 'skinny-singles')
returns json
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select json_build_object(
    'counts', coalesce((
      select json_agg(c) from (
        select
          region,
          count(*) filter (where 'player'   = any(roles)) as player,
          count(*) filter (where 'director' = any(roles)) as director,
          count(*) filter (where 'facility' = any(roles)) as facility
        from public.tour_signups where series = p_series group by region
      ) c
    ), '[]'::json),
    'recent', coalesce((
      select json_agg(r) from (
        select
          id,
          -- People show as first name + last initial; a facility-only entry shows its venue name.
          case
            when roles && array['player', 'director']::text[] and position(' ' in name) > 0
              then split_part(name, ' ', 1) || ' ' ||
                   upper(left(regexp_replace(name, '^.* ', ''), 1)) || '.'
            when roles && array['player', 'director']::text[] then split_part(name, ' ', 1)
            else name
          end as "displayName",
          city,
          region,
          roles
        from public.tour_signups
        where series = p_series and show_public
        order by created_at desc
        limit 12
      ) r
    ), '[]'::json)
  );
$$;

revoke all on function public.tour_signup_board(text) from public;
grant execute on function public.tour_signup_board(text) to anon, authenticated;

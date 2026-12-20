-- Skinny Singles tour: the Join form asks for STATE instead of tour region.
--
-- Tour regions are not decided yet. Collecting the state (50 states + DC)
-- means nobody has to be re-asked when regions are drawn: a later
-- state -> region mapping groups the same rows.
--
--   * tour_signups.state: two-letter code, checked against tour_state_codes().
--   * tour_signups.region: kept (nullable, no fixed list) for that later
--     grouping; new sign-ups leave it empty.
--   * tour_signup_submit(): p_region replaced by p_state (validated).
--   * tour_signup_board(): counts by state; the public list shows the state.
--
-- Security posture is unchanged from 20261218120000_tour_signups.sql: no
-- direct table writes for anon/authenticated, public reads only through the
-- board function, which never returns email or notes.

create or replace function public.tour_state_codes()
returns text[]
language sql
immutable
parallel safe
as $$
  select array[
    'AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN',
    'IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH',
    'NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT',
    'VT','VA','WA','WV','WI','WY'
  ]::text[];
$$;

alter table public.tour_signups
  add column state text check (state = any (public.tour_state_codes()));

-- Existing rows: only the old single-state regions map cleanly.
update public.tour_signups
set state = case region when 'Florida' then 'FL' when 'Texas' then 'TX' end
where state is null;

alter table public.tour_signups drop constraint tour_signups_region_check;
alter table public.tour_signups alter column region drop not null;

-- Same argument types as before, so the old function has to go first.
drop function public.tour_signup_submit(text, text, text, text, text[], text, boolean, text, text);

create function public.tour_signup_submit(
  p_name text,
  p_email text,
  p_city text,
  p_state text,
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
  v_state text := upper(btrim(coalesce(p_state, '')));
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
  if not (v_state = any (public.tour_state_codes())) then raise exception 'invalid_state'; end if;
  if char_length(v_notes) > 1000 then raise exception 'invalid_notes'; end if;

  select array_agg(distinct r order by r) into v_roles
  from unnest(coalesce(p_roles, '{}'::text[])) r;
  if v_roles is null or not (v_roles <@ array['player', 'director', 'facility']::text[]) then
    raise exception 'invalid_roles';
  end if;
  -- series is enforced by the table's CHECK constraint.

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
    (series, user_id, name, email, city, state, roles, notes, show_public, ip_hash)
  values
    (p_series, auth.uid(), v_name, v_email, v_city, v_state, v_roles, v_notes,
     coalesce(p_show_public, false), v_hash)
  on conflict (series, lower(email)) do nothing;

  return 'ok';
end;
$$;

revoke all on function public.tour_signup_submit(text, text, text, text, text[], text, boolean, text, text) from public;
grant execute on function public.tour_signup_submit(text, text, text, text, text[], text, boolean, text, text) to anon, authenticated;

-- ── Public scoreboard: counts by state ──────────────────────────────────────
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
          state,
          count(*) filter (where 'player'   = any(roles)) as player,
          count(*) filter (where 'director' = any(roles)) as director,
          count(*) filter (where 'facility' = any(roles)) as facility
        from public.tour_signups
        where series = p_series and state is not null
        group by state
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
          state,
          roles
        from public.tour_signups
        where series = p_series and show_public and state is not null
        order by created_at desc
        limit 12
      ) r
    ), '[]'::json)
  );
$$;

revoke all on function public.tour_signup_board(text) from public;
grant execute on function public.tour_signup_board(text) to anon, authenticated;

-- Android launch list for the app funnel (get.pickleballapp.app).
--
-- Design decisions (rafter-secure-design walk, 2026-12-17):
--   * Trust boundary: anonymous browser -> PostgREST RPC -> this SECURITY DEFINER
--     function -> table. The table has RLS on, no policies, and no grants to
--     anon/authenticated, so the only way in is join_android_waitlist() and
--     nothing outside can read it.
--   * Every field is validated and length-capped here; page and placement are
--     allowlisted; unknown values are stored as null, never trusted.
--   * Duplicate-safe: a repeat email returns the same 'ok' as a new one, so the
--     endpoint cannot be used to test whether an address is on the list.
--   * Abuse limits: honeypot field (bots get 'ok', nothing stored); 5 new
--     signups per IP per hour; 500 per hour overall. Only a salted SHA-256 of
--     the IP is stored, never the IP.
--   * Consent: launch-only. The exact wording shown is stored with each row.
--   * Retention: rows are for the single Android launch email; delete the
--     table's rows after that email is sent.

create table public.android_waitlist (
  id            uuid primary key default gen_random_uuid(),
  email         text not null unique check (char_length(email) <= 254),
  page          text,
  placement     text,
  utm_campaign  text check (char_length(utm_campaign) <= 100),
  utm_source    text check (char_length(utm_source) <= 100),
  utm_medium    text check (char_length(utm_medium) <= 100),
  utm_content   text check (char_length(utm_content) <= 100),
  utm_term      text check (char_length(utm_term) <= 100),
  consent_text  text not null,
  ip_hash       text,
  created_at    timestamptz not null default now()
);

create index android_waitlist_ip_recent on public.android_waitlist (ip_hash, created_at);
create index android_waitlist_created on public.android_waitlist (created_at);

alter table public.android_waitlist enable row level security;
revoke all on public.android_waitlist from anon, authenticated, public;

create or replace function public.join_android_waitlist(
  p_email        text,
  p_page         text default null,
  p_placement    text default null,
  p_utm_campaign text default null,
  p_utm_source   text default null,
  p_utm_medium   text default null,
  p_utm_content  text default null,
  p_utm_term     text default null,
  p_website      text default null   -- honeypot: real people never fill it
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_headers json;
  v_ip      text;
  v_ip_hash text;
begin
  if coalesce(p_website, '') <> '' then
    return 'ok';
  end if;

  if char_length(v_email) > 254
     or v_email !~ '^[a-z0-9._%+''-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$' then
    raise exception 'invalid_email' using errcode = 'P0001';
  end if;

  begin
    v_headers := current_setting('request.headers', true)::json;
  exception when others then
    v_headers := null;
  end;
  v_ip := btrim(split_part(coalesce(v_headers ->> 'cf-connecting-ip',
                                     v_headers ->> 'x-forwarded-for', ''), ',', 1));
  if v_ip <> '' then
    v_ip_hash := encode(extensions.digest('android_waitlist:' || v_ip, 'sha256'), 'hex');
    if (select count(*) from public.android_waitlist
         where ip_hash = v_ip_hash and created_at > now() - interval '1 hour') >= 5 then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
  end if;

  if (select count(*) from public.android_waitlist
       where created_at > now() - interval '1 hour') >= 500 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.android_waitlist (
    email, page, placement,
    utm_campaign, utm_source, utm_medium, utm_content, utm_term,
    consent_text, ip_hash)
  values (
    v_email,
    case when p_page in ('home','partners','marketplace','groups','tournaments') then p_page end,
    case when p_placement in ('header','hero','faq','bottom') then p_placement end,
    nullif(left(btrim(p_utm_campaign), 100), ''),
    nullif(left(btrim(p_utm_source),   100), ''),
    nullif(left(btrim(p_utm_medium),   100), ''),
    nullif(left(btrim(p_utm_content),  100), ''),
    nullif(left(btrim(p_utm_term),     100), ''),
    'We’ll only email you about the Android launch.',
    v_ip_hash)
  on conflict (email) do nothing;

  return 'ok';
end;
$$;

revoke all on function public.join_android_waitlist(text,text,text,text,text,text,text,text,text) from public;
grant execute on function public.join_android_waitlist(text,text,text,text,text,text,text,text,text) to anon, authenticated;

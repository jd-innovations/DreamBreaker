# Home Court Check: design for approval

Status: **APPROVED** (2026-12-05). All five decisions below accepted as recommended. Phase 1 in progress.

## Goal

Give players a reason to open the app that doesn't depend on other players
being active nearby: *"Is your home court listed right?"* People care whether
their own court is described correctly. Every answer is either a confirmation
(social proof on the listing) or a correction (a better directory).

**Success measures (first 30 days):**
- Share of prompted players who answer (confirm or fix): target 30%+
- Fixes submitted: today only 3 have ever been sent
- Prompted players who come back within 7 days, compared with players who weren't prompted

## Current state (checked on production, 2026-12-05)

| Fact | Value |
|---|---|
| Real players | 43 |
| Have a home court (`profiles.home_court_id` → `facilities`) | **24** |
| Can receive a push | 5. **Email is the main channel**, push is a bonus |
| Fixes ever sent (`facility_submissions`, kind=edit) | 3 (2 approved, 1 pending) |

Already built and reused here:
- **Edit form**, [SuggestEditSheet.tsx](../apps/mobile/src/components/facility/SuggestEditSheet.tsx).
  Sends to `submit_facility_submission()`, the admin review queue. Fields:
  court_count, outdoor_courts, indoor_courts, hours_summary, phone, website,
  lighting, public_access, plus a note.
- **Automation catalog** (`notification_automations`). The hourly sender pattern in
  `send_profile_incomplete()` already provides the player's local send hour,
  quiet hours, daily and weekly limits, the throttle (`automation_push_blocked_reason`),
  wording kept in the catalog (`render_automation`), and email through
  `send-transactional-email` with `email_templates`.
- **Links that open the app:** the live site config covers `/facility/*`, so
  `https://pickleballapp.app/facility/{id}` opens the app on the court when it's installed,
  and the web court page when it isn't.

**Onboarding is out of scope (owner decision, 2026-12-05).** The flow stays as it is.
[review-court.tsx](../apps/mobile/src/app/onboarding/review-court.tsx) exists,
but no screen leads to it, so players never see it. Its "Looks good" saves nothing
and its "Suggest an edit" only goes back a screen. It's left untouched and not deleted.
The check never runs during onboarding: day 2 at the earliest for players with a home court,
day 7 for `home_court_pick`.

## What the player sees

```
Push or email: "Is Riverside Park listed right?"
        │  (link: /facility/{id}?check=1)
        ▼
Court page, with the Check card at the top (only for players whose home court it is)
   ┌────────────────────────────────────────────┐
   │  Is this right?  Your home court            │
   │  6 courts · 4 outdoor, 2 indoor             │
   │  Lights: Yes · Open to the public           │
   │  Hours: Daily 7am–10pm                      │
   │  Surface: Concrete · Open play: Yes         │
   │  [ All correct ]     [ Fix something ]      │
   └────────────────────────────────────────────┘
        │ All correct              │ Fix something
        ▼                          ▼
  "Thanks, you're one of 3     Existing edit form, details already filled in
   locals keeping this         → admin review queue
   accurate."                  → "Thanks, we'll review it" and, once approved, a push/email
```

The card also appears without a message when the player's last confirmation is
more than 90 days old, or they've never confirmed. It goes away once they
answer.

## Messages

All of these are new rows in `notification_automations`, so you can switch
each one off and change its wording from the admin page. Every send respects
quiet hours and the daily and weekly limits already in place.

| Key | Who gets it | When | Channels | Wording (title / body) |
|---|---|---|---|---|
| `home_court_check` | Has a home court; account at least 2 days old; no confirmation or fix from them in 90 days | 6pm local; at most once every 90 days | push, email, in-app | **Is {{court_name}} listed right?** / Courts, lights, hours: 10 seconds to check, and every player who plays there benefits. |
| `home_court_pick` | No home court; account at least 7 days old; no `profile_incomplete` in the last 7 days | 6pm local; at most monthly; stops once they pick one | push, email, in-app | **Where do you usually play?** / Pick your home court and we'll tell you when players near you are looking for a game. |
| `home_court_fix_live` | The player who sent a fix, when an admin approves it | Right away (quiet hours still apply) | push, email, in-app | **Your fix to {{court_name}} is live** / Thanks for keeping it accurate. Players checking the court today see your update. |
| `home_court_new_locals` | Has a home court; at least 1 *other* player set the same home court in the last 7 days | Mondays at 6pm local | push, in-app | **{{count}} new {{players_word}} call {{court_name}} home** / Say hi in Partner Finder or start a game there. |

Email link: `https://pickleballapp.app/facility/{{facility_id}}?check=1`. It
opens the app when installed. Otherwise the web court page shows the listing
and a "Confirm in the app" button that goes to `/get-app`. The web version
doesn't offer confirming, because the web app has no Sign in with Apple and
most new players use Apple.

`home_court_new_locals` shows a count only, never names.

## Data model (one forward-only migration)

```sql
create table public.facility_confirmations (
  facility_id  uuid not null references public.facilities(id) on delete cascade,
  user_id      uuid not null references public.profiles(id)   on delete cascade,
  confirmed_at timestamptz not null default now(),
  snapshot     jsonb not null,          -- the details as the player saw them
  primary key (facility_id, user_id)    -- one row per player per court; re-confirming updates it
);
alter table public.facility_confirmations enable row level security;
-- Players can read their own rows. All writes go through the RPC, never direct table access.
```

- **`confirm_home_court(p_facility_id uuid, p_seen_updated_at timestamptz)`** (security definer): only works when
  `p_facility_id = caller's home_court_id`, so nobody can confirm a court they
  don't play at. It builds the snapshot on the server and updates `confirmed_at`.
- **`facility_local_confirmations(p_facility_id uuid)`**: returns `{count,
  last_confirmed_month}` for confirmations from the last 180 days by players whose *current* home
  court it is, and 0 below 2. Counts only, never identities. Anyone can call it.
- A confirmation **never** changes `facilities.verified` or
  `last_verified_date`. Those stay the admin's Court Check signals.

## Screens

| Where | Change |
|---|---|
| Court page (mobile) | Check card (above); a "Confirmed by N local players · Mon YYYY" line once N ≥ 2 |
| Edit form | Add `surface_type` and `open_play_available` so every field on the card can be fixed |
| Court page (web) | The same "Confirmed by locals" line, plus "Confirm in the app" when opened with `?check=1` |
| Admin Court Check | Shows local confirmation counts and pending fixes, to decide which courts to check by hand first |

All mobile changes are app code only and ship over the air (no new native
module), subject to the usual fingerprint check before publishing.

## Security design (rafter-secure-design, 2026-12-05)

**Data flow:** app → `confirm_home_court()` (RPC, `auth.uid()` only) → `facility_confirmations`.
App or web → `facility_local_confirmations()` (RPC) → a count and a month. Nothing
touches the table directly.

**Authorization: resource ownership, enforced in the RPC.**
- `confirm_home_court(p_facility_id, p_seen_updated_at)`: the user comes from `auth.uid()`, never
  from a parameter. Requires a live profile (`deleted_at is null`) and
  `p_facility_id = profiles.home_court_id`. Otherwise it raises `not_home_court`.
- Table: row-level security on, one `select` policy limited to `user_id = auth.uid()`, **no** insert,
  update or delete policies. `revoke all` from anon; `authenticated` gets `select` only. All writes
  go through the security-definer RPC (`search_path = ''`, execute revoked from public and anon).
- The edit form is unchanged on the server: `facility_submission_clean` already whitelists and caps
  `surface_type` (≤40 characters) and `open_play_available` (yes/no), and `approve_facility_submission`
  checks them again. It only needs the two fields added to the form.

**Abuse cases and their controls:**
| Abuse | Control |
|---|---|
| Change home court over and over to confirm many courts | **Count only confirmations whose court is still the player's *current* home court** (joined at read time). Changing your home court takes your old confirmation out of the count. |
| A client sends a made-up snapshot | The snapshot is built **on the server** from the `facilities` row. The client sends only the `updated_at` it saw. If the listing has changed since, the RPC raises `listing_changed` and the card reloads. |
| Reveal who confirmed a court | The 2-confirmation minimum is enforced **on the server**: the count function returns 0 below it. The date is cut to the month (all the display shows anyway). No identities are ever returned. |
| Pad the count with test or deleted accounts | The count skips `deleted_at is not null` profiles (deletion keeps an anonymized tombstone, so the cascade rarely fires) and `private.is_seed_email()`. |
| Spam confirmations | One row per player per court (primary key). A repeat only updates the timestamp, so nothing piles up. |
| `?check=1` in a link | It only shows or hides the card. It grants nothing. |

**Risks we accept:** a group of fake accounts with the same home court could inflate the
count. We accept that because it's display-only and never feeds the verified badge
(decision 5). Someone watching a court's count go from 2 to 3 can tell that somebody confirmed it,
but not who. We accept that because a confirmation reveals only that a player calls the court home,
which their profile already shows in Partner Finder.

## Phases

1. **Foundation (over the air):** migration (table + 2 RPCs), the Check card,
   the two new edit-form fields.
2. **Launch the check:** `home_court_check` automation + email template. The first
   run reaches all 24 players who have a home court.
3. **Reasons to come back:** `home_court_fix_live`, `home_court_new_locals`,
   `home_court_pick`.
4. **Web and admin:** the "Confirmed by locals" line on web, the web fallback for
   `?check=1`, and confirmation counts in admin Court Check.

Security design review: done (see above). rafter-code-review + `rafter run` before calling phase 1 done.

## Decisions (approved 2026-12-05, all as recommended)

1. **Only your own home court can be confirmed.** **Approved: yes.**
2. **When the "Confirmed by locals" line appears:** **Approved: from 2 confirmations.**
   A single confirmation is weak social proof and partly reveals who made it.
3. **Check again every:** **Approved: 90 days.**
4. **New-locals message:** count only, or include first names? **Approved: count only.**
5. **Should 3+ local confirmations count toward the admin "verified" badge?**
   **Approved: no.** Keep it as a priority signal for Court Check only.

## Risks

- **Rubber-stamping:** players tap "All correct" to clear the card. That's why
  confirmations stay separate from the verified badge, and the snapshot shows
  exactly what they agreed to.
- **Reach:** with 5 push tokens, results depend on email. Apple's Hide My Email
  relay has been registered since 2026-11-29, so those emails should deliver.
  Check `email_log` after the first run.
- **Overlap with `profile_incomplete`:** both ask about home courts in week one.
  `home_court_pick` waits 7 days and skips anyone who got `profile_incomplete`
  in that window.
- **Wording is kept in two places**, the catalog row and the email template, as
  with the listing tip. Keep them in step.

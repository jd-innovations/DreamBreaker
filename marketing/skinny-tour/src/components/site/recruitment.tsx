import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Building2,
  Check,
  ClipboardList,
  ExternalLink,
  Lock,
  MapPin,
  UserRound,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import { Input } from "@/components/ui/input";
import { useSignupBoard } from "@/hooks/use-signup-board";
import { submitSignup } from "@/lib/signup-api";
import { Textarea } from "@/components/ui/textarea";
import {
  ROLES,
  hasEnoughSignups,
  rankStates,
  roleTotals,
  type SignupSort,
} from "@/lib/recruitment";
import {
  REGISTRATION_URL,
  STATE_CODES,
  US_STATES,
  type RecruitmentRole,
  type StateCode,
} from "@/lib/tour-data";
import { cn } from "@/lib/utils";

import { Section } from "./section";
import { SignupConfirm } from "./signup-confirm";
import { Segmented } from "./segmented";
import { HeroPhoto } from "@/components/site/hero-photo";

const ROLE_META = {
  player: {
    label: "Player",
    plural: "Players",
    verb: "Play it",
    icon: UserRound,
    description: "Find events near you, enter a division and chase points on the leaderboards.",
  },
  director: {
    label: "Tournament director",
    plural: "Directors",
    verb: "Run it",
    icon: ClipboardList,
    description: "Run brackets, the desk and match flow at tour stops. You can still play.",
  },
  facility: {
    label: "Host facility",
    plural: "Host facilities",
    verb: "Host it",
    icon: Building2,
    description: "Offer your courts and bring a Skinny Singles tour stop to your venue.",
  },
} as const;

const MEDALS = ["bg-gold", "bg-silver", "bg-bronze"];

const SORT_OPTIONS = [
  { value: "all", label: "All sign-ups" },
  { value: "player", label: "Players" },
  { value: "director", label: "Directors" },
  { value: "facility", label: "Host facilities" },
] as const;

const EMPTY_DRAFT = {
  name: "",
  email: "",
  city: "",
  state: "" as StateCode | "",
  roles: [] as RecruitmentRole[],
  notes: "",
  showPublic: false,
  website: "",
};

const inputClass =
  "min-h-11 border-2 border-ink bg-background text-base shadow-none md:text-base focus-visible:ring-2";
const selectClass =
  "mt-1.5 min-h-11 w-full rounded-md border-2 border-ink bg-background px-3 text-base";

function RoleBadge({ role }: { role: RecruitmentRole }) {
  const meta = ROLE_META[role];
  const Icon = meta.icon;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-secondary px-2.5 py-1 text-xs font-bold text-secondary-foreground">
      <Icon className="size-3.5" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

function EmptyBoard({ children }: { children: string }) {
  return (
    <p className="mt-4 rounded-xl border-2 border-ink bg-card p-4 text-sm text-card-foreground">
      {children}
    </p>
  );
}

export function Recruitment() {
  const { counts, recent, status, reload } = useSignupBoard();
  const [draft, setDraft] = useState({ ...EMPTY_DRAFT });
  const [sort, setSort] = useState<SignupSort>("all");
  const [error, setError] = useState("");
  const [confirmName, setConfirmName] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const totals = roleTotals(counts);
  const ranked = rankStates(counts, sort);
  const emptyBoard =
    status === "loading"
      ? "Loading sign-ups…"
      : status === "error"
        ? "We couldn't load the sign-ups. Please try again later."
        : "No sign-ups to show yet. Be one of the first to join.";

  function toggleRole(role: RecruitmentRole) {
    setDraft((current) => ({
      ...current,
      roles: current.roles.includes(role)
        ? current.roles.filter((item) => item !== role)
        : [...current.roles, role],
    }));
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (draft.roles.length === 0) {
      setError("Choose at least one role. A director can also select Player.");
      return;
    }
    const state = draft.state;
    if (!state) {
      setError("Please choose your state.");
      return;
    }

    setSaving(true);
    setError("");
    const failure = await submitSignup({ ...draft, state });
    setSaving(false);
    if (failure) {
      setError(failure);
      return;
    }

    // A venue name ("Sunset Courts") makes an odd greeting, so facility-only entries get a plain thanks.
    const isPerson = draft.roles.some((role) => role !== "facility");
    setConfirmName(isPerson ? draft.name.trim().split(/\s+/)[0] || null : null);
    setConfirmOpen(true);
    setDraft({ ...EMPTY_DRAFT });
    await reload();
  }

  return (
    <>
      <section className="relative isolate overflow-hidden bg-hero text-hero-foreground">
        <HeroPhoto
          alt="A singles player lunging for a low backhand on a dark indoor court, crowd behind"
          priority
        />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-hero/90 via-hero/55 to-hero/10 md:bg-linear-to-r md:from-hero/85 md:via-hero/45 md:to-transparent" />

        <div className="mx-auto flex min-h-[36rem] max-w-6xl flex-col justify-end px-4 pb-8 pt-7 md:min-h-[40rem] md:justify-center md:py-20">
          <p className="inline-flex w-fit items-center rounded-full border-2 border-brand px-3 py-1 text-sm font-bold text-brand">
            Now recruiting · 2027 season
          </p>
          <h1 className="mt-4 max-w-3xl text-7xl sm:text-8xl md:text-9xl">
            Play it. Run it.
            <br />
            <span className="text-brand">Host it.</span>
          </h1>
          <p className="mt-4 max-w-md text-base text-hero-muted">
            The Skinny Singles Pickleball Tour is signing up players, tournament directors and
            facilities to host tour stops.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              to="/get-involved"
              hash="signup"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-brand px-6 text-base font-bold text-brand-foreground transition-opacity hover:opacity-90"
            >
              Join the interest list
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
            <Link
              to="/get-involved"
              hash="scoreboard"
              className="inline-flex min-h-12 items-center justify-center rounded-full border-2 border-hero-foreground/60 px-6 text-base font-bold transition-colors hover:bg-hero-foreground/10"
            >
              See who's in
            </Link>
          </div>

          {hasEnoughSignups(counts) ? (
            <dl className="mt-8 grid max-w-xl grid-cols-3 gap-2 sm:gap-3">
              {ROLES.map((role) => (
                <div
                  key={role}
                  className="min-w-0 rounded-xl border-2 border-hero-foreground/40 bg-hero/85 p-3"
                >
                  <dd className="font-mono text-3xl font-bold tabular-nums text-brand sm:text-4xl">
                    {totals[role]}
                  </dd>
                  <dt className="mt-1 text-xs font-bold sm:text-sm">{ROLE_META[role].plural}</dt>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-6 text-lg font-bold">Be one of the first to join.</p>
          )}
        </div>
        <div className="retro-stripes h-4" aria-hidden="true" />
      </section>

      <Section id="roles" eyebrow="Pick one or more" title="Three ways in">
        <ul className="grid gap-3 md:grid-cols-3">
          {ROLES.map((role) => {
            const meta = ROLE_META[role];
            const Icon = meta.icon;
            return (
              <li
                key={role}
                className="rounded-xl border-2 border-ink bg-card p-4 text-card-foreground shadow-hard"
              >
                <span className="flex size-11 items-center justify-center rounded-full border-2 border-ink bg-brand text-brand-foreground">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <p className="mt-3 font-mono text-xs font-bold uppercase tracking-widest text-primary">
                  {meta.verb}
                </p>
                <h3 className="mt-1 text-3xl">{meta.label}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{meta.description}</p>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section id="scoreboard" eyebrow="Sign-ups by state" title="Who's in">
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <Segmented
              scroll
              label="Rank states by"
              options={SORT_OPTIONS}
              value={sort}
              onChange={setSort}
            />
            {ranked.length === 0 ? (
              <EmptyBoard>{emptyBoard}</EmptyBoard>
            ) : (
              <ol
                aria-label="States ranked by sign-ups"
                className="mt-4 overflow-hidden rounded-xl border-2 border-ink bg-card text-card-foreground shadow-hard"
              >
                {ranked.map((row) => (
                  <li
                    key={row.state}
                    className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-3 py-3 last:border-b-0 sm:px-4"
                  >
                    <span
                      className={cn(
                        "flex size-8 items-center justify-center rounded-full font-display text-xl tabular-nums",
                        MEDALS[row.rank - 1] ?? "bg-muted",
                        row.rank <= 3 ? "text-brand-foreground" : "text-foreground",
                      )}
                    >
                      {row.rank}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-bold">{US_STATES[row.state]}</p>
                      <p className="font-mono text-xs tabular-nums text-muted-foreground">
                        {count(row.player, "player", "players")} ·{" "}
                        {count(row.director, "director", "directors")} ·{" "}
                        {count(row.facility, "facility", "facilities")}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xl font-bold tabular-nums leading-none">
                        {sort === "all" ? row.total : row[sort]}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {sort === "all"
                          ? row.total === 1
                            ? "sign-up"
                            : "sign-ups"
                          : ROLE_META[sort].plural.toLowerCase()}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Someone who signs up for two roles counts once in each.
            </p>
          </div>

          <div className="min-w-0">
            <h3 className="text-4xl">Latest sign-ups</h3>
            <p className="mt-2 flex items-start gap-2 text-sm text-muted-foreground">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              First name, last initial and city only. Contact details are never shown here.
            </p>
            {recent.length === 0 ? (
              <EmptyBoard>{emptyBoard}</EmptyBoard>
            ) : (
              <ul aria-label="Latest sign-ups" className="mt-4 space-y-2">
                {recent.slice(0, 6).map((signup) => (
                  <li
                    key={signup.id}
                    className="rounded-xl border-2 border-ink bg-card p-3 text-card-foreground"
                  >
                    <p className="truncate font-bold">{signup.displayName}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        {signup.city}, {signup.state}
                      </span>
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {signup.roles.map((role) => (
                        <RoleBadge key={role} role={role} />
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Section>

      <Section id="signup" eyebrow="Takes about a minute" title="Join the interest list">
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <form
            onSubmit={submit}
            className="rounded-xl border-2 border-ink bg-card p-4 text-card-foreground shadow-hard sm:p-6"
          >
            <fieldset>
              <legend className="text-sm font-bold">I want to be a</legend>
              <p className="mt-1 text-sm text-muted-foreground">
                Choose every role that fits. Directors who also want to compete should pick both
                Player and Tournament director.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {ROLES.map((role) => {
                  const meta = ROLE_META[role];
                  const Icon = meta.icon;
                  return (
                    <label
                      key={role}
                      className={cn(
                        "flex min-h-14 cursor-pointer items-center gap-2 rounded-lg border-2 border-ink bg-background px-3 py-2 text-sm font-bold transition-colors",
                        draft.roles.includes(role) && "bg-accent",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={draft.roles.includes(role)}
                        onChange={() => toggleRole(role)}
                        className="size-5 shrink-0 accent-primary"
                      />
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span>{meta.label}</span>
                    </label>
                  );
                })}
              </div>
              {error && (
                <p role="alert" className="mt-2 text-sm font-semibold text-destructive">
                  {error}
                </p>
              )}
            </fieldset>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-bold">
                Your name or venue name
                <Input
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  required
                  autoComplete="name"
                  className={cn(inputClass, "mt-1.5")}
                />
              </label>
              <label className="text-sm font-bold">
                Email
                <Input
                  type="email"
                  value={draft.email}
                  onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                  required
                  autoComplete="email"
                  className={cn(inputClass, "mt-1.5")}
                />
              </label>
              <label className="text-sm font-bold">
                City
                <Input
                  value={draft.city}
                  onChange={(event) => setDraft({ ...draft, city: event.target.value })}
                  required
                  autoComplete="address-level2"
                  className={cn(inputClass, "mt-1.5")}
                />
              </label>
              <label className="text-sm font-bold">
                State
                <select
                  value={draft.state}
                  onChange={(event) =>
                    setDraft({ ...draft, state: event.target.value as StateCode | "" })
                  }
                  required
                  autoComplete="address-level1"
                  className={selectClass}
                >
                  <option value="" disabled>
                    Choose your state
                  </option>
                  {STATE_CODES.map((code) => (
                    <option key={code} value={code}>
                      {US_STATES[code]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-bold sm:col-span-2">
                Anything we should know?{" "}
                <span className="font-normal text-muted-foreground">(optional)</span>
                <Textarea
                  value={draft.notes}
                  onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                  rows={3}
                  placeholder="Playing level, directing experience, number of courts…"
                  className={cn(inputClass, "mt-1.5 resize-none")}
                />
              </label>
            </div>

            {/* Honeypot: hidden from people, filled in by bots. */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={draft.website}
              onChange={(event) => setDraft({ ...draft, website: event.target.value })}
              className="absolute -left-[9999px] h-0 w-0 opacity-0"
            />

            <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={draft.showPublic}
                onChange={(event) => setDraft({ ...draft, showPublic: event.target.checked })}
                className="mt-0.5 size-4 accent-brand"
              />
              Show me on the public sign-up list (first name and last initial only)
            </label>

            <p className="mt-4 flex items-start gap-2 text-sm text-muted-foreground">
              <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Your email and notes are for tour admins only and never appear on this page.
            </p>

            <div className="mt-5 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                One sign-up per email. Need a change? Email support@pickleballapp.app.
              </p>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border-2 border-ink bg-brand px-5 text-sm font-bold text-brand-foreground transition-opacity hover:opacity-90"
              >
                {saving ? "Saving…" : "Count me in"}
                <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          </form>

          <aside className="rounded-xl border-2 border-ink bg-hero p-5 text-hero-foreground shadow-hard sm:p-6">
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-brand">
              One event platform
            </p>
            <h3 className="mt-2 text-4xl">Play stays on</h3>
            <img
              src="/images/pickleballapp-logo-dark.png"
              alt="Pickleball App"
              width={780}
              height={134}
              className="mt-3 h-10 w-auto sm:h-12"
            />
            <p className="mt-3 text-sm text-hero-muted">
              Signing up here tells us you want in. Once an event is on, the tour uses
              Pickleballapp.app for:
            </p>
            <ul className="mt-5 space-y-3">
              {["Scoring", "Tournament operations", "Event registration"].map((item) => (
                <li key={item} className="flex items-center gap-3 font-semibold">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
                    <Check className="size-4" aria-hidden="true" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
            <a
              href={REGISTRATION_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-ink bg-brand px-5 text-sm font-bold text-brand-foreground transition-opacity hover:opacity-90"
            >
              Open pickleballapp.app
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </aside>
        </div>
      </Section>
      <SignupConfirm firstName={confirmName} open={confirmOpen} onOpenChange={setConfirmOpen} />
    </>
  );
}

import { ArrowUp, CalendarDays, ExternalLink, MapPin, Trophy } from "lucide-react";

import { REGISTRATION_URL } from "@/lib/tour-data";
import { cn } from "@/lib/utils";

import { LevelBadge, Section } from "./section";

// Sample data only: shows the profile layout. Real profiles will come from PickleballApp
// (tour players only, first name + last initial, no contact details).
const PLAYER = {
  name: "Marcus V.",
  initials: "MV",
  city: "San Diego, CA",
  region: "SoCal",
  section: "West",
  division: "Men's Open",
  memberSince: "2026",
  points: 4820,
  move: 0,
  wins: 41,
  losses: 6,
  events: 6,
  titles: 3,
  ranks: [
    { label: "National", rank: 1 },
    { label: "West", rank: 1 },
    { label: "SoCal", rank: 1 },
  ],
};

type Finish = "Champion" | "Finalist" | "Bronze" | "Quarterfinal";

const RESULTS: {
  event: string;
  level: string;
  dates: string;
  location: string;
  finish: Finish;
  record: string;
  points: number;
}[] = [
  {
    event: "Desert Half-Court Classic",
    level: "Sectional",
    dates: "Dec 12–13, 2026",
    location: "Scottsdale, AZ",
    finish: "Champion",
    record: "6–0",
    points: 1200,
  },
  {
    event: "Pacific Skinny Open",
    level: "Regional",
    dates: "Nov 21–22, 2026",
    location: "San Diego, CA",
    finish: "Champion",
    record: "5–0",
    points: 800,
  },
  {
    event: "Lone Star Skinny Open",
    level: "Regional",
    dates: "Dec 5–6, 2026",
    location: "Austin, TX",
    finish: "Finalist",
    record: "4–1",
    points: 560,
  },
  {
    event: "Golden Gate Singles",
    level: "Regional",
    dates: "Oct 31–Nov 1, 2026",
    location: "San Jose, CA",
    finish: "Bronze",
    record: "4–1",
    points: 400,
  },
];

const UPCOMING = [
  {
    event: "Skinny Singles Nationals",
    level: "National",
    dates: "Jan 23–25, 2027",
    location: "Naples, FL",
  },
];

const FINISH_STYLE: Record<Finish, string> = {
  Champion: "bg-gold text-brand-foreground",
  Finalist: "bg-silver text-brand-foreground",
  Bronze: "bg-bronze text-brand-foreground",
  Quarterfinal: "bg-muted text-foreground",
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border-2 border-ink bg-card p-4 text-card-foreground shadow-hard">
      <dt className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-mono text-3xl font-bold tabular-nums leading-none">{value}</dd>
    </div>
  );
}

export function PlayerProfile() {
  const p = PLAYER;
  const winPct = Math.round((p.wins / (p.wins + p.losses)) * 100);

  return (
    <>
      <section className="relative isolate overflow-hidden bg-hero text-hero-foreground">
        <img
          src="/images/hero-court.jpg"
          alt=""
          width={1942}
          height={809}
          decoding="async"
          className="absolute inset-0 -z-10 size-full object-cover object-[70%_center] opacity-50"
        />
        <div className="absolute inset-0 -z-10 bg-linear-to-t from-hero/90 via-hero/55 to-hero/10 md:bg-linear-to-r md:from-hero/85 md:via-hero/45 md:to-transparent" />

        <div className="mx-auto max-w-6xl px-4 py-10 md:py-14">
          <p className="inline-flex w-fit items-center rounded-full border-2 border-brand px-3 py-1 text-sm font-bold text-brand">
            Tour player · Sample profile
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-5">
            <span
              className="flex size-24 shrink-0 items-center justify-center rounded-full border-4 border-hero-foreground bg-brand font-display text-5xl text-brand-foreground sm:size-28"
              aria-hidden="true"
            >
              {p.initials}
            </span>
            <div className="min-w-0">
              <h1 className="text-6xl leading-none md:text-7xl">{p.name}</h1>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-hero-muted">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-4" aria-hidden="true" />
                  {p.city}
                </span>
                <span>{p.region}</span>
                <span>{p.division}</span>
              </p>
            </div>
          </div>

          <ul className="mt-6 flex flex-wrap gap-2">
            {p.ranks.map((r) => (
              <li
                key={r.label}
                className="inline-flex items-center gap-2 rounded-full border-2 border-hero-foreground/40 bg-hero/80 py-1 pl-1 pr-3"
              >
                <span
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full font-display text-lg tabular-nums",
                    r.rank === 1 ? "bg-gold text-brand-foreground" : "bg-muted text-foreground",
                  )}
                >
                  {r.rank}
                </span>
                <span className="text-sm font-semibold">{r.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Section id="season" eyebrow="2026–27 season" title="Season">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Points" value={p.points.toLocaleString("en-US")} />
          <Stat label="W–L" value={`${p.wins}–${p.losses}`} />
          <Stat label="Win rate" value={`${winPct}%`} />
          <Stat label="Titles" value={`${p.titles} / ${p.events}`} />
        </dl>
        <p className="mt-3 flex items-center gap-1.5 text-sm text-muted-foreground">
          <ArrowUp className="size-4 text-up" aria-hidden="true" />
          Held #1 nationally for 5 straight weeks
        </p>
      </Section>

      <Section id="player-results" eyebrow="Points earned per event" title="Results">
        <ol className="overflow-hidden rounded-xl border-2 border-ink bg-card text-card-foreground shadow-hard">
          {RESULTS.map((r) => (
            <li
              key={r.event}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3 last:border-b-0"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-bold">{r.event}</p>
                  <LevelBadge level={r.level} />
                </div>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">
                  {r.dates} · {r.location}
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wider",
                      FINISH_STYLE[r.finish],
                    )}
                  >
                    {r.finish === "Champion" ? (
                      <Trophy className="size-3" aria-hidden="true" />
                    ) : null}
                    {r.finish}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">
                    {r.record} W–L
                  </span>
                </div>
              </div>
              <p className="shrink-0 text-right font-mono text-xl font-bold tabular-nums">
                +{r.points.toLocaleString("en-US")}
              </p>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="player-upcoming" eyebrow="Registered on PickleballApp" title="Up next">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <ul className="space-y-3">
            {UPCOMING.map((e) => (
              <li
                key={e.event}
                className="rounded-xl border-2 border-ink bg-card p-4 text-card-foreground shadow-hard"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold">{e.event}</p>
                  <LevelBadge level={e.level} />
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <CalendarDays className="size-4" aria-hidden="true" />
                  {e.dates} · {e.location}
                </p>
              </li>
            ))}
          </ul>

          <aside className="rounded-xl border-2 border-ink bg-hero p-5 text-hero-foreground shadow-hard">
            <p className="font-mono text-xs font-bold uppercase tracking-widest text-brand">
              Want a match?
            </p>
            <h3 className="mt-2 text-4xl">Play {p.name.split(" ")[0]}</h3>
            <img
              src="/images/pickleballapp-logo-dark.png"
              alt="Pickleball App"
              width={780}
              height={134}
              className="mt-3 h-10 w-auto"
            />
            <p className="mt-3 text-sm text-hero-muted">
              Message players, find games and register for tour events in the app.
            </p>
            <a
              href={REGISTRATION_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-ink bg-brand px-5 text-sm font-bold text-brand-foreground transition-opacity hover:opacity-90"
            >
              Open in pickleballapp.app
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </aside>
        </div>
        <p className="mt-6 text-xs text-muted-foreground">
          Tour profiles show first name and last initial, home city and tour results only. Member
          since {p.memberSince}.
        </p>
      </Section>
    </>
  );
}

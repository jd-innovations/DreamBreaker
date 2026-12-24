import { Check, MapPin } from "lucide-react";

import { RESULTS, type DivisionResult, type Finalist } from "@/lib/tour-data";
import { cn } from "@/lib/utils";

import { LevelBadge, Section } from "./section";

function FinalistRow({ player, won }: { player: Finalist; won: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="w-4 shrink-0 text-center font-mono text-xs tabular-nums text-muted-foreground">
          {player.seed}
        </span>
        <span className={cn("truncate", won ? "font-bold" : "text-muted-foreground")}>
          {player.name}
        </span>
        {won ? (
          <Check className="size-4 shrink-0 text-primary" aria-label="Winner" />
        ) : null}
      </div>
      <div className="flex shrink-0 gap-1">
        {player.games.map((score, i) => (
          <span
            key={i}
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded-sm font-mono text-sm font-bold tabular-nums",
              won ? "bg-brand text-brand-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {score}
          </span>
        ))}
      </div>
    </div>
  );
}

function DivisionFinal({ result }: { result: DivisionResult }) {
  return (
    <div className="px-4 py-3">
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {result.division} · Final
      </p>
      <div className="mt-1 divide-y divide-border">
        <FinalistRow player={result.winner} won />
        <FinalistRow player={result.runnerUp} won={false} />
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
        <span className="size-2.5 shrink-0 rounded-full bg-bronze" aria-hidden="true" />
        Bronze: <span className="font-semibold text-foreground">{result.bronze}</span>
      </p>
    </div>
  );
}

export function Results() {
  return (
    <Section sample id="results" eyebrow="Latest finals" title="Tournament results">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {RESULTS.map((tournament) => (
          <article
            key={tournament.id}
            className="overflow-hidden rounded-xl border-2 border-ink bg-card shadow-hard text-card-foreground"
          >
            <header className="border-b-2 border-ink bg-secondary px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="min-w-0 text-2xl leading-none tracking-wide">{tournament.name}</h3>
                <LevelBadge level={tournament.level} />
              </div>
              <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                {tournament.location} · {tournament.dates}
              </p>
            </header>
            <div className="divide-y divide-border">
              {tournament.results.map((result) => (
                <DivisionFinal key={result.division} result={result} />
              ))}
            </div>
          </article>
        ))}
      </div>
    </Section>
  );
}

import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { useState } from "react";

import { rankPlayers, type LeaderboardScope } from "@/lib/leaderboard";
import {
  PLAYERS,
  REGION_NAMES,
  SECTION_NAMES,
  type Division,
  type Region,
  type Section as TourSection,
} from "@/lib/tour-data";
import { cn } from "@/lib/utils";

import { Section } from "./section";
import { Segmented } from "./segmented";

type Level = LeaderboardScope["level"];

const LEVELS = [
  { value: "national", label: "National" },
  { value: "sectional", label: "Sectional" },
  { value: "regional", label: "Regional" },
] as const;

const DIVISIONS = [
  { value: "men", label: "Men" },
  { value: "women", label: "Women" },
] as const;

const MEDALS = ["bg-gold", "bg-silver", "bg-bronze"];

function Movement({ move }: { move: number }) {
  if (move > 0)
    return (
      <span className="flex items-center gap-0.5 text-xs font-bold text-up">
        <ArrowUp className="size-3" aria-hidden="true" />
        <span className="sr-only">Up</span>
        {move}
      </span>
    );
  if (move < 0)
    return (
      <span className="flex items-center gap-0.5 text-xs font-bold text-destructive">
        <ArrowDown className="size-3" aria-hidden="true" />
        <span className="sr-only">Down</span>
        {Math.abs(move)}
      </span>
    );
  return (
    <span className="text-muted-foreground">
      <Minus className="size-3" aria-hidden="true" />
      <span className="sr-only">No change</span>
    </span>
  );
}

export function Leaderboard() {
  const [level, setLevel] = useState<Level>("national");
  const [division, setDivision] = useState<Division>("men");
  const [section, setSection] = useState<TourSection>("West");
  const [region, setRegion] = useState<Region>("SoCal");

  const scope: LeaderboardScope =
    level === "sectional"
      ? { level, section }
      : level === "regional"
        ? { level, region }
        : { level: "national" };
  const rows = rankPlayers(PLAYERS, division, scope).slice(0, 10);

  return (
    <Section
      sample
      id="rankings"
      eyebrow="Season points race"
      title="Leaderboards"
      aside={
        <Segmented
          label="Division"
          options={DIVISIONS}
          value={division}
          onChange={setDivision}
          className="w-full sm:w-52"
        />
      }
    >
      <div className="space-y-3">
        <Segmented label="Leaderboard level" options={LEVELS} value={level} onChange={setLevel} />
        {level === "sectional" ? (
          <Segmented
            scroll
            label="Section"
            options={SECTION_NAMES.map((s) => ({ value: s, label: s }))}
            value={section}
            onChange={setSection}
            className="border-0 bg-transparent p-0"
          />
        ) : null}
        {level === "regional" ? (
          <Segmented
            scroll
            label="Region"
            options={REGION_NAMES.map((r) => ({ value: r, label: r }))}
            value={region}
            onChange={setRegion}
            className="border-0 bg-transparent p-0"
          />
        ) : null}
      </div>

      <ol className="mt-4 overflow-hidden rounded-xl border-2 border-ink bg-card shadow-hard text-card-foreground">
        {rows.map((player) => (
          <li
            key={player.id}
            className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-3 py-3 last:border-b-0 sm:px-4"
          >
            <div className="flex flex-col items-center gap-0.5">
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-full font-display text-xl tabular-nums",
                  MEDALS[player.rank - 1] ?? "bg-muted",
                  player.rank <= 3 ? "text-brand-foreground" : "text-foreground",
                )}
              >
                {player.rank}
              </span>
              <Movement move={player.move} />
            </div>
            <div className="min-w-0">
              <p className="truncate font-bold">{player.name}</p>
              <p className="truncate text-sm text-muted-foreground">
                {player.city} · {player.region}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-mono text-xl font-bold tabular-nums leading-none">
                {player.points.toLocaleString("en-US")}
              </p>
              <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                {player.wins}–{player.losses} W–L
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

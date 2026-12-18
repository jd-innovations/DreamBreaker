import type { Division, Player, Region, Section } from "./tour-data";

export type LeaderboardScope =
  | { level: "national" }
  | { level: "sectional"; section: Section }
  | { level: "regional"; region: Region };

export type RankedPlayer = Player & { rank: number };

/** Players in one division and scope, highest points first, ranked from 1 within that scope. */
export function rankPlayers(
  players: Player[],
  division: Division,
  scope: LeaderboardScope,
): RankedPlayer[] {
  return players
    .filter((p) => p.division === division)
    .filter((p) => {
      if (scope.level === "sectional") return p.section === scope.section;
      if (scope.level === "regional") return p.region === scope.region;
      return true;
    })
    .sort((a, b) => b.points - a.points)
    .map((p, i) => ({ ...p, rank: i + 1 }));
}

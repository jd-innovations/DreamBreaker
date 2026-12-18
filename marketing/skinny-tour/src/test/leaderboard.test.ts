import { describe, expect, it } from "vitest";

import { rankPlayers } from "@/lib/leaderboard";
import { parseFontSize, parseTheme, resolvesDark } from "@/lib/preferences";
import type { Player } from "@/lib/tour-data";

const player = (name: string, points: number, over: Partial<Player> = {}): Player => ({
  id: name,
  name,
  city: "",
  division: "men",
  section: "West",
  region: "SoCal",
  points,
  wins: 0,
  losses: 0,
  move: 0,
  ...over,
});

const players = [
  player("A", 100),
  player("B", 300, { section: "South", region: "Texas" }),
  player("C", 200, { region: "Pacific Northwest" }),
  player("D", 999, { division: "women" }),
];

describe("leaderboards", () => {
  it("national ranks everyone in the division by points", () => {
    expect(rankPlayers(players, "men", { level: "national" }).map((p) => p.name)).toEqual([
      "B",
      "C",
      "A",
    ]);
  });

  it("sectional keeps only that section and ranks from 1", () => {
    const rows = rankPlayers(players, "men", { level: "sectional", section: "West" });
    expect(rows.map((p) => [p.rank, p.name])).toEqual([
      [1, "C"],
      [2, "A"],
    ]);
  });

  it("regional keeps only that region", () => {
    const rows = rankPlayers(players, "men", { level: "regional", region: "SoCal" });
    expect(rows.map((p) => p.name)).toEqual(["A"]);
  });
});

describe("display preferences", () => {
  it("system follows the device, light and dark override it", () => {
    expect(resolvesDark("system", true)).toBe(true);
    expect(resolvesDark("system", false)).toBe(false);
    expect(resolvesDark("light", true)).toBe(false);
    expect(resolvesDark("dark", false)).toBe(true);
  });

  it("falls back to system theme and regular text size", () => {
    expect(parseTheme(null)).toBe("system");
    expect(parseTheme("dark")).toBe("dark");
    expect(parseFontSize("huge")).toBe("md");
    expect(parseFontSize("xl")).toBe("xl");
  });
});

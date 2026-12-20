import { describe, expect, it } from "vitest";

import { addSignup, mergeCounts, publicName, rankStates, toPublicSignup } from "@/lib/recruitment";
import type { StateSignups } from "@/lib/tour-data";

describe("public sign-up details", () => {
  it("shows people as first name and last initial", () => {
    expect(publicName("  Jordan   Reyes ", ["player", "director"])).toBe("Jordan R.");
    expect(publicName("Jordan", ["player"])).toBe("Jordan");
  });

  it("shows a host facility by its venue name", () => {
    expect(publicName("Sunset Paddle Club", ["facility"])).toBe("Sunset Paddle Club");
  });

  it("never carries email or notes into the public sign-up", () => {
    const signup = toPublicSignup("s1", {
      name: "Jordan Reyes",
      email: "jordan@example.com",
      city: "Denver",
      state: "CO",
      roles: ["director", "player"],
      notes: "Call me on 555-0100",
    });

    expect(signup).toEqual({
      id: "s1",
      displayName: "Jordan R.",
      city: "Denver",
      state: "CO",
      roles: ["player", "director"],
    });
    expect(JSON.stringify(signup)).not.toMatch(/example\.com|555|Reyes/);
  });
});

describe("sign-up scoreboard", () => {
  const rows: StateSignups[] = [
    { state: "CA", player: 10, director: 1, facility: 0 },
    { state: "TX", player: 4, director: 5, facility: 1 },
    { state: "FL", player: 2, director: 0, facility: 3 },
  ];

  it("ranks states by all sign-ups or by one role", () => {
    expect(rankStates(rows, "all").map((r) => [r.rank, r.state, r.total])).toEqual([
      [1, "CA", 11],
      [2, "TX", 10],
      [3, "FL", 5],
    ]);
    expect(rankStates(rows, "director").map((r) => r.state)).toEqual(["TX", "CA", "FL"]);
  });

  it("breaks ties by state name", () => {
    const tied: StateSignups[] = [
      { state: "TX", player: 1, director: 0, facility: 0 },
      { state: "AZ", player: 1, director: 0, facility: 0 },
    ];
    expect(rankStates(tied, "all").map((r) => r.state)).toEqual(["AZ", "TX"]);
  });

  it("adds real counts on top of the sample counts", () => {
    const merged = mergeCounts(rows, [
      { state: "FL", player: 1, director: 0, facility: 0 },
      { state: "GA", player: 0, director: 1, facility: 0 },
    ]);
    expect(merged.find((r) => r.state === "FL")?.player).toBe(3);
    expect(merged.find((r) => r.state === "GA")).toEqual({
      state: "GA",
      player: 0,
      director: 1,
      facility: 0,
    });
  });

  it("counts a director who also plays once in each role", () => {
    const next = addSignup(rows, "TX", ["player", "director"]);
    expect(next.find((r) => r.state === "TX")).toEqual({
      state: "TX",
      player: 5,
      director: 6,
      facility: 1,
    });
  });
});

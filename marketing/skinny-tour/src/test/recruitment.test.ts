import { describe, expect, it } from "vitest";

import { addSignup, publicName, rankRegions, toPublicSignup } from "@/lib/recruitment";
import type { RegionSignups } from "@/lib/tour-data";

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
      city: "Denver, CO",
      region: "Plains",
      roles: ["director", "player"],
      notes: "Call me on 555-0100",
    });

    expect(signup).toEqual({
      id: "s1",
      displayName: "Jordan R.",
      city: "Denver, CO",
      region: "Plains",
      roles: ["player", "director"],
    });
    expect(JSON.stringify(signup)).not.toMatch(/example\.com|555|Reyes/);
  });
});

describe("sign-up scoreboard", () => {
  const rows: RegionSignups[] = [
    { region: "SoCal", player: 10, director: 1, facility: 0 },
    { region: "Texas", player: 4, director: 5, facility: 1 },
    { region: "Florida", player: 2, director: 0, facility: 3 },
  ];

  it("ranks regions by all sign-ups or by one role", () => {
    expect(rankRegions(rows, "all").map((r) => [r.rank, r.region, r.total])).toEqual([
      [1, "SoCal", 11],
      [2, "Texas", 10],
      [3, "Florida", 5],
    ]);
    expect(rankRegions(rows, "director").map((r) => r.region)).toEqual([
      "Texas",
      "SoCal",
      "Florida",
    ]);
  });

  it("counts a director who also plays once in each role", () => {
    const next = addSignup(rows, "Texas", ["player", "director"]);
    expect(next.find((r) => r.region === "Texas")).toEqual({
      region: "Texas",
      player: 5,
      director: 6,
      facility: 1,
    });
  });
});

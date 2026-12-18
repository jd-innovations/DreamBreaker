import type { PublicSignup, RecruitmentRole, Region, RegionSignups } from "./tour-data";

export const ROLES: RecruitmentRole[] = ["player", "director", "facility"];
export type SignupSort = "all" | RecruitmentRole;
export type RankedRegion = RegionSignups & { rank: number; total: number };

/** Everything a person types into the sign-up form, private fields included. */
export type SignupSubmission = {
  name: string;
  email: string;
  city: string;
  region: Region;
  roles: RecruitmentRole[];
  notes: string;
};

/**
 * Name shown on the public page. People appear as first name plus last initial;
 * a sign-up that is only a host facility shows its venue name.
 */
export function publicName(name: string, roles: RecruitmentRole[]): string {
  const clean = name.trim().replace(/\s+/g, " ");
  const isPerson = roles.includes("player") || roles.includes("director");
  if (!isPerson) return clean;
  const parts = clean.split(" ");
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

/** Reduces a submission to its public fields. Email and notes are dropped here, on purpose. */
export function toPublicSignup(id: string, submission: SignupSubmission): PublicSignup {
  return {
    id,
    displayName: publicName(submission.name, submission.roles),
    city: submission.city.trim(),
    region: submission.region,
    roles: ROLES.filter((role) => submission.roles.includes(role)),
  };
}

/** Adds one sign-up to its region's counts, once per selected role. */
export function addSignup(
  rows: RegionSignups[],
  region: Region,
  roles: RecruitmentRole[],
): RegionSignups[] {
  const bump = (row: RegionSignups): RegionSignups => ({
    ...row,
    player: row.player + (roles.includes("player") ? 1 : 0),
    director: row.director + (roles.includes("director") ? 1 : 0),
    facility: row.facility + (roles.includes("facility") ? 1 : 0),
  });
  if (rows.some((row) => row.region === region)) {
    return rows.map((row) => (row.region === region ? bump(row) : row));
  }
  return [...rows, bump({ region, player: 0, director: 0, facility: 0 })];
}

export function roleTotals(rows: RegionSignups[]): Record<RecruitmentRole, number> {
  return {
    player: rows.reduce((sum, row) => sum + row.player, 0),
    director: rows.reduce((sum, row) => sum + row.director, 0),
    facility: rows.reduce((sum, row) => sum + row.facility, 0),
  };
}

/** Regions ordered by sign-ups, most first, ranked from 1. Sort by one role or by all of them. */
export function rankRegions(rows: RegionSignups[], sort: SignupSort): RankedRegion[] {
  return rows
    .map((row) => ({ ...row, total: row.player + row.director + row.facility }))
    .sort((a, b) => {
      const diff = sort === "all" ? b.total - a.total : b[sort] - a[sort];
      return diff || b.total - a.total || a.region.localeCompare(b.region);
    })
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

import { describe, expect, it } from 'vitest';
import { parseISODateLocal, toISODateLocal } from '../onboarding/dobDate';

// Run under TZ=America/New_York and TZ=Asia/Tokyo (see the report); the
// assertions only use local getters, so they must hold in every zone.

describe('parseISODateLocal', () => {
  it('keeps the calendar day the player picked', () => {
    const d = parseISODateLocal('1989-03-04')!;
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([1989, 2, 4]);
    expect(d.getHours()).toBe(0);
  });

  it('rejects malformed values', () => {
    expect(parseISODateLocal(null)).toBeNull();
    expect(parseISODateLocal('')).toBeNull();
    expect(parseISODateLocal('1989-3-4')).toBeNull();
    expect(parseISODateLocal('1989-03-04T00:00:00Z')).toBeNull();
  });
});

describe('toISODateLocal', () => {
  it('uses the local day, even late in the evening', () => {
    // The spinner keeps the time of its starting value; 23:30 local is the case
    // toISOString() turned into the next day west of UTC.
    expect(toISODateLocal(new Date(1989, 2, 4, 23, 30))).toBe('1989-03-04');
    expect(toISODateLocal(new Date(1989, 2, 4, 0, 15))).toBe('1989-03-04');
  });

  it('round-trips', () => {
    for (const iso of ['1989-03-04', '2000-02-29', '1975-12-31', '2001-01-01']) {
      expect(toISODateLocal(parseISODateLocal(iso)!)).toBe(iso);
    }
  });
});

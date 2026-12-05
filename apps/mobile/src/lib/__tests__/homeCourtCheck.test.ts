import { describe, expect, it, vi } from 'vitest';

// The module imports the Supabase client, which pulls in react-native; these
// tests only cover the pure helpers.
vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const { needsCheck, localConfirmationsLabel, RECHECK_DAYS } = await import('../supabase/homeCourtCheck');

const DAY = 24 * 60 * 60 * 1000;

describe('needsCheck', () => {
  const now = Date.parse('2026-12-05T12:00:00Z');

  it('asks when the player has never confirmed', () => {
    expect(needsCheck(null, now)).toBe(true);
  });

  it('does not ask within the recheck window', () => {
    expect(needsCheck(new Date(now - (RECHECK_DAYS - 1) * DAY).toISOString(), now)).toBe(false);
  });

  it('asks again once the window has passed', () => {
    expect(needsCheck(new Date(now - (RECHECK_DAYS + 1) * DAY).toISOString(), now)).toBe(true);
  });
});

describe('localConfirmationsLabel', () => {
  it('shows nothing below two confirmations', () => {
    expect(localConfirmationsLabel({ count: 0, lastMonth: null })).toBeNull();
    expect(localConfirmationsLabel({ count: 1, lastMonth: '2026-12-01' })).toBeNull();
  });

  it('names the count and the month', () => {
    expect(localConfirmationsLabel({ count: 3, lastMonth: '2026-12-01' })).toBe('Confirmed by 3 local players · Dec 2026');
  });

  it('drops the month when it is missing', () => {
    expect(localConfirmationsLabel({ count: 2, lastMonth: null })).toBe('Confirmed by 2 local players');
  });
});

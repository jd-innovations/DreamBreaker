import { useSyncExternalStore } from 'react';

// Tells the launch overlay when the first screen has something to show.
// "Settled" includes failed: an error state is still a finished screen.

type HomeLoad = 'tournaments' | 'community';

const pending = new Set<HomeLoad>(['tournaments', 'community']);
let settled = false;
const listeners = new Set<() => void>();

/** The first screen is final, whatever it shows. No-op after the first call. */
export function markFirstScreenSettled(): void {
  if (settled) return;
  settled = true;
  for (const l of listeners) l();
}

/** One of Home's initial loads finished or failed. */
export function markHomeLoadSettled(load: HomeLoad): void {
  pending.delete(load);
  if (pending.size === 0) markFirstScreenSettled();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const getSnapshot = () => settled;

export function useFirstScreenSettled(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

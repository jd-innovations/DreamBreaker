import { useEffect, useState } from 'react';
import { useSegments } from 'expo-router';
import { useFirstScreenSettled } from '@/lib/launch/firstScreen';

/** Longest wait for the first screen's data once sign-in state is known. */
const DATA_WAIT_MS = 1500;
/**
 * Longest wait for sign-in state. With an expired session and no network,
 * supabase-js retries the refresh for up to ~30s before it answers.
 */
const SESSION_WAIT_MS = 3000;

type Options = { sessionLoading: boolean; isAuthenticated: boolean };

/**
 * True when the splash can open onto the app. Fonts and the stored theme are
 * not checked here: the root layout renders nothing until both are loaded.
 */
export function useLaunchReady({ sessionLoading, isAuthenticated }: Options): boolean {
  const segments: string[] = useSegments();
  const firstScreenSettled = useFirstScreenSettled();
  const [sessionTimedOut, setSessionTimedOut] = useState(false);
  const [dataTimedOut, setDataTimedOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSessionTimedOut(true), SESSION_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  const waitingForData = !sessionLoading && isAuthenticated;
  useEffect(() => {
    if (!waitingForData) return;
    const timer = setTimeout(() => setDataTimedOut(true), DATA_WAIT_MS);
    return () => clearTimeout(timer);
  }, [waitingForData]);

  if (sessionLoading) return sessionTimedOut;
  if (!isAuthenticated) return true;

  // Only the entry gate (no segments) and Home report their data. Onboarding,
  // or a screen opened from a link or push, is not worth holding the splash for.
  const reportsData = segments.length === 0 || (segments.length === 1 && segments[0] === '(tabs)');
  return !reportsData || firstScreenSettled || dataTimedOut;
}

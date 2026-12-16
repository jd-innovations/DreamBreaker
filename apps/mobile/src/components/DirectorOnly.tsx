import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { router } from 'expo-router';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { text } from '@shared/tokens';
import { useTournamentDirector } from '@/hooks/useTournamentDirector';

type Props = {
  tournamentId: string | null | undefined;
  children: React.ReactNode;
};

/**
 * Route guard for director-only tournament screens.
 *
 * Wraps a screen's real component so that `children` is never mounted for a
 * user who may not manage this tournament — the guard resolves permission
 * first, so the screen's own effects, fetches and stores never run for an
 * unauthorized viewer. That is the reason this is a wrapper rather than an
 * early `return` inside each screen: an early return still lets every hook
 * above it fire.
 *
 * The guard checks `canManage`, not just ownership, because the RLS policies
 * behind these screens require director_id = auth.uid() AND
 * is_approved_director(). Admitting on ownership alone would mount the command
 * center for a director whose approval lapsed and then fail every write at the
 * database. The two denials are handled differently on purpose:
 *
 *   not_director — someone else's tournament. Redirected to the public page,
 *     because the only way to land here is a stale link or a typed URL, and
 *     there is nothing for them to act on. `replace` keeps the blocked route
 *     out of the back stack.
 *
 *   not_approved — their own tournament, but their director approval is not
 *     active. Not redirected: bouncing them off their own tournament with no
 *     explanation is the confusing case this guard exists to prevent. They get
 *     told why instead.
 *
 * This is UI-level only. RLS remains the real enforcement.
 */
export function DirectorOnly({ tournamentId, children }: Props) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const { canManage, denyReason, loading, profileLoading, directorLoading, error, refresh } =
    useTournamentDirector(tournamentId);

  // A guard that never resolves is indistinguishable from a slow one. After
  // eight seconds, say which half is stuck and offer a way out.
  //
  // A temporary mount-count/elapsed-time probe lived here while tracking down
  // 2026-09-04's stall and the 2026-09-05 refocus flicker — both fixed and
  // confirmed on device (see useTournamentDirector.ts). Removed now that
  // there is nothing left to diagnose; this is production UX again, not a
  // debug readout.
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!loading) { setStuck(false); return; }
    const t = setTimeout(() => setStuck(true), 8_000);
    return () => clearTimeout(t);
  }, [loading]);

  useEffect(() => {
    if (loading || denyReason !== 'not_director') return;
    router.replace(
      (tournamentId ? `/tournament/${tournamentId}` : '/(tabs)') as never,
    );
  }, [loading, denyReason, tournamentId]);

  if (loading) {
    return (
      <View style={s.root}>
        {stuck ? (
          <>
            <Text style={s.text}>Permission check did not finish.</Text>
            <Text style={s.text}>
              profile: {profileLoading ? 'still loading' : 'ready'}
            </Text>
            <Text style={s.text}>
              tournament: {directorLoading ? 'still loading' : 'ready'}
            </Text>
            <TouchableOpacity onPress={() => { void refresh(true); }} style={{ marginTop: 16 }}>
              <Text style={[s.text, { color: th.accent }]}>Retry</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={th.accent} />
            <Text style={s.text}>Checking permissions…</Text>
          </>
        )}
      </View>
    );
  }

  // A check that FAILED is not a denial. Showing "only the director can manage
  // it" for a timed-out request would accuse the actual director of not owning
  // their own tournament.
  if (error) {
    return (
      <View style={s.root}>
        <Text style={s.text}>Could not verify your permissions.</Text>
        <Text style={s.text}>{error}</Text>
        <TouchableOpacity onPress={() => { void refresh(true); }} style={{ marginTop: 16 }}>
          <Text style={[s.text, { color: th.accent }]}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!canManage) {
    return (
      <View style={s.root}>
        <Text style={s.text}>
          {denyReason === 'not_approved'
            ? 'Your director approval is not active, so this tournament cannot be managed right now. Contact support if you think this is a mistake.'
            : "Only this tournament's director can manage it."}
        </Text>
      </View>
    );
  }

  return <>{children}</>;
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.surface,
    padding: 24,
  },
  text: {
    color: th.textSecondary,
    fontSize: text.rowTitle.size,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 20,
  },
});

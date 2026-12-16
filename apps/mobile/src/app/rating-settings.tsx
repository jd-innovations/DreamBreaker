import React, { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { useProfile } from '@/hooks/useProfile';
import { supabase } from '@/lib/supabase';
import {
  confidenceBandLabel, fetchPlayerParProfile, formatPar, parStageLabel,
  type PlayerParProfile,
} from '@/lib/supabase/par';
import {
  View, Text, StyleSheet, TouchableOpacity,
  ScrollView, Switch,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { PickleballIcon } from '@/components/PickleballIcon';
import { goBack } from '@/lib/navigation';
import { StatusBar } from 'expo-status-bar';

import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';

// Theme-backed alias — brand values resolve from @/theme.

// ─── Helpers ──────────────────────────────────────────────────────────────────

function SectionHeader({ label }: { label: string }) {
  const s = useThemedStyles(sStyles);
  return <Text style={s.sectionHeader}>{label}</Text>;
}

function Group({ children }: { children: React.ReactNode }) {
  const s = useThemedStyles(sStyles);
  return <View style={s.group}>{children}</View>;
}

function Div() {
  const s = useThemedStyles(sStyles);
  return <View style={s.div} />;
}

// ─── DUPR logo box ────────────────────────────────────────────────────────────

function DUPRBox({ size = 46 }: { size?: number }) {
  const s = useThemedStyles(sStyles);
  return (
    <View style={[s.duprBox, { width: size, height: size, borderRadius: size * 0.22 }]}>
      <Text style={[s.duprText, { fontSize: size * 0.26 }]}>DUPR</Text>
    </View>
  );
}

// ─── Gold icon circle ─────────────────────────────────────────────────────────

function IconCircle({ name }: { name: string }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={s.iconCircle}>
      <Ionicons name={name as never} size={18} color={th.accent} />
    </View>
  );
}

function PARBox() {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={s.parBox}>
      <PickleballIcon size={24} color={th.accent} />
    </View>
  );
}

// ─── Rating row (tappable, right-aligned value + chevron) ────────────────────

function RatingRow({
  left, label, sub, value, last, connected, comingSoon,
}: {
  left: React.ReactNode; label: string; sub?: string;
  value?: string; last?: boolean; connected?: boolean;
  /** Renders a pill instead of a value, and no chevron — nothing to open. */
  comingSoon?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  // A plain View when there is nowhere to go: a TouchableOpacity that dims on
  // press and then does nothing reads as a broken link.
  const Row = comingSoon ? View : TouchableOpacity;
  return (
    <>
      <Row style={s.row} activeOpacity={comingSoon ? undefined : 0.7}>
        {left}
        <View style={s.rowCenter}>
          <Text style={s.rowLabel}>{label}</Text>
          {sub && (
            <View style={s.connectedRow}>
              {connected ? (
                <>
                  <Ionicons name="checkmark-circle" size={13} color={th.success} />
                  <Text style={s.connectedText}>{sub}</Text>
                </>
              ) : (
                <Text style={s.rowSub}>{sub}</Text>
              )}
            </View>
          )}
        </View>
        {comingSoon ? (
          <View style={s.comingSoonPill}>
            <Text style={s.comingSoonText}>COMING SOON</Text>
          </View>
        ) : (
          <>
            <Text style={s.ratingValue}>{value}</Text>
            <Ionicons name="chevron-forward" size={16} color={th.textSecondary} />
          </>
        )}
      </Row>
      {!last && <Div />}
    </>
  );
}

// ─── Toggle row with icon circle ──────────────────────────────────────────────

function ToggleRow({
  icon, label, sub, value, onChange, last,
}: {
  icon: string; label: string; sub: string;
  value: boolean; onChange: (v: boolean) => void; last?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <View style={s.row}>
        <IconCircle name={icon} />
        <View style={s.rowCenter}>
          <Text style={s.rowLabel}>{label}</Text>
          <Text style={s.rowSub}>{sub}</Text>
        </View>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ false: '#D1D1D6', true: th.success }}
          thumbColor="#FFFFFF"
          ios_backgroundColor="#D1D1D6"
        />
      </View>
      {!last && <Div />}
    </>
  );
}

// ─── Tappable nav row ─────────────────────────────────────────────────────────

function NavRow({ icon, label, sub, last }: { icon: string; label: string; sub: string; last?: boolean }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <TouchableOpacity style={s.row} activeOpacity={0.7}>
        <IconCircle name={icon} />
        <View style={s.rowCenter}>
          <Text style={s.rowLabel}>{label}</Text>
          <Text style={s.rowSub}>{sub}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={th.textSecondary} />
      </TouchableOpacity>
      {!last && <Div />}
    </>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function RatingSettingsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  // self_rating is real: collected at onboarding/self-rating.tsx, editable in
  // edit-profile, stored as TEXT on profiles. It was hardcoded "4.0" here while
  // the account header two screens away read the actual value.
  const { profile } = useProfile();

  // PAR is real — player_par_profiles, confidence bands, rated-game counts —
  // but this row showed the literal string "Building", which happened to be
  // true only while every PAR was early. It would have kept saying Building
  // after a player reached Estimated, Provisional or Established.
  const [par, setPar] = useState<PlayerParProfile | null>(null);
  useEffect(() => {
    const id = profile?.id;
    if (!id) return;
    let cancelled = false;
    // initializeIfMissing is deliberately off: opening a settings screen should
    // not create a rating profile as a side effect.
    fetchPlayerParProfile(id)
      .then((row) => { if (!cancelled) setPar(row); })
      .catch(() => { if (!cancelled) setPar(null); });
    return () => { cancelled = true; };
  }, [profile?.id]);

  const parRated = (par?.eligible_games_count ?? 0) > 0;

  // The skill range this row shows is NOT this screen's setting. It belongs to
  // partner_preferences.skill_ranges, which match/preferences.tsx reads and
  // writes for real. This row used to render the literal "3.5 – 4.5", a second
  // and prettier copy of a control that already had a home. It now reports the
  // stored value and opens the screen that owns it.
  const [skillRanges, setSkillRanges] = useState<string[] | null>(null);

  // On FOCUS, not on mount. This row's value is owned by another screen, and
  // going back from it does not remount this one — so a mount-only effect left
  // the old value on screen until the app was restarted, which is exactly what
  // happened the first time it was used.
  const loadSkillRanges = useCallback(async () => {
    const id = profile?.id;
    if (!id) return;
    // An async function rather than .then().catch(): the query builder resolves
    // as a PromiseLike, which carries no .catch, and a settings row is not
    // worth an unhandled rejection if the network drops.
    try {
      const { data } = await supabase
        .from('partner_preferences')
        .select('skill_ranges')
        .eq('user_id', id)
        .maybeSingle();
      setSkillRanges(data?.skill_ranges ?? null);
    } catch {
      setSkillRanges(null);
    }
  }, [profile?.id]);

  useFocusEffect(useCallback(() => { void loadSkillRanges(); }, [loadSkillRanges]));

  // Ranges are stored as discrete bands ('3.5-4.0'), so several selected bands
  // read as a span from the lowest to the highest rather than a list.
  const skillRangeLabel = (() => {
    if (!skillRanges || skillRanges.length === 0) return 'Not set';
    if (skillRanges.length === 1) return skillRanges[0];
    const sorted = [...skillRanges].sort();
    return `${sorted[0].split(/[–-]/)[0]} – ${sorted[sorted.length - 1].split(/[–-]/).pop()}`;
  })();

  // Skill preferences
  const [higherRated,  setHigherRated]  = useState(true);
  const [similarSkill, setSimilarSkill] = useState(true);
  const [lowerRated,   setLowerRated]   = useState(false);

  // Profile visibility
  const [showDUPR,          setShowDUPR]          = useState(true);
  const [showSelfRating,    setShowSelfRating]    = useState(false);
  const [officialRatingFirst,setOfficialFirst]    = useState(true);

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      {/* ── Header ── */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.info} />
          <Text style={s.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>Player Rating</Text>
        <View style={{ width: 80 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 40 }]}
      >
        {/* Intro */}
        <Text style={s.intro}>
          Manage your ratings, preferences, and how your skill level is used across Pickleball App.
        </Text>

        {/* ── Rating Overview ── */}
        <SectionHeader label="RATING OVERVIEW" />
        <Group>
          <RatingRow
            left={<PARBox />}
            label="PAR Rating"
            sub={
              parRated
                ? `${parStageLabel(par)} · ${confidenceBandLabel(par?.confidence_band)}`
                : 'Building from your Pickleball App activity'
            }
            // The number once games have been rated; the stage word until then,
            // because a PAR with nothing behind it is not a score to show.
            value={parRated ? formatPar(par?.current_par) : 'Building'}
          />
          {/* Matches the RATING SOURCE card below: there is no DUPR
              integration, so no value and nothing to tap. */}
          <RatingRow
            left={<View style={s.sourceLogoMuted}><DUPRBox /></View>}
            label="Official DUPR Rating"
            sub="Not connected yet"
            comingSoon
          />
          <RatingRow
            left={
              <View style={s.selfIconBox}>
                <Ionicons name="person" size={20} color="#FFFFFF" />
              </View>
            }
            label="Self Rating"
            sub="Your playing level"
            value={profile?.self_rating ?? 'Not set'}
            last
          />
        </Group>

        {/* ── Skill Preferences ── */}
        <SectionHeader label="SKILL PREFERENCES" />
        <Group>
          {/* Preferred Skill Range — tappable row */}
          <TouchableOpacity
            style={s.row}
            activeOpacity={0.7}
            onPress={() => router.push('/match/preferences' as never)}
          >
            <IconCircle name="options-outline" />
            <View style={s.rowCenter}>
              <Text style={s.rowLabel}>Preferred Skill Range</Text>
              <Text style={s.rowSub}>Set in Partner Preferences</Text>
            </View>
            <Text style={s.rangeValue}>{skillRangeLabel}</Text>
            <Ionicons name="chevron-forward" size={16} color={th.textSecondary} />
          </TouchableOpacity>
          <Div />
          <ToggleRow
            icon="arrow-up-circle-outline"
            label="Allow Higher Rated Matches"
            sub="Play with players rated higher than you"
            value={higherRated}
            onChange={setHigherRated}
          />
          <ToggleRow
            icon="remove-circle-outline"
            label="Allow Similar Skill Matches"
            sub="Play with players close to your rating"
            value={similarSkill}
            onChange={setSimilarSkill}
          />
          <ToggleRow
            icon="arrow-down-circle-outline"
            label="Allow Lower Rated Matches"
            sub="Play with players rated lower than you"
            value={lowerRated}
            onChange={setLowerRated}
            last
          />
        </Group>

        {/* ── Profile Visibility ── */}
        <SectionHeader label="PROFILE VISIBILITY" />
        <Group>
          <ToggleRow
            icon="eye-outline"
            label="Show DUPR Rating"
            sub="Display your official rating on your profile"
            value={showDUPR}
            onChange={setShowDUPR}
          />
          <ToggleRow
            icon="person-outline"
            label="Show Self Rating"
            sub="Display your self rating on your profile"
            value={showSelfRating}
            onChange={setShowSelfRating}
          />
          <ToggleRow
            icon="shield-checkmark-outline"
            label="Use Official Rating First"
            sub="Show DUPR first when both are available"
            value={officialRatingFirst}
            onChange={setOfficialFirst}
            last
          />
        </Group>

        {/* ── Rating Source ── */}
        <SectionHeader label="RATING SOURCE" />
        <Group>
          {/* There is no DUPR integration. `profiles.dupr` and `dupr_history`
              exist and are empty (0 verified, 0 history rows), so "Connected",
              the 4.12 and the June 2026 date were all literals. "Manage DUPR"
              was a TouchableOpacity with no onPress. Says "coming soon" and
              does nothing, visibly, until the integration is real. */}
          <View style={s.sourceCard}>
            <View style={s.sourceLogoMuted}>
              <DUPRBox size={52} />
            </View>
            <View style={s.sourceInfo}>
              <Text style={s.sourceTitle}>Official DUPR</Text>
              <Text style={s.sourceDate}>
                Connect your DUPR rating and keep it in step with your profile.
              </Text>
            </View>
            <View style={s.comingSoonPill}>
              <Text style={s.comingSoonText}>COMING SOON</Text>
            </View>
          </View>
        </Group>

        {/* ── About ── */}
        <SectionHeader label="ABOUT" />
        <Group>
          <NavRow
            icon="information-circle-outline"
            label="How Ratings Work"
            sub="Learn about DUPR and skill levels"
          />
          <NavRow
            icon="help-circle-outline"
            label="Rating FAQ"
            sub="Common questions about ratings"
            last
          />
        </Group>

        {/* Was "Changes are saved automatically", under toggles that are
            useState only — this screen imports no data layer and persists
            nothing. A claim about someone's data has to be true, and that one
            was not. */}
        <View style={s.footer}>
          <Ionicons name="information-circle-outline" size={13} color={th.textSecondary} />
          <Text style={s.footerText}>Rating preferences are coming soon</Text>
        </View>
      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border,
    paddingHorizontal: 8, paddingVertical: 12,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minWidth: 80 },
  backText: { color: th.info, fontSize: 17, fontWeight: '400' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  scroll: { padding: 20 },

  // Intro
  intro: {
    color: th.textSecondary, fontSize: text.body.size, fontWeight: '500',
    textAlign: 'center', lineHeight: 20, marginBottom: 4,
  },

  // Section header
  sectionHeader: {
    color: th.textSecondary, fontSize: text.sectionLabel.size, fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing, textTransform: 'uppercase',
    marginBottom: 8, marginTop: 24, paddingHorizontal: 4,
  },

  // Group
  group: {
    backgroundColor: th.surface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.border, overflow: 'hidden',
  },

  // Divider
  div: { height: StyleSheet.hairlineWidth, backgroundColor: th.border, marginLeft: 68 },

  // Row
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 13, gap: 12,
  },
  rowCenter: { flex: 1 },
  rowLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', marginBottom: 2 },
  rowSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Connected badge inline
  connectedRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  connectedText: { color: th.success, fontSize: text.caption.size, fontWeight: '500' },

  // Rating value
  ratingValue: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', marginRight: 4 },

  // Skill range value
  rangeValue: { color: th.accent, fontSize: text.body.size, fontWeight: '500', marginRight: 4 },

  // DUPR logo box
  duprBox: {
    backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  duprText: { color: th.onPrimary, fontWeight: '900', letterSpacing: 0.5 },

  // Self rating icon box
  selfIconBox: {
    width: 46, height: 46, borderRadius: shape.cta,
    backgroundColor: th.accent, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },

  parBox: {
    width: 46, height: 46, borderRadius: shape.cta,
    backgroundColor: th.accentBg, borderWidth: 1, borderColor: th.accentBorder,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },

  // Icon circle
  iconCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: th.accentBg, borderWidth: 1, borderColor: th.accentBorder,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },

  // Rating source card
  sourceCard: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14, gap: 14,
  },
  sourceInfo: { flex: 1 },
  sourceTitle: { color: th.textPrimary, fontSize: text.actionLarge.size, fontWeight: '800', marginBottom: 3 },
  sourceDate: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 3 },
  // Dimmed, so the logo reads as an upcoming partner rather than a live link.
  sourceLogoMuted: { opacity: 0.45 },
  comingSoonPill: {
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: shape.pill,
    backgroundColor: th.accentBg, borderWidth: 1, borderColor: th.accentBorder,
  },
  comingSoonText: {
    color: th.accent, fontSize: text.cardLabel.size, fontWeight: '800',
    letterSpacing: text.cardLabel.letterSpacing,
  },

  // Footer
  footer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, marginTop: 28,
  },
  footerText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  Alert,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { goBack } from '@/lib/navigation';
import { StatusBar } from 'expo-status-bar';
import { fixedColors, spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useProfile } from '@/hooks/useProfile';
import { getProfileCompletion } from '@/lib/profileCompletion';
import { signOut } from '@/lib/auth';
import { openPrivacy, openTerms } from '@/lib/legal';
import { isFeatureEnabled, IS_INTERNAL_BUILD } from '@/lib/featureFlags';
import { ProfileCompletionRing, ShimmerOverlay } from '@/components';
import { AppearancePicker } from '@/components/settings/AppearancePicker';

// Theme-backed alias — brand values resolve from @/theme.

// A flat list, laid out two per row below. It used to be hand-grouped rows,
// one of which held three cells — and a three-up row does not fit: the cell is
// flex: 1, but React Native defaults flexShrink to 0 (unlike CSS), so a cell
// cannot compress below its content and the row overflowed the screen instead,
// wrapping "Notifications" onto two lines and pushing chevrons off the edge.
const SETTINGS_CELLS = [
  { icon: 'person-outline',        label: 'Profile'       },
  { icon: 'speedometer-outline',   label: 'Rating'        },
  { icon: 'location-outline',      label: 'Location'      },
  { icon: 'person-add-outline',    label: 'Contact'       },
  { icon: 'refresh-outline',       label: 'My Plan',       feature: 'paidMembership' as const },
  { icon: 'cash-outline',          label: 'Payments'      },
  { icon: 'notifications-outline', label: 'Notifications' },
  { icon: 'lock-closed-outline',   label: 'Permissions'   },
  { icon: 'ban-outline',           label: 'Blocked'       },
];

function chunkPairs<T>(items: T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

const CELL_ROUTES: Record<string, string> = {
  Profile:       '/edit-profile',
  Location:      '/location-settings',
  Rating:        '/rating-settings',
  Contact:       '/communication-settings',
  Notifications: '/notifications-settings',
  'My Plan':     '/membership-settings',
  Permissions:   '/permissions-settings',
  Blocked:       '/blocked-accounts',
  Payments:      '/payments-settings',
  Payouts:       '/payout-settings',
};

const DEV_TOOLS = [
  {
    route: '/dev-diagnostics',
    icon: 'pulse-outline',
    label: 'Diagnostics',
    sub: 'Crash reporting checks and the scrubber probe.',
  },
  {
    route: '/dev-theme',
    icon: 'contrast-outline',
    label: 'Theme',
    sub: 'Switch light / dark / system and inspect the resolved role ramp.',
  },
  {
    route: '/design-lab',
    icon: 'color-palette-outline',
    label: 'Design Lab',
    sub: 'Component and token reference.',
  },
  {
    route: '/dev-qr-scan',
    icon: 'qr-code-outline',
    label: 'QR Scanner Test',
    sub: 'Decode and classify a code without mutating anything.',
  },
];

function SettingCell({ icon, label }: { icon: string; label: string }) {
  const cell = useThemedStyles(cellStyles);
  const { roles: th } = useTheme();
  const route = CELL_ROUTES[label];
  return (
    <TouchableOpacity
      style={cell.wrap}
      activeOpacity={0.75}
      onPress={() => { if (route) router.push(route as never); }}
    >
      <Ionicons name={icon as never} size={22} color={th.textPrimary} />
      <Text style={cell.label} numberOfLines={1}>{label}</Text>
      <Ionicons name="chevron-forward" size={16} color={th.textSecondary} style={{ marginLeft: 'auto' }} />
    </TouchableOpacity>
  );
}

const cellStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap: {
    flex: 1,
    // minWidth 0 is what actually lets a flex child shrink; without it the
    // cell is pinned to its content width and overflows the row.
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: th.surface,
    borderRadius: shape.panel,
    borderWidth: 1,
    borderColor: th.border,
    paddingHorizontal: 14,
    paddingVertical: 16,
  },
  // flexShrink so a long label gives way to the chevron rather than pushing it
  // out of the cell.
  label: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', flexShrink: 1 },
});

export default function AccountSettingsScreen() {
  const styles = useThemedStyles(stylesStyles);
  const dev = useThemedStyles(devStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { profile } = useProfile();

  // Payouts only exists for people who can be paid. Appended to the row that
  // already holds Payments so the two sit together — one is money you spend,
  // the other money you receive — and that row grows to three, matching the
  // Notifications row's width.
  const canReceivePayouts = !!profile?.is_coach || !!profile?.is_director;
  // Out-of-scope cells drop out before pairing, so the 2-up grid re-flows
  // rather than leaving a hole where one used to be.
  const inScopeCells = SETTINGS_CELLS.filter(
    (item) => !('feature' in item) || !item.feature || isFeatureEnabled(item.feature),
  );
  const cells = canReceivePayouts
    ? inScopeCells.flatMap(item =>
        item.label === 'Payments'
          ? [item, { icon: 'wallet-outline', label: 'Payouts' }]
          : [item])
    : inScopeCells;
  const settingsGrid = chunkPairs(cells);
  const completion = getProfileCompletion(profile);

  const initials = profile?.full_name
    ? profile.full_name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
    : '?';

  const ratingLabel = profile?.dupr != null
    ? `DUPR ${Number(profile.dupr).toFixed(2)}`
    : profile?.self_rating
      ? `Self Rated ${profile.self_rating}`
      : 'Not Rated';
  function confirmLogOut() {
    Alert.alert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut();
            router.replace('/sign-in' as never);
          } catch (e: any) {
            Alert.alert('Sign out failed', e.message ?? 'Please try again.');
          }
        },
      },
    ]);
  }

  return (
    <View style={styles.root}>
      <StatusBar style={statusBarStyle} />

      {/* ── HEADER ── */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => goBack()}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>ACCOUNT SETTINGS</Text>
        <TouchableOpacity style={styles.headerBtn} onPress={() => goBack()}>
          <Ionicons name="close" size={20} color={th.textPrimary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 24 }]}
      >
        {/* ── PROFILE CARD ── */}
        <View style={styles.profileCard}>
          {/* Avatar */}
          <ProfileCompletionRing percent={completion} size={72} strokeWidth={3}>
            {profile?.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, { backgroundColor: th.heroBg, alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={{ color: fixedColors.heroText, fontSize: 24, fontWeight: '800' }}>{initials}</Text>
              </View>
            )}
          </ProfileCompletionRing>
          {/* Info */}
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>{profile?.full_name ?? '—'}</Text>
            <View style={styles.ratingRow}>
              <Ionicons name="speedometer-outline" size={14} color={th.textSecondary} />
              <Text style={styles.ratingText}>{ratingLabel}</Text>
            </View>
          </View>
        </View>

        {/* ── UPGRADE BANNER ── */}
        {/* Gated with the same flag as the "My Plan" cell below. The grid
            already hid the membership screen while paidMembership is
            'deferred'; this banner was still advertising it, which is the
            thing item 1.1 set out to stop. It returns when the flag flips.
            
            The IS_INTERNAL_BUILD arm is TEMPORARY, for visual review of the
            card on preview builds (2026-09-13). It deliberately does not flip
            paidMembership to 'hidden': that flag also controls the "My Plan"
            cell, which opens a screen that is still a mockup, and promoting it
            would mean asserting in BETA_SCOPE.md that the feature is built.
            Nothing here reaches a production build. Remove this arm when
            Phase 5 ships and the flag carries it properly. */}
        {isFeatureEnabled('paidMembership') || IS_INTERNAL_BUILD ? (
          <TouchableOpacity
            style={styles.upgradeBanner}
            activeOpacity={0.88}
            onPress={() => router.push('/membership-settings' as never)}
          >
            <View style={styles.upgradeText}>
              <Text style={styles.upgradeTitle}>
                Pickleball App <Text style={styles.upgradePlus}>PLUS</Text>
              </Text>
              {/* The four benefits are specific and worth more than "premium
                  features and more", which told a reader nothing. */}
              <Text style={styles.upgradeSub}>
                $25 store credit, member coach pricing, and more listings.
              </Text>
            </View>

            <View style={styles.upgradeArrow}>
              <Ionicons name="chevron-forward" size={18} color={th.onAccent} />
            </View>

            {/* Clipped by the banner's own overflow:'hidden'. One pass on
                focus, not a loop — see ShimmerOverlay. */}
            <ShimmerOverlay delayMs={600} />
          </TouchableOpacity>
        ) : null}

        {/* ── SETTINGS GRID ── */}
        <View style={styles.grid}>
          {settingsGrid.map((row, ri) => (
            <View key={ri} style={styles.gridRow}>
              {row.map((item) => (
                <SettingCell key={item.label} icon={item.icon} label={item.label} />
              ))}
            </View>
          ))}
        </View>

        {/* ── APPEARANCE ── Android only until iOS gets dark-mode native
            support (THEMING_PLAN.md). */}
        {Platform.OS === 'android' ? <AppearancePicker /> : null}

        {/* ── HELP CARD ── */}
        <TouchableOpacity style={styles.helpCard} activeOpacity={0.88}
          onPress={() => router.push('/help-support' as never)}>
          <View style={styles.helpIconWrap}>
            <Text style={styles.helpQ}>?</Text>
          </View>
          <View style={styles.helpText}>
            <Text style={styles.helpTitle}>Have a question? Get help!</Text>
            <Text style={styles.helpSub}>Visit our help center or contact support.</Text>
          </View>
          <View style={styles.helpArrow}>
            <Ionicons name="chevron-forward" size={18} color={th.onGold} />
          </View>
        </TouchableOpacity>

        {/* ── FOOTER ROW ── */}
        {/* Store review requires self-service deletion to be reachable from the
            account area, not buried behind a support request. The screen itself
            carries the confirmation step. */}
        <TouchableOpacity
          style={styles.deleteRow}
          activeOpacity={0.75}
          onPress={() => router.push('/delete-account' as never)}
          accessibilityRole="button"
          accessibilityLabel="Delete account"
        >
          <Ionicons name="trash-outline" size={20} color={th.danger} />
          <View style={styles.deleteText}>
            <Text style={styles.deleteTitle}>Delete Account</Text>
            <Text style={styles.deleteSub}>Permanently delete your account and personal data.</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={th.danger} />
        </TouchableOpacity>

        {/* Developer tools — internal builds only.
            These screens existed with no way to reach them: design-lab and
            dev-qr-scan were reachable only by typing a URL, and a deep link is
            unreliable when a dev client and a preview build both register the
            pickleballapp:// scheme, because the OS picks one of them. The
            `devTools` gate is the same one that guards the routes themselves,
            so this block cannot appear in a production build. */}
        {isFeatureEnabled('devTools') ? (
          <View style={dev.section}>
            <Text style={dev.heading}>Developer</Text>
            {DEV_TOOLS.map((tool) => (
              <TouchableOpacity
                key={tool.route}
                style={dev.row}
                activeOpacity={0.75}
                onPress={() => router.push(tool.route as never)}
                accessibilityRole="button"
                accessibilityLabel={tool.label}
              >
                <Ionicons name={tool.icon as never} size={20} color={th.textPrimary} />
                <View style={dev.rowText}>
                  <Text style={dev.rowTitle}>{tool.label}</Text>
                  <Text style={dev.rowSub}>{tool.sub}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={th.textSecondary} />
              </TouchableOpacity>
            ))}
          </View>
        ) : null}

        <View style={styles.footerRow}>
          <TouchableOpacity style={styles.footerBtn} onPress={openPrivacy} activeOpacity={0.7}>
            <Ionicons name="shield-outline" size={16} color={th.textPrimary} />
            <Text style={styles.footerText}>Privacy</Text>
          </TouchableOpacity>

          <View style={styles.footerDivider} />

          <TouchableOpacity style={styles.footerBtn} onPress={openTerms} activeOpacity={0.7}>
            <Ionicons name="document-text-outline" size={16} color={th.textPrimary} />
            <Text style={styles.footerText}>Terms</Text>
          </TouchableOpacity>

          <View style={styles.footerDivider} />

          <TouchableOpacity style={styles.footerBtn} onPress={confirmLogOut} activeOpacity={0.7}>
            <Ionicons name="log-out-outline" size={16} color={th.danger} />
            <Text style={[styles.footerText, { color: th.danger }]}>Sign out</Text>
          </TouchableOpacity>
        </View>

        {/* Version */}
        <Text style={styles.version}>Version 1.0.0 (Build 1)</Text>
      </ScrollView>
    </View>
  );
}

const stylesStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: th.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: th.border,
  },
  headerBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: th.border,
    backgroundColor: th.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: th.textPrimary,
    fontSize: text.sectionLabel.size,
    fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing,
  },

  scrollContent: { padding: 16, gap: 14 },

  // Profile card
  profileCard: {
    backgroundColor: th.heroBg,
    borderRadius: shape.card,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  profileInfo: { flex: 1, gap: 6 },
  profileName: {
    color: fixedColors.heroText,
    fontSize: text.cardTitle.size,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ratingText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Upgrade banner
  upgradeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    // Navy, like the profile hero above it, rather than white with a gold
    // hairline — on a page of white cells the old treatment read as one more
    // settings row instead of the one thing being sold.
    backgroundColor: th.heroBg,
    borderWidth: 1.5,
    borderColor: th.accentBorder,
    borderRadius: shape.card,
    padding: spacing.lg,
    // Required: ShimmerOverlay fills the parent and relies on this to shape
    // the sweep to the card's corners.
    overflow: 'hidden',
  },
  upgradeText: { flex: 1 },
  upgradeTitle: { color: fixedColors.heroText, fontSize: text.rowValue.size, fontWeight: '800', marginBottom: 2 },
  upgradePlus: { color: th.accent },
  upgradeSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  upgradeArrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: th.accent,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  // Settings grid
  grid: { gap: 10 },
  gridRow: { flexDirection: 'row', gap: 10 },

  // Help card
  helpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: th.surface,
    borderRadius: shape.card,
    borderWidth: 1,
    borderColor: th.border,
    padding: 16,
  },
  helpIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: th.accentBg,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  helpQ: { color: th.accent, fontSize: text.modalTitle.size, fontWeight: '900' },
  helpText: { flex: 1 },
  helpTitle: { color: th.textPrimary, fontSize: text.rowValue.size, fontWeight: '800', marginBottom: 2 },
  helpSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  helpArrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: th.accent,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  // Footer
  footerRow: {
    flexDirection: 'row',
    backgroundColor: th.surface,
    borderRadius: shape.panel,
    borderWidth: 1,
    borderColor: th.border,
    overflow: 'hidden',
  },
  footerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
  },
  footerDivider: { width: 1, backgroundColor: th.border, marginVertical: 8 },

  // Delete account
  deleteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: th.surface,
    borderRadius: shape.panel,
    borderWidth: 1,
    borderColor: th.danger,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  deleteText: { flex: 1 },
  deleteTitle: { color: th.danger, fontSize: text.rowValue.size, fontWeight: '800', marginBottom: 2 },
  deleteSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  footerText: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500' },

  // Version
  version: {
    color: th.textSecondary,
    fontSize: text.caption.size,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 4,
  },
});

const devStyles = (th: ThemeRoles) => StyleSheet.create({
  section: {
    marginTop: 8,
    gap: 8,
  },
  heading: {
    fontSize: text.sectionLabel.size,
    fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing,
    color: th.textSecondary,
    textTransform: 'uppercase',
    paddingHorizontal: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: th.surface,
    borderRadius: shape.panel,
    borderWidth: 1,
    borderColor: th.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowText: { flex: 1 },
  rowTitle: { fontSize: text.body.size, fontWeight: '500', color: th.textPrimary },
  rowSub: { fontSize: text.caption.size, fontWeight: '500', color: th.textSecondary, marginTop: 2 },
});

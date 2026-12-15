import React, { useState } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, useTheme, useThemedStyles, type ThemeRoles } from '@/theme';
import { useProfile } from '@/hooks/useProfile';
import { useUnreadCounts } from '@/hooks/useUnreadCounts';
import { getProfileCompletion } from '@/lib/profileCompletion';
import { ProfileCompletionRing } from './ProfileCompletionRing';
import { ShareAppSheet } from './ShareAppSheet';

function readAuthAvatarUrl(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const record = metadata as Record<string, unknown>;
  const value = record.avatar_url ?? record.picture;
  return typeof value === 'string' && value.length > 0 ? value : null;
}
function CountBadge({ count }: { count: number }) {
  const s = useThemedStyles(styles);
  if (count <= 0) return null;
  return (
    <View style={s.badge}>
      <Text style={s.badgeText}>{count > 9 ? '9+' : count}</Text>
    </View>
  );
}

/**
 * Height of the header below the safe-area inset: 4 top pad + 46 button + 10
 * bottom pad. Screens that render <AppHeader /> must add
 * `insets.top + APP_HEADER_HEIGHT` of top padding to their content, since the
 * header floats above it rather than taking up layout space.
 */
export const APP_HEADER_HEIGHT = 60;

/**
 * AppHeader — the single canonical app header for all major tab screens.
 *
 * One logo implementation, one title implementation. Replaces the divergent
 * `HeaderLogo` (games/partner) and per-screen `AppHeader` copies.
 */
export function AppHeader({
  hideProfile = false,
  /**
   * Opt-in, because this header is shared with the stats tab and the invite is
   * a home-screen idea. Off by default leaves stats exactly as it was.
   */
  showShare = false,
}: { hideProfile?: boolean; showShare?: boolean } = {}) {
  const insets = useSafeAreaInsets();
  const s = useThemedStyles(styles);
  const { roles: t } = useTheme();
  const { profile, user } = useProfile();
  const completion = getProfileCompletion(profile);
  const { unreadMessages, unreadNotifications } = useUnreadCounts();
  const displayAvatarUrl = profile?.avatar_url ?? readAuthAvatarUrl(user?.user_metadata) ?? null;
  // The sheet lives here rather than on the screen, so a host only has to pass
  // one prop; nothing about it is screen-specific.
  const [shareOpen, setShareOpen] = useState(false);

  return (
    <View style={[s.wrap, { paddingTop: insets.top + 4 }]}>
      {/* Left: (hamburger reserved) + profile */}
      <View style={s.left}>
        {!hideProfile && (
          <TouchableOpacity onPress={() => router.push('/account-settings' as never)}>
            <ProfileCompletionRing percent={completion} size={38} strokeWidth={2}>
              {displayAvatarUrl ? (
                <Image source={{ uri: displayAvatarUrl }} style={s.profileImg} />
              ) : (
                <View style={s.profileCircle}>
                  <Ionicons name="person-outline" size={19} color={t.onPrimary} />
                </View>
              )}
            </ProfileCompletionRing>
          </TouchableOpacity>
        )}
      </View>

      {/* Center: intentionally empty — icons float over the screen content */}
      <View style={s.center} />

      {/* Right: (share) + notifications + chat */}
      <View style={[s.right, showShare && s.rightWide]}>
        {showShare && (
          <TouchableOpacity
            style={s.iconBtn}
            onPress={() => setShareOpen(true)}
            accessibilityLabel="Share Pickleball App"
          >
            {/* qr-code rather than a share glyph: the sheet leads with a code
                to scan, and the icon should say what opens. */}
            <Ionicons name="qr-code-outline" size={29} color={t.textPrimary} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={s.iconBtn}
          onPress={() => router.push('/invites' as never)}
        >
          <Ionicons name="notifications-outline" size={34} color={t.textPrimary} />
          <CountBadge count={unreadNotifications} />
        </TouchableOpacity>
        <TouchableOpacity
          style={s.iconBtn}
          onPress={() => router.push('/(tabs)/chat' as never)}
        >
          <Ionicons name="chatbubble-outline" size={32} color={t.textPrimary} />
          <CountBadge count={unreadMessages} />
        </TouchableOpacity>
      </View>

      {showShare && (
        <ShareAppSheet visible={shareOpen} onClose={() => setShareOpen(false)} />
      )}
    </View>
  );
}

const styles = (t: ThemeRoles) => StyleSheet.create({
  // Absolutely positioned with no background: screen content scrolls underneath
  // the floating circular icon buttons. Screens reserve room with
  // APP_HEADER_HEIGHT + insets.top of top padding.
  wrap: {
    position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: 'transparent', paddingHorizontal: spacing.screenH, paddingBottom: 10,
  },
  // paddingLeft reserves space for the floating hamburger trigger (SlideMenu)
  // rendered on top of the header, so the profile avatar sits just after it.
  left:  { flexDirection: 'row', alignItems: 'center', gap: 7, width: 100, paddingLeft: 54 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 8, width: 100, justifyContent: 'flex-end' },
  // `right` is a fixed 100pt box holding a 34 and a 32 with an 8 gap (74). A
  // third icon does not fit, so widen it only when that icon is rendered and
  // the stats header keeps its existing cluster.
  rightWide: { width: 137 },
  profileCircle: {
    width: 32, height: 32, borderRadius: 16,
    backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center',
  },
  profileImg: { width: 32, height: 32, borderRadius: 16 },
  iconBtn: {
    width: 46, height: 46, borderRadius: 23,
    alignItems: 'center', justifyContent: 'center', position: 'relative',
    borderWidth: 1, borderColor: t.accentBorder, backgroundColor: t.surface,
  },
  center: { flex: 1 },
  badge: {
    position: 'absolute', top: -3, right: -3,
    minWidth: 17, height: 17, borderRadius: 9, paddingHorizontal: 3,
    backgroundColor: t.accent, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: t.surface,
  },
  // textInverse: white on gold in light (as before), navy on bright gold in dark.
  badgeText: { color: t.textInverse, fontSize: 9, fontWeight: '800' },
});

export default AppHeader;

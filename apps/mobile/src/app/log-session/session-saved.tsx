import React, { useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Linking, Platform, Alert } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useSession } from '@/hooks/useSession';
import {
  getParticipantDeliveries,
  getSavedGames,
  getSessionLocation,
  updateParticipantDeliveryStatus,
  type ParticipantDelivery,
} from '@/lib/logSessionStore';
import { markPersonalGuestShareInitiated } from '@/lib/supabase/personalSessions';
import { createPersonalMatchClaimLink } from '@/lib/supabase/personalMatchClaims';
import { buildClaimInviteMessage } from '@/lib/personalMatchShare';
import { ClaimInviteSheet } from '@/components';
import { fixedColors, spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';

function initialsFor(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?';
}


function userDisplayName(user: ReturnType<typeof useSession>['user']) {
  const fullName = user?.user_metadata?.full_name;
  if (typeof fullName === 'string' && fullName.trim()) return fullName.trim();
  return user?.email?.split('@')[0] ?? 'A player';
}

export default function SessionSavedScreen() {
  const styles = useThemedStyles(stylesStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const [deliveries, setDeliveries] = useState(getParticipantDeliveries());
  const games = getSavedGames();
  const location = getSessionLocation();
  const recorderName = userDisplayName(user);

  const sortedDeliveries = useMemo(() => deliveries.slice().sort((a, b) => {
    const order = { recorded_by_you: 0, in_app_shared: 1, share_initiated: 2, not_shared: 3, claimed: 4, expired: 5 };
    return order[a.deliveryStatus] - order[b.deliveryStatus] || a.displayName.localeCompare(b.displayName);
  }), [deliveries]);

  function updateDelivery(sessionParticipantId: string) {
    updateParticipantDeliveryStatus(sessionParticipantId, 'share_initiated');
    setDeliveries(getParticipantDeliveries());
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      <View style={styles.header}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.title}>Match Complete</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.successBadge}>
          <Ionicons name="checkmark" size={38} color={fixedColors.onStatus} />
        </View>

        <Text style={styles.headline}>Match complete</Text>
        <Text style={styles.subtitle}>Registered players were updated automatically. Guests can be shared individually.</Text>

        <View style={styles.playersCard}>
          <Text style={styles.playersLabel}>Sharing Status</Text>
          {sortedDeliveries.length > 0 ? sortedDeliveries.map((delivery) => (
            <DeliveryStatusRow
              key={delivery.sessionParticipantId}
              delivery={delivery}
              games={games}
              facilityName={location.facilityName}
              recorderName={recorderName}
              onShareInitiated={() => updateDelivery(delivery.sessionParticipantId)}
            />
          )) : (
            <Text style={styles.emptyText}>No participant delivery statuses were returned.</Text>
          )}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <PrimaryButton
          label="Done"
          style={styles.statsButton}
          textStyle={styles.statsButtonText}
          onPress={() => router.push('/(tabs)/stats')}
        />
      </View>
    </View>
  );
}

function DeliveryStatusRow({
  delivery,
  games,
  facilityName,
  recorderName,
  onShareInitiated,
}: {
  delivery: ParticipantDelivery;
  games: ReturnType<typeof getSavedGames>;
  facilityName: string | null;
  recorderName: string;
  onShareInitiated: () => void;
}) {
  const styles = useThemedStyles(stylesStyles);
  const { roles: th } = useTheme();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [claimUrl, setClaimUrl] = useState<string | null>(null);
  const [claimToken, setClaimToken] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const isGuest = delivery.participantKind === 'guest';
  const isClaimed = delivery.deliveryStatus === 'claimed' || delivery.claimStatus === 'claimed';
  const isShared = isClaimed || delivery.deliveryStatus === 'share_initiated';

  // Opens the sheet first, then mints the link behind it, so the QR appears as
  // soon as the round trip finishes instead of after a blank pause.
  async function openInvite() {
    if (!delivery.guestShareId) {
      Alert.alert('Unable to share', 'This guest sharing record is missing.');
      return;
    }
    setSheetOpen(true);
    setClaimUrl(null);
    setClaimToken(null);
    setSharing(true);
    try {
      const claimLink = await createPersonalMatchClaimLink(delivery.guestShareId);
      setClaimUrl('https://pickleballapp.app/claim/' + claimLink.token);
      setClaimToken(claimLink.token);
    } catch (error) {
      console.warn('[log-session] claim link failed:', error);
      setSheetOpen(false);
      Alert.alert('Could not create invite', 'Please try again.');
    } finally {
      setSharing(false);
    }
  }

  async function sendSms(phone: string) {
    if (!delivery.guestShareId || !claimToken) return;
    setSharing(true);
    try {
      const message = buildClaimInviteMessage({
        guestName: delivery.displayName,
        recorderName,
        facilityName,
        games,
        appClaimUrl: 'pickleballapp://claim/' + claimToken,
        webClaimUrl: 'https://pickleballapp.app/claim/' + claimToken,
      });
      const separator = Platform.OS === 'ios' ? '&' : '?';
      await Linking.openURL(`sms:${phone}${separator}body=${encodeURIComponent(message)}`);
      await markPersonalGuestShareInitiated(delivery.guestShareId, 'sms');
      onShareInitiated();
      setSheetOpen(false);
    } catch (error) {
      console.warn('[log-session] SMS share failed:', error);
      Alert.alert('Could not open SMS', 'Please try again.');
    } finally {
      setSharing(false);
    }
  }

  // Showing the QR is itself an invitation and a scan cannot be observed, so
  // closing the sheet records that one went out.
  async function closeInvite() {
    setSheetOpen(false);
    if (claimUrl && delivery.guestShareId) {
      try {
        // Reached by closing the sheet with a QR on screen, so that is the
        // channel -- an SMS send closes it through sendSms() instead.
        await markPersonalGuestShareInitiated(delivery.guestShareId, 'qr');
        onShareInitiated();
      } catch {
        // Non-fatal: the claim link is already valid either way.
      }
    }
  }

  return (
    <View style={styles.playerRow}>
      <View style={styles.avatarFallback}>
        <Text style={styles.avatarInitials}>{initialsFor(delivery.displayName)}</Text>
      </View>

      <View style={styles.playerBody}>
        <Text style={styles.playerName}>{delivery.displayName}</Text>
        {isGuest ? (
          <Text style={[styles.statusText, isShared ? styles.statusShared : styles.statusPending]}>
            {isClaimed ? 'Claimed' : isShared ? 'Invite sent' : 'Not invited yet'}
          </Text>
        ) : (
          <View style={styles.inlineStatus}>
            <Ionicons name="checkmark-circle" size={15} color={th.success} />
            <Text style={styles.statusShared}>{delivery.deliveryStatus === 'recorded_by_you' ? 'Recorded by you' : 'In-app shared'}</Text>
          </View>
        )}

      </View>

      {isGuest && !isShared ? (
        <TouchableOpacity
          style={styles.smsButton}
          activeOpacity={0.8}
          disabled={sharing}
          onPress={openInvite}
        >
          <Ionicons name="qr-code-outline" size={14} color={th.textPrimary} />
          <Text style={styles.smsButtonText}>{sharing ? 'Opening' : 'Invite'}</Text>
        </TouchableOpacity>
      ) : null}

      <ClaimInviteSheet
        visible={sheetOpen}
        guestName={delivery.displayName}
        claimUrl={claimUrl}
        sending={sharing}
        initialPhone={delivery.phone}
        onSendSms={sendSms}
        onClose={closeInvite}
      />
    </View>
  );
}

const stylesStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screenH,
    paddingVertical: 12,
  },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  title: { color: th.textPrimary, fontSize: text.sectionTitle.size, fontWeight: '900' },
  body: { flex: 1 },
  bodyContent: { paddingHorizontal: spacing.screenH, paddingTop: spacing.lg, alignItems: 'center' },
  successBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.success,
    marginBottom: spacing.lg,
  },
  headline: {
    color: th.textPrimary,
    fontSize: text.modalTitle.size, fontWeight: '900',
    textAlign: 'center',
  },
  subtitle: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
    textAlign: 'center',
    lineHeight: 19,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  playersCard: {
    width: '100%',
    borderWidth: 1,
    borderColor: th.border,
    borderRadius: shape.card,
    padding: spacing.md,
    marginTop: spacing.xl,
    gap: spacing.md,
  },
  playersLabel: { fontSize: text.sectionLabel.size,
    color: th.textSecondary,
    fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing,
    textTransform: 'uppercase',
  },
  emptyText: {
    color: th.textSecondary,
    fontSize: text.caption.size, fontWeight: '500',
  },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  avatarFallback: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: th.accentBg,
  },
  avatarInitials: {
    color: th.accent,
    fontWeight: '800',
    fontSize: 11,
  },
  playerBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  playerName: {
    color: th.textPrimary,
    fontSize: text.rowTitle.size, fontWeight: '700',
    lineHeight: 19,
  },
  inlineStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusText: {
    fontWeight: '700',
    fontSize: 11,
  },
  statusShared: {
    color: th.success,
    fontWeight: '700',
    fontSize: 11,
  },
  statusPending: {
    color: th.textSecondary,
  },
  smsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: th.accentBorder,
    backgroundColor: th.accentBg,
    borderRadius: shape.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
  },
  smsButtonText: {
    color: th.textPrimary,
    fontWeight: '700',
    fontSize: 11,
  },
  footer: {
    paddingHorizontal: spacing.screenH,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: th.border,
  },
  statsButton: {
    backgroundColor: th.accent,
  },
  statsButtonText: {
    color: th.onAccent,
  },
});

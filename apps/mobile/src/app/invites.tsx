import React, { useState, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Image, ActivityIndicator, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { goBack } from '@/lib/navigation';
import { resolveExternalUrl } from '@/lib/externalRouting';
import { fixedColors, spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useSession } from '@/hooks/useSession';
import { useProfile } from '@/hooks/useProfile';
import {
  fetchReceivedInvites, acceptPlayEventInvite, declinePlayEventInvite,
  fetchSentInvites, cancelPlayEventInvite,
  type ReceivedPlayEventInvite, type SentPlayEventInvite,
} from '@/lib/supabase/playEventInvites';
import {
  acceptGroupInvite,
  cancelGroupInvite,
  declineGroupInvite,
  fetchReceivedGroupInvites,
  fetchSentGroupInvites,
  type ReceivedGroupInviteDetails,
  type SentGroupInviteDetails,
} from '@/lib/supabase/groupInvites';
import {
  fetchNotifications, markNotificationRead, markAllNotificationsRead, markNotificationReadByKey,
  type AppNotification,
} from '@/lib/supabase/notifications';

// ─── Design tokens ────────────────────────────────────────────────────────────

// Theme-backed alias — brand values resolve from @/theme.

// ─── Types ────────────────────────────────────────────────────────────────────

type TabKey    = 'received' | 'sent' | 'activity';
type InvStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

// Flattened display shape for both received-history and sent rows, built from
// real `play_event_invites` rows (see mapReceivedToInvite/mapSentToInvite below).
interface Invite {
  id:        string;
  name:      string;
  avatar?:   string;
  type:      string;
  date:      string;
  status:    InvStatus;
}

// The compact rows printed the raw column too, so history read "2026-09-15".
// Local-date parts, not Date(string): an ISO date parsed whole is read as UTC
// and shifts a day for anyone west of Greenwich.
function fmtShortDate(date: string): string {
  const [y, m, d] = (date ?? '').split('-').map(Number);
  if (!y || !m || !d) return date ?? '';
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function mapReceivedToInvite(inv: ReceivedPlayEventInvite): Invite {
  return {
    id:     inv.id,
    name:   inv.inviter?.full_name ?? 'A player',
    avatar: inv.inviter?.avatar_url ?? undefined,
    type:   inv.play_event?.name ?? 'A game',
    date:   fmtShortDate(inv.play_event?.event_date ?? ''),
    status: inv.status === 'cancelled' ? 'cancelled' : (inv.status as InvStatus),
  };
}

function mapSentToInvite(inv: SentPlayEventInvite): Invite {
  return {
    id:     inv.id,
    name:   inv.invitee?.full_name ?? 'A player',
    avatar: inv.invitee?.avatar_url ?? undefined,
    type:   inv.play_event?.name ?? 'A game',
    date:   fmtShortDate(inv.play_event?.event_date ?? ''),
    status: inv.status as InvStatus,
  };
}

function mapReceivedGroupToInvite(inv: ReceivedGroupInviteDetails): Invite {
  return {
    id:     inv.id,
    name:   inv.inviter?.full_name ?? 'A player',
    avatar: inv.inviter?.avatar_url ?? undefined,
    type:   inv.group?.name ?? 'A group',
    date:   fmtShortDate(inv.created_at.slice(0, 10)),
    status: inv.status as InvStatus,
  };
}

function mapSentGroupToInvite(inv: SentGroupInviteDetails): Invite {
  return {
    id:     inv.id,
    name:   inv.invitee?.full_name ?? 'A player',
    avatar: inv.invitee?.avatar_url ?? undefined,
    type:   inv.group?.name ?? 'A group',
    date:   fmtShortDate(inv.created_at.slice(0, 10)),
    status: inv.status as InvStatus,
  };
}

// ─── Status chip ──────────────────────────────────────────────────────────────

const statusStyles = (th: ThemeRoles): Record<InvStatus, { bg: string; color: string; label: string }> => ({
  pending:   { bg: th.surfaceElevated,               color: th.textSecondary,   label: 'Pending'   },
  accepted:  { bg: th.accentBg,                color: th.accent,      label: 'Accepted'  },
  declined:  { bg: th.surfaceElevated,               color: th.textSecondary, label: 'Declined'  },
  cancelled: { bg: th.surfaceElevated,               color: th.textSecondary, label: 'Cancelled' },
});

function StatusChip({ status }: { status: InvStatus }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const { bg, color, label } = statusStyles(th)[status];
  return (
    <View style={[s.chip, { backgroundColor: bg }]}>
      <Text style={[s.chipText, { color }]}>{label}</Text>
    </View>
  );
}

// ─── Avatar ───────────────────────────────────────────────────────────────────

function Avatar({ uri, size = 44 }: { uri?: string; size?: number }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return uri ? (
    <Image
      source={{ uri }}
      style={{
        width: size, height: size, borderRadius: size / 2,
        borderWidth: 1.5, borderColor: th.border, flexShrink: 0,
      }}
    />
  ) : (
    <View style={[s.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Ionicons name="person" size={size * 0.5} color={th.textSecondary} />
    </View>
  );
}

// ─── Compact history / sent row ───────────────────────────────────────────────

function InviteRow({
  invite, last, onCancel, cancelling,
}: {
  invite: Invite; last?: boolean; onCancel?: () => void; cancelling?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <View style={s.row}>
        <Avatar uri={invite.avatar} size={42} />
        <View style={{ flex: 1 }}>
          <Text style={s.rowName}>{invite.name}</Text>
          <Text style={s.rowType}>{invite.type}</Text>
        </View>
        <View style={s.rowRight}>
          {!!invite.date && <Text style={s.rowDate}>{invite.date}</Text>}
          {onCancel ? (
            <TouchableOpacity onPress={onCancel} disabled={cancelling} hitSlop={8}>
              {cancelling ? (
                <ActivityIndicator size="small" color={th.textSecondary} />
              ) : (
                <Text style={s.cancelLink}>Cancel</Text>
              )}
            </TouchableOpacity>
          ) : (
            <StatusChip status={invite.status} />
          )}
        </View>
      </View>
      {!last && <View style={s.divider} />}
    </>
  );
}

// The card used to print `event_date` straight from the column, so an invite
// read "2026-09-15". It also never showed a time, because the query did not
// select one — you could not tell 8am from 8pm.
function fmtInviteDate(date: string, time: string | null): string {
  // event_date is a plain date column; parsing it as-is would be read in UTC
  // and shift a day for anyone west of Greenwich.
  const [y, m, d] = date.split('-').map(Number);
  if (!y || !m || !d) return date;
  const label = new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric',
  });
  if (!time) return label;
  const [hh, mm] = time.split(':').map(Number);
  if (Number.isNaN(hh)) return label;
  const at = new Date(y, m - 1, d, hh, mm ?? 0);
  return `${label} at ${at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

// Was the literal "Community Play" — true only while this table had a single
// source. Practice matches now arrive through the same rail.
const INVITE_TYPE_LABEL: Record<string, string> = {
  practice:        'Practice Match',
  open_play:       'Community Play',
  round_robin:     'Round Robin',
  mini_tournament: 'Mini Tournament',
  mixer:           'Mixer',
  ladder:          'Ladder',
  kings_court:     "King's Court",
  clinic:          'Clinic',
};

// ─── Real game-invite card (play_event_invites) ────────────────────────────────

function GameInviteCard({
  invite, onAccept, onDecline, busy,
}: {
  invite: ReceivedPlayEventInvite;
  onAccept: () => void;
  onDecline: () => void;
  busy: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={s.newCard}>
      <View style={s.newCardTop}>
        <Avatar uri={invite.inviter?.avatar_url ?? undefined} size={46} />
        <View style={{ flex: 1 }}>
          <View style={s.newCardNameRow}>
            <Text style={s.newCardName}>{invite.inviter?.full_name ?? 'A player'}</Text>
          </View>
          <Text style={s.newCardType}>
            {INVITE_TYPE_LABEL[invite.play_event?.event_type ?? ''] ?? 'Community Play'}
          </Text>
        </View>
      </View>

      <View style={s.newCardDetails}>
        <View style={s.detailRow}>
          <Ionicons name="tennisball-outline" size={14} color={th.textSecondary} />
          <Text style={[s.detailText, s.detailTextFlex]}>{invite.play_event?.name ?? 'A game'}</Text>
        </View>
        {!!invite.play_event?.event_date && (
          <View style={s.detailRow}>
            <Ionicons name="calendar-outline" size={14} color={th.textSecondary} />
            <Text style={[s.detailText, s.detailTextFlex]}>
              {fmtInviteDate(invite.play_event.event_date, invite.play_event.start_time)}
            </Text>
          </View>
        )}
        {!!(invite.play_event?.venue_name ?? invite.play_event?.location) && (
          <TouchableOpacity
            style={s.detailRow}
            activeOpacity={invite.play_event?.facility_id ? 0.6 : 1}
            // Only a link when the venue came from the facilities directory. A
            // manually typed location has no page to open, so it stays plain
            // text rather than becoming a control that goes nowhere.
            disabled={!invite.play_event?.facility_id}
            onPress={() => router.push(`/facility/${invite.play_event?.facility_id}` as never)}
          >
            <Ionicons name="location-outline" size={14} color={th.textSecondary} />
            <Text
              style={[
                s.detailText,
                s.detailTextFlex,
                !!invite.play_event?.facility_id && s.detailLink,
              ]}
            >
              {invite.play_event?.venue_name ?? invite.play_event?.location}
            </Text>
            {!!invite.play_event?.facility_id && (
              <Ionicons name="chevron-forward" size={13} color={th.accent} />
            )}
          </TouchableOpacity>
        )}
      </View>

      <View style={s.gameInviteActions}>
        <TouchableOpacity
          style={s.declineBtn}
          activeOpacity={0.8}
          disabled={busy}
          onPress={onDecline}
        >
          <Text style={s.declineBtnText}>Decline</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.acceptBtn}
          activeOpacity={0.85}
          disabled={busy}
          onPress={onAccept}
        >
          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={s.acceptBtnText}>Accept</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

function GroupInviteCard({
  invite, onAccept, onDecline, busy,
}: {
  invite: ReceivedGroupInviteDetails;
  onAccept: () => void;
  onDecline: () => void;
  busy: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={s.newCard}>
      <View style={s.newCardTop}>
        <Avatar uri={invite.inviter?.avatar_url ?? undefined} size={46} />
        <View style={{ flex: 1 }}>
          <View style={s.newCardNameRow}>
            <Text style={s.newCardName}>{invite.inviter?.full_name ?? 'A player'}</Text>
          </View>
          <Text style={s.newCardType}>Group Invite</Text>
        </View>
      </View>

      <View style={s.newCardDetails}>
        <View style={s.detailRow}>
          <Ionicons name="people-outline" size={14} color={th.textSecondary} />
          <Text style={[s.detailText, s.detailTextFlex]}>{invite.group?.name ?? 'A group'}</Text>
        </View>
        {!!invite.group?.privacy && (
          <View style={s.detailRow}>
            <Ionicons name={invite.group.privacy === 'public' ? 'globe-outline' : 'lock-closed-outline'} size={14} color={th.textSecondary} />
            <Text style={[s.detailText, s.detailTextFlex]}>{invite.group.privacy === 'public' ? 'Public group' : 'Private group'}</Text>
          </View>
        )}
      </View>

      <View style={s.gameInviteActions}>
        <TouchableOpacity
          style={s.declineBtn}
          activeOpacity={0.8}
          disabled={busy}
          onPress={onDecline}
        >
          <Text style={s.declineBtnText}>Decline</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={s.acceptBtn}
          activeOpacity={0.85}
          disabled={busy}
          onPress={onAccept}
        >
          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={s.acceptBtnText}>Accept</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Activity row (generic notifications feed) ─────────────────────────────────

const NOTIFICATION_ICON: Record<string, string> = {
  wallet_item_added:        'wallet-outline',
  wallet_item_available:    'checkmark-circle-outline',
  match_recorded:           'tennisball-outline',
  match_claimed:            'checkmark-done-circle-outline',
  tournament_published:     'trophy-outline',
  tournament_rejected:      'alert-circle-outline',
  tournament_cancelled:     'close-circle-outline',
  tournament_pending:       'time-outline',
  director_approved:        'shield-checkmark-outline',
  director_suspended:       'alert-circle-outline',
  facility_manager_approved: 'business-outline',
  facility_manager_rejected: 'close-circle-outline',
  facility_submission_approved: 'checkmark-circle-outline',
  facility_submission_rejected: 'information-circle-outline',
  registration_confirmed:   'checkmark-done-circle-outline',
  group_invite:             'people-outline',
  play_event_invite:        'mail-outline',
  hold_expired:             'time-outline',
  waitlist_offer_expired:   'hourglass-outline',
  waitlist_spot_offered:    'flash-outline',
};

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function NotificationRow({ notification, last, onPress }: { notification: AppNotification; last?: boolean; onPress: () => void }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const isUnread = !notification.readAt;
  return (
    <>
      <TouchableOpacity style={s.notifRow} activeOpacity={0.7} onPress={onPress}>
        <View style={[s.notifIcon, isUnread && s.notifIconUnread]}>
          <Ionicons
            name={(NOTIFICATION_ICON[notification.type] ?? 'notifications-outline') as never}
            size={18}
            color={isUnread ? th.accent : th.textSecondary}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[s.notifTitle, isUnread && s.notifTitleUnread]}>{notification.title}</Text>
          {!!notification.body && <Text style={s.notifBody} numberOfLines={2}>{notification.body}</Text>}
          <Text style={s.notifTime}>{timeAgo(notification.createdAt)}</Text>
        </View>
        {isUnread && <View style={s.notifDot} />}
      </TouchableOpacity>
      {!last && <View style={s.divider} />}
    </>
  );
}

// ─── Notification link → mobile route ──────────────────────────────────────────
// `notifications.link` is shared with the web app's Next.js router, so many
// stored paths are WEB routes: a mutual match is `/matchmaking/connections`,
// which on mobile is `/match/connections`. Pushing those raw landed on
// "Unmatched Route" (2026-10-02, a new_match tapped from this list).
//
// So a row resolves exactly as a tapped push does: through resolveExternalUrl
// (packages/shared/src/deep-link.ts), which maps web paths to app screens.
// Paths that are already app routes, and that the shared resolver has no root
// for, pass through from a short known list. Anything else has no screen in the
// app: return null and stay put rather than open a dead page.

// '/facility' (2026-11-25): court-submission notices link /facility/<id>, and
// facility-manager approvals /facility/manage. Every /facility/* path is a
// real app route (facility/[id], manage, apply, check-in, deals, add), but the
// shared resolver had no root for it, so those notices opened nothing.
const APP_NATIVE_PREFIXES = ['/(tabs)', '/director', '/facility'];

function mobileNotificationLink(link: string): string | null {
  if (link === '/dashboard') return '/(tabs)';
  const resolved = resolveExternalUrl(link);
  if (resolved) return resolved.href;
  const path = link.split('?')[0];
  if (APP_NATIVE_PREFIXES.some(prefix => path === prefix || path.startsWith(`${prefix}/`))) return link;
  return null;
}

// ─── Empty state ──────────────────────────────────────────────────────────────

function EmptyState({ icon, title, sub }: { icon: string; title: string; sub: string }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={s.empty}>
      <Ionicons name={icon as never} size={40} color={th.textSecondary} />
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptySub}>{sub}</Text>
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function InvitesScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { profile } = useProfile();
  const [tab, setTab]             = useState<TabKey>('received');
  const [gameInvites, setGameInvites] = useState<ReceivedPlayEventInvite[]>([]);
  const [receivedHistory, setReceivedHistory] = useState<ReceivedPlayEventInvite[]>([]);
  const [groupInvites, setGroupInvites] = useState<ReceivedGroupInviteDetails[]>([]);
  const [groupInviteHistory, setGroupInviteHistory] = useState<ReceivedGroupInviteDetails[]>([]);
  const [sentInvites, setSentInvites] = useState<SentPlayEventInvite[]>([]);
  const [sentGroupInvites, setSentGroupInvites] = useState<SentGroupInviteDetails[]>([]);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const refreshNotifications = useCallback((): Promise<number> => {
    if (!user?.id) { setNotifications([]); return Promise.resolve(0); }
    return fetchNotifications(user.id).then(list => {
      setNotifications(list);
      return list.filter(n => !n.readAt).length;
    });
  }, [user?.id]);

  const refreshReceivedInvites = useCallback((): Promise<number> => {
    if (!user?.id) { setGameInvites([]); setReceivedHistory([]); return Promise.resolve(0); }
    return fetchReceivedInvites(user.id).then(invites => {
      const pending = invites.filter(i => i.status === 'pending');
      setGameInvites(pending);
      setReceivedHistory(invites.filter(i => i.status !== 'pending'));
      return pending.length;
    });
  }, [user?.id]);

  const refreshReceivedGroupInvites = useCallback((): Promise<number> => {
    if (!user?.id) { setGroupInvites([]); setGroupInviteHistory([]); return Promise.resolve(0); }
    return fetchReceivedGroupInvites(user.id)
      .then(invites => {
        const pending = invites.filter(i => i.status === 'pending');
        setGroupInvites(pending);
        setGroupInviteHistory(invites.filter(i => i.status !== 'pending'));
        return pending.length;
      })
      .catch(() => {
        setGroupInvites([]);
        setGroupInviteHistory([]);
        return 0;
      });
  }, [user?.id]);

  const refreshSentInvites = useCallback(() => {
    if (!user?.id) { setSentInvites([]); return; }
    fetchSentInvites(user.id).then(setSentInvites);
  }, [user?.id]);

  const refreshSentGroupInvites = useCallback(() => {
    if (!user?.id) { setSentGroupInvites([]); return; }
    fetchSentGroupInvites(user.id)
      .then(setSentGroupInvites)
      .catch(() => setSentGroupInvites([]));
  }, [user?.id]);

  // The home "Invitations" tile counts every unread notification, but this
  // screen opened on Received, which lists only game and group invitations — so
  // a new match showed a count and an empty tab (2026-10-02). On the first visit,
  // when nothing is waiting in Received but something unread is in Activity,
  // open Activity. Decided once; later refocuses leave the chosen tab alone.
  const tabDecided = useRef(false);
  const receivedBadge = gameInvites.length + groupInvites.length;
  const activityBadge = notifications.filter(n => !n.readAt).length;

  useFocusEffect(useCallback(() => {
    const invitesPending = Promise.all([refreshReceivedInvites(), refreshReceivedGroupInvites()]);
    refreshSentInvites();
    refreshSentGroupInvites();
    const unread = refreshNotifications();
    if (!tabDecided.current) {
      Promise.all([invitesPending, unread])
        .then(([[games, groups], unreadCount]) => {
          if (tabDecided.current) return;
          tabDecided.current = true;
          if (games + groups === 0 && unreadCount > 0) setTab('activity');
        })
        .catch(() => { tabDecided.current = true; });
    }
  }, [refreshReceivedInvites, refreshReceivedGroupInvites, refreshSentInvites, refreshSentGroupInvites, refreshNotifications]));

  async function handleMarkAllRead() {
    if (!user?.id) return;
    const hasUnread = notifications.some(n => !n.readAt);
    if (!hasUnread) return;
    const now = new Date().toISOString();
    setNotifications(prev => prev.map(n => (n.readAt ? n : { ...n, readAt: now })));
    await markAllNotificationsRead(user.id);
  }

  async function handleOpenNotification(notification: AppNotification) {
    if (!notification.readAt) {
      setNotifications(prev => prev.map(n => (n.id === notification.id ? { ...n, readAt: new Date().toISOString() } : n)));
      markNotificationRead(notification.id);
    }
    const href = notification.link ? mobileNotificationLink(notification.link) : null;
    if (href) router.push(href as never);
  }

  async function handleAcceptGameInvite(invite: ReceivedPlayEventInvite) {
    if (!user?.id) return;
    setRespondingId(invite.id);
    try {
      await acceptPlayEventInvite(invite, user.id, profile?.full_name ?? 'Player', user.email ?? '');
      setGameInvites(prev => prev.filter(i => i.id !== invite.id));
      refreshReceivedInvites();
      markNotificationReadByKey(`play-event-invite/${invite.id}`).then(refreshNotifications);
    } catch (err) {
      Alert.alert('Could not join', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setRespondingId(null);
    }
  }

  async function handleDeclineGameInvite(invite: ReceivedPlayEventInvite) {
    setRespondingId(invite.id);
    try {
      await declinePlayEventInvite(invite.id);
      setGameInvites(prev => prev.filter(i => i.id !== invite.id));
      refreshReceivedInvites();
      markNotificationReadByKey(`play-event-invite/${invite.id}`).then(refreshNotifications);
    } finally {
      setRespondingId(null);
    }
  }

  async function handleAcceptGroupInvite(invite: ReceivedGroupInviteDetails) {
    setRespondingId(invite.id);
    try {
      await acceptGroupInvite(invite);
      setGroupInvites(prev => prev.filter(i => i.id !== invite.id));
      refreshReceivedGroupInvites();
      markNotificationReadByKey(`group-invite/${invite.id}`).then(refreshNotifications);
      if (invite.group_id) router.push(`/groups/${invite.group_id}` as never);
    } catch (err) {
      Alert.alert('Could not join group', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setRespondingId(null);
    }
  }

  async function handleDeclineGroupInvite(invite: ReceivedGroupInviteDetails) {
    setRespondingId(invite.id);
    try {
      await declineGroupInvite(invite.id);
      setGroupInvites(prev => prev.filter(i => i.id !== invite.id));
      refreshReceivedGroupInvites();
      markNotificationReadByKey(`group-invite/${invite.id}`).then(refreshNotifications);
    } finally {
      setRespondingId(null);
    }
  }

  async function handleCancelSentInvite(inviteId: string) {
    setCancellingId(inviteId);
    try {
      await cancelPlayEventInvite(inviteId);
      refreshSentInvites();
    } finally {
      setCancellingId(null);
    }
  }

  async function handleCancelSentGroupInvite(inviteId: string) {
    setCancellingId(inviteId);
    try {
      await cancelGroupInvite(inviteId);
      refreshSentGroupInvites();
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* ── Header ── */}
      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. On the root, the status-bar
          strip takes the root's page grey and the header reads as a band
          floating below it. Pattern and rationale from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Activity</Text>
        <TouchableOpacity
          style={s.backBtn}
          activeOpacity={0.7}
          onPress={() => {
            Alert.alert('Mark all as read?', 'This clears the unread dot on every notification.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Mark All Read', onPress: handleMarkAllRead },
            ]);
          }}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={th.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* ── Tab bar ── */}
      <View style={s.tabBar}>
        {(['received', 'sent', 'activity'] as TabKey[]).map((t) => {
          // Where the new items are, without tapping each tab (owner,
          // 2026-10-02): Received = invitations awaiting an answer, Activity =
          // unread notifications, Sent = none (nothing there is new to you).
          // An unanswered game invite also has a notification, so it can count
          // in both; each tab honestly shows what is in it (owner's call).
          const label = t === 'received' ? 'Received' : t === 'sent' ? 'Sent' : 'Activity';
          const count = t === 'received' ? receivedBadge : t === 'activity' ? activityBadge : 0;
          return (
            <TouchableOpacity
              key={t}
              style={s.tabItem}
              onPress={() => setTab(t)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t }}
              accessibilityLabel={count > 0 ? `${label}, ${count} new` : label}
            >
              <View style={s.tabLabelRow}>
                <Text style={[s.tabLabel, tab === t && s.tabLabelActive]}>{label}</Text>
                {count > 0 && (
                  <View style={s.tabBadge}>
                    <Text style={s.tabBadgeText}>{count > 9 ? '9+' : count}</Text>
                  </View>
                )}
              </View>
              {tab === t && <View style={s.tabUnderline} />}
            </TouchableOpacity>
          );
        })}
      </View>
      <View style={s.tabDivider} />

      {/* ── Content ── */}
      {tab === 'received' ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
        >
          {gameInvites.length > 0 && (
            <>
              <Text style={s.sectionLabel}>Game Invites</Text>
              {gameInvites.map((inv) => (
                <GameInviteCard
                  key={inv.id}
                  invite={inv}
                  busy={respondingId === inv.id}
                  onAccept={() => handleAcceptGameInvite(inv)}
                  onDecline={() => handleDeclineGameInvite(inv)}
                />
              ))}
            </>
          )}

          {groupInvites.length > 0 && (
            <>
              <Text style={[s.sectionLabel, gameInvites.length > 0 && { marginTop: 24 }]}>Group Invites</Text>
              {groupInvites.map((inv) => (
                <GroupInviteCard
                  key={inv.id}
                  invite={inv}
                  busy={respondingId === inv.id}
                  onAccept={() => handleAcceptGroupInvite(inv)}
                  onDecline={() => handleDeclineGroupInvite(inv)}
                />
              ))}
            </>
          )}

          {receivedHistory.length > 0 && (
            <>
              <Text style={[s.sectionLabel, (gameInvites.length > 0 || groupInvites.length > 0) && { marginTop: 24 }]}>Older</Text>
              <View style={s.card}>
                {receivedHistory.map((inv, i) => (
                  <InviteRow
                    key={inv.id}
                    invite={mapReceivedToInvite(inv)}
                    last={i === receivedHistory.length - 1}
                  />
                ))}
              </View>
            </>
          )}

          {groupInviteHistory.length > 0 && (
            <>
              <Text style={[s.sectionLabel, (gameInvites.length > 0 || groupInvites.length > 0 || receivedHistory.length > 0) && { marginTop: 24 }]}>Older Group Invites</Text>
              <View style={s.card}>
                {groupInviteHistory.map((inv, i) => (
                  <InviteRow
                    key={inv.id}
                    invite={mapReceivedGroupToInvite(inv)}
                    last={i === groupInviteHistory.length - 1}
                  />
                ))}
              </View>
            </>
          )}

          {gameInvites.length === 0 && groupInvites.length === 0 && receivedHistory.length === 0 && groupInviteHistory.length === 0 && (
            <EmptyState
              icon="mail-outline"
              title="No invitations yet."
              sub="Game and group invitations from other players will appear here."
            />
          )}
        </ScrollView>
      ) : tab === 'sent' ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
        >
          {sentInvites.length > 0 && (
            <>
              <Text style={s.sectionLabel}>Game Invites</Text>
              <View style={s.card}>
                {sentInvites.map((inv, i) => (
                  <InviteRow
                    key={inv.id}
                    invite={mapSentToInvite(inv)}
                    last={i === sentInvites.length - 1}
                    onCancel={inv.status === 'pending' ? () => handleCancelSentInvite(inv.id) : undefined}
                    cancelling={cancellingId === inv.id}
                  />
                ))}
              </View>
            </>
          )}

          {sentGroupInvites.length > 0 && (
            <>
              <Text style={[s.sectionLabel, sentInvites.length > 0 && { marginTop: 24 }]}>Group Invites</Text>
              <View style={s.card}>
                {sentGroupInvites.map((inv, i) => (
                  <InviteRow
                    key={inv.id}
                    invite={mapSentGroupToInvite(inv)}
                    last={i === sentGroupInvites.length - 1}
                    onCancel={inv.status === 'pending' ? () => handleCancelSentGroupInvite(inv.id) : undefined}
                    cancelling={cancellingId === inv.id}
                  />
                ))}
              </View>
            </>
          )}

          {sentInvites.length === 0 && sentGroupInvites.length === 0 && (
            <EmptyState
              icon="paper-plane-outline"
              title="No invitations sent."
              sub="Invitations you send will appear here."
            />
          )}
        </ScrollView>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
        >
          {notifications.length > 0 ? (
            <View style={s.card}>
              {notifications.map((n, i) => (
                <NotificationRow
                  key={n.id}
                  notification={n}
                  last={i === notifications.length - 1}
                  onPress={() => handleOpenNotification(n)}
                />
              ))}
            </View>
          ) : (
            <EmptyState
              icon="notifications-outline"
              title="No activity yet."
              sub="Updates about your wallet, tournaments, and account will appear here."
            />
          )}
        </ScrollView>
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 8, paddingVertical: 12, backgroundColor: th.surface,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  // Tab bar
  tabBar: {
    flexDirection: 'row', backgroundColor: th.surface,
    paddingHorizontal: 20,
  },
  tabItem: {
    flex: 1, alignItems: 'center', paddingVertical: 12, position: 'relative',
  },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabLabel: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  // Same bubble as the home Invitations tile.
  tabBadge: {
    minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
    backgroundColor: th.danger, alignItems: 'center', justifyContent: 'center',
  },
  tabBadgeText: { color: fixedColors.onStatus, fontSize: 10, fontWeight: '800' },
  tabLabelActive: { color: th.accent },
  tabUnderline: {
    position: 'absolute', bottom: 0, left: 24, right: 24,
    height: 2.5, backgroundColor: th.accent, borderRadius: 2,
  },
  tabDivider: { height: StyleSheet.hairlineWidth, backgroundColor: th.border },

  // Scroll
  scroll: { padding: 16 },

  // Section label
  sectionLabel: {
    color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing,
    marginBottom: 10,
  },

  // New invite card
  newCard: {
    backgroundColor: th.surface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.border,
    padding: 14, marginBottom: 8,
  },
  newCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 10 },
  newCardNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 },
  newCardName: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', flex: 1 },
  newCardType: { color: th.accent, fontSize: text.caption.size, fontWeight: '500' },

  newCardDetails: { gap: 6, paddingLeft: 58 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  detailText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  detailLink: { color: th.accent, fontWeight: '700' },
  detailTextFlex: { flex: 1, flexShrink: 1 },

  // Compact card group
  card: {
    backgroundColor: th.surface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 12, gap: 12,
  },
  rowName: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', marginBottom: 2 },
  rowType: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  rowRight: { alignItems: 'flex-end', gap: 5 },
  rowDate: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  cancelLink: { color: th.accent, fontSize: text.link.size, fontWeight: '700' },

  divider: { height: StyleSheet.hairlineWidth, backgroundColor: th.border, marginLeft: 68 },

  // Status chip
  chip: { borderRadius: shape.pill, paddingHorizontal: 10, paddingVertical: 3 },
  chipText: { fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },

  // Avatar fallback
  avatarFallback: {
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },

  // Empty state
  empty: {
    alignItems: 'center', justifyContent: 'center',
    paddingTop: 80, paddingHorizontal: 32, gap: 12,
  },
  emptyTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', textAlign: 'center' },
  emptySub: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500', textAlign: 'center', lineHeight: 20 },

  // Game invite actions (real play_event_invites)
  // The buttons sat directly against the location row.
  gameInviteActions: { flexDirection: 'row', gap: 8, paddingLeft: 58, marginTop: spacing.lg },
  declineBtn: {
    flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: shape.cta,
    borderWidth: 1.5, borderColor: th.border,
  },
  declineBtnText: { color: th.textSecondary, fontSize: text.action.size, fontWeight: '800' },
  acceptBtn: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: shape.cta,
    backgroundColor: th.primary,
  },
  acceptBtnText: { color: th.onPrimary, fontSize: text.action.size, fontWeight: '800' },

  // Activity / notifications feed
  notifRow: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingHorizontal: 14, paddingVertical: 12, gap: 12,
  },
  notifIcon: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: th.background,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  notifIconUnread: { backgroundColor: th.accentBg },
  notifTitle: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginBottom: 2 },
  notifTitleUnread: { fontWeight: '800' },
  notifBody: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 18, marginBottom: 4 },
  notifTime: { color: th.textSecondary, fontSize: 11 },
  notifDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: th.accent, marginTop: 4 },
});

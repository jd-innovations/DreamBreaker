import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Image,
  Dimensions,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import EmojiPicker from 'rn-emoji-keyboard';
import { useThemedStyles, useTheme, type ThemeRoles, fixedColors as F } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { resolvePlayerRating, formatPlayerRating, type PlayerRating } from '@/lib/playerRating';
import { goBack } from '@/lib/navigation';
import { openPhotoViewer } from '@/lib/photoViewer';
import {
  ReactionPills, AttachmentOptionsSheet, FileAttachmentRow, ChatPhoto,
} from '@/components';
import { supabase } from '@/lib/supabase';
import { useSession } from '@/hooks/useSession';
import { ReportUserSheet } from '@/components/safety/ReportUserSheet';
import {
  fetchMessages,
  sendMessage as sendMessageToDb,
  markConversationRead,
  getOrCreateTournamentConversation,
  subscribeToConversation,
  uploadMessageAttachment,
  type Message as DbMessage,
} from '@/lib/conversationService';
import {
  fetchReactions, addReaction, removeReaction, subscribeToReactions,
  type MessageReaction,
} from '@/lib/messageReactions';
import {
  pickImageFromCamera, pickImageFromLibrary, pickAnyFile,
  AttachmentPermissionError, type PickedAttachment,
} from '@/lib/attachmentPicker';

const { width: SW } = Dimensions.get('window');

// Theme-backed alias — brand values resolve from @/theme.

function ChatKeyboardAvoidingView({
  children,
  style,
}: {
  children: React.ReactNode;
  style: StyleProp<ViewStyle>;
}) {
  return (
    <KeyboardAvoidingView
      style={style}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={0}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

// ─── Shared group-chat styles (used by RealGroupChat) ─────────────────────────

const egStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },

  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 12, paddingVertical: 10, gap: 8,
    backgroundColor: th.surface,
  },
  backBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  iconCircle: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: th.accent, alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  headerInfo: { flex: 1, gap: 2 },
  hdrName: { color: th.textPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
  hdrMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hdrMetaText: { color: th.textSecondary, fontSize: 11, fontWeight: '500' },
  hdrDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: th.textSecondary },
  hdrActions: { flexDirection: 'row', gap: 6, flexShrink: 0 },
  hdrActionCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  headerBorder: { height: 1, backgroundColor: th.border },

  messageList: { flex: 1, backgroundColor: th.surface },
  messageContent: { paddingTop: 16, paddingHorizontal: 16 },

  dateSep: { alignItems: 'center', marginBottom: 16 },
  dateSepText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  systemRow: { alignItems: 'center', marginBottom: 14 },
  systemText: {
    color: th.textSecondary, fontSize: 11, fontWeight: '500',
    backgroundColor: th.background, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 4,
  },

  receivedRow: { flexDirection: 'row', marginBottom: 10, gap: 8, alignItems: 'flex-end' },
  msgAvatar: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  msgAvatarText: { color: F.onStatus, fontSize: 11, fontWeight: '800' },
  receivedGroup: { flex: 1, maxWidth: SW * 0.70, gap: 3 },
  authorName: { color: th.textSecondary, fontSize: 11, fontWeight: '700', marginBottom: 1 },
  receivedBubble: {
    backgroundColor: th.surfaceElevated, borderRadius: shape.card, borderTopLeftRadius: 4,
    paddingHorizontal: 14, paddingVertical: 10, alignSelf: 'flex-start',
  },
  receivedBubblePhoto: {
    borderRadius: shape.card, borderTopLeftRadius: 4, overflow: 'hidden', alignSelf: 'flex-start',
  },
  receivedText: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', lineHeight: 21 },

  sentRow: { alignItems: 'flex-end', marginBottom: 10 },
  sentGroup: { maxWidth: SW * 0.70, gap: 3 },
  sentBubble: {
    backgroundColor: th.primary, borderRadius: shape.card, borderTopRightRadius: 4,
    paddingHorizontal: 14, paddingVertical: 10, alignSelf: 'flex-end',
  },
  sentBubblePhoto: {
    borderRadius: shape.card, borderTopRightRadius: 4, overflow: 'hidden', alignSelf: 'flex-end',
  },
  // No fixed height: aspectRatio comes from ChatPhoto once the image reports
  // its real dimensions. backgroundColor fills the reserved box during load.
  msgPhoto: { width: SW * 0.55, backgroundColor: th.background },
  sentText: { color: th.onPrimary, fontSize: text.body.size, fontWeight: '500', lineHeight: 21 },
  sentMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  msgTime: { color: th.textSecondary, fontSize: 11, fontWeight: '400', marginTop: 2 },

  inputArea: {
    backgroundColor: th.surface,
    borderTopWidth: 1, borderTopColor: th.border,
    paddingTop: 10,
  },
  inputRow: {
    flexDirection: 'row', alignItems: 'flex-end',
    paddingHorizontal: 12, gap: 6, marginBottom: 10,
  },
  inputIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  inputBox: {
    flex: 1, backgroundColor: th.background,
    borderRadius: 22, borderWidth: 1, borderColor: th.border,
    paddingHorizontal: 14, paddingVertical: 9, minHeight: 40, maxHeight: 120,
  },
  inputText: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', padding: 0, lineHeight: 20 },
  sendBtn: { backgroundColor: th.background, borderRadius: 18, borderWidth: 1, borderColor: th.border },
  sendBtnActive: { backgroundColor: th.accent, borderColor: th.accent },
  quickRow: { paddingHorizontal: 12, gap: 8, paddingBottom: 4 },
  quickPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderWidth: 1.5, borderColor: th.border,
    borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7,
    backgroundColor: th.surface,
  },
  quickLabel: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
});

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 8, backgroundColor: th.surface },
  backBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  avatarWrap: { position: 'relative', flexShrink: 0 },
  avatar: { width: 52, height: 52, borderRadius: 26 },
  onlineDot: {
    position: 'absolute', bottom: 1, right: 1,
    width: 13, height: 13, borderRadius: 7,
    backgroundColor: F.online, borderWidth: 2, borderColor: th.surface,
  },
  headerInfo: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  hdrName: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  hdrMeta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hdrMetaText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  hdrDot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: th.textSecondary },
  onlinePip: { width: 8, height: 8, borderRadius: 4, backgroundColor: F.online },
  hdrOnline: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  partnerScorePill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: th.accentSurface, borderRadius: 20, borderWidth: 1, borderColor: th.accentBorder,
    paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start',
  },
  partnerScoreBar: { width: 3, height: 12, borderRadius: 1.5, backgroundColor: th.accent },
  partnerScoreText: { color: th.textSecondary, fontSize: 11, fontWeight: '600' },
  partnerScoreNum: { color: th.textPrimary,    fontSize: 11, fontWeight: '900' },
  hdrActions: { flexDirection: 'row', gap: 6, flexShrink: 0 },
  hdrAction: { alignItems: 'center', gap: 4 },
  hdrActionCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  hdrActionLabel: { color: th.textSecondary, fontSize: 10, fontWeight: '500' },
  headerBorder: { height: 1, backgroundColor: th.border },
  messageList: { flex: 1, backgroundColor: th.surface },
  messageContent: { paddingTop: 16, paddingHorizontal: 16 },
  dateSep: { alignItems: 'center', marginBottom: 16 },
  dateSepText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  receivedRow: { flexDirection: 'row', marginBottom: 12, gap: 8 },
  receivedAvatarSlot: { width: 34, flexShrink: 0, justifyContent: 'flex-end' },
  msgAvatar: { width: 34, height: 34, borderRadius: 17 },
  receivedGroup: { flex: 1, maxWidth: SW * 0.72, gap: 4 },
  receivedBubble: {
    backgroundColor: th.surfaceElevated, borderRadius: shape.card, borderTopLeftRadius: 4,
    paddingHorizontal: 14, paddingVertical: 10, alignSelf: 'flex-start',
  },
  receivedBubblePhoto: {
    borderRadius: shape.card, borderTopLeftRadius: 4, overflow: 'hidden', alignSelf: 'flex-start',
  },
  receivedText: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', lineHeight: 21 },
  sentRow: { alignItems: 'flex-end', marginBottom: 12 },
  sentGroup: { maxWidth: SW * 0.72, gap: 4 },
  sentBubble: {
    backgroundColor: th.primary, borderRadius: shape.card, borderTopRightRadius: 4,
    paddingHorizontal: 14, paddingVertical: 10, alignSelf: 'flex-end',
  },
  sentBubblePhoto: {
    borderRadius: shape.card, borderTopRightRadius: 4, overflow: 'hidden', alignSelf: 'flex-end',
  },
  // No fixed height: aspectRatio comes from ChatPhoto once the image reports
  // its real dimensions. backgroundColor fills the reserved box during load.
  msgPhoto: { width: SW * 0.55, backgroundColor: th.background },
  sentText: { color: th.onPrimary, fontSize: text.body.size, fontWeight: '500', lineHeight: 21 },
  sentMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  msgTime: { color: th.textSecondary, fontSize: 11, fontWeight: '400', marginTop: 2 },
  tournamentWrap: { marginBottom: 12, gap: 4 },
  inputArea: {
    backgroundColor: th.surface, borderTopWidth: 1, borderTopColor: th.border, paddingTop: 10,
  },
  inputRow: {
    flexDirection: 'row', alignItems: 'flex-end',
    paddingHorizontal: 12, gap: 6, marginBottom: 10,
  },
  inputIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  inputBox: {
    flex: 1, backgroundColor: th.background,
    borderRadius: 22, borderWidth: 1, borderColor: th.border,
    paddingHorizontal: 14, paddingVertical: 9, minHeight: 40, maxHeight: 120,
  },
  inputText: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', padding: 0, lineHeight: 20 },
  quickRow: { paddingHorizontal: 12, gap: 8, paddingBottom: 4 },
  quickPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    borderWidth: 1.5, borderColor: th.border,
    borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7,
    backgroundColor: th.surface,
  },
  quickLabel: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
});

// ─── Real partner DM (Supabase-backed conversation UUID) ─────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function RealDMScreen({ conversationId }: { conversationId: string }) {
  const s = useThemedStyles(sStyles);
  const rd = useThemedStyles(rdStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const router    = useRouter();
  const insets    = useSafeAreaInsets();
  // F4 fix (PERFORMANCE_REGRESSION_AUDIT.md): FlatList, not ScrollView — see
  // the render below. FlatList exposes the same scrollToEnd() this ref was
  // already using, so nothing else about the scroll-to-bottom behavior
  // changes.
  const scrollRef = useRef<FlatList<DbMessage>>(null);
  const { user }  = useSession();

  const [draft, setDraft]       = useState('');
  const [sending, setSending]   = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [attachmentSheetVisible, setAttachmentSheetVisible] = useState(false);
  const [partner, setPartner]   = useState<{ id: string; name: string; photoUri?: string; rating?: PlayerRating } | null>(null);
  const [messages, setMessages] = useState<DbMessage[]>([]);
  const [loading, setLoading]   = useState(true);
  const [msgError, setMsgError] = useState<string | null>(null);
  // True when the conversation row can't be found — either it genuinely
  // doesn't exist, or RLS is filtering it out because this user isn't a
  // participant. Both cases render the same generic not-found state
  // deliberately, so an unauthorized user can't distinguish "doesn't exist"
  // from "you don't have access" (that distinction would itself leak
  // conversation existence, which RLS is designed to hide).
  const [notFound, setNotFound] = useState(false);
  const [reactions, setReactions] = useState<MessageReaction[]>([]);
  const [reactingTo, setReactingTo] = useState<string | null>(null);
  const messageIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => { messageIdsRef.current = new Set(messages.map(m => m.id)); }, [messages]);

  // Load partner info once
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      const { data: conv, error } = await supabase
        .from('conversations')
        .select('participant_a, participant_b')
        .eq('id', conversationId)
        .maybeSingle();

      if (cancelled) return;

      if (error || !conv) {
        setNotFound(true);
        return;
      }

      const partnerId = conv.participant_a === user.id ? conv.participant_b : conv.participant_a;
      if (!partnerId) {
        setNotFound(true);
        return;
      }

      const { data: p } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, dupr, self_rating')
        .eq('id', partnerId)
        .single();

      if (!cancelled && p) {
        setPartner({
          id: partnerId,
          name: p.full_name,
          photoUri: p.avatar_url ?? undefined,
          rating: resolvePlayerRating(p.dupr, p.self_rating),
        });
      }
    })();
    return () => { cancelled = true; };
  }, [conversationId, user?.id]);

  // Load messages + mark read
  const loadMessages = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setMsgError(null);
    try {
      const data = await fetchMessages(conversationId);
      setMessages(data);
      fetchReactions(data.map(m => m.id)).then(setReactions);
      await markConversationRead(conversationId, user.id);
    } catch (e: unknown) {
      setMsgError(e instanceof Error ? e.message : 'Failed to load messages');
    } finally {
      setLoading(false);
    }
  }, [conversationId, user?.id]);

  useEffect(() => { loadMessages(); }, [loadMessages]);

  useEffect(() => {
    const unsubscribe = subscribeToReactions(
      (row) => {
        if (!messageIdsRef.current.has(row.message_id)) return;
        setReactions(prev => (
          prev.some(r => r.message_id === row.message_id && r.user_id === row.user_id && r.emoji === row.emoji)
            ? prev
            : [...prev, row]
        ));
      },
      (row) => {
        if (!messageIdsRef.current.has(row.message_id)) return;
        setReactions(prev => prev.filter(r => !(r.message_id === row.message_id && r.user_id === row.user_id && r.emoji === row.emoji)));
      },
    );
    return unsubscribe;
  }, []);

  async function handleToggleReaction(messageId: string, emoji: string) {
    if (!user?.id) return;
    const mine = reactions.some(r => r.message_id === messageId && r.user_id === user.id && r.emoji === emoji);
    if (mine) {
      setReactions(prev => prev.filter(r => !(r.message_id === messageId && r.user_id === user.id && r.emoji === emoji)));
      await removeReaction(messageId, user.id, emoji);
    } else {
      setReactions(prev => [...prev, { message_id: messageId, user_id: user.id, emoji }]);
      await addReaction(messageId, user.id, emoji);
    }
  }

  // Live-append messages sent by the other participant. Own sends are
  // appended optimistically in handleSend, so dedupe by id here.
  useEffect(() => {
    if (!user?.id) return;
    const unsubscribe = subscribeToConversation(conversationId, (msg) => {
      setMessages(prev => (prev.some(m => m.id === msg.id) ? prev : [...prev, msg]));
      if (msg.sender_id !== user.id) markConversationRead(conversationId, user.id);
    });
    return unsubscribe;
  }, [conversationId, user?.id]);

  // Scroll to bottom when messages change
  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 50);
    }
  }, [messages.length]);

  const handleSend = useCallback(async () => {
    if (!user?.id || !draft.trim() || sending) return;
    setSending(true);
    try {
      const sent = await sendMessageToDb(conversationId, user.id, draft);
      setMessages(prev => (prev.some(m => m.id === sent.id) ? prev : [...prev, sent]));
      setDraft('');
    } catch (e: unknown) {
      // Surface the failure; draft is preserved so the user can retry.
      Alert.alert('Could not send', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSending(false);
    }
  }, [conversationId, user?.id, draft, sending]);

  const sendAttachment = useCallback(async (picked: PickedAttachment | null) => {
    if (!picked || !user?.id) return;
    setUploadingPhoto(true);
    try {
      const url = await uploadMessageAttachment(conversationId, user.id, picked.uri, {
        fileName: picked.fileName, mimeType: picked.mimeType,
      });
      const sent = await sendMessageToDb(conversationId, user.id, '', {
        url, type: picked.kind, name: picked.fileName,
      });
      setMessages(prev => (prev.some(m => m.id === sent.id) ? prev : [...prev, sent]));
    } catch (e: unknown) {
      Alert.alert('Could not send', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setUploadingPhoto(false);
    }
  }, [conversationId, user?.id]);

  const handleTakePhoto = useCallback(async () => {
    try {
      await sendAttachment(await pickImageFromCamera());
    } catch (e: unknown) {
      const title = e instanceof AttachmentPermissionError ? 'Camera access needed' : 'Could not open camera';
      Alert.alert(title, e instanceof Error ? e.message : 'Please try again.');
    }
  }, [sendAttachment]);

  const handleChooseLibrary = useCallback(async () => {
    try {
      await sendAttachment(await pickImageFromLibrary());
    } catch (e: unknown) {
      const title = e instanceof AttachmentPermissionError ? 'Photo library access needed' : 'Could not open photo library';
      Alert.alert(title, e instanceof Error ? e.message : 'Please try again.');
    }
  }, [sendAttachment]);

  const handleChooseFile = useCallback(async () => {
    await sendAttachment(await pickAnyFile());
  }, [sendAttachment]);

  const name = partner?.name ?? '…';
  const [reportOpen, setReportOpen] = useState(false);

  if (notFound) {
    return <ConversationUnavailable insetsTop={insets.top} />;
  }

  return (
    <ChatKeyboardAvoidingView style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={26} color={th.textPrimary} />
        </TouchableOpacity>

        <View style={s.avatarWrap}>
          {partner?.photoUri
            ? <Image source={{ uri: partner.photoUri }} style={s.avatar} />
            : <View style={[s.avatar, { backgroundColor: th.background, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: th.border }]}>
                <Ionicons name="person" size={24} color={th.textSecondary} />
              </View>
          }
        </View>

        <View style={s.headerInfo}>
          <View style={s.nameRow}>
            <Text style={s.hdrName}>{name}</Text>
          </View>
          {/* Unrated partners show nothing rather than "0.0" or "Unrated" —
              a chat header is not the place to label someone. */}
          {partner?.rating != null && partner.rating.source !== 'none' && (
            <View style={s.hdrMeta}>
              <Ionicons name="speedometer-outline" size={13} color={th.accent} />
              <Text style={s.hdrMetaText}>{formatPlayerRating(partner.rating)}</Text>
            </View>
          )}
        </View>

        <View style={s.hdrActions}>
          <TouchableOpacity
            style={s.hdrAction}
            activeOpacity={0.7}
            onPress={() => partner && router.push(`/match/profile/${partner.id}` as never)}
          >
            <View style={s.hdrActionCircle}>
              <Ionicons name="person-outline" size={18} color={th.textSecondary} />
            </View>
            <Text style={s.hdrActionLabel}>Profile</Text>
          </TouchableOpacity>

          {/* 4.3. Reporting has to be reachable from the thread itself: being
              harassed in a DM and having to navigate elsewhere to report it is
              the moment a safety flow fails. Blocking already worked from
              Marketplace only, and reports did not exist for people at all. */}
          <TouchableOpacity
            style={s.hdrAction}
            activeOpacity={0.7}
            onPress={() => setReportOpen(true)}
            disabled={!partner}
            accessibilityRole="button"
            accessibilityLabel="Report this person"
          >
            <View style={s.hdrActionCircle}>
              <Ionicons name="flag-outline" size={18} color={th.textSecondary} />
            </View>
            <Text style={s.hdrActionLabel}>Report</Text>
          </TouchableOpacity>
        </View>
      </View>

      {partner && user?.id ? (
        <ReportUserSheet
          visible={reportOpen}
          onClose={() => setReportOpen(false)}
          reporterId={user.id}
          reportedId={partner.id}
          reportedName={partner.name}
          conversationId={conversationId}
          // Blocking hides this conversation (20260831040000), so staying here
          // would leave the user looking at a thread that no longer loads.
          onBlocked={() => goBack()}
        />
      ) : null}

      <View style={s.headerBorder} />

      {loading ? (
        <View style={rd.centered}>
          <ActivityIndicator size="large" color={th.accent} />
        </View>
      ) : msgError ? (
        <View style={rd.centered}>
          <Ionicons name="alert-circle-outline" size={36} color={th.textSecondary} />
          <Text style={rd.stateText}>{msgError}</Text>
          <TouchableOpacity onPress={loadMessages} style={{ marginTop: 8 }}>
            <Text style={{ color: th.accent, fontWeight: '600' }}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        // F4 fix: FlatList instead of a ScrollView + .map() over every message
        // — an unbounded, user-visible-as-slow list per the audit (F4). Only
        // rows near the viewport mount now, instead of the whole history at
        // once. extraData carries everything renderItem reads besides `msg`
        // itself (reactions, current user id, partner photo) so a row still
        // re-renders when one of those changes even though the message object
        // it's keyed on didn't — matching the old .map()'s always-re-render
        // behavior exactly, just windowed.
        <FlatList
          ref={scrollRef}
          data={messages}
          keyExtractor={(msg) => msg.id}
          extraData={[reactions, user?.id, partner?.photoUri]}
          style={s.messageList}
          contentContainerStyle={[s.messageContent, { paddingBottom: 16, flexGrow: 1 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={
            <View style={rd.centered}>
              <Ionicons name="chatbubble-outline" size={36} color={th.textSecondary} />
              <Text style={rd.stateText}>Start the conversation</Text>
            </View>
          }
          renderItem={({ item: msg }) => {
            const isSent = msg.sender_id === user?.id;
            const msgReactions = reactions.filter(r => r.message_id === msg.id);
            if (isSent) {
              return (
                <View style={s.sentRow}>
                  <View style={s.sentGroup}>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onLongPress={() => setReactingTo(msg.id)}
                      // Images only. A text bubble has nothing to expand, and giving
                      // it an onPress would swallow taps that currently fall through.
                      onPress={msg.attachment_type === 'image'
                        ? () => openPhotoViewer([msg.attachment_url!])
                        : undefined}
                      style={msg.attachment_type === 'image' ? s.sentBubblePhoto : s.sentBubble}
                    >
                      {msg.attachment_type === 'image' ? (
                        <ChatPhoto uri={msg.attachment_url!} style={s.msgPhoto} />
                      ) : msg.attachment_type === 'file' ? (
                        <FileAttachmentRow url={msg.attachment_url!} name={msg.attachment_name} onDark />
                      ) : (
                        <Text style={s.sentText}>{msg.body}</Text>
                      )}
                    </TouchableOpacity>
                    <ReactionPills
                      reactions={msgReactions}
                      currentUserId={user?.id}
                      onToggle={(emoji) => handleToggleReaction(msg.id, emoji)}
                      align="flex-end"
                    />
                    <View style={s.sentMeta}>
                      <Text style={s.msgTime}>{fmtTime(msg.created_at)}</Text>
                      {msg.read_at && (
                        <Ionicons name="checkmark-done" size={15} color={th.textPrimary} style={{ marginLeft: 4 }} />
                      )}
                    </View>
                  </View>
                </View>
              );
            }
            return (
              <View style={s.receivedRow}>
                <View style={s.receivedAvatarSlot}>
                  {partner?.photoUri
                    ? <Image source={{ uri: partner.photoUri }} style={s.msgAvatar} />
                    : <View style={[s.msgAvatar, { backgroundColor: th.background, borderWidth: 1, borderColor: th.border, alignItems: 'center', justifyContent: 'center' }]}>
                        <Ionicons name="person" size={16} color={th.textSecondary} />
                      </View>
                  }
                </View>
                <View style={s.receivedGroup}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onLongPress={() => setReactingTo(msg.id)}
                    onPress={msg.attachment_type === 'image'
                      ? () => openPhotoViewer([msg.attachment_url!])
                      : undefined}
                    style={msg.attachment_type === 'image' ? s.receivedBubblePhoto : s.receivedBubble}
                  >
                    {msg.attachment_type === 'image' ? (
                      <ChatPhoto uri={msg.attachment_url!} style={s.msgPhoto} />
                    ) : msg.attachment_type === 'file' ? (
                      <FileAttachmentRow url={msg.attachment_url!} name={msg.attachment_name} />
                    ) : (
                      <Text style={s.receivedText}>{msg.body}</Text>
                    )}
                  </TouchableOpacity>
                  <ReactionPills
                    reactions={msgReactions}
                    currentUserId={user?.id}
                    onToggle={(emoji) => handleToggleReaction(msg.id, emoji)}
                    align="flex-start"
                  />
                  <Text style={s.msgTime}>{fmtTime(msg.created_at)}</Text>
                </View>
              </View>
            );
          }}
        />
      )}

      <View style={[s.inputArea, { paddingBottom: insets.bottom + 6 }]}>
        <View style={s.inputRow}>
          <TouchableOpacity style={s.inputIcon} onPress={() => setAttachmentSheetVisible(true)} disabled={uploadingPhoto}>
            {uploadingPhoto
              ? <ActivityIndicator size="small" color={th.textSecondary} />
              : <Ionicons name="camera-outline" size={24} color={th.textSecondary} />
            }
          </TouchableOpacity>
          <View style={s.inputBox}>
            <TextInput
              style={s.inputText}
              placeholder={`Message ${name}…`}
              placeholderTextColor={th.textSecondary}
              value={draft}
              onChangeText={setDraft}
              multiline
              editable={!sending}
            />
          </View>
          <TouchableOpacity style={s.inputIcon}>
            <Ionicons name="happy-outline" size={24} color={th.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.inputIcon, rd.sendBtn, draft.trim().length > 0 && rd.sendBtnActive]}
            onPress={handleSend}
            disabled={!draft.trim() || sending}
            activeOpacity={0.75}
          >
            {sending
              ? <ActivityIndicator size="small" color={th.textPrimary} />
              : <Ionicons name="send" size={18} color={draft.trim() ? th.textPrimary : th.textSecondary} />
            }
          </TouchableOpacity>
        </View>
      </View>

      <EmojiPicker
        open={reactingTo !== null}
        onClose={() => setReactingTo(null)}
        onEmojiSelected={(e) => {
          const messageId = reactingTo;
          setReactingTo(null);
          if (messageId) handleToggleReaction(messageId, e.emoji);
        }}
      />

      <AttachmentOptionsSheet
        visible={attachmentSheetVisible}
        onClose={() => setAttachmentSheetVisible(false)}
        onTakePhoto={handleTakePhoto}
        onChooseLibrary={handleChooseLibrary}
        onChooseFile={handleChooseFile}
      />
    </ChatKeyboardAvoidingView>
  );
}

const rdStyles = (th: ThemeRoles) => StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  stateText: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500' },
  sendBtn: { backgroundColor: th.background, borderRadius: 18, borderWidth: 1, borderColor: th.border },
  sendBtnActive: { backgroundColor: th.accent, borderColor: th.accent },
});

// ─── Real tournament group chat (Supabase-backed contextual conversation) ────

function groupInitials(name: string): string {
  return name.split(' ').map(p => p[0] ?? '').join('').toUpperCase().slice(0, 2) || '··';
}

const GROUP_AVATAR_COLORS = ['#4A8C6F', '#3A6B9A', '#7A4F3A', '#2D5A3D', '#5A3A7A', '#0A1228'];
function groupColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return GROUP_AVATAR_COLORS[hash % GROUP_AVATAR_COLORS.length];
}

// Works for any Supabase-backed group conversation. Everything below the
// `convId` lookup is already generic -- only resolving that id and the header
// title were tournament-specific -- so `group` and `support` conversations
// render here too rather than needing a second implementation.
function RealGroupChat({
  tournamentId,
  conversationId,
  initialTitle,
}: {
  tournamentId?: string;
  conversationId?: string;
  initialTitle?: string;
}) {
  const eg = useThemedStyles(egStyles);
  const rd = useThemedStyles(rdStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets    = useSafeAreaInsets();
  // F4 fix: FlatList, not ScrollView — see the render below.
  const scrollRef = useRef<FlatList<DbMessage>>(null);
  const { user }  = useSession();

  const [convId, setConvId]     = useState<string | null>(null);
  const [title, setTitle]       = useState(initialTitle ?? 'Tournament Chat');
  const [messages, setMessages] = useState<DbMessage[]>([]);
  const [senders, setSenders]   = useState<Record<string, string>>({});
  const [draft, setDraft]       = useState('');
  const [sending, setSending]   = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [attachmentSheetVisible, setAttachmentSheetVisible] = useState(false);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState<string | null>(null);
  const [reactions, setReactions] = useState<MessageReaction[]>([]);
  const [reactingTo, setReactingTo] = useState<string | null>(null);
  const messageIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => { messageIdsRef.current = new Set(messages.map(m => m.id)); }, [messages]);

  // Tournament name for the header. Skipped when the screen was opened from a
  // conversation id, which supplies its own title.
  useEffect(() => {
    if (!tournamentId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('tournaments')
        .select('name')
        .eq('id', tournamentId)
        .maybeSingle();
      if (!cancelled && data?.name) setTitle(data.name);
    })();
    return () => { cancelled = true; };
  }, [tournamentId]);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const cid = conversationId
        ?? await getOrCreateTournamentConversation(tournamentId!, user.id);
      setConvId(cid);
      const data = await fetchMessages(cid);
      setMessages(data);
      fetchReactions(data.map(m => m.id)).then(setReactions);

      // Resolve sender display names for received (group) messages in one query.
      const ids = [...new Set(data.map(m => m.sender_id))].filter(sid => sid !== user.id);
      if (ids.length > 0) {
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', ids);
        const map: Record<string, string> = {};
        for (const p of profs ?? []) map[p.id] = p.full_name ?? 'Player';
        setSenders(map);
      }

      await markConversationRead(cid, user.id);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to load chat');
    } finally {
      setLoading(false);
    }
  }, [tournamentId, user?.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const unsubscribe = subscribeToReactions(
      (row) => {
        if (!messageIdsRef.current.has(row.message_id)) return;
        setReactions(prev => (
          prev.some(r => r.message_id === row.message_id && r.user_id === row.user_id && r.emoji === row.emoji)
            ? prev
            : [...prev, row]
        ));
      },
      (row) => {
        if (!messageIdsRef.current.has(row.message_id)) return;
        setReactions(prev => prev.filter(r => !(r.message_id === row.message_id && r.user_id === row.user_id && r.emoji === row.emoji)));
      },
    );
    return unsubscribe;
  }, []);

  async function handleToggleReaction(messageId: string, emoji: string) {
    if (!user?.id) return;
    const mine = reactions.some(r => r.message_id === messageId && r.user_id === user.id && r.emoji === emoji);
    if (mine) {
      setReactions(prev => prev.filter(r => !(r.message_id === messageId && r.user_id === user.id && r.emoji === emoji)));
      await removeReaction(messageId, user.id, emoji);
    } else {
      setReactions(prev => [...prev, { message_id: messageId, user_id: user.id, emoji }]);
      await addReaction(messageId, user.id, emoji);
    }
  }

  // Live-append messages from other tournament participants. Resolve the
  // sender's display name lazily if we haven't seen them yet.
  useEffect(() => {
    if (!user?.id || !convId) return;
    const unsubscribe = subscribeToConversation(convId, (msg) => {
      setMessages(prev => (prev.some(m => m.id === msg.id) ? prev : [...prev, msg]));
      if (msg.sender_id !== user.id) {
        markConversationRead(convId, user.id);
        setSenders(prev => {
          if (prev[msg.sender_id]) return prev;
          supabase.from('profiles').select('id, full_name').eq('id', msg.sender_id).maybeSingle()
            .then(({ data }) => {
              if (data?.full_name) setSenders(p => ({ ...p, [data.id]: data.full_name }));
            });
          return prev;
        });
      }
    });
    return unsubscribe;
  }, [convId, user?.id]);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 50);
    }
  }, [messages.length]);

  const handleSend = useCallback(async () => {
    if (!user?.id || !convId || !draft.trim() || sending) return;
    setSending(true);
    const body = draft.trim();
    setDraft('');
    try {
      const sent = await sendMessageToDb(convId, user.id, body);
      setMessages(prev => (prev.some(m => m.id === sent.id) ? prev : [...prev, sent]));
    } catch {
      setDraft(body); // restore so the user keeps their text
    } finally {
      setSending(false);
    }
  }, [convId, user?.id, draft, sending]);

  const sendAttachment = useCallback(async (picked: PickedAttachment | null) => {
    if (!picked || !user?.id || !convId) return;
    setUploadingPhoto(true);
    try {
      const url = await uploadMessageAttachment(convId, user.id, picked.uri, {
        fileName: picked.fileName, mimeType: picked.mimeType,
      });
      const sent = await sendMessageToDb(convId, user.id, '', {
        url, type: picked.kind, name: picked.fileName,
      });
      setMessages(prev => (prev.some(m => m.id === sent.id) ? prev : [...prev, sent]));
    } catch (e: unknown) {
      Alert.alert('Could not send', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setUploadingPhoto(false);
    }
  }, [convId, user?.id]);

  const handleTakePhoto = useCallback(async () => {
    try {
      await sendAttachment(await pickImageFromCamera());
    } catch (e: unknown) {
      const title = e instanceof AttachmentPermissionError ? 'Camera access needed' : 'Could not open camera';
      Alert.alert(title, e instanceof Error ? e.message : 'Please try again.');
    }
  }, [sendAttachment]);

  const handleChooseLibrary = useCallback(async () => {
    try {
      await sendAttachment(await pickImageFromLibrary());
    } catch (e: unknown) {
      const title = e instanceof AttachmentPermissionError ? 'Photo library access needed' : 'Could not open photo library';
      Alert.alert(title, e instanceof Error ? e.message : 'Please try again.');
    }
  }, [sendAttachment]);

  const handleChooseFile = useCallback(async () => {
    await sendAttachment(await pickAnyFile());
  }, [sendAttachment]);

  return (
    <ChatKeyboardAvoidingView style={[eg.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      {/* Header */}
      <View style={eg.header}>
        <TouchableOpacity style={eg.backBtn} onPress={() => goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={26} color={th.textPrimary} />
        </TouchableOpacity>
        <View style={eg.iconCircle}>
          <Ionicons name="trophy" size={20} color={th.textPrimary} />
        </View>
        <View style={eg.headerInfo}>
          <Text style={eg.hdrName} numberOfLines={1}>{title}</Text>
          <View style={eg.hdrMeta}>
            <Ionicons name="people-outline" size={11} color={th.textSecondary} />
            <Text style={eg.hdrMetaText}>Tournament group chat</Text>
          </View>
        </View>
      </View>
      <View style={eg.headerBorder} />

      {/* Messages */}
      {loading ? (
        <View style={rd.centered}>
          <ActivityIndicator size="large" color={th.accent} />
        </View>
      ) : error ? (
        <View style={rd.centered}>
          <Ionicons name="alert-circle-outline" size={36} color={th.textSecondary} />
          <Text style={rd.stateText}>{error}</Text>
          <TouchableOpacity onPress={load} style={{ marginTop: 8 }}>
            <Text style={{ color: th.accent, fontWeight: '600' }}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : !user ? (
        <View style={rd.centered}>
          <Ionicons name="lock-closed-outline" size={36} color={th.textSecondary} />
          <Text style={rd.stateText}>Sign in to view tournament chat</Text>
        </View>
      ) : (
        // F4 fix: FlatList instead of a ScrollView + .map() — same reasoning
        // as RealDMScreen above. extraData covers everything renderItem reads
        // besides `msg` itself (reactions, senders map, current user id).
        <FlatList
          ref={scrollRef}
          data={messages}
          keyExtractor={(msg) => msg.id}
          extraData={[reactions, senders, user.id]}
          style={eg.messageList}
          contentContainerStyle={[eg.messageContent, { paddingBottom: 16, flexGrow: 1 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={
            <View style={rd.centered}>
              <Ionicons name="chatbubble-outline" size={36} color={th.textSecondary} />
              <Text style={rd.stateText}>No messages yet. Start the conversation.</Text>
            </View>
          }
          renderItem={({ item: msg }) => {
            const isSent = msg.sender_id === user.id;
            const msgReactions = reactions.filter(r => r.message_id === msg.id);
            if (isSent) {
              return (
                <View style={eg.sentRow}>
                  <View style={eg.sentGroup}>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onLongPress={() => setReactingTo(msg.id)}
                      onPress={msg.attachment_type === 'image'
                        ? () => openPhotoViewer([msg.attachment_url!])
                        : undefined}
                      style={msg.attachment_type === 'image' ? eg.sentBubblePhoto : eg.sentBubble}
                    >
                      {msg.attachment_type === 'image' ? (
                        <ChatPhoto uri={msg.attachment_url!} style={eg.msgPhoto} />
                      ) : msg.attachment_type === 'file' ? (
                        <FileAttachmentRow url={msg.attachment_url!} name={msg.attachment_name} onDark />
                      ) : (
                        <Text style={eg.sentText}>{msg.body}</Text>
                      )}
                    </TouchableOpacity>
                    <ReactionPills
                      reactions={msgReactions}
                      currentUserId={user?.id}
                      onToggle={(emoji) => handleToggleReaction(msg.id, emoji)}
                      align="flex-end"
                    />
                    <View style={eg.sentMeta}>
                      <Text style={eg.msgTime}>{fmtTime(msg.created_at)}</Text>
                      {msg.read_at && (
                        <Ionicons name="checkmark-done" size={15} color={th.textPrimary} style={{ marginLeft: 4 }} />
                      )}
                    </View>
                  </View>
                </View>
              );
            }
            const authorName = senders[msg.sender_id] ?? 'Player';
            return (
              <View style={eg.receivedRow}>
                <View style={[eg.msgAvatar, { backgroundColor: groupColor(msg.sender_id) }]}>
                  <Text style={eg.msgAvatarText}>{groupInitials(authorName)}</Text>
                </View>
                <View style={eg.receivedGroup}>
                  <Text style={eg.authorName}>{authorName}</Text>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onLongPress={() => setReactingTo(msg.id)}
                    onPress={msg.attachment_type === 'image'
                      ? () => openPhotoViewer([msg.attachment_url!])
                      : undefined}
                    style={msg.attachment_type === 'image' ? eg.receivedBubblePhoto : eg.receivedBubble}
                  >
                    {msg.attachment_type === 'image' ? (
                      <ChatPhoto uri={msg.attachment_url!} style={eg.msgPhoto} />
                    ) : msg.attachment_type === 'file' ? (
                      <FileAttachmentRow url={msg.attachment_url!} name={msg.attachment_name} />
                    ) : (
                      <Text style={eg.receivedText}>{msg.body}</Text>
                    )}
                  </TouchableOpacity>
                  <ReactionPills
                    reactions={msgReactions}
                    currentUserId={user?.id}
                    onToggle={(emoji) => handleToggleReaction(msg.id, emoji)}
                    align="flex-start"
                  />
                  <Text style={eg.msgTime}>{fmtTime(msg.created_at)}</Text>
                </View>
              </View>
            );
          }}
        />
      )}

      {/* Input bar */}
      <View style={[eg.inputArea, { paddingBottom: insets.bottom + 6 }]}>
        <View style={eg.inputRow}>
          <TouchableOpacity style={eg.inputIcon} onPress={() => setAttachmentSheetVisible(true)} disabled={uploadingPhoto}>
            {uploadingPhoto
              ? <ActivityIndicator size="small" color={th.textSecondary} />
              : <Ionicons name="camera-outline" size={24} color={th.textSecondary} />
            }
          </TouchableOpacity>
          <View style={eg.inputBox}>
            <TextInput
              style={eg.inputText}
              placeholder="Message the group..."
              placeholderTextColor={th.textSecondary}
              value={draft}
              onChangeText={setDraft}
              editable={!sending}
              multiline
            />
          </View>
          <TouchableOpacity
            style={[eg.inputIcon, eg.sendBtn, draft.trim().length > 0 && eg.sendBtnActive]}
            onPress={handleSend}
            disabled={!draft.trim() || sending}
            activeOpacity={0.75}
          >
            {sending
              ? <ActivityIndicator size="small" color={th.textPrimary} />
              : <Ionicons name="send" size={18} color={draft.trim() ? th.textPrimary : th.textSecondary} />}
          </TouchableOpacity>
        </View>
      </View>

      <EmojiPicker
        open={reactingTo !== null}
        onClose={() => setReactingTo(null)}
        onEmojiSelected={(e) => {
          const messageId = reactingTo;
          setReactingTo(null);
          if (messageId) handleToggleReaction(messageId, e.emoji);
        }}
      />

      <AttachmentOptionsSheet
        visible={attachmentSheetVisible}
        onClose={() => setAttachmentSheetVisible(false)}
        onTakePhoto={handleTakePhoto}
        onChooseLibrary={handleChooseLibrary}
        onChooseFile={handleChooseFile}
      />
    </ChatKeyboardAvoidingView>
  );
}

// ─── Not-found / no-access state for conversation deep links ─────────────────
// Shown for malformed conversation ids and, from RealDMScreen, for a
// syntactically valid id that doesn't resolve to an accessible conversation.
// Renders no conversation data — real or fabricated.

function ConversationUnavailable({ insetsTop = 0 }: { insetsTop?: number }) {
  const rd = useThemedStyles(rdStyles);
  const { roles: th, statusBarStyle } = useTheme();
  return (
    <View style={[rd.centered, { flex: 1, backgroundColor: th.surface, paddingTop: insetsTop }]}>
      <StatusBar style={statusBarStyle} />
      <Ionicons name="alert-circle-outline" size={36} color={th.textSecondary} />
      <Text style={rd.stateText}>This conversation isn&apos;t available.</Text>
      <TouchableOpacity onPress={() => goBack()} style={{ marginTop: 8 }}>
        <Text style={{ color: th.accent, fontWeight: '600' }}>Go Back</Text>
      </TouchableOpacity>
    </View>
  );
}


// ─── Resolver for a bare /conversation/<uuid> ────────────────────────────────
//
// A bare UUID used to go straight to RealDMScreen, which assumes a 1-to-1 chat
// and reads participant_a/participant_b. Every other conversation type leaves
// both columns null, so the screen computed a null partner and rendered
// "This conversation isn't available" -- for conversations the user is a member
// of. At the time of writing that was 25 of 33 rows in production: 15
// play_event, 6 group, 3 support, 1 tournament. Only the 8 `direct` ones worked
// (item 5.3 case 20).
//
// The dispatch mirrors what the Chat tab already does when it has the related
// ids to hand ((tabs)/chat.tsx), so a deep link and an in-app tap land on the
// same screen instead of diverging.
function ConversationResolver({ conversationId }: { conversationId: string }) {
  const rd = useThemedStyles(rdStyles);
  const { roles: th } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useSession();
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'unavailable' }
    | { kind: 'direct' }
    | { kind: 'tournament'; tournamentId: string }
    | { kind: 'group'; title: string }
  >({ kind: 'loading' });

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;

    (async () => {
      const { data: conv, error } = await supabase
        .from('conversations')
        .select('participant_a, participant_b, conversation_type, related_play_event_id, related_tournament_id, title')
        .eq('id', conversationId)
        .maybeSingle();

      if (cancelled) return;

      // RLS already hides conversations the user cannot see, so a null row here
      // means "no such conversation, or not yours" -- both are unavailable.
      if (error || !conv) { setState({ kind: 'unavailable' }); return; }

      // A play event has a purpose-built chat surface at /community/[id]. Send
      // the user there rather than rendering a second, lesser copy of it.
      if (conv.related_play_event_id) {
        router.replace({
          pathname: '/community/[id]',
          params: { id: conv.related_play_event_id, tab: 'chat' },
        } as never);
        return;
      }

      if (conv.related_tournament_id) {
        setState({ kind: 'tournament', tournamentId: conv.related_tournament_id });
        return;
      }

      if (conv.participant_a && conv.participant_b) { setState({ kind: 'direct' }); return; }

      setState({
        kind: 'group',
        title: conv.title ?? (conv.conversation_type === 'support' ? 'Support' : 'Group Chat'),
      });
    })();

    return () => { cancelled = true; };
  }, [conversationId, user?.id]);

  if (state.kind === 'loading') {
    return (
      <View style={[rd.centered, { flex: 1, backgroundColor: th.surface, paddingTop: insets.top + 80 }]}>
        <ActivityIndicator color={th.textPrimary} />
      </View>
    );
  }
  if (state.kind === 'unavailable') return <ConversationUnavailable insetsTop={insets.top} />;
  if (state.kind === 'direct')      return <RealDMScreen conversationId={conversationId} />;
  if (state.kind === 'tournament')  return <RealGroupChat tournamentId={state.tournamentId} />;
  return <RealGroupChat conversationId={conversationId} initialTitle={state.title} />;
}

// ─── Root router ──────────────────────────────────────────────────────────────

export default function ConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const chatId  = id as string;

  // Real contextual tournament group chat: /conversation/tournament-<tournamentUuid>.
  // Anything that is not a real tournament or conversation UUID is unavailable;
  // there is no demo chat to fall back to.
  if (chatId?.startsWith('tournament-')) {
    const tournamentId = chatId.slice('tournament-'.length);
    if (UUID_RE.test(tournamentId)) {
      return <RealGroupChat tournamentId={tournamentId} />;
    }
    return <ConversationUnavailable />;
  }

  if (UUID_RE.test(chatId ?? '')) {
    // Which screen depends on the conversation's shape, which needs a query.
    return <ConversationResolver conversationId={chatId} />;
  }

  return <ConversationUnavailable />;
}

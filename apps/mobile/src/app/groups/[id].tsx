import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, Image, Dimensions, Animated, Easing, Alert,
  TextInput, ActivityIndicator, Share, Modal, Pressable, type AlertButton,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { ContextMenu, useContextMenu, type MenuItem } from '@/components/ContextMenu';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { fixedColors, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useSession } from '@/hooks/useSession';
import {
  fetchGroup, getMembership, joinGroup, leaveGroup, deleteGroup,
  fetchGroupEvents, fetchGroupFeed, createPost, createPhotoPost, createPoll, toggleLike, votePoll,
  markGroupRead,
  fetchComments, addComment, updatePost, deletePost, updateComment, deleteComment,
  fetchMembers, approveJoinRequest, declineJoinRequest,
  setMemberRole, removeMember, fetchGroupPhotos, uploadGroupPhoto, deleteGroupPhoto,
  reportContent, REPORT_REASONS,
  type Group, type GroupMember, type GroupFeedItem, type GroupComment,
  type GroupPostWithMeta, type GroupPhoto, type GroupRole, type ReportReason,
} from '@/lib/groupService';
import { openPhotoViewer, clampAspect } from '@/lib/photoViewer';
import { setPendingGroupId } from '@/lib/pendingGroupLink';
import { sendPartnerLike, hasSentPartnerLike, isPartnerMatch } from '@/lib/partnerLikes';
import { getOrCreateConversation } from '@/lib/conversationService';
import { useSupportContext } from '@/lib/support/supportContext';
import { shareEntity } from '@/lib/share';
import {
  acceptGroupInvite,
  fetchGroupInviteCandidates,
  fetchPendingGroupInviteForUser,
  sendGroupInvite,
  type GroupInviteCandidate,
  type ReceivedGroupInvite,
} from '@/lib/supabase/groupInvites';
import type { Tables } from '@shared/database.types';

const { width: SW } = Dimensions.get('window');
// Generous enough that the bottom-anchored name/meta/description/buttons
// stack never overflows above the banner's own height on narrow devices
// (0.42 was too tight — content alone could reach ~158pt, taller than the
// banner on a 360pt-wide phone even before adding safe-area headroom).
const BANNER_H   = SW * 0.62;
const PHOTO_SIZE = (SW - 32 - 8) / 3;


type Tab = 'Feed' | 'Events' | 'Members' | 'Photos';
const TABS: Tab[] = ['Feed', 'Events', 'Members', 'Photos'];

const FALLBACK_BANNER = 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?w=800&h=400&fit=crop&q=80';
const FALLBACK_EVENT_IMAGE = 'https://images.unsplash.com/photo-1554068865-24cecd4e34b8?w=400&h=200&fit=crop&q=80';

// ─── Feed photo sizing ────────────────────────────────────────────────────────
//
// A feed photo used to be a fixed 220pt box with resizeMode 'cover', which
// centre-cropped every portrait shot: a 9:16 phone screenshot lost roughly two
// thirds of its height before anyone could tap it. The card now takes the
// photo's own aspect ratio, clamped at both ends.
//
// The clamp is what keeps this from swinging the other way. On a ~343pt-wide
// card, 0.85 draws about 404pt tall and 2.2 about 156pt — tall enough to read,
// short enough that one post cannot own the whole viewport, and wide enough
// that a panorama is still a picture rather than a stripe. Shapes outside that
// range are still cropped, deliberately; the full frame is one tap away in the
// viewer, which renders `contain`.
const MIN_FEED_ASPECT = 0.85;
const MAX_FEED_ASPECT = 2.2;
const DEFAULT_FEED_ASPECT = 4 / 3;

const clampFeedAspect = (aspect: number) =>
  clampAspect(aspect, MIN_FEED_ASPECT, MAX_FEED_ASPECT, DEFAULT_FEED_ASPECT);

// ─── Context menu data ────────────────────────────────────────────────────────

const GROUP_MENU_MEMBER: MenuItem[] = [
  { icon: 'share-outline',         label: 'Share Group'          },
  { icon: 'person-add-outline',    label: 'Invite Members'       },
  { icon: 'add-circle-outline',    label: 'Create Event'          },
  { icon: 'notifications-outline', label: 'Manage Notifications'  },
  { icon: 'exit-outline',          label: 'Leave Group', danger: true },
];

const GROUP_MENU_ADMIN: MenuItem[] = [
  { icon: 'share-outline',      label: 'Share Group'    },
  { icon: 'person-add-outline', label: 'Invite Members' },
  { icon: 'add-circle-outline', label: 'Create Event'   },
  { icon: 'people-outline',     label: 'Manage Members' },
  { icon: 'settings-outline',   label: 'Group Settings' },
  { icon: 'trash-outline',      label: 'Delete Group', danger: true },
];

// ─── Report sheet ─────────────────────────────────────────────────────────────

function ReportSheet({
  visible, onClose, onSubmit,
}: {
  visible: boolean; onClose: () => void; onSubmit: (reason: ReportReason, notes: string) => void;
}) {
  const rs = useThemedStyles(rsStyles);
  const { roles: th } = useTheme();
  const [reason, setReason] = useState<ReportReason>('spam_or_inappropriate');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    setSubmitting(true);
    try {
      await onSubmit(reason, notes);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      {/* iOS: lift the sheet above the keyboard so the details box and Submit stay
          visible (reported 2026-12-06). Android pans on its own. Same pattern as
          SuggestEditSheet. The content scrolls if a small phone runs out of room. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={rs.backdrop} onPress={onClose}>
        <Pressable style={rs.sheet} onPress={(e) => e.stopPropagation()}>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} bounces={false}>
          <View style={rs.grabber} />
          <View style={rs.headerRow}>
            <Text style={rs.title}>Report Content</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={22} color={th.textPrimary} />
            </TouchableOpacity>
          </View>

          <Text style={rs.sectionLabel}>REASON</Text>
          {REPORT_REASONS.map((r, i) => (
            <TouchableOpacity
              key={r.value}
              style={[rs.reasonRow, i > 0 && rs.reasonRowBorder]}
              onPress={() => setReason(r.value)}
              activeOpacity={0.8}
            >
              <Text style={rs.reasonLabel}>{r.label}</Text>
              <View style={[rs.radio, reason === r.value && rs.radioActive]}>
                {reason === r.value && <View style={rs.radioDot} />}
              </View>
            </TouchableOpacity>
          ))}

          <TextInput
            style={rs.notesInput}
            placeholder="Additional details (optional)"
            placeholderTextColor={th.textSecondary}
            value={notes}
            onChangeText={setNotes}
            multiline
          />

          <TouchableOpacity style={rs.submitBtn} onPress={handleSubmit} activeOpacity={0.85} disabled={submitting}>
            {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={rs.submitText}>Submit Report</Text>}
          </TouchableOpacity>
          </ScrollView>
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const rsStyles = (th: ThemeRoles) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: th.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: th.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 28, flexShrink: 1,
  },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: th.border, alignSelf: 'center', marginBottom: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900' },
  sectionLabel: { color: th.textSecondary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing, marginBottom: 6 },
  reasonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12 },
  reasonRowBorder: { borderTopWidth: 1, borderTopColor: th.border },
  reasonLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500' },
  radio: {
    width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  radioActive: { borderColor: th.danger },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: th.danger },
  notesInput: {
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 12, paddingVertical: 10, color: th.textPrimary, fontSize: text.body.size, fontWeight: '500',
    minHeight: 60, marginTop: 12, marginBottom: 16,
  },
  submitBtn: { backgroundColor: th.danger, borderRadius: shape.cta, paddingVertical: 14, alignItems: 'center' },
  submitText: { color: fixedColors.onStatus, fontSize: text.actionLarge.size, fontWeight: '800' },
});

// ─── Feed tab ─────────────────────────────────────────────────────────────────

function CommentRow({
  comment, groupId, userId, onChanged, onReply, isReply = false,
}: {
  comment: GroupComment; groupId: string; userId: string; onChanged: () => void;
  onReply?: (comment: GroupComment) => void; isReply?: boolean;
}) {
  const ft = useThemedStyles(ftStyles);
  const fp = useThemedStyles(fpStyles);
  const { roles: th } = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(comment.body);
  const [body, setBody] = useState(comment.body);
  const [editedAt, setEditedAt] = useState(comment.edited_at);
  const [reportVisible, setReportVisible] = useState(false);
  const isMine = comment.author_id === userId;

  function handleMenu() {
    if (isMine) {
      Alert.alert('Comment', undefined, [
        { text: 'Edit', onPress: () => setEditing(true) },
        { text: 'Delete', style: 'destructive', onPress: handleDelete },
        { text: 'Cancel', style: 'cancel' },
      ]);
    } else {
      Alert.alert('Comment', undefined, [
        { text: 'Report', style: 'destructive', onPress: () => setReportVisible(true) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  }

  async function handleReportSubmit(reason: ReportReason, notes: string) {
    try {
      await reportContent({
        reporterId: userId, groupId, targetType: 'group_comment',
        targetId: comment.id, reportedUserId: comment.author_id, reason, notes,
      });
      setReportVisible(false);
      Alert.alert('Reported', 'Thanks — an admin will review this comment.');
    } catch (err: unknown) {
      Alert.alert('Could not submit report', err instanceof Error ? err.message : 'Please try again.');
    }
  }

  function handleDelete() {
    Alert.alert('Delete this comment?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await deleteComment(comment.id); onChanged(); } },
    ]);
  }

  async function handleSave() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    try {
      await updateComment(comment.id, trimmed);
      setBody(trimmed);
      setEditedAt(new Date().toISOString());
      setEditing(false);
    } catch {
      Alert.alert('Could not save changes');
    }
  }

  if (editing) {
    return (
      <View style={fp.editWrap}>
        <TextInput style={fp.editInput} value={draft} onChangeText={setDraft} multiline autoFocus />
        <View style={fp.editActions}>
          <TouchableOpacity onPress={() => { setEditing(false); setDraft(body); }}>
            <Text style={ft.pollComposerCancel}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={handleSave}>
            <Text style={ft.pollComposerSubmit}>Save</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[fp.commentCol, isReply && fp.commentColReply]}>
      <View style={fp.commentRow}>
        <View style={fp.commentBubble}>
          <Text style={fp.commentAuthor}>{comment.author?.full_name ?? 'Player'}</Text>
          <Text style={fp.commentBody}>{body}{editedAt ? <Text style={fp.commentEdited}> (edited)</Text> : null}</Text>
        </View>
        <TouchableOpacity onPress={handleMenu} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="ellipsis-horizontal" size={14} color={th.textSecondary} />
        </TouchableOpacity>
      </View>
      {!isReply && onReply && (
        <TouchableOpacity onPress={() => onReply(comment)} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}>
          <Text style={fp.commentReplyLink}>Reply</Text>
        </TouchableOpacity>
      )}
      <ReportSheet visible={reportVisible} onClose={() => setReportVisible(false)} onSubmit={handleReportSubmit} />
    </View>
  );
}

function FeedPostCard({
  item, groupId, userId, onChanged,
}: {
  item: GroupPostWithMeta; groupId: string; userId: string; onChanged: () => void;
}) {
  const ft = useThemedStyles(ftStyles);
  const fp = useThemedStyles(fpStyles);
  const { roles: th } = useTheme();
  const [liking, setLiking] = useState(false);
  const [liked, setLiked] = useState(item.likedByMe);
  const [likeCount, setLikeCount] = useState(item.likeCount);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<GroupComment[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [replyTo, setReplyTo] = useState<GroupComment | null>(null);
  const [votedOption, setVotedOption] = useState<string | null>(
    item.pollOptions.find(o => o.votedByMe)?.id ?? null,
  );
  const [pollOptions, setPollOptions] = useState(item.pollOptions);
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(item.body ?? '');
  const [body, setBody] = useState(item.body);
  const [editedAt, setEditedAt] = useState(item.edited_at);
  const [reportVisible, setReportVisible] = useState(false);
  // Settles to the photo's real shape on load; until then the card reserves a
  // neutral landscape box rather than jumping up from zero height.
  const [imageAspect, setImageAspect] = useState(DEFAULT_FEED_ASPECT);
  const isMine = item.author.id === userId;

  function handleMenu() {
    const buttons: any[] = [{ text: 'Share', onPress: handleShare }];
    if (isMine && item.kind === 'post') buttons.push({ text: 'Edit', onPress: () => setEditing(true) });
    if (isMine) buttons.push({ text: 'Delete', style: 'destructive', onPress: handleDelete });
    if (!isMine) buttons.push({ text: 'Report', style: 'destructive', onPress: () => setReportVisible(true) });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(item.kind === 'poll' ? 'Poll' : 'Post', undefined, buttons);
  }

  function handleShare() {
    Share.share({ message: item.body || 'Check out this post on Pickleball App.' });
  }

  async function handleReportSubmit(reason: ReportReason, notes: string) {
    try {
      await reportContent({
        reporterId: userId, groupId, targetType: 'group_post',
        targetId: item.id, reportedUserId: item.author.id, reason, notes,
      });
      setReportVisible(false);
      Alert.alert('Reported', 'Thanks — an admin will review this post.');
    } catch (err: unknown) {
      Alert.alert('Could not submit report', err instanceof Error ? err.message : 'Please try again.');
    }
  }

  function handleDelete() {
    Alert.alert('Delete this post?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await deletePost(item.id); onChanged(); } },
    ]);
  }

  async function handleSaveEdit() {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    try {
      await updatePost(item.id, trimmed);
      setBody(trimmed);
      setEditedAt(new Date().toISOString());
      setEditing(false);
    } catch {
      Alert.alert('Could not save changes');
    }
  }

  async function handleLike() {
    if (liking) return;
    setLiking(true);
    const next = !liked;
    setLiked(next);
    setLikeCount(c => c + (next ? 1 : -1));
    try {
      await toggleLike(item.id, userId, liked);
    } catch {
      setLiked(liked);
      setLikeCount(item.likeCount);
    } finally {
      setLiking(false);
    }
  }

  async function toggleCommentsOpen() {
    const next = !showComments;
    setShowComments(next);
    if (next) {
      try { setComments(await fetchComments(item.id)); } catch { /* ignore */ }
    }
  }

  async function handleSendComment() {
    const body = commentDraft.trim();
    if (!body) return;
    setCommentDraft('');
    const parentId = replyTo?.id ?? null;
    setReplyTo(null);
    try {
      await addComment(item.id, userId, body, parentId);
      setComments(await fetchComments(item.id));
      onChanged();
    } catch {
      Alert.alert('Could not post comment');
    }
  }

  async function handleVote(optionId: string) {
    const prev = votedOption;
    setVotedOption(optionId);
    setPollOptions(opts => opts.map(o => ({
      ...o,
      voteCount: o.id === optionId ? o.voteCount + 1 : (o.id === prev ? Math.max(0, o.voteCount - 1) : o.voteCount),
    })));
    try {
      await votePoll(item.id, optionId, userId);
    } catch {
      Alert.alert('Could not vote');
    }
  }

  const totalVotes = pollOptions.reduce((a, o) => a + o.voteCount, 0);

  return (
    <View style={fp.card}>
      <View style={fp.header}>
        <View style={fp.avatarFallback}>
          {item.author.avatar_url ? (
            <Image source={{ uri: item.author.avatar_url }} style={fp.avatar} />
          ) : (
            <Ionicons name="person-outline" size={18} color={th.textSecondary} />
          )}
        </View>
        <View style={fp.authorInfo}>
          <Text style={fp.author}>{item.author.full_name}</Text>
          <Text style={fp.meta}>
            {new Date(item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
            {editedAt ? ' - Edited' : ''}
          </Text>
        </View>
        <TouchableOpacity onPress={handleMenu} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="ellipsis-horizontal" size={18} color={th.textSecondary} />
        </TouchableOpacity>
      </View>

      {item.kind === 'post' && editing && (
        <View style={fp.editWrap}>
          <TextInput
            style={fp.editInput}
            value={editDraft}
            onChangeText={setEditDraft}
            multiline
            autoFocus
          />
          <View style={fp.editActions}>
            <TouchableOpacity onPress={() => { setEditing(false); setEditDraft(body ?? ''); }}>
              <Text style={ft.pollComposerCancel}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleSaveEdit}>
              <Text style={ft.pollComposerSubmit}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {item.kind === 'post' && !editing && !!body && (
        <Text style={fp.content}>{body}</Text>
      )}

      {item.kind === 'post' && !!item.image_url && (
        <Pressable
          onPress={() => openPhotoViewer([item.image_url!], 0, body ?? undefined)}
          accessibilityRole="imagebutton"
          accessibilityLabel="Open photo full screen"
        >
          <Image
            source={{ uri: item.image_url }}
            style={[fp.postImage, { aspectRatio: imageAspect }]}
            resizeMode="cover"
            onLoad={(e) => {
              const src = e.nativeEvent.source;
              if (src?.width && src?.height) setImageAspect(clampFeedAspect(src.width / src.height));
            }}
          />
        </Pressable>
      )}

      {item.kind === 'poll' && (
        <View style={fp.pollCard}>
          <Text style={fp.pollQuestion}>{item.body}</Text>
          <View style={fp.pollOptions}>
            {pollOptions.map(opt => {
              const pct = totalVotes > 0 ? opt.voteCount / totalVotes : 0;
              const isVoted = votedOption === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[fp.pollOption, isVoted && fp.pollOptionVoted]}
                  onPress={() => handleVote(opt.id)}
                  activeOpacity={0.8}
                >
                  <View style={[fp.pollFill, { width: `${Math.round(pct * 100)}%` as any }]} />
                  <Text style={[fp.pollLabel, isVoted && fp.pollLabelVoted]}>{opt.label}</Text>
                  <Text style={fp.pollPct}>{Math.round(pct * 100)}%</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={fp.pollMeta}>{totalVotes} votes</Text>
        </View>
      )}

      <View style={fp.footer}>
        <TouchableOpacity style={fp.footerBtn} onPress={handleLike} disabled={liking}>
          <Ionicons name={liked ? 'thumbs-up' : 'thumbs-up-outline'} size={16} color={liked ? th.accent : th.textSecondary} />
          <Text style={[fp.footerText, liked && { color: th.accent }]}>{likeCount}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={fp.footerBtn} onPress={toggleCommentsOpen}>
          <Ionicons name="chatbubble-outline" size={16} color={th.textSecondary} />
          <Text style={fp.footerText}>{item.commentCount} Comments</Text>
        </TouchableOpacity>
      </View>

      {showComments && (
        <View style={fp.commentsWrap}>
          {comments.filter(c => !c.parent_comment_id).map(c => (
            <React.Fragment key={c.id}>
              <CommentRow
                comment={c}
                groupId={groupId}
                userId={userId}
                onChanged={async () => setComments(await fetchComments(item.id))}
                onReply={setReplyTo}
              />
              {comments.filter(r => r.parent_comment_id === c.id).map(r => (
                <CommentRow
                  key={r.id}
                  comment={r}
                  groupId={groupId}
                  userId={userId}
                  onChanged={async () => setComments(await fetchComments(item.id))}
                  isReply
                />
              ))}
            </React.Fragment>
          ))}
          {replyTo && (
            <View style={fp.replyingToRow}>
              <Text style={fp.replyingToText}>Replying to {replyTo.author?.full_name ?? 'Player'}</Text>
              <TouchableOpacity onPress={() => setReplyTo(null)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                <Ionicons name="close" size={14} color={th.textSecondary} />
              </TouchableOpacity>
            </View>
          )}
          <View style={fp.commentInputRow}>
            <TextInput
              style={fp.commentInput}
              placeholder={replyTo ? `Reply to ${replyTo.author?.full_name ?? 'Player'}...` : 'Write a comment...'}
              placeholderTextColor={th.textSecondary}
              value={commentDraft}
              onChangeText={setCommentDraft}
              onSubmitEditing={handleSendComment}
              returnKeyType="send"
            />
            <TouchableOpacity onPress={handleSendComment}>
              <Ionicons name="send" size={18} color={th.accent} />
            </TouchableOpacity>
          </View>
        </View>
      )}
      <ReportSheet visible={reportVisible} onClose={() => setReportVisible(false)} onSubmit={handleReportSubmit} />
    </View>
  );
}

function FeedEventCard({ event }: { event: Tables<'play_events'> }) {
  const fp = useThemedStyles(fpStyles);
  const { roles: th } = useTheme();
  const route =
    event.event_type === 'round_robin'     ? `/round-robin-created?id=${event.id}` :
    event.event_type === 'mini_tournament' ? `/mini-tournament-created?id=${event.id}` :
                                              `/quick-game-created?id=${event.id}`;
  return (
    <TouchableOpacity style={fp.card} activeOpacity={0.9} onPress={() => router.push(route as never)}>
      <View style={fp.header}>
        <View style={fp.avatarFallback}><Ionicons name="calendar-outline" size={18} color={th.accent} /></View>
        <View style={fp.authorInfo}>
          <Text style={fp.author}>New event created</Text>
          <Text style={fp.meta}>{new Date(event.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</Text>
        </View>
      </View>
      <View style={fp.eventCard}>
        <Image source={{ uri: event.cover_url ?? FALLBACK_EVENT_IMAGE }} style={fp.eventImage} resizeMode="cover" />
        <View style={fp.eventBody}>
          <Text style={fp.eventTitle}>{event.name}</Text>
          <View style={fp.eventRow}>
            <Ionicons name="calendar-outline" size={13} color={th.textSecondary} />
            <Text style={fp.eventMeta}>{event.event_date}</Text>
          </View>
          <View style={fp.eventRow}>
            <Ionicons name="location-outline" size={13} color={th.textSecondary} />
            <Text style={fp.eventMeta}>{event.venue_name ?? event.location}</Text>
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

function PollComposer({ onSubmit, onCancel }: { onSubmit: (q: string, opts: string[]) => void; onCancel: () => void }) {
  const ft = useThemedStyles(ftStyles);
  const { roles: th } = useTheme();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);

  return (
    <View style={ft.pollComposer}>
      <TextInput
        style={ft.pollComposerInput}
        placeholder="Ask a question..."
        placeholderTextColor={th.textSecondary}
        value={question}
        onChangeText={setQuestion}
      />
      {options.map((opt, i) => (
        <TextInput
          key={i}
          style={ft.pollComposerInput}
          placeholder={`Option ${i + 1}`}
          placeholderTextColor={th.textSecondary}
          value={opt}
          onChangeText={(t) => setOptions(prev => prev.map((o, idx) => idx === i ? t : o))}
        />
      ))}
      {options.length < 4 && (
        <TouchableOpacity onPress={() => setOptions(prev => [...prev, ''])}>
          <Text style={ft.pollComposerAdd}>+ Add option</Text>
        </TouchableOpacity>
      )}
      <View style={ft.pollComposerActions}>
        <TouchableOpacity onPress={onCancel}><Text style={ft.pollComposerCancel}>Cancel</Text></TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            const valid = options.filter(o => o.trim());
            if (!question.trim() || valid.length < 2) {
              Alert.alert('Poll needs a question and at least 2 options.');
              return;
            }
            onSubmit(question.trim(), valid);
          }}
        >
          <Text style={ft.pollComposerSubmit}>Post Poll</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function PhotoComposer({
  uri, onSubmit, onCancel, posting,
}: {
  uri: string; onSubmit: (caption: string) => void; onCancel: () => void; posting: boolean;
}) {
  const ft = useThemedStyles(ftStyles);
  const { roles: th } = useTheme();
  const [caption, setCaption] = useState('');

  return (
    <View style={ft.pollComposer}>
      <Image source={{ uri }} style={ft.photoComposerPreview} resizeMode="cover" />
      <TextInput
        style={ft.pollComposerInput}
        placeholder="Say something about this photo... (optional)"
        placeholderTextColor={th.textSecondary}
        value={caption}
        onChangeText={setCaption}
        multiline
      />
      <View style={ft.pollComposerActions}>
        <TouchableOpacity onPress={onCancel} disabled={posting}>
          <Text style={ft.pollComposerCancel}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onSubmit(caption)} disabled={posting}>
          {posting ? <ActivityIndicator size="small" color={th.accent} /> : <Text style={ft.pollComposerSubmit}>Post Photo</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

function FeedTab({ groupId, userId }: { groupId: string; userId: string }) {
  const ft = useThemedStyles(ftStyles);
  const et = useThemedStyles(etStyles);
  const { roles: th } = useTheme();
  const [items, setItems] = useState<GroupFeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [showPollComposer, setShowPollComposer] = useState(false);
  const [pendingPhotoUri, setPendingPhotoUri] = useState<string | null>(null);
  const [postingPhoto, setPostingPhoto] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await fetchGroupFeed(groupId, userId));
      // Opening the feed IS reading the group: clears the badge on the groups
      // list. Never awaited into the render path — a failed mark costs a stale
      // badge, a blocked render costs the screen.
      void markGroupRead(groupId);
    }
    finally { setLoading(false); }
  }, [groupId, userId]);

  useEffect(() => { load(); }, [load]);

  async function handlePost() {
    const body = draft.trim();
    if (!body || posting) return;
    setPosting(true);
    try {
      await createPost(groupId, userId, body);
      setDraft('');
      await load();
    } catch {
      Alert.alert('Could not post');
    } finally {
      setPosting(false);
    }
  }

  async function handleAddPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to add a photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.8,
    });
    if (result.canceled) return;
    setPendingPhotoUri(result.assets[0].uri);
  }

  async function handlePhotoSubmit(caption: string) {
    if (!pendingPhotoUri) return;
    setPostingPhoto(true);
    try {
      await createPhotoPost(groupId, userId, pendingPhotoUri, caption);
      setPendingPhotoUri(null);
      await load();
    } catch {
      Alert.alert('Could not upload photo');
    } finally {
      setPostingPhoto(false);
    }
  }

  async function handlePollSubmit(question: string, options: string[]) {
    try {
      await createPoll(groupId, userId, question, options);
      setShowPollComposer(false);
      await load();
    } catch {
      Alert.alert('Could not create poll');
    }
  }

  if (loading) {
    return <View style={ft.loading}><ActivityIndicator color={th.accent} /></View>;
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={ft.scroll}>
      <View style={ft.compose}>
        <TextInput
          style={ft.composeInput}
          placeholder="What's on your mind?"
          placeholderTextColor={th.textSecondary}
          value={draft}
          onChangeText={setDraft}
          multiline
        />
        <View style={ft.composeActions}>
          <TouchableOpacity style={ft.composeAction} onPress={handleAddPhoto}>
            <Ionicons name="image-outline" size={18} color={th.textSecondary} />
            <Text style={ft.composeActionText}>Photo</Text>
          </TouchableOpacity>
          <TouchableOpacity style={ft.composeAction} onPress={() => setShowPollComposer(v => !v)}>
            <Ionicons name="bar-chart-outline" size={18} color={th.textSecondary} />
            <Text style={ft.composeActionText}>Poll</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[ft.composeAction, !draft.trim() && ft.composeActionDisabled]}
            onPress={handlePost}
            disabled={!draft.trim() || posting}
          >
            {posting ? <ActivityIndicator size="small" color={th.accent} /> : (
              <>
                <Ionicons name="send-outline" size={18} color={draft.trim() ? th.accent : th.textSecondary} />
                <Text style={[ft.composeActionText, draft.trim() && { color: th.accent }]}>Post</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {showPollComposer && (
        <PollComposer onSubmit={handlePollSubmit} onCancel={() => setShowPollComposer(false)} />
      )}

      {pendingPhotoUri && (
        <PhotoComposer
          uri={pendingPhotoUri}
          onSubmit={handlePhotoSubmit}
          onCancel={() => setPendingPhotoUri(null)}
          posting={postingPhoto}
        />
      )}

      {items.length === 0 && (
        <View style={et.empty}>
          <Ionicons name="chatbubbles-outline" size={32} color={th.border} />
          <Text style={et.emptyTitle}>No posts yet</Text>
          <Text style={et.emptySub}>Be the first to post to this group.</Text>
        </View>
      )}

      {items.map(item => item.kind === 'post'
        ? <FeedPostCard key={`p-${item.post.id}`} item={item.post} groupId={groupId} userId={userId} onChanged={load} />
        : <FeedEventCard key={`e-${item.event.id}`} event={item.event} />,
      )}
    </ScrollView>
  );
}

const ftStyles = (th: ThemeRoles) => StyleSheet.create({
  loading: { paddingTop: 60, alignItems: 'center' },
  scroll: { paddingVertical: 12, gap: 12, paddingBottom: 100 },
  compose: {
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, padding: 14, gap: 10,
  },
  composeInput: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', minHeight: 40, paddingHorizontal: 4 },
  composeActions: { flexDirection: 'row', gap: 16, borderTopWidth: 1, borderTopColor: th.border, paddingTop: 10 },
  composeAction: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  composeActionDisabled: { opacity: 0.6 },
  composeActionText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  pollComposer: {
    backgroundColor: th.surface, borderRadius: shape.card, borderWidth: 1, borderColor: th.border,
    padding: 14, gap: 8,
  },
  photoComposerPreview: { width: '100%', height: 200, borderRadius: shape.panel },
  pollComposerInput: {
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 12, paddingVertical: 10, color: th.textPrimary, fontSize: text.body.size, fontWeight: '500',
  },
  pollComposerAdd: { color: th.accent, fontSize: text.action.size, fontWeight: '800' },
  pollComposerActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16, marginTop: 4 },
  pollComposerCancel: { color: th.textSecondary, fontSize: text.action.size, fontWeight: '800' },
  pollComposerSubmit: { color: th.accent, fontSize: text.action.size, fontWeight: '800' },
});

const fpStyles = (th: ThemeRoles) => StyleSheet.create({
  card: {
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, padding: 14, gap: 10,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  avatarFallback: {
    width: 38, height: 38, borderRadius: 19, backgroundColor: th.background,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  authorInfo: { flex: 1 },
  author: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  meta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  content: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', lineHeight: 21 },
  // No fixed height: aspectRatio is supplied per-photo at the call site once
  // the image reports its real dimensions. The background shows during load,
  // so the reserved box is never a bare white gap.
  postImage: { width: '100%', borderRadius: shape.panel, backgroundColor: th.border },
  editWrap: { gap: 8 },
  editInput: {
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 12, paddingVertical: 10, color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', minHeight: 60,
  },
  editActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16 },

  eventCard: { borderRadius: shape.panel, overflow: 'hidden', borderWidth: 1, borderColor: th.border },
  eventImage: { width: '100%', height: 120 },
  eventBody: { padding: 12, gap: 5 },
  eventTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  eventRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eventMeta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  pollCard: { gap: 10 },
  pollQuestion: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', lineHeight: 20 },
  pollOptions: { gap: 6 },
  pollOption: {
    position: 'relative', flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
    height: 40, borderRadius: shape.cta,
    borderWidth: 1.5, borderColor: th.border,
    paddingHorizontal: 12, overflow: 'hidden',
    backgroundColor: th.surface,
  },
  pollOptionVoted: { borderColor: th.accent },
  pollFill: {
    position: 'absolute', left: 0, top: 0, bottom: 0,
    backgroundColor: th.accentSurface, borderRadius: shape.cta,
  },
  pollLabel: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', zIndex: 1 },
  pollLabelVoted: { color: th.accent },
  pollPct: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', zIndex: 1 },
  pollMeta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  footer: { flexDirection: 'row', gap: 20, borderTopWidth: 1, borderTopColor: th.border, paddingTop: 10 },
  footerBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footerText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  commentsWrap: { gap: 8, borderTopWidth: 1, borderTopColor: th.border, paddingTop: 10 },
  commentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  commentBubble: { flex: 1, flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  commentAuthor: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  commentBody: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', flexShrink: 1 },
  commentEdited: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', fontStyle: 'italic' },
  commentCol: { gap: 2 },
  commentColReply: { marginLeft: 28 },
  commentReplyLink: { color: th.textSecondary, fontSize: text.link.size, fontWeight: '700', marginLeft: 4 },
  replyingToRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: th.background, borderRadius: shape.cta, paddingHorizontal: 10, paddingVertical: 6,
  },
  replyingToText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  commentInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  commentInput: {
    flex: 1, borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 12, paddingVertical: 8, color: th.textPrimary, fontSize: text.body.size, fontWeight: '500',
  },
});

// ─── Events tab ───────────────────────────────────────────────────────────────

function routeForEvent(ev: Tables<'play_events'>): string {
  switch (ev.event_type) {
    case 'round_robin':      return `/round-robin/${ev.id}/standings`;
    case 'mini_tournament':  return `/mini-tournament/${ev.id}/bracket`;
    default:                 return `/quick-game-created?id=${ev.id}`;
  }
}

function EventsTab({ groupId }: { groupId: string }) {
  const ft = useThemedStyles(ftStyles);
  const et = useThemedStyles(etStyles);
  const { roles: th } = useTheme();
  const [events, setEvents] = useState<Tables<'play_events'>[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    setLoading(true);
    fetchGroupEvents(groupId).then(rows => { if (!cancelled) setEvents(rows); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [groupId]));

  function handleCreateEvent() {
    setPendingGroupId(groupId);
    router.push('/play-pickleball' as never);
  }

  if (loading) return <View style={ft.loading}><ActivityIndicator color={th.accent} /></View>;

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingVertical: 12, gap: 12, paddingBottom: 100 }}
    >
      <TouchableOpacity style={et.createBtn} onPress={handleCreateEvent} activeOpacity={0.85}>
        <Ionicons name="add-circle-outline" size={20} color={th.accent} />
        <Text style={et.createBtnText}>Create Event for This Group</Text>
      </TouchableOpacity>

      {events.length === 0 && (
        <View style={et.empty}>
          <Ionicons name="calendar-outline" size={32} color={th.border} />
          <Text style={et.emptyTitle}>No events yet</Text>
          <Text style={et.emptySub}>Create the first event for this group.</Text>
        </View>
      )}

      {events.map(ev => {
        const dest = routeForEvent(ev);
        const isTournament = ev.event_type === 'mini_tournament';
        return (
          <TouchableOpacity
            key={ev.id}
            style={et.card}
            activeOpacity={0.92}
            onPress={() => router.push(dest as never)}
          >
            <Image source={{ uri: ev.cover_url ?? FALLBACK_EVENT_IMAGE }} style={et.image} resizeMode="cover" />
            <View style={et.body}>
              <View style={et.tagRow}>
                <View style={[et.tag, isTournament && et.tagTournament]}>
                  <Text style={[et.tagText, isTournament && et.tagTextTournament]}>
                    {ev.event_type === 'round_robin' ? 'Round Robin' : ev.event_type === 'mini_tournament' ? 'Tournament' : 'Open Play'}
                  </Text>
                </View>
              </View>
              <Text style={et.title}>{ev.name}</Text>
              <View style={et.row}>
                <Ionicons name="calendar-outline" size={13} color={th.textSecondary} />
                <Text style={et.meta}>
                  {new Date(`${ev.event_date}T${ev.start_time ?? '00:00:00'}`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                </Text>
              </View>
              <View style={et.row}>
                <Ionicons name="location-outline" size={13} color={th.textSecondary} />
                <Text style={et.meta}>{ev.venue_name ?? ev.location}</Text>
              </View>
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const etStyles = (th: ThemeRoles) => StyleSheet.create({
  createBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1.5, borderColor: th.accent, borderRadius: shape.cta,
    paddingVertical: 12, paddingHorizontal: 16, backgroundColor: th.accentSurface,
  },
  createBtnText: { color: th.accent, fontSize: text.action.size, fontWeight: '800' },
  card: {
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, overflow: 'hidden',
  },
  image: { width: '100%', height: 130 },
  body: { padding: 14, gap: 6 },
  tagRow: { flexDirection: 'row' },
  tag: { backgroundColor: th.accentSurface, borderRadius: shape.badge, paddingHorizontal: 8, paddingVertical: 3 },
  tagTournament: { backgroundColor: th.primary + '18' },
  tagText: { color: th.accent, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  tagTextTournament: { color: th.textPrimary },
  title: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  meta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  empty: {
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
    padding: 28, alignItems: 'center', gap: 8,
  },
  emptyTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  emptySub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center' },
});

// ─── Members tab ──────────────────────────────────────────────────────────────

type ConnectionStatus = 'unknown' | 'none' | 'pending' | 'connected';

function MemberRow({
  member, groupId, isAdmin, myUserId, onChanged,
}: {
  member: GroupMember; groupId: string; isAdmin: boolean; myUserId: string; onChanged: () => void;
}) {
  const mt = useThemedStyles(mtStyles);
  const { roles: th } = useTheme();
  const [busy, setBusy] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('unknown');

  const refreshConnectionStatus = useCallback(async () => {
    if (member.userId === myUserId) return;
    try {
      const matched = await isPartnerMatch(myUserId, member.userId);
      if (matched) {
        setConnectionStatus('connected');
        return;
      }
      const already = await hasSentPartnerLike(myUserId, member.userId);
      setConnectionStatus(already ? 'pending' : 'none');
    } catch {
      setConnectionStatus('none');
    }
  }, [member.userId, myUserId]);

  useEffect(() => {
    void refreshConnectionStatus();
  }, [refreshConnectionStatus]);

  async function handleConnect() {
    if (busy || connectionStatus === 'pending' || connectionStatus === 'connected') return;
    setBusy(true);
    try {
      const matched = await isPartnerMatch(myUserId, member.userId);
      if (matched) {
        setConnectionStatus('connected');
        Alert.alert('Already Connected', `You are already connected with ${member.name}.`);
        return;
      }
      const already = await hasSentPartnerLike(myUserId, member.userId);
      if (already) {
        setConnectionStatus('pending');
        Alert.alert('Request Pending', `Your connection request to ${member.name} is pending.`);
        return;
      }
      const { matched: newMatch } = await sendPartnerLike(myUserId, member.userId);
      setConnectionStatus(newMatch ? 'connected' : 'pending');
      Alert.alert(newMatch ? "It's a Match!" : 'Request Sent', newMatch
        ? `You and ${member.name} liked each other.`
        : `Connection request sent to ${member.name}.`);
    } catch {
      Alert.alert('Could not send request');
    } finally {
      setBusy(false);
    }
  }

  async function handleMessage() {
    try {
      const cid = await getOrCreateConversation(myUserId, member.userId);
      router.push(`/conversation/${cid}` as never);
    } catch {
      Alert.alert('Could not open conversation');
    }
  }

  const connectIcon = connectionStatus === 'connected'
    ? 'checkmark-circle-outline'
    : connectionStatus === 'pending'
      ? 'time-outline'
      : 'person-add-outline';
  const connectColor = connectionStatus === 'connected'
    ? th.success
    : connectionStatus === 'pending'
      ? th.accent
      : th.textPrimary;

  function handleManage() {
    const buttons: AlertButton[] = [];
    if (member.role === 'member') {
      buttons.push({ text: 'Make Admin', onPress: () => setMemberRole(groupId, member.userId, 'admin').then(onChanged) });
    } else if (member.role === 'admin') {
      buttons.push({ text: 'Remove Admin', onPress: () => setMemberRole(groupId, member.userId, 'member').then(onChanged) });
    }
    buttons.push({ text: 'Remove from Group', style: 'destructive', onPress: () => removeMember(groupId, member.userId).then(onChanged) });
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(member.name, undefined, buttons);
  }

  return (
    <View style={mt.card}>
      {member.avatarUrl ? (
        <Image source={{ uri: member.avatarUrl }} style={mt.avatar} />
      ) : (
        <View style={[mt.avatar, mt.avatarFallback]}><Ionicons name="person-outline" size={20} color={th.textSecondary} /></View>
      )}
      <View style={mt.info}>
        <View style={mt.nameRow}>
          <Text style={mt.name}>{member.name}</Text>
          {member.role !== 'member' && (
            <View style={mt.adminBadge}><Text style={mt.adminText}>{member.role === 'owner' ? 'Owner' : 'Admin'}</Text></View>
          )}
        </View>
        <Text style={mt.meta}>
          {member.dupr != null ? `DUPR ${member.dupr}` : member.selfRating ? `Self ${member.selfRating}` : 'Unrated'}
          {member.locationCity ? ` - ${member.locationCity}` : ''}
        </Text>
      </View>
      <View style={mt.actions}>
        {member.userId !== myUserId && (
          <>
            <TouchableOpacity
              style={[mt.actionBtn, connectionStatus === 'connected' && mt.connectedActionBtn]}
              onPress={handleConnect}
              disabled={busy || connectionStatus === 'pending' || connectionStatus === 'connected'}
              accessibilityLabel={connectionStatus === 'connected' ? 'Connected' : connectionStatus === 'pending' ? 'Connection request pending' : `Connect with ${member.name}`}
            >
              <Ionicons name={connectIcon} size={18} color={connectColor} />
            </TouchableOpacity>
            <TouchableOpacity style={mt.actionBtn} onPress={handleMessage}>
              <Ionicons name="chatbubble-outline" size={18} color={th.textPrimary} />
            </TouchableOpacity>
          </>
        )}
        {isAdmin && member.userId !== myUserId && member.role !== 'owner' && (
          <TouchableOpacity style={mt.actionBtn} onPress={handleManage}>
            <Ionicons name="ellipsis-horizontal" size={18} color={th.textPrimary} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

function MembersTab({ groupId, myUserId, isAdmin }: { groupId: string; myUserId: string; isAdmin: boolean }) {
  const ft = useThemedStyles(ftStyles);
  const mt = useThemedStyles(mtStyles);
  const { roles: th } = useTheme();
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'All' | 'Admins' | 'Members'>('All');

  const load = useCallback(async () => {
    try {
      setMembers(await fetchMembers(groupId));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (loading) return <View style={ft.loading}><ActivityIndicator color={th.accent} /></View>;

  const active = members.filter(m => m.status === 'active');
  const pending = members.filter(m => m.status === 'pending');
  const filters: ('All' | 'Admins' | 'Members')[] = ['All', 'Admins', 'Members'];
  const shown = filter === 'Admins'
    ? active.filter(m => m.role === 'admin' || m.role === 'owner')
    : filter === 'Members'
    ? active.filter(m => m.role === 'member')
    : active;

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 12, gap: 12, paddingBottom: 100 }}>
      {isAdmin && pending.length > 0 && (
        <View style={mt.pendingSection}>
          <Text style={mt.pendingTitle}>Join Requests ({pending.length})</Text>
          {pending.map(m => (
            <View key={m.userId} style={mt.pendingRow}>
              <Text style={mt.pendingName}>{m.name}</Text>
              <View style={mt.pendingActions}>
                <TouchableOpacity
                  style={mt.pendingApprove}
                  onPress={() => approveJoinRequest(groupId, m.userId).then(load)}
                >
                  <Text style={mt.pendingApproveText}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={mt.pendingDecline}
                  onPress={() => declineJoinRequest(groupId, m.userId).then(load)}
                >
                  <Text style={mt.pendingDeclineText}>Decline</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={mt.filterRow}>
        {filters.map(f => (
          <TouchableOpacity
            key={f}
            style={[mt.filterChip, filter === f && mt.filterChipActive]}
            onPress={() => setFilter(f)}
          >
            <Text style={[mt.filterText, filter === f && mt.filterTextActive]}>{f}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {shown.map(m => (
        <MemberRow key={m.userId} member={m} groupId={groupId} isAdmin={isAdmin} myUserId={myUserId} onChanged={load} />
      ))}
    </ScrollView>
  );
}

const mtStyles = (th: ThemeRoles) => StyleSheet.create({
  filterRow: { flexDirection: 'row', gap: 8 },
  filterChip: {
    borderRadius: shape.pill, borderWidth: 1.5, borderColor: th.border,
    paddingHorizontal: 14, paddingVertical: 7,
  },
  filterChipActive: { backgroundColor: th.primary, borderColor: th.primary },
  filterText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  filterTextActive: { color: th.onPrimary },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, padding: 12,
  },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  avatarFallback: { backgroundColor: th.background, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 3 },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  adminBadge: { backgroundColor: th.accentSurface, borderRadius: shape.badge, paddingHorizontal: 6, paddingVertical: 2 },
  adminText: { color: th.accent, fontSize: text.microLabel.size, fontWeight: '700' },
  meta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  actions: { flexDirection: 'row', gap: 4 },
  actionBtn: {
    width: 36, height: 36, borderRadius: 18,
    borderWidth: 1.5, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  connectedActionBtn: { backgroundColor: th.successBg, borderColor: th.success },
  pendingSection: {
    backgroundColor: th.accentSurface, borderRadius: shape.card, padding: 12, gap: 8,
  },
  pendingTitle: { color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing },
  pendingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pendingName: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', flex: 1 },
  pendingActions: { flexDirection: 'row', gap: 8 },
  pendingApprove: { backgroundColor: th.accent, borderRadius: shape.cta, paddingHorizontal: 10, paddingVertical: 6 },
  pendingApproveText: { color: th.onGold, fontSize: text.action.size, fontWeight: '800' },
  pendingDecline: { borderWidth: 1, borderColor: th.border, borderRadius: shape.cta, paddingHorizontal: 10, paddingVertical: 6 },
  pendingDeclineText: { color: th.textSecondary, fontSize: text.action.size, fontWeight: '800' },
});

// ─── Photos tab ───────────────────────────────────────────────────────────────

function PhotosTab({ groupId, userId }: { groupId: string; userId: string }) {
  const ft = useThemedStyles(ftStyles);
  const et = useThemedStyles(etStyles);
  const ph = useThemedStyles(phStyles);
  const { roles: th } = useTheme();
  const [photos, setPhotos] = useState<GroupPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    try { setPhotos(await fetchGroupPhotos(groupId)); } finally { setLoading(false); }
  }, [groupId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function handleUpload() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to add a photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.8 });
    if (result.canceled) return;
    setUploading(true);
    try {
      await uploadGroupPhoto(groupId, userId, result.assets[0].uri);
      await load();
    } catch {
      Alert.alert('Could not upload photo');
    } finally {
      setUploading(false);
    }
  }

  if (loading) return <View style={ft.loading}><ActivityIndicator color={th.accent} /></View>;

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 12, paddingBottom: 100 }}>
      <TouchableOpacity style={et.createBtn} onPress={handleUpload} activeOpacity={0.85} disabled={uploading}>
        {uploading ? <ActivityIndicator size="small" color={th.accent} /> : (
          <>
            <Ionicons name="camera-outline" size={20} color={th.accent} />
            <Text style={et.createBtnText}>Add Photo</Text>
          </>
        )}
      </TouchableOpacity>
      <View style={{ height: 12 }} />
      {photos.length === 0 ? (
        <View style={et.empty}>
          <Ionicons name="images-outline" size={32} color={th.border} />
          <Text style={et.emptyTitle}>No photos yet</Text>
          <Text style={et.emptySub}>Add the first photo to this group.</Text>
        </View>
      ) : (
        <View style={ph.grid}>
          {photos.map((p, i) => (
            <TouchableOpacity
              key={p.id}
              style={ph.cell}
              activeOpacity={0.85}
              accessibilityRole="imagebutton"
              accessibilityLabel={`Open photo ${i + 1} of ${photos.length} full screen`}
              // The grid stays cropped squares — that is what a grid is for —
              // but the viewer gets the whole set, so tap-to-advance walks the
              // gallery instead of dead-ending on one photo.
              onPress={() => openPhotoViewer(photos.map(x => x.url), i)}
              onLongPress={() => {
                if (p.uploaded_by !== userId) return;
                Alert.alert('Delete this photo?', 'This cannot be undone.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Delete', style: 'destructive', onPress: async () => { await deleteGroupPhoto(p.id); await load(); } },
                ]);
              }}
            >
              <Image source={{ uri: p.url }} style={ph.photo} resizeMode="cover" />
            </TouchableOpacity>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const phStyles = (th: ThemeRoles) => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  cell: { width: PHOTO_SIZE, height: PHOTO_SIZE, borderRadius: shape.badge, overflow: 'hidden' },
  photo: { width: '100%', height: '100%' },
});

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function GroupDetail() {
  const et = useThemedStyles(etStyles);
  const im = useThemedStyles(imStyles);
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id;
  const { user } = useSession();
  const myUserId = user?.id ?? '';

  const [tab, setTab] = useState<Tab>('Feed');
  const [group, setGroup] = useState<Group | null>(null);
  const [loading, setLoading] = useState(true);
  const [membership, setMembership] = useState<{ role: GroupRole; status: 'active' | 'pending' } | null>(null);
  const [pendingInvite, setPendingInvite] = useState<ReceivedGroupInvite | null>(null);
  const [joining, setJoining] = useState(false);
  const [inviteModalVisible, setInviteModalVisible] = useState(false);
  const [inviteCandidates, setInviteCandidates] = useState<GroupInviteCandidate[]>([]);
  const [loadingInviteCandidates, setLoadingInviteCandidates] = useState(false);
  const [sendingInviteIds, setSendingInviteIds] = useState<Set<string>>(new Set());
  const [sentInviteIds, setSentInviteIds] = useState<Set<string>>(new Set());
  const [inviteFeedback, setInviteFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useSupportContext({ feature: 'group', entityType: 'group', entityId: groupId, entityLabel: group?.name });

  const load = useCallback(async () => {
    if (!groupId || !myUserId) return;
    try {
      const [g, m, invite] = await Promise.all([
        fetchGroup(groupId),
        getMembership(groupId, myUserId),
        fetchPendingGroupInviteForUser(groupId, myUserId),
      ]);
      setGroup(g);
      setMembership(m);
      setPendingInvite(invite);
    } finally {
      setLoading(false);
    }
  }, [groupId, myUserId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const joined = membership?.status === 'active';
  const pending = membership?.status === 'pending';
  const currentUserRole: GroupRole = membership?.role ?? 'member';
  const isAdmin = currentUserRole === 'owner' || currentUserRole === 'admin';
  // Only the owner can delete (RLS "groups: organizer delete"); co-admins get the
  // admin menu without it, matching web.
  const groupMenuItems = !isAdmin
    ? GROUP_MENU_MEMBER
    : currentUserRole === 'owner'
      ? GROUP_MENU_ADMIN
      : GROUP_MENU_ADMIN.filter((m) => m.label !== 'Delete Group');
  const canInviteMembers = joined && (isAdmin || Boolean(group?.allow_invites));

  async function handleJoinToggle() {
    if (!groupId || !myUserId || joining) return;
    if (joined) {
      Alert.alert('Leave Group?', 'You will no longer be a member of this group.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave', style: 'destructive',
          onPress: async () => { setJoining(true); await leaveGroup(groupId, myUserId); await load(); setJoining(false); },
        },
      ]);
      return;
    }
    setJoining(true);
    try {
      if (pendingInvite) {
        await acceptGroupInvite(pendingInvite);
        await load();
        Alert.alert('Joined Group', `You joined ${group?.name ?? 'the group'}.`);
        return;
      }
      const status = await joinGroup(groupId, myUserId);
      await load();
      if (status === 'pending') Alert.alert('Request Sent', 'Your request to join is pending admin approval.');
    } catch (err: unknown) {
      Alert.alert('Could not join', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setJoining(false);
    }
  }

  function handleShare() {
    if (!groupId || !group) return;
    shareEntity({ type: 'group', id: groupId, name: group.name });
  }

  async function openInviteMembers() {
    if (!groupId || !myUserId) return;
    if (!joined) {
      Alert.alert('Join Required', 'Join this group before inviting other players.');
      return;
    }
    if (!canInviteMembers) {
      Alert.alert('Invites Disabled', 'Only group admins can invite members right now.');
      return;
    }
    setInviteModalVisible(true);
    setLoadingInviteCandidates(true);
    setInviteFeedback(null);
    try {
      setInviteCandidates(await fetchGroupInviteCandidates(groupId, myUserId));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Please try again.';
      setInviteFeedback({ type: 'error', message });
      Alert.alert('Could not load players', message);
    } finally {
      setLoadingInviteCandidates(false);
    }
  }

  async function handleSendGroupInvite(candidate: GroupInviteCandidate) {
    if (!groupId || !myUserId || sendingInviteIds.has(candidate.id) || sentInviteIds.has(candidate.id)) return;
    setSendingInviteIds(prev => new Set(prev).add(candidate.id));
    setInviteFeedback(null);
    try {
      await sendGroupInvite(groupId, myUserId, candidate.id);
      setSentInviteIds(prev => new Set(prev).add(candidate.id));
      setInviteFeedback({ type: 'success', message: `${candidate.full_name} has been invited.` });
      Alert.alert('Invite Sent', `${candidate.full_name} has been invited to ${group?.name ?? 'this group'}.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Please try again.';
      setInviteFeedback({ type: 'error', message: `Could not send invite: ${message}` });
      Alert.alert('Could not send invite', message);
    } finally {
      setSendingInviteIds(prev => {
        const next = new Set(prev);
        next.delete(candidate.id);
        return next;
      });
    }
  }

  const groupMenu = useContextMenu();
  const headerDotRef = useRef<View>(null);
  const [groupMenuTop, setGroupMenuTop] = useState(0);

  const openGroupMenu = () => {
    // Only meaningful on Android, where the popover needs a Y coordinate. On
    // iOS present() shows the system sheet and this is unused.
    headerDotRef.current?.measure((_x, _y, _w, h, _pageX, pageY) => { setGroupMenuTop(pageY + h + 6); });
    groupMenu.present(groupMenuItems, handleGroupMenuItem);
  };

  function handleGroupMenuItem(label: string) {
    groupMenu.close(() => {
      if (!groupId) return;
      switch (label) {
        case 'Create Event':
          setPendingGroupId(groupId);
          router.push('/play-pickleball' as never);
          break;
        case 'Share Group':
          handleShare();
          break;
        case 'Invite Members':
          void openInviteMembers();
          break;
        case 'Leave Group':
          handleJoinToggle();
          break;
        case 'Delete Group':
          Alert.alert('Delete Group?', 'This cannot be undone. The group\'s posts, photos and member list will be deleted. Events created in the group stay up.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete', style: 'destructive',
              onPress: async () => { await deleteGroup(groupId); router.replace('/(tabs)/partner' as never); },
            },
          ]);
          break;
        case 'Group Settings':
          router.push(`/groups/${groupId}/edit` as never);
          break;
        case 'Manage Members':
          setTab('Members');
          break;
        default:
          Alert.alert(label, 'Coming soon — this feature is on the way.', [{ text: 'Got It' }]);
      }
    });
  }

  if (!groupId || loading || !group) {
    return (
      <View style={[s.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <StatusBar style={statusBarStyle} />
        <ActivityIndicator color={th.accent} />
      </View>
    );
  }

  return (
    <View style={[s.root]}>
      <StatusBar style="light" />

      {/* ── Floating back + actions ── */}
      <View style={[s.topBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        <TouchableOpacity style={s.topCircle} onPress={() => router.back()} activeOpacity={0.8}>
          <Ionicons name="chevron-back" size={22} color={fixedColors.onMedia} />
        </TouchableOpacity>
        <View style={s.topRight}>
          <View ref={headerDotRef} collapsable={false}>
            <TouchableOpacity style={s.topCircle} onPress={openGroupMenu} activeOpacity={0.8}>
              <Ionicons name="ellipsis-horizontal" size={20} color={fixedColors.onMedia} />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* ── Banner ── */}
      {/* Extra insets.top height keeps the bottom-anchored title/meta/description
          block clear of the status bar / dynamic island instead of colliding with it. */}
      <View style={[s.banner, { height: BANNER_H + insets.top }]}>
        <Image source={{ uri: group.image_url ?? FALLBACK_BANNER }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        <LinearGradient colors={['transparent', 'rgba(10,18,40,0.72)']} style={StyleSheet.absoluteFill} />
        <View style={[s.bannerContent, { paddingBottom: 20 }]}>
          <Text style={s.groupName}>{group.name}</Text>
          <View style={s.metaRow}>
            <Ionicons
              name={group.privacy === 'public' ? 'globe-outline' : 'lock-closed-outline'}
              size={12}
              color="rgba(255,255,255,0.8)"
            />
            <Text style={s.metaText}>
              {group.privacy === 'public' ? 'Public Group' : group.privacy === 'private' ? 'Private Group' : 'Secret Group'}
            </Text>
            <Text style={s.metaDot}>·</Text>
            <Text style={s.metaText}>{group.memberCount.toLocaleString()} Members</Text>
            <Text style={s.metaDot}>·</Text>
            <Text style={s.metaText}>{group.skill || 'All Levels'}</Text>
          </View>
          {!!group.description && <Text style={s.desc} numberOfLines={2}>{group.description}</Text>}

          <View style={s.actionRow}>
            <TouchableOpacity
              style={[s.joinBtn, (joined || pending || pendingInvite) && s.joinedBtn]}
              onPress={handleJoinToggle}
              activeOpacity={0.85}
              disabled={joining}
            >
              {joining ? <ActivityIndicator size="small" color="#FFFFFF" /> : (
                <Text style={[s.joinBtnText, (joined || pending || pendingInvite) && s.joinedBtnText]}>
                  {pending ? 'Requested' : pendingInvite ? 'Accept Invite' : joined ? 'Joined' : 'Join Group'}
                </Text>
              )}
            </TouchableOpacity>
            {joined && (
              <TouchableOpacity
                style={s.chatBtn}
                onPress={() => router.push(`/groups/${groupId}/chat` as never)}
                activeOpacity={0.85}
              >
                <Ionicons name="chatbubble-outline" size={18} color={th.accent} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      {/* ── Tab bar ── */}
      <View style={s.tabBar}>
        {TABS.map(t => (
          <TouchableOpacity key={t} style={s.tabItem} onPress={() => setTab(t)} activeOpacity={0.7}>
            <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t}</Text>
            {tab === t && <View style={s.tabUnderline} />}
          </TouchableOpacity>
        ))}
      </View>

      {/* ── Tab content ── */}
      <View style={s.content}>
        <View style={s.tabContentPad}>
          {!joined && !pending && tab !== 'Feed' && tab !== 'Members' ? (
            <View style={et.empty}>
              <Ionicons name="lock-closed-outline" size={32} color={th.border} />
              <Text style={et.emptyTitle}>Join to see more</Text>
              <Text style={et.emptySub}>Join this group to view events and photos.</Text>
            </View>
          ) : (
            <>
              {tab === 'Feed' && (joined ? <FeedTab groupId={groupId} userId={myUserId} /> : (
                <View style={et.empty}>
                  <Ionicons name="lock-closed-outline" size={32} color={th.border} />
                  <Text style={et.emptyTitle}>Join to see the feed</Text>
                </View>
              ))}
              {tab === 'Events' && <EventsTab groupId={groupId} />}
              {tab === 'Members' && <MembersTab groupId={groupId} myUserId={myUserId} isAdmin={isAdmin} />}
              {tab === 'Photos' && <PhotosTab groupId={groupId} userId={myUserId} />}
            </>
          )}
        </View>
      </View>


      <Modal
        visible={inviteModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setInviteModalVisible(false)}
      >
        <View style={[im.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 16 }]}>
          <View style={im.header}>
            <View>
              <Text style={im.title}>Invite Members</Text>
              <Text style={im.subtitle}>Send a direct invite to connected players.</Text>
              {!!inviteFeedback && (
                <Text style={[im.feedback, inviteFeedback.type === 'error' ? im.feedbackError : im.feedbackSuccess]}>
                  {inviteFeedback.message}
                </Text>
              )}
            </View>
            <TouchableOpacity style={im.closeBtn} onPress={() => setInviteModalVisible(false)} activeOpacity={0.8}>
              <Ionicons name="close" size={22} color={th.textPrimary} />
            </TouchableOpacity>
          </View>

          {loadingInviteCandidates ? (
            <View style={im.empty}>
              <ActivityIndicator color={th.accent} />
              <Text style={im.emptyText}>Loading players...</Text>
            </View>
          ) : inviteCandidates.length === 0 ? (
            <View style={im.empty}>
              <Ionicons name="people-outline" size={42} color={th.textSecondary} />
              <Text style={im.emptyTitle}>No one to invite yet</Text>
              <Text style={im.emptyText}>Connect with players first, then invite them into this group.</Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={im.list}>
              {inviteCandidates.map(candidate => {
                const sending = sendingInviteIds.has(candidate.id);
                const sent = sentInviteIds.has(candidate.id);
                return (
                  <View key={candidate.id} style={im.row}>
                    {candidate.avatar_url ? (
                      <Image source={{ uri: candidate.avatar_url }} style={im.avatar} />
                    ) : (
                      <View style={[im.avatar, im.avatarFallback]}>
                        <Ionicons name="person-outline" size={19} color={th.textSecondary} />
                      </View>
                    )}
                    <View style={im.info}>
                      <Text style={im.name}>{candidate.full_name}</Text>
                      <Text style={im.meta}>
                        {candidate.dupr != null ? `DUPR ${candidate.dupr}` : candidate.self_rating ? `Self ${candidate.self_rating}` : 'Unrated'}
                        {candidate.location_city ? ` - ${candidate.location_city}` : ''}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[im.inviteBtn, sent && im.invitedBtn]}
                      onPress={() => handleSendGroupInvite(candidate)}
                      disabled={sending || sent}
                      activeOpacity={0.85}
                    >
                      {sending ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Text style={[im.inviteText, sent && im.invitedText]}>{sent ? 'Invited' : 'Invite'}</Text>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </Modal>
      {/* ── Shared backdrop dismiss ── */}
      {groupMenu.visible && (
        <TouchableOpacity
          style={[StyleSheet.absoluteFill, { zIndex: 40 }]}
          activeOpacity={1}
          onPress={() => groupMenu.close()}
        />
      )}

      {groupMenu.visible && (
        <ContextMenu
          items={groupMenuItems}
          top={groupMenuTop}
          right={16}
          opacity={groupMenu.opacity}
          scale={groupMenu.scale}
          caretRight={10}
          onItemPress={handleGroupMenuItem}
        />
      )}
    </View>
  );
}

const imStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background, paddingHorizontal: 16 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingBottom: 16,
  },
  title: { color: th.textPrimary, fontSize: text.cardTitle.size, fontWeight: '800' },
  subtitle: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 3 },
  feedback: { fontSize: text.chipValue.size, fontWeight: '800', marginTop: 8 },
  feedbackSuccess: { color: th.success },
  feedbackError: { color: th.danger },
  closeBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  list: { gap: 10, paddingBottom: 24 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
    padding: 12,
  },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { backgroundColor: th.background, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, minWidth: 0 },
  name: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },
  meta: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 3 },
  inviteBtn: {
    minWidth: 74, height: 36, borderRadius: shape.cta,
    backgroundColor: th.accent,
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 14,
  },
  invitedBtn: { backgroundColor: 'rgba(36, 176, 96, 0.13)', borderWidth: 1, borderColor: th.success },
  inviteText: { color: th.onGold, fontSize: text.action.size, fontWeight: '800' },
  invitedText: { color: th.success },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 24 },
  emptyTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 20, textAlign: 'center' },
});
// ─── Shared context menu styles ───────────────────────────────────────────────


// ─── Root layout styles ───────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  topBar: {
    position: 'absolute', left: 16, right: 16, zIndex: 20,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
  },
  topCircle: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: 'rgba(0,0,0,0.40)',
    alignItems: 'center', justifyContent: 'center',
  },
  topRight: { flexDirection: 'row', gap: 8 },

  banner: { width: '100%', overflow: 'hidden' },
  bannerContent: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    paddingHorizontal: 16, gap: 6,
  },
  groupName: { color: fixedColors.onMedia, fontSize: text.cardTitle.size, fontWeight: '800' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { color: 'rgba(255,255,255,0.85)', fontSize: text.caption.size, fontWeight: '500' },
  metaDot: { color: 'rgba(255,255,255,0.5)', fontSize: text.caption.size, fontWeight: '500' },
  desc: { color: 'rgba(255,255,255,0.80)', fontSize: text.caption.size, fontWeight: '500', lineHeight: 18 },

  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },

  joinBtn: {
    backgroundColor: th.accent, borderRadius: shape.pill,
    paddingHorizontal: 18, paddingVertical: 9, minWidth: 90, alignItems: 'center',
  },
  joinedBtn: { backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.6)' },
  joinBtnText: { color: th.onGold, fontSize: text.action.size, fontWeight: '800' },
  joinedBtnText: { color: fixedColors.onMedia },
  chatBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.20)', borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.6)',
    alignItems: 'center', justifyContent: 'center',
  },

  tabBar: { flexDirection: 'row', backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border },
  tabItem: { flex: 1, alignItems: 'center', paddingVertical: 13, position: 'relative' },
  tabText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  tabTextActive: { color: th.accent, fontWeight: '800' },
  tabUnderline: {
    position: 'absolute', bottom: 0, left: 8, right: 8,
    height: 2.5, borderRadius: 2, backgroundColor: th.accent,
  },

  content: { fontSize: text.body.size, fontWeight: '500', flex: 1 },
  tabContentPad: { flex: 1, paddingHorizontal: 16 },
});

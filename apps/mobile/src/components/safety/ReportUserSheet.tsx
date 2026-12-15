import React, { useState } from 'react';
import {
  Modal, View, Text, StyleSheet, TouchableOpacity, TextInput, ScrollView,
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { haptics } from '@/lib/haptics';
import { PERSON_REPORT_REASONS, reportUser, type ReportReason } from '@/lib/services/reporting';
import { blockUser } from '@/lib/services/blocking';

/**
 * Report a person, from anywhere (TODO1.1 item 4.3).
 *
 * One component shared by the profile screen and the message thread. Two
 * separate implementations would drift, and this is a flow where drift means
 * one surface quietly offering fewer reasons — or forgetting to offer the block.
 *
 * ── Report and block are offered together ───────────────────────────────────
 *
 * They answer different needs and people in the moment want both: reporting
 * asks us to act, blocking stops the contact now. Making someone find two
 * separate controls while being harassed is a poor time to be teaching product
 * structure. Blocking is opt-in rather than automatic, because a report about
 * a stranger's listing is not the same as one about someone you are in a group
 * with.
 *
 * ── Failure handling ────────────────────────────────────────────────────────
 *
 * The report is the part that must not be lost, so it goes first. If the
 * optional block then fails, the report still stands and the user is told
 * precisely that — rather than a generic failure that leaves them unsure
 * whether anything was recorded at all.
 */
export function ReportUserSheet({
  visible,
  onClose,
  reporterId,
  reportedId,
  reportedName,
  conversationId,
  onBlocked,
}: {
  visible: boolean;
  onClose: () => void;
  reporterId: string;
  reportedId: string;
  reportedName?: string | null;
  conversationId?: string | null;
  /** Called after a successful block so the caller can leave the thread. */
  onBlocked?: () => void;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [notes, setNotes] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const who = reportedName ?? 'this account';

  function reset() {
    setReason(null);
    setNotes('');
    setAlsoBlock(true);
    setSubmitting(false);
  }

  async function submit() {
    if (!reason || submitting) return;
    setSubmitting(true);

    try {
      await reportUser({ reporterId, reportedId, reason, conversationId, notes });
    } catch {
      setSubmitting(false);
      Alert.alert('Could not send report', 'Check your connection and try again.');
      return;
    }

    let blockFailed = false;
    if (alsoBlock) {
      try {
        await blockUser(reporterId, reportedId);
      } catch {
        blockFailed = true;
      }
    }

    haptics.success();
    setSubmitting(false);
    reset();
    onClose();

    if (blockFailed) {
      Alert.alert(
        'Report sent',
        `We've received your report. We could not block ${who} — you can do that from Account Settings.`,
      );
      return;
    }

    Alert.alert(
      'Report sent',
      alsoBlock
        ? `Thanks — our team will review this. ${who} has been blocked.`
        : 'Thanks — our team will review this.',
    );

    if (alsoBlock) onBlocked?.();
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.backdrop}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.sheetWrap}>
          <View style={s.sheet}>
            <View style={s.header}>
              <Text style={s.title}>Report {who}</Text>
              <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={24} color={th.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
              <Text style={s.sectionLabel}>What happened?</Text>

              {PERSON_REPORT_REASONS.map((option) => {
                const selected = reason === option.value;
                return (
                  <TouchableOpacity
                    key={option.value}
                    style={[s.option, selected && s.optionSelected]}
                    onPress={() => setReason(option.value)}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={selected ? th.textPrimary : th.textSecondary}
                    />
                    <View style={s.optionText}>
                      <Text style={s.optionLabel}>{option.label}</Text>
                      <Text style={s.optionHint}>{option.hint}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}

              <Text style={s.sectionLabel}>Anything else? (optional)</Text>
              <TextInput
                style={s.notes}
                value={notes}
                onChangeText={setNotes}
                placeholder="Add details that would help us review this"
                placeholderTextColor={th.textSecondary}
                multiline
                maxLength={1000}
                textAlignVertical="top"
              />

              <TouchableOpacity
                style={s.blockRow}
                onPress={() => setAlsoBlock((v) => !v)}
                activeOpacity={0.8}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: alsoBlock }}
              >
                <Ionicons
                  name={alsoBlock ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={alsoBlock ? th.textPrimary : th.textSecondary}
                />
                <Text style={s.blockText}>
                  Also block {who} — they won&apos;t be able to message you
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.submit, (!reason || submitting) && s.submitDisabled]}
                onPress={() => { void submit(); }}
                disabled={!reason || submitting}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                {submitting
                  ? <ActivityIndicator color={th.onDanger} />
                  : <Text style={s.submitText}>Send report</Text>}
              </TouchableOpacity>

              <Text style={s.footnote}>
                Reports are reviewed by our team. We don&apos;t tell the other person who reported them.
              </Text>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: th.overlay, justifyContent: 'flex-end' },
  sheetWrap: { width: '100%' },
  sheet: {
    backgroundColor: th.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: th.border,
  },
  title: { fontSize: text.modalTitle.size, fontWeight: '900', color: th.textPrimary, flex: 1 },
  body: { padding: 20, gap: 10, paddingBottom: 36 },
  sectionLabel: { fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing, color: th.textSecondary, textTransform: 'uppercase', marginTop: 6 },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: shape.panel,
    borderWidth: 1,
    borderColor: th.border,
  },
  optionSelected: { borderColor: th.textPrimary, backgroundColor: th.background },
  optionText: { flex: 1 },
  optionLabel: { fontSize: text.rowTitle.size, fontWeight: '700', color: th.textPrimary },
  optionHint: { fontSize: text.caption.size, fontWeight: '500', color: th.textSecondary, marginTop: 2 },
  notes: {
    minHeight: 90,
    borderWidth: 1,
    borderColor: th.border,
    borderRadius: shape.cta,
    padding: 12,
    fontSize: text.body.size, fontWeight: '500',
    color: th.textPrimary,
  },
  blockRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  blockText: { flex: 1, fontSize: text.caption.size, fontWeight: '500', color: th.textPrimary },
  submit: {
    marginTop: 8,
    backgroundColor: th.danger,
    borderRadius: shape.cta,
    paddingVertical: 14,
    alignItems: 'center',
  },
  submitDisabled: { opacity: 0.45 },
  submitText: { color: th.onDanger, fontWeight: '800', fontSize: text.actionLarge.size },
  footnote: { fontSize: text.caption.size, fontWeight: '500', color: th.textSecondary, textAlign: 'center', marginTop: 6, lineHeight: 17 },
});

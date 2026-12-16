import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput,
  ActivityIndicator, Alert, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { goBack } from '@/lib/navigation';
import { useSession } from '@/hooks/useSession';
import {
  createSupportTicket, SUPPORT_TICKET_CATEGORIES, type SupportTicketCategory,
} from '@/lib/supportTicketService';
import { uploadMessageAttachment, sendMessage } from '@/lib/conversationService';
import { AttachmentOptionsSheet } from '@/components';
import {
  pickImageFromCamera, pickImageFromLibrary, pickAnyFile,
  AttachmentPermissionError, type PickedAttachment,
} from '@/lib/attachmentPicker';


const CATEGORIES = SUPPORT_TICKET_CATEGORIES;

const VALID_CATEGORIES = new Set(CATEGORIES.map(c => c.key));

export default function NewTicketScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const { category: presetCategory } = useLocalSearchParams<{ category?: string }>();
  const initialCategory: SupportTicketCategory =
    presetCategory && VALID_CATEGORIES.has(presetCategory as SupportTicketCategory)
      ? (presetCategory as SupportTicketCategory)
      : 'other';

  const [subject, setSubject]   = useState('');
  const [category, setCategory] = useState<SupportTicketCategory>(initialCategory);
  const [message, setMessage]   = useState('');
  const [attachment, setAttachment] = useState<PickedAttachment | null>(null);
  const [attachmentSheetVisible, setAttachmentSheetVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const pickAttachment = useCallback(async (picker: () => Promise<PickedAttachment | null>, permissionTitle: string) => {
    try {
      const picked = await picker();
      if (picked) setAttachment(picked);
    } catch (e: unknown) {
      const title = e instanceof AttachmentPermissionError ? permissionTitle : 'Could not attach file';
      Alert.alert(title, e instanceof Error ? e.message : 'Please try again.');
    }
  }, []);

  const canSubmit = subject.trim().length > 0 && message.trim().length > 0 && !submitting;

  async function handleSubmit() {
    if (!user?.id || !canSubmit) return;
    setSubmitting(true);
    try {
      const ticket = await createSupportTicket(user.id, subject.trim(), category, message.trim());

      if (attachment) {
        const url = await uploadMessageAttachment(ticket.conversation_id, user.id, attachment.uri, {
          fileName: attachment.fileName, mimeType: attachment.mimeType,
        });
        await sendMessage(ticket.conversation_id, user.id, '', {
          url, type: attachment.kind, name: attachment.fileName,
        });
      }

      router.replace(`/support/${ticket.id}` as never);
    } catch (e: unknown) {
      Alert.alert('Could not submit ticket', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={[s.root, { paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style={statusBarStyle} />

      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.info} />
          <Text style={s.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>New Ticket</Text>
        <View style={{ width: 80 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={s.label}>Subject</Text>
        <TextInput
          style={s.input}
          value={subject}
          onChangeText={setSubject}
          placeholder="Briefly describe the issue"
          placeholderTextColor={th.textSecondary}
          maxLength={120}
        />

        <Text style={s.label}>Category</Text>
        <View style={s.chipRow}>
          {CATEGORIES.map(({ key, label }) => {
            const active = category === key;
            return (
              <TouchableOpacity
                key={key}
                style={[s.chip, active && s.chipActive]}
                activeOpacity={0.75}
                onPress={() => setCategory(key)}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={s.label}>Message</Text>
        <TextInput
          style={s.textarea}
          value={message}
          onChangeText={setMessage}
          placeholder="Tell us what's going on…"
          placeholderTextColor={th.textSecondary}
          multiline
          textAlignVertical="top"
        />

        <TouchableOpacity
          style={s.attachRow}
          activeOpacity={0.7}
          onPress={() => setAttachmentSheetVisible(true)}
        >
          <Ionicons name="attach-outline" size={18} color={th.accent} />
          <Text style={s.attachText}>
            {attachment ? (attachment.fileName ?? 'Attachment added') : 'Add a screenshot or file'}
          </Text>
          {attachment && (
            <TouchableOpacity onPress={() => setAttachment(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close-circle" size={18} color={th.textSecondary} />
            </TouchableOpacity>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[s.submitBtn, !canSubmit && s.submitBtnDisabled]}
          activeOpacity={0.85}
          onPress={handleSubmit}
          disabled={!canSubmit}
        >
          {submitting
            ? <ActivityIndicator size="small" color={th.onPrimary} />
            : <Text style={s.submitText}>Submit Ticket</Text>
          }
        </TouchableOpacity>
      </ScrollView>

      <AttachmentOptionsSheet
        visible={attachmentSheetVisible}
        onClose={() => setAttachmentSheetVisible(false)}
        onTakePhoto={() => pickAttachment(pickImageFromCamera, 'Camera access needed')}
        onChooseLibrary={() => pickAttachment(pickImageFromLibrary, 'Photo library access needed')}
        onChooseFile={() => pickAttachment(() => pickAnyFile(), 'Could not open files')}
      />
    </KeyboardAvoidingView>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.surface },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border,
    paddingHorizontal: 8, paddingVertical: 12,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minWidth: 80 },
  backText: { color: th.info, fontSize: 17, fontWeight: '400' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  scroll: { padding: 20 },

  label: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginBottom: 8, marginTop: 18 },
  input: {
    borderWidth: 1.5, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 14, height: 46, fontSize: text.body.size, fontWeight: '500', color: th.textPrimary, backgroundColor: th.surface,
  },
  textarea: {
    borderWidth: 1.5, borderColor: th.border, borderRadius: shape.cta,
    padding: 14, minHeight: 120, fontSize: text.body.size, fontWeight: '500', color: th.textPrimary, backgroundColor: th.surface,
  },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: shape.pill,
    borderWidth: 1, borderColor: th.border, backgroundColor: th.surface,
  },
  chipActive: { backgroundColor: th.primary, borderColor: th.textPrimary },
  chipText: { color: th.textSecondary, fontSize: text.chipValue.size, fontWeight: '800' },
  chipTextActive: { color: th.accentOnPrimary },

  attachRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    marginTop: 20, paddingVertical: 12, paddingHorizontal: 14,
    borderWidth: 1, borderColor: th.accentBorder, borderRadius: shape.cta, backgroundColor: th.accentBg,
  },
  attachText: { flex: 1, color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },

  submitBtn: {
    marginTop: 28, backgroundColor: th.primary, borderRadius: shape.cta,
    paddingVertical: 15, alignItems: 'center',
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitText: { color: th.accentOnPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
});

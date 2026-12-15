import React, { useRef } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';

export function ManageEventSheet({
  visible, onClose, onEdit, onCancelEvent,
}: {
  visible: boolean;
  onClose: () => void;
  onEdit: () => void;
  onCancelEvent: () => void;
}) {
  const styles = useThemedStyles(stylesStyles);
  const pendingAction = useRef<null | (() => void)>(null);

  // Same iOS one-modal-at-a-time quirk as AttachmentOptionsSheet: Edit
  // navigates away from this screen while the sheet is still animating out,
  // so on iOS the action waits for onDismiss instead of a guessed timeout.
  function select(action: () => void) {
    if (Platform.OS === 'ios') {
      pendingAction.current = action;
      onClose();
    } else {
      onClose();
      action();
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      onDismiss={() => {
        const action = pendingAction.current;
        pendingAction.current = null;
        action?.();
      }}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.grabber} />
          <Row icon="create-outline" label="Edit Event" onPress={() => select(onEdit)} />
          <View style={styles.divider} />
          <Row icon="close-circle-outline" label="Cancel Event" destructive onPress={() => select(onCancelEvent)} />
          <Pressable style={styles.cancelBtn} onPress={onClose}>
            <Text style={styles.cancelText}>Close</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Row({ icon, label, onPress, destructive }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; destructive?: boolean;
}) {
  const styles = useThemedStyles(stylesStyles);
  const { roles: th } = useTheme();
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <Ionicons name={icon} size={22} color={destructive ? th.danger : th.textPrimary} />
      <Text style={[styles.rowLabel, destructive && { color: th.danger }]}>{label}</Text>
    </Pressable>
  );
}

const stylesStyles = (th: ThemeRoles) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: th.overlay, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: th.surface,
    borderTopLeftRadius: shape.card + 8,
    borderTopRightRadius: shape.card + 8,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  grabber: {
    width: 40, height: 4, borderRadius: 2,
    backgroundColor: th.border, alignSelf: 'center', marginBottom: spacing.md,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowLabel: { fontSize: text.body.size, fontWeight: '500', color: th.textPrimary },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: th.border },
  cancelBtn: {
    marginTop: spacing.sm,
    paddingVertical: spacing.md,
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: th.border,
  },
  cancelText: { fontSize: text.actionLarge.size, fontWeight: '800', color: th.textSecondary },
});

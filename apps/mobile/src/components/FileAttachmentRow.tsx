import React from 'react';
import { Linking, Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fixedColors, spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { text } from '@shared/tokens';

// Renders a tappable filename row for a non-image ('file') message
// attachment. `onDark` matches it to the sent-bubble (navy) vs
// received-bubble (light) background it's placed on.
export function FileAttachmentRow({
  url, name, onDark = false,
}: {
  url: string;
  name: string | null;
  onDark?: boolean;
}) {
  const styles = useThemedStyles(stylesStyles);
  const { roles: th } = useTheme();
  return (
    <Pressable style={styles.row} onPress={() => Linking.openURL(url)}>
      <Ionicons name="document-outline" size={20} color={onDark ? fixedColors.onMedia : th.textPrimary} />
      <Text style={[styles.name, onDark && styles.nameOnDark]} numberOfLines={1}>
        {name ?? 'File'}
      </Text>
    </Pressable>
  );
}

const stylesStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    maxWidth: 200,
  },
  name: { fontSize: text.rowTitle.size, fontWeight: '700', color: th.textPrimary },
  nameOnDark: { color: fixedColors.onMedia },
});

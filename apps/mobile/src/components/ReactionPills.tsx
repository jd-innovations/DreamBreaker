import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { spacing, useThemedStyles, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import type { MessageReaction } from '@/lib/messageReactions';

export function ReactionPills({
  reactions, currentUserId, onToggle, align = 'flex-start',
}: {
  reactions: MessageReaction[];
  currentUserId: string | undefined;
  onToggle: (emoji: string) => void;
  align?: 'flex-start' | 'flex-end';
}) {
  const styles = useThemedStyles(stylesStyles);
  const groups = useMemo(() => {
    const byEmoji = new Map<string, MessageReaction[]>();
    for (const r of reactions) {
      const list = byEmoji.get(r.emoji) ?? [];
      list.push(r);
      byEmoji.set(r.emoji, list);
    }
    return [...byEmoji.entries()];
  }, [reactions]);

  if (groups.length === 0) return null;

  return (
    <View style={[styles.row, { justifyContent: align }]}>
      {groups.map(([emoji, list]) => {
        const mine = list.some((r) => r.user_id === currentUserId);
        return (
          <Pressable
            key={emoji}
            onPress={() => onToggle(emoji)}
            style={[styles.pill, mine && styles.pillMine]}
          >
            <Text style={styles.emoji}>{emoji}</Text>
            {list.length > 1 && <Text style={[styles.count, mine && styles.countMine]}>{list.length}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

const stylesStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: shape.pill,
    backgroundColor: th.background,
    borderWidth: 1,
    borderColor: th.border,
  },
  pillMine: {
    backgroundColor: th.accentBg,
    borderColor: th.accentBorder,
  },
  emoji: { fontSize: 13 },
  count: { fontSize: text.chipValue.size, fontWeight: '800', color: th.textSecondary },
  countMine: { color: th.accent },
});

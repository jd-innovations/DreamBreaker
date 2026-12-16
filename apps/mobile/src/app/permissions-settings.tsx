import React from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { goBack } from '@/lib/navigation';
import { StatusBar } from 'expo-status-bar';

import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';

// Theme-backed alias — brand values resolve from @/theme.
// blue accent is the device-permissions visual language (intentional, documented).

// ─── Helpers ──────────────────────────────────────────────────────────────────

function SectionHeader({ label }: { label: string }) {
  const s = useThemedStyles(sStyles);
  return <Text style={s.sectionHeader}>{label}</Text>;
}

function Group({ children }: { children: React.ReactNode }) {
  const s = useThemedStyles(sStyles);
  return <View style={s.group}>{children}</View>;
}

function Div() {
  const s = useThemedStyles(sStyles);
  return <View style={s.div} />;
}

function BlueCircle({ name }: { name: string }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={s.blueCircle}>
      <Ionicons name={name as never} size={20} color={th.info} />
    </View>
  );
}

// ─── Permission row ───────────────────────────────────────────────────────────

type StatusType = 'While Using App' | 'Enabled' | 'Not Connected';

function PermRow({
  icon, label, sub, status, last,
}: {
  icon: string; label: string; sub: string;
  status: StatusType; last?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const statusColor =
    status === 'Not Connected' ? th.textSecondary : th.info;

  return (
    <>
      <TouchableOpacity
        style={s.row}
        activeOpacity={0.7}
        onPress={() => Linking.openSettings()}
      >
        <BlueCircle name={icon} />
        <View style={s.rowCenter}>
          <Text style={s.rowLabel}>{label}</Text>
          <Text style={s.rowSub}>{sub}</Text>
        </View>
        <Text style={[s.statusText, { color: statusColor }]}>{status}</Text>
        <Ionicons name="chevron-forward" size={16} color={th.textSecondary} style={{ marginLeft: 4 }} />
      </TouchableOpacity>
      {!last && <Div />}
    </>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function PermissionsSettingsScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      <StatusBar style={statusBarStyle} />

      {/* ── Header ── */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={20} color={th.info} />
          <Text style={s.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>Permissions</Text>
        <View style={{ width: 80 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 40 }]}
      >
        <Text style={s.intro}>Manage device access used by Pickleball App.</Text>

        {/* ── Device Access ── */}
        <SectionHeader label="DEVICE ACCESS" />
        <Group>
          <PermRow
            icon="navigate-outline"
            label="Location Services"
            sub="Used for tournaments, community play, partner matching, and marketplace."
            status="While Using App"
          />
          <PermRow
            icon="camera-outline"
            label="Camera"
            sub="Take photos for your profile and listings."
            status="Enabled"
          />
          <PermRow
            icon="image-outline"
            label="Photo Library"
            sub="Upload profile and marketplace images."
            status="Enabled"
          />
          <PermRow
            icon="notifications-outline"
            label="Notifications"
            sub="Receive tournament updates, invitations, and important alerts."
            status="Enabled"
          />
          <PermRow
            icon="people-outline"
            label="Contacts"
            sub="Invite friends and discover players."
            status="Not Connected"
            last
          />
        </Group>

        {/* ── Info note ── */}
        <View style={s.infoRow}>
          <Ionicons name="lock-closed-outline" size={14} color={th.textSecondary} style={{ marginTop: 2 }} />
          <Text style={s.infoText}>
            Permissions help Pickleball App provide the best experience. You can change these anytime.
          </Text>
        </View>

        {/* ── Open Device Settings ── */}
        <Group>
          <TouchableOpacity
            style={s.row}
            activeOpacity={0.7}
            onPress={() => Linking.openSettings()}
          >
            <BlueCircle name="settings-outline" />
            <View style={s.rowCenter}>
              <Text style={[s.rowLabel, { color: th.info }]}>Open Device Settings</Text>
              <Text style={s.rowSub}>Manage all permissions in iOS Settings.</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={th.textSecondary} />
          </TouchableOpacity>
        </Group>
      </ScrollView>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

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

  intro: {
    color: th.textSecondary, fontSize: text.body.size, fontWeight: '500',
    textAlign: 'center', lineHeight: 20, marginBottom: 4,
  },

  sectionHeader: {
    color: th.textSecondary, fontSize: text.sectionLabel.size, fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing, textTransform: 'uppercase',
    marginBottom: 8, marginTop: 24, paddingHorizontal: 4,
  },

  group: {
    backgroundColor: th.surface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.border, overflow: 'hidden',
  },

  div: { height: StyleSheet.hairlineWidth, backgroundColor: th.border, marginLeft: 68 },

  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14, gap: 14,
  },
  rowCenter: { flex: 1 },
  rowLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', marginBottom: 3 },
  rowSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 18 },

  blueCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: th.infoBg, borderWidth: 1, borderColor: th.infoBorder,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },

  statusText: { fontSize: text.rowTitle.size, fontWeight: '700', flexShrink: 0 },

  infoRow: {
    flexDirection: 'row', alignItems: 'flex-start',
    gap: 8, marginVertical: 20, paddingHorizontal: 4,
  },
  infoText: {
    flex: 1, color: th.textSecondary, fontSize: text.caption.size,
    fontWeight: '500', lineHeight: 19,
  },
});

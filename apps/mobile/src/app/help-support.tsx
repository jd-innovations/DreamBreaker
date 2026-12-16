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
import {
  SUPPORT_EMAIL,
  SUPPORT_MAILTO,
  openDeleteAccountInfo,
  openHelpCenter,
  openPrivacy,
  openTerms,
} from '@/lib/legal';

// Theme-backed alias — brand values resolve from @/theme.

// ─── Helpers ──────────────────────────────────────────────────────────────────

function CardTitle({ label }: { label: string }) {
  const s = useThemedStyles(sStyles);
  return <Text style={s.cardTitle}>{label}</Text>;
}

function Card({ children }: { children: React.ReactNode }) {
  const s = useThemedStyles(sStyles);
  return <View style={s.card}>{children}</View>;
}

function Div() {
  const s = useThemedStyles(sStyles);
  return <View style={s.div} />;
}

function IconCircle({ name }: { name: string }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <View style={s.iconCircle}>
      <Ionicons name={name as never} size={20} color={th.accent} />
    </View>
  );
}

// ─── Support row ──────────────────────────────────────────────────────────────

function SupportRow({
  icon, label, sub, trailing = 'chevron', onPress, last,
}: {
  icon: string; label: string; sub: string;
  trailing?: 'chevron' | 'external'; onPress?: () => void; last?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <TouchableOpacity style={s.row} activeOpacity={0.7} onPress={onPress}>
        <IconCircle name={icon} />
        <View style={s.rowCenter}>
          <Text style={s.rowLabel}>{label}</Text>
          <Text style={s.rowSub}>{sub}</Text>
        </View>
        <Ionicons
          name={trailing === 'external' ? 'open-outline' : 'chevron-forward'}
          size={trailing === 'external' ? 18 : 16}
          color={th.textSecondary}
        />
      </TouchableOpacity>
      {!last && <Div />}
    </>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function HelpSupportScreen() {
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
        <Text style={s.headerTitle}>Contact</Text>
        <View style={{ width: 80 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
      >
        {/* ── Hero ── */}
        <View style={s.hero}>
          <View style={s.heroIconWrap}>
            <Ionicons name="chatbubble-ellipses-outline" size={44} color={th.textPrimary} />
            <View style={s.heroMailBadge}>
              <Ionicons name="mail" size={16} color={th.accent} />
            </View>
          </View>
          <Text style={s.heroTitle}>We're here to help</Text>
          <Text style={s.heroSub}>
            Have a question, need help, or want to share feedback?{'\n'}
            Our team typically responds within 24 hours.
          </Text>
        </View>

        {/* ── Get in Touch ── */}
        <Card>
          <CardTitle label="Get in touch" />
          <SupportRow
            icon="mail-outline"
            label="Email Support"
            sub={SUPPORT_EMAIL}
            onPress={() => Linking.openURL(SUPPORT_MAILTO)}
          />
          <SupportRow
            icon="chatbubble-outline"
            label="Live Chat"
            sub="Start or continue a support ticket"
            onPress={() => router.push('/support/new-ticket' as never)}
          />
          <SupportRow
            icon="ticket-outline"
            label="My Tickets"
            sub="View your open and past support tickets"
            onPress={() => router.push('/support' as never)}
          />
          <SupportRow
            icon="open-outline"
            label="Help Center"
            sub="Browse articles and guides"
            trailing="external"
            onPress={openHelpCenter}
            last
          />
        </Card>

        {/* ── Common Topics ── */}
        <Card>
          <CardTitle label="Common topics" />
          <SupportRow
            icon="person-outline"
            label="Account & Profile"
            sub="Login, profile setup, and account issues"
          />
          <SupportRow
            icon="trophy-outline"
            label="Tournaments"
            sub="Registration, results, and tournament help"
          />
          <SupportRow
            icon="people-outline"
            label="Partners & Matches"
            sub="Finding partners, matches, and play issues"
            last
          />
          <Div />
          <TouchableOpacity style={s.viewAllRow} activeOpacity={0.7}>
            <Text style={s.viewAllText}>View all help topics</Text>
            <Ionicons name="chevron-forward" size={15} color={th.accent} />
          </TouchableOpacity>
        </Card>

        {/* ── Send Feedback ── */}
        <Card>
          <CardTitle label="Send us feedback" />
          <SupportRow
            icon="create-outline"
            label="Share Feedback"
            sub="Help us improve Pickleball App"
            onPress={() => router.push({ pathname: '/support/new-ticket', params: { category: 'feedback' } } as never)}
            last
          />
        </Card>

        {/* ── Policies ── */}
        <Card>
          <CardTitle label="Policies" />
          <SupportRow
            icon="document-text-outline"
            label="Terms of Service"
            sub="The agreement that governs your use of Pickleball App"
            trailing="external"
            onPress={openTerms}
          />
          <SupportRow
            icon="shield-checkmark-outline"
            label="Privacy Policy"
            sub="What we collect, why, and how to get rid of it"
            trailing="external"
            onPress={openPrivacy}
          />
          <SupportRow
            icon="trash-outline"
            label="Delete Your Account"
            sub="How deletion works and what we keep"
            trailing="external"
            onPress={openDeleteAccountInfo}
            last
          />
        </Card>

        {/* ── Footer ── */}
        <View style={s.footer}>
          <Ionicons name="lock-closed-outline" size={14} color={th.textSecondary} />
          <Text style={s.footerText}>
            We respect your privacy and will never share your information.
          </Text>
        </View>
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

  // ── Hero ──
  hero: { alignItems: 'center', marginTop: 8, marginBottom: 28 },
  heroIconWrap: {
    width: 92, height: 92, borderRadius: 46,
    backgroundColor: th.infoBg,
    alignItems: 'center', justifyContent: 'center', marginBottom: 18,
    position: 'relative',
  },
  heroMailBadge: {
    position: 'absolute', bottom: 22, right: 22,
  },
  heroTitle: {
    color: th.textPrimary, fontSize: text.heroTitle.size, fontWeight: '800',
    marginBottom: 10, letterSpacing: 0.2,
  },
  heroSub: {
    color: th.textSecondary, fontSize: text.body.size, fontWeight: '500',
    textAlign: 'center', lineHeight: 22,
  },

  // ── Card ──
  card: {
    backgroundColor: th.surface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.border,
    paddingTop: 16, paddingBottom: 6, marginBottom: 16,
  },
  cardTitle: {
    color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800',
    paddingHorizontal: 16, marginBottom: 6,
  },

  div: { height: StyleSheet.hairlineWidth, backgroundColor: th.border, marginLeft: 68 },

  // ── Row ──
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 13, gap: 14,
  },
  rowCenter: { flex: 1 },
  rowLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', marginBottom: 2 },
  rowSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  iconCircle: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: th.accentBg, borderWidth: 1, borderColor: th.accentBorder,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },

  // View all
  viewAllRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 14, gap: 6,
  },
  viewAllText: { color: th.accent, fontSize: text.body.size, fontWeight: '500' },

  // Footer
  footer: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, marginTop: 12, paddingHorizontal: 16,
  },
  footerText: {
    color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500',
    textAlign: 'center', lineHeight: 19,
  },
});

import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import QRCode from 'react-native-qrcode-svg';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { goBack } from '@/lib/navigation';
import { buildScanTokenUrl } from '@/lib/qrPayload';
import { fetchRegistrationById } from '@/lib/supabase/registrations';
import type { TournamentRegistration } from '@/lib/registrationStore';


// The QR displays only the registration's own already-opaque, non-sequential
// id (see check_in_registration() migration's header comment for why no
// separate token was needed). A screenshot of this code does not create an
// authorization vulnerability: it identifies the registration only -- the
// scanning director must be authenticated/authorized for this exact
// tournament, and the server independently re-checks current registration
// status and rejects an already-used code. See
// TOURNAMENT_QR_CHECKIN_PHASE5_1.md "Player QR Refresh / Screenshot
// Behavior" for the full security assumption. No rotating/expiring code is
// implemented here.

export default function CheckInQrScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { registrationId } = useLocalSearchParams<{ id: string; registrationId: string }>();

  const [reg, setReg]         = useState<TournamentRegistration | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!registrationId) return;
    setLoading(true);
    const row = await fetchRegistrationById(registrationId);
    setReg(row);
    setLoading(false);
  }, [registrationId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { load(); }, [load]);

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => goBack()} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Check-In QR</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <View style={s.centered}>
          <ActivityIndicator size="large" color={th.accent} />
        </View>
      ) : !reg ? (
        <View style={s.centered}>
          <Ionicons name="alert-circle-outline" size={36} color={th.textSecondary} />
          <Text style={s.emptyText}>This registration isn&apos;t available.</Text>
        </View>
      ) : (
        <View style={s.content}>
          <View style={s.card}>
            <Text style={s.tournamentName} numberOfLines={2}>{reg.tournamentName}</Text>
            <Text style={s.divisionLine}>{reg.divisionName}  •  {reg.divisionLevel}</Text>

            {reg.status === 'checked_in' && (
              <View style={s.checkedInPill}>
                <Ionicons name="checkmark-circle" size={14} color={th.success} />
                <Text style={s.checkedInText}>Already Checked In</Text>
              </View>
            )}

            <View style={s.qrFrame}>
              <QRCode value={buildScanTokenUrl(reg.id)} size={220} color={th.textPrimary} backgroundColor={th.surface} />
            </View>

            <Text style={s.playerName}>{reg.playerName}</Text>
            <Text style={s.instruction}>Show this QR code to the tournament director at check-in.</Text>
          </View>
        </View>
      )}
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },

  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 32 },
  emptyText: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center' },

  content: { flex: 1, padding: 20, justifyContent: 'center' },
  card: {
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
    paddingVertical: 28, paddingHorizontal: 24,
    alignItems: 'center', gap: 6,
  },
  tournamentName: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800', textAlign: 'center' },
  divisionLine: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginBottom: 8 },

  checkedInPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: th.successBg, borderRadius: shape.pill,
    paddingHorizontal: 10, paddingVertical: 5, marginBottom: 8,
  },
  checkedInText: { color: th.success, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },

  qrFrame: {
    padding: 16, backgroundColor: th.surface,
    borderWidth: 1, borderColor: th.border, borderRadius: shape.card,
    marginVertical: 12,
  },

  playerName: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginTop: 4 },
  instruction: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', marginTop: 6, lineHeight: 19 },
});

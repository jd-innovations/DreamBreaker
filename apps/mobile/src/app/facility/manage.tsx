import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput, ScrollView, ActivityIndicator, Alert, Switch,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { goBack } from '@/lib/navigation';
import { useSession } from '@/hooks/useSession';
import { useFacilityRole } from '@/hooks/useFacilityRole';
import {
  fetchCourts, createCourt, updateCourt, deactivateCourt, reactivateCourt, type Court,
} from '@/lib/supabase/courts';
import {
  fetchBallMachines, createBallMachine, updateBallMachine,
  deactivateBallMachine, reactivateBallMachine, type BallMachine,
} from '@/lib/supabase/ballMachines';
import {
  fetchFacilityMembers, updateFacilityMemberRole, removeFacilityMember,
  facilityRoleAtLeast, type FacilityMember, type FacilityMemberRole,
} from '@/lib/supabase/facilityMembers';
import {
  fetchManagedFacilities, fetchPayoutStatus, fetchFacilityEarnings, facilityManagementError,
  type ManagedFacility, type PayoutStatus, type FacilityEarnings,
} from '@/lib/supabase/facilityManagement';
import { startConnectOnboarding } from '@/lib/payments/connectOnboarding';
import { OperatingHoursEditor } from '@/components/OperatingHoursEditor';

// Facility Marketplace Phase 2 — courts, machines and staff.
//
// A claimed facility with no courts is still unbookable, so this is what turns
// an approved application into something players can reserve.
//
// Everything here calls modules that already existed and had no caller:
// courts.ts, ballMachines.ts, facilityMembers.ts and useFacilityRole. An
// earlier revision reimplemented them — which is how it ended up unable to
// reactivate a court, unable to manage ball machines at all, and showing a
// read-only staff list beside an addFacilityMember that was right there.
//
// Rates are entered in dollars and stored in cents: hourly_rate_cents is what
// Phase 4 splits between the platform and the facility, and a rounding slip
// there is somebody's money.

type AssetKind = 'court' | 'machine';

type AssetDraft = {
  id?: string;
  kind: AssetKind;
  name: string;
  indoorOutdoor: 'indoor' | 'outdoor';
  rateDollars: string;
  isActive: boolean;
};

const newDraft = (kind: AssetKind): AssetDraft => ({
  kind, name: '', indoorOutdoor: 'outdoor', rateDollars: '', isActive: true,
});

function dollarsToCents(v: string): number | null {
  const n = Number(v.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

const money = (cents: number | null | undefined) => `$${((cents ?? 0) / 100).toFixed(2)}`;

export default function FacilityManageScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();

  const [facilities, setFacilities] = useState<ManagedFacility[]>([]);
  const [active, setActive] = useState<ManagedFacility | null>(null);
  const [courts, setCourts] = useState<Court[]>([]);
  const [machines, setMachines] = useState<BallMachine[]>([]);
  const [staff, setStaff] = useState<FacilityMember[]>([]);
  const [payout, setPayout] = useState<PayoutStatus | null>(null);
  const [earnings, setEarnings] = useState<FacilityEarnings | null>(null);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<AssetDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [connecting, setConnecting] = useState(false);

  // The existing hook rather than an inline role comparison — it already
  // exposes exactly these predicates.
  const { isManagerOrAbove, isOwner } = useFacilityRole(active?.id ?? null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const rows = await fetchManagedFacilities(user.id);
      setFacilities(rows);
      setActive(prev => (prev && rows.some(r => r.id === prev.id) ? prev : rows[0] ?? null));
    } catch {
      setFacilities([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { void load(); }, [load]);

  const loadDetail = useCallback(async (facilityId: string) => {
    try {
      // includeInactive: a manager has to see a retired asset to bring it back.
      const [c, m, st, p, e] = await Promise.all([
        fetchCourts(facilityId, { includeInactive: true }),
        fetchBallMachines(facilityId, { includeInactive: true }),
        fetchFacilityMembers(facilityId),
        fetchPayoutStatus(facilityId),
        fetchFacilityEarnings(facilityId),
      ]);
      setCourts(c); setMachines(m); setStaff(st); setPayout(p); setEarnings(e);
    } catch {
      setCourts([]); setMachines([]); setStaff([]); setPayout(null); setEarnings(null);
    }
  }, []);

  useEffect(() => { if (active?.id) void loadDetail(active.id); }, [active?.id, loadDetail]);

  async function submitAsset() {
    if (!draft || !active) return;
    const cents = dollarsToCents(draft.rateDollars);
    if (!draft.name.trim()) { Alert.alert('Name required', 'Give it a name players will recognise.'); return; }
    if (cents === null)     { Alert.alert('Rate required', 'Enter an hourly rate, or 0 for free.'); return; }

    setBusy(true);
    try {
      if (draft.kind === 'court') {
        if (draft.id) {
          await updateCourt(draft.id, {
            name: draft.name.trim(), indoorOutdoor: draft.indoorOutdoor,
            hourlyRateCents: cents, isActive: draft.isActive,
          });
        } else {
          await createCourt({
            facilityId: active.id, name: draft.name.trim(),
            indoorOutdoor: draft.indoorOutdoor, hourlyRateCents: cents,
          });
        }
      } else {
        if (draft.id) {
          await updateBallMachine(draft.id, {
            name: draft.name.trim(), hourlyRateCents: cents, isActive: draft.isActive,
          });
        } else {
          await createBallMachine({
            facilityId: active.id, name: draft.name.trim(), hourlyRateCents: cents,
          });
        }
      }
      setDraft(null);
      await loadDetail(active.id);
    } catch (e) {
      Alert.alert('Could not save', facilityManagementError(e));
    } finally {
      setBusy(false);
    }
  }

  function toggleAsset(kind: AssetKind, id: string, name: string, isActive: boolean) {
    const verb = isActive ? 'Retire' : 'Bring back';
    Alert.alert(
      `${verb} ${name}?`,
      isActive
        ? 'It stops appearing for new bookings. Existing reservations and their history are kept.'
        : 'It becomes bookable again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: verb,
          style: isActive ? 'destructive' : 'default',
          onPress: async () => {
            try {
              if (kind === 'court') {
                await (isActive ? deactivateCourt(id) : reactivateCourt(id));
              } else {
                await (isActive ? deactivateBallMachine(id) : reactivateBallMachine(id));
              }
              if (active?.id) await loadDetail(active.id);
            } catch (e) {
              Alert.alert('Could not update', facilityManagementError(e));
            }
          },
        },
      ],
    );
  }

  function changeStaffRole(member: FacilityMember) {
    if (!active) return;
    const options: FacilityMemberRole[] = ['staff', 'manager', 'owner'];
    Alert.alert(
      'Change role',
      'Owners manage payouts and staff. Managers run courts and deals. Staff check players in.',
      [
        ...options.map(r => ({
          text: r === member.role ? `${r} (current)` : r,
          onPress: async () => {
            if (r === member.role) return;
            try {
              await updateFacilityMemberRole(active.id, member.user_id, r);
              await loadDetail(active.id);
            } catch (e) {
              Alert.alert('Could not change role', facilityManagementError(e));
            }
          },
        })),
        {
          text: 'Remove from facility',
          style: 'destructive' as const,
          onPress: async () => {
            try {
              await removeFacilityMember(active.id, member.user_id);
              await loadDetail(active.id);
            } catch (e) {
              Alert.alert('Could not remove', facilityManagementError(e));
            }
          },
        },
        { text: 'Cancel', style: 'cancel' as const },
      ],
    );
  }

  async function connectPayouts() {
    if (!active || connecting) return;
    setConnecting(true);
    try {
      const res = await startConnectOnboarding('facility', active.id);
      if (!res.ok) {
        Alert.alert(
          'Could not start',
          res.code === 'not_facility_owner'
            ? 'Only the facility owner can set up payouts.'
            : 'Please try again in a moment.',
        );
        return;
      }
      // `completed` only means the browser returned. Stripe decides readiness
      // and tells us through the account.updated webhook, so re-read.
      await loadDetail(active.id);
    } finally {
      setConnecting(false);
    }
  }

  const assetRow = (
    kind: AssetKind, id: string, name: string, sub: string, isActive: boolean, onEdit: () => void,
  ) => (
    <View key={`${kind}:${id}`} style={[s.assetRow, !isActive && s.assetRetired]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.assetName} numberOfLines={1}>{name}{!isActive && ' · retired'}</Text>
        <Text style={s.assetSub}>{sub}</Text>
      </View>
      {isManagerOrAbove && (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <TouchableOpacity onPress={onEdit} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="create-outline" size={20} color={th.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => toggleAsset(kind, id, name, isActive)}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons
              name={isActive ? 'archive-outline' : 'refresh-outline'}
              size={20}
              color={th.textSecondary}
            />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />
      <View style={[s.header, { paddingTop: insets.top + spacing.sm }]}>
        <TouchableOpacity style={s.back} onPress={() => goBack('/(tabs)/profile')} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>My Facility</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xxxl, gap: spacing.lg }}
        keyboardShouldPersistTaps="handled"
      >
        {loading && <ActivityIndicator size="large" color={th.accent} style={{ marginTop: spacing.xxl }} />}

        {!loading && facilities.length === 0 && (
          <View style={s.card}>
            <Ionicons name="business-outline" size={30} color={th.textSecondary} />
            <Text style={s.cardTitle}>You don&rsquo;t manage a facility yet</Text>
            <Text style={s.cardBody}>
              Apply to manage your courts, and once approved you can set them up here.
            </Text>
            <TouchableOpacity style={s.secondary} onPress={() => router.push('/facility/apply' as never)} activeOpacity={0.85}>
              <Text style={s.secondaryText}>Apply</Text>
            </TouchableOpacity>
          </View>
        )}

        {!loading && facilities.length > 1 && (
          <View style={s.switcher}>
            {facilities.map(f => (
              <TouchableOpacity
                key={f.id}
                style={[s.switchChip, active?.id === f.id && s.switchChipOn]}
                onPress={() => setActive(f)}
                activeOpacity={0.8}
              >
                <Text style={[s.switchText, active?.id === f.id && s.switchTextOn]} numberOfLines={1}>
                  {f.name}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {!loading && active && (
          <>
            <View style={s.facilityCard}>
              <Text style={s.facilityName}>{active.name}</Text>
              <Text style={s.facilitySub}>you are {active.role}</Text>
            </View>

            <TouchableOpacity
              style={s.checkInBtn}
              onPress={() => router.push('/facility/check-in' as never)}
              activeOpacity={0.85}
            >
              <Ionicons name="qr-code-outline" size={20} color={th.textPrimary} />
              <Text style={s.checkInBtnText}>Check in a player</Text>
              <Ionicons name="chevron-forward" size={18} color={th.textSecondary} />
            </TouchableOpacity>

            {isManagerOrAbove && (
              <TouchableOpacity
                style={s.checkInBtn}
                onPress={() => router.push(`/facility/deals?facilityId=${active.id}` as never)}
                activeOpacity={0.85}
              >
                <Ionicons name="flash-outline" size={20} color={th.textPrimary} />
                <Text style={s.checkInBtnText}>Flash deals</Text>
                <Ionicons name="chevron-forward" size={18} color={th.textSecondary} />
              </TouchableOpacity>
            )}

            {/* ── Courts ─────────────────────────────────────────────────── */}
            <View style={s.sectionHead}>
              <Text style={s.sectionLabel}>COURTS</Text>
              {isManagerOrAbove && !draft && (
                <TouchableOpacity onPress={() => setDraft(newDraft('court'))} activeOpacity={0.7}>
                  <Text style={s.addLink}>+ Add court</Text>
                </TouchableOpacity>
              )}
            </View>

            {courts.length === 0 && !draft && (
              <Text style={s.empty}>
                No courts yet. Players cannot book this facility until at least one is added.
              </Text>
            )}

            {courts.map(c => assetRow(
              'court', c.id, c.name,
              `${c.indoor_outdoor ?? 'outdoor'} · ${money(c.hourly_rate_cents)}/hr`,
              c.is_active,
              () => setDraft({
                id: c.id, kind: 'court', name: c.name,
                indoorOutdoor: c.indoor_outdoor === 'indoor' ? 'indoor' : 'outdoor',
                rateDollars: ((c.hourly_rate_cents ?? 0) / 100).toFixed(2),
                isActive: c.is_active,
              }),
            ))}

            {/* ── Ball machines ──────────────────────────────────────────── */}
            <View style={s.sectionHead}>
              <Text style={s.sectionLabel}>BALL MACHINES</Text>
              {isManagerOrAbove && !draft && (
                <TouchableOpacity onPress={() => setDraft(newDraft('machine'))} activeOpacity={0.7}>
                  <Text style={s.addLink}>+ Add machine</Text>
                </TouchableOpacity>
              )}
            </View>

            {machines.length === 0 && !draft && (
              <Text style={s.empty}>No ball machines listed.</Text>
            )}

            {machines.map(m => assetRow(
              'machine', m.id, m.name, `${money(m.hourly_rate_cents)}/hr`, m.is_active,
              () => setDraft({
                id: m.id, kind: 'machine', name: m.name, indoorOutdoor: 'outdoor',
                rateDollars: ((m.hourly_rate_cents ?? 0) / 100).toFixed(2),
                isActive: m.is_active,
              }),
            ))}

            {/* ── Editor ─────────────────────────────────────────────────── */}
            {draft && (
              <View style={s.editor}>
                <Text style={s.editorTitle}>
                  {draft.id ? 'Edit' : 'New'} {draft.kind === 'court' ? 'court' : 'ball machine'}
                </Text>

                <Text style={s.fieldLabel}>Name</Text>
                <TextInput
                  style={s.input}
                  value={draft.name}
                  onChangeText={v => setDraft({ ...draft, name: v })}
                  placeholder={draft.kind === 'court' ? 'Court 1' : 'Machine 1'}
                  placeholderTextColor={th.textSecondary}
                />

                {draft.kind === 'court' && (
                  <>
                    <Text style={s.fieldLabel}>Type</Text>
                    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                      {(['indoor', 'outdoor'] as const).map(t => (
                        <TouchableOpacity
                          key={t}
                          style={[s.typeChip, draft.indoorOutdoor === t && s.typeChipOn]}
                          onPress={() => setDraft({ ...draft, indoorOutdoor: t })}
                          activeOpacity={0.8}
                        >
                          <Text style={[s.typeText, draft.indoorOutdoor === t && s.typeTextOn]}>{t}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}

                <Text style={s.fieldLabel}>Hourly rate (USD)</Text>
                <TextInput
                  style={s.input}
                  value={draft.rateDollars}
                  onChangeText={v => setDraft({ ...draft, rateDollars: v })}
                  placeholder="25.00"
                  placeholderTextColor={th.textSecondary}
                  keyboardType="decimal-pad"
                />

                {draft.id && (
                  <View style={s.switchRow}>
                    <Text style={s.fieldLabel}>Bookable</Text>
                    <Switch
                      value={draft.isActive}
                      onValueChange={v => setDraft({ ...draft, isActive: v })}
                      trackColor={{ true: th.accent, false: th.border }}
                    />
                  </View>
                )}

                <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
                  <TouchableOpacity style={[s.secondary, { flex: 1 }]} onPress={() => setDraft(null)} activeOpacity={0.85}>
                    <Text style={[s.secondaryText, { textAlign: 'center' }]}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.saveBtn, { flex: 1 }, busy && s.submitDisabled]}
                    onPress={submitAsset}
                    disabled={busy}
                    activeOpacity={0.85}
                  >
                    {busy
                      ? <ActivityIndicator size="small" color={th.onPrimary} />
                      : <Text style={s.saveText}>Save</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            )}

            {/* ── Hours ──────────────────────────────────────────────────── */}
            <View style={s.sectionHead}>
              <Text style={s.sectionLabel}>HOURS</Text>
            </View>
            <OperatingHoursEditor ownerType="facility" ownerId={active.id} canEdit={isManagerOrAbove} />

            {/* ── Staff ──────────────────────────────────────────────────── */}
            <View style={s.sectionHead}>
              <Text style={s.sectionLabel}>STAFF</Text>
            </View>
            {staff.map(m => {
              const canEdit = facilityRoleAtLeast(active.role, 'manager') && m.user_id !== user?.id;
              return (
                <TouchableOpacity
                  key={m.user_id}
                  style={s.assetRow}
                  activeOpacity={canEdit ? 0.8 : 1}
                  disabled={!canEdit}
                  onPress={() => changeStaffRole(m)}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.assetName} numberOfLines={1}>
                      {m.user_id === user?.id ? 'You' : m.user_id.slice(0, 8)}
                    </Text>
                    <Text style={s.assetSub}>{m.role}</Text>
                  </View>
                  {canEdit && <Ionicons name="chevron-forward" size={18} color={th.textSecondary} />}
                </TouchableOpacity>
              );
            })}

            {/* ── Payouts ────────────────────────────────────────────────── */}
            <View style={s.sectionHead}>
              <Text style={s.sectionLabel}>PAYOUTS</Text>
            </View>

            {payout?.onboarded ? (
              <>
                <View style={s.payoutReady}>
                  <Ionicons name="checkmark-circle" size={20} color={th.success} />
                  <Text style={s.payoutReadyText}>This facility can receive payouts.</Text>
                </View>

                {earnings && (
                  <View style={s.payoutCard}>
                    <View style={s.earningsRow}>
                      <Text style={s.earningsLabel}>Pending</Text>
                      <Text style={s.earningsValue}>{money(earnings.pendingCents)}</Text>
                    </View>
                    <View style={s.earningsRow}>
                      <Text style={s.earningsLabel}>Paid out</Text>
                      <Text style={s.earningsValue}>{money(earnings.paidCents)}</Text>
                    </View>
                    {/* Said explicitly. A facility under the floor otherwise
                        concludes it is simply not being paid. */}
                    <Text style={s.footnote}>
                      {earnings.pendingCents < earnings.minimumCents
                        ? `Payouts go out on Mondays once pending reaches ${money(earnings.minimumCents)}.`
                        : 'Paid out on Mondays, 48 hours after each booking ends.'}
                    </Text>
                  </View>
                )}
              </>
            ) : (
              <View style={s.payoutCard}>
                <Text style={s.payoutTitle}>
                  {payout?.hasAccount ? 'Finish your payout setup' : 'Set up payouts'}
                </Text>
                <Text style={s.payoutBody}>
                  Bookings are paid to the business, not to a personal account. Stripe will ask for
                  the company&rsquo;s EIN, its owners, and a photo ID for whoever signs — have those
                  to hand before you start.
                </Text>
                {isOwner ? (
                  <TouchableOpacity
                    style={[s.saveBtn, connecting && s.submitDisabled]}
                    onPress={connectPayouts}
                    disabled={connecting}
                    activeOpacity={0.85}
                  >
                    {connecting
                      ? <ActivityIndicator size="small" color={th.onPrimary} />
                      : <Text style={s.saveText}>
                          {payout?.hasAccount ? 'Continue setup' : 'Set up payouts'}
                        </Text>}
                  </TouchableOpacity>
                ) : (
                  <Text style={s.footnote}>Only the facility owner can set this up.</Text>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.screenH, paddingBottom: spacing.md, backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  // sectionTitle, not pageTitle. tokens.ts draws the line explicitly: pageTitle
  // (28/900) is the large LEFT-ALIGNED title on a TAB ROOT, sectionTitle
  // (17/900) is the small centred title a PUSHED screen puts beside its back
  // button. This is the latter.
  headerTitle: { fontSize: text.sectionTitle.size, fontWeight: '900', color: th.textPrimary },

  switcher: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  switchChip: {
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: shape.pill,
    borderWidth: 1, borderColor: th.border, backgroundColor: th.surface, maxWidth: 200,
  },
  switchChipOn: { borderColor: th.accent, backgroundColor: th.accentBg },
  switchText: { fontSize: text.chipValue.size, color: th.textSecondary, fontWeight: '800' },
  switchTextOn: { color: th.textPrimary },

  facilityCard: {
    padding: spacing.lg, backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, gap: spacing.xs,
  },
  facilityName: { fontSize: text.sectionTitle.size, fontWeight: '900', color: th.textPrimary, },
  facilitySub: { fontSize: text.caption.size, fontWeight: '500', color: th.textSecondary, textTransform: 'capitalize' },

  checkInBtn: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.lg,
    backgroundColor: th.accentBg, borderRadius: shape.card,
    borderWidth: 1.5, borderColor: th.accentBorder,
  },
  checkInBtnText: { fontSize: text.actionLarge.size, fontWeight: '800', flex: 1, color: th.textPrimary, },

  sectionHead: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  sectionLabel: { color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing },
  addLink: { color: th.accent, fontSize: text.link.size, fontWeight: '700' },
  empty: { fontSize: text.body.size, fontWeight: '500', color: th.textSecondary, lineHeight: 21 },

  assetRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md,
    backgroundColor: th.surface, borderRadius: shape.card, borderWidth: 1, borderColor: th.border,
  },
  assetRetired: { opacity: 0.55 },
  assetName: { fontSize: text.actionLarge.size, fontWeight: '800', color: th.textPrimary, },
  assetSub: { fontSize: text.caption.size, fontWeight: '500', color: th.textSecondary, textTransform: 'capitalize' },

  editor: {
    padding: spacing.lg, backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1.5, borderColor: th.accentBorder, gap: spacing.sm,
  },
  editorTitle: { fontSize: text.actionLarge.size, fontWeight: '800', color: th.textPrimary, marginBottom: spacing.xs },
  fieldLabel: { fontSize: text.fieldLabel.size, color: th.textSecondary, fontWeight: '800' },
  input: {
    borderWidth: 1, borderColor: th.border, borderRadius: shape.panel,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', backgroundColor: th.surface, minHeight: 44,
  },
  typeChip: {
    flex: 1, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: shape.cta,
    borderWidth: 1.5, borderColor: th.border,
  },
  typeChipOn: { borderColor: th.accent, backgroundColor: th.accentBg },
  typeText: { color: th.textSecondary, fontSize: text.rowTitle.size, fontWeight: '700', textTransform: 'capitalize' },
  typeTextOn: { color: th.textPrimary, fontWeight: '800' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  card: {
    padding: spacing.xl, backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, alignItems: 'center', gap: spacing.sm,
  },
  cardTitle: { fontSize: text.sectionTitle.size, fontWeight: '900', color: th.textPrimary, textAlign: 'center' },
  cardBody: { fontSize: text.body.size, fontWeight: '500', color: th.textSecondary, textAlign: 'center', lineHeight: 21 },

  secondary: {
    paddingVertical: spacing.md, paddingHorizontal: spacing.xxl,
    borderRadius: shape.cta, borderWidth: 1.5, borderColor: th.border,
  },
  secondaryText: { color: th.textPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
  saveBtn: {
    backgroundColor: th.primary, borderRadius: shape.cta, paddingVertical: spacing.md,
    alignItems: 'center', justifyContent: 'center',
  },
  saveText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
  submitDisabled: { opacity: 0.4 },

  footnote: { fontSize: text.caption.size, fontWeight: '500', color: th.textSecondary, marginTop: spacing.sm },

  payoutCard: {
    padding: spacing.lg, backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border, gap: spacing.sm,
  },
  payoutTitle: { fontSize: text.actionLarge.size, fontWeight: '800', color: th.textPrimary, },
  payoutBody: { fontSize: text.body.size, fontWeight: '500', color: th.textSecondary, lineHeight: 21 },
  payoutReady: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md,
    backgroundColor: th.successBg, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.success,
  },
  payoutReadyText: { fontSize: text.body.size, fontWeight: '500', color: th.textPrimary, flex: 1 },
  earningsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  earningsLabel: { fontSize: text.body.size, fontWeight: '500', color: th.textSecondary, },
  earningsValue: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
});

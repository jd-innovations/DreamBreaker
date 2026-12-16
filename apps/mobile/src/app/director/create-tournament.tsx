import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, KeyboardAvoidingView, Platform, Alert, Modal, Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { fixedColors, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useSession } from '@/hooks/useSession';
import { useProfile } from '@/hooks/useProfile';
import { createDraftTournament, setTournamentCover } from '@/lib/supabase/tournaments';
import { replaceImage } from '@/lib/media';
import { CoverImagePicker } from '@/components/media/CoverImagePicker';
import { DEFAULT_EVENT_COVER } from '@/lib/eventCover';
import AmenityPicker from '@/components/AmenityPicker';
import { FacilityPicker, type FacilityPickerValue } from '@/components/FacilityPicker';
import { CourtListEditor } from '@/components/CourtListEditor';
import { TournamentFormatPicker } from '@/components/TournamentFormatPicker';
import { DEFAULT_POOL_COUNT, TOURNAMENT_FORMAT_LABELS, type TournamentFormatKey } from '@/lib/tournamentFormats';
import { useSupportContext } from '@/lib/support/supportContext';

// ─── Theme ────────────────────────────────────────────────────────────────────


// ─── Step definitions ─────────────────────────────────────────────────────────

type StepKey = 'basics' | 'dates' | 'registration' | 'image' | 'review';

const STEPS: { key: StepKey; title: string; icon: string }[] = [
  { key: 'basics',       title: 'Basics',       icon: 'create-outline'       },
  { key: 'dates',        title: 'Dates',         icon: 'calendar-outline'     },
  { key: 'registration', title: 'Registration',  icon: 'card-outline'         },
  // Optional, and placed last before Review on purpose: it is the only step a
  // director can skip, and adding it here means the hero lands while the
  // tournament is still a draft. Doing it after approval instead would send the
  // tournament back to the approval queue -- updateTournamentDetails sets
  // revertToPendingApproval for anything that is not a draft.
  { key: 'image',        title: 'Hero Image',    icon: 'image-outline'        },
  { key: 'review',       title: 'Review',        icon: 'checkmark-circle-outline' },
];

// ─── Form state ───────────────────────────────────────────────────────────────

type FormState = {
  name: string;
  venue: string;
  city: string;
  state: string;
  date: string;
  startTime: string;   // "HH:MM" 24h, '' when the director leaves it unset
  registrationOpenDate: string;
  registrationCloseDate: string;
  entryFee: string;
  holdFee: string;
  drawSize: string;
};

const EMPTY: FormState = {
  name:                 '',
  venue:                '',
  city:                 '',
  state:                '',
  date:                 '',
  startTime:            '',
  registrationOpenDate: '',
  registrationCloseDate:'',
  entryFee:             '',
  holdFee:              '',
  drawSize:             '',
};

// ─── Field component ──────────────────────────────────────────────────────────

function Field({
  label, value, onChange, placeholder, keyboardType, error, hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad';
  error?: string;
  hint?: string;
}) {
  const f = useThemedStyles(fStyles);
  const { roles: th } = useTheme();
  return (
    <View style={f.wrap}>
      <Text style={f.label}>{label}</Text>
      {hint && <Text style={f.hint}>{hint}</Text>}
      <TextInput
        style={[f.input, !!error && f.inputError]}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder ?? ''}
        placeholderTextColor={th.textSecondary}
        keyboardType={keyboardType ?? 'default'}
        autoCorrect={false}
        autoCapitalize={keyboardType ? 'none' : 'words'}
      />
      {error && (
        <View style={f.errorRow}>
          <Ionicons name="alert-circle-outline" size={12} color={th.danger} />
          <Text style={f.errorText}>{error}</Text>
        </View>
      )}
    </View>
  );
}

function DateField({
  label, value, onPress, error, hint,
}: {
  label: string;
  value: string;
  onPress: () => void;
  error?: string;
  hint?: string;
}) {
  const f = useThemedStyles(fStyles);
  const { roles: th } = useTheme();
  return (
    <View style={f.wrap}>
      <Text style={f.label}>{label}</Text>
      {hint && <Text style={f.hint}>{hint}</Text>}
      <TouchableOpacity
        style={[f.input, f.dateInput, !!error && f.inputError]}
        onPress={onPress}
        activeOpacity={0.7}
      >
        <Ionicons name="calendar-outline" size={16} color={th.textSecondary} />
        <Text style={value ? f.dateValue : f.dateValuePlaceholder}>
          {value || 'Select a date'}
        </Text>
      </TouchableOpacity>
      {error && (
        <View style={f.errorRow}>
          <Ionicons name="alert-circle-outline" size={12} color={th.danger} />
          <Text style={f.errorText}>{error}</Text>
        </View>
      )}
    </View>
  );
}

const fStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap: { marginBottom: 18 },
  label: { color: th.textPrimary, fontSize: text.fieldLabel.size, fontWeight: '800', marginBottom: 4 },
  hint: { color: th.textSecondary, fontSize: 11, marginBottom: 6 },
  input: {
    backgroundColor: th.surface, borderWidth: 1.5, borderColor: th.border,
    borderRadius: shape.panel, paddingHorizontal: 14, paddingVertical: 13,
    fontSize: text.body.size, fontWeight: '500', color: th.textPrimary,
  },
  inputError: { borderColor: th.danger },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5 },
  errorText: { color: th.danger, fontSize: 11, fontWeight: '600' },

  dateInput: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateValue: { fontSize: text.body.size, fontWeight: '500', color: th.textPrimary },
  dateValuePlaceholder: { fontSize: text.body.size, fontWeight: '500', color: th.textSecondary },
});

// ─── Step progress bar ────────────────────────────────────────────────────────

function StepBar({ currentIdx }: { currentIdx: number }) {
  const sb = useThemedStyles(sbStyles);
  return (
    <View style={sb.row}>
      {STEPS.map((step, i) => {
        const done    = i < currentIdx;
        const active  = i === currentIdx;
        return (
          <React.Fragment key={step.key}>
            <View style={[sb.dot, done && sb.dotDone, active && sb.dotActive]}>
              {done
                ? <Ionicons name="checkmark" size={12} color={fixedColors.onStatus} />
                : <Text style={[sb.dotNum, active && sb.dotNumActive]}>{i + 1}</Text>
              }
            </View>
            {i < STEPS.length - 1 && (
              <View style={[sb.line, done && sb.lineDone]} />
            )}
          </React.Fragment>
        );
      })}
    </View>
  );
}

const sbStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 14,
    backgroundColor: th.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  dot: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: th.background, borderWidth: 1.5, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  dotActive: { backgroundColor: th.primary, borderColor: th.textPrimary },
  dotDone: { backgroundColor: th.success, borderColor: th.success },
  dotNum: { color: th.textSecondary, fontSize: 11, fontWeight: '800' },
  dotNumActive: { color: th.onPrimary },
  line: { flex: 1, height: 2, backgroundColor: th.border },
  lineDone: { backgroundColor: th.success },
});

// ─── Review row ───────────────────────────────────────────────────────────────

function ReviewRow({ label, value }: { label: string; value: string }) {
  const rv = useThemedStyles(rvStyles);
  return (
    <View style={rv.row}>
      <Text style={rv.label}>{label}</Text>
      <Text style={rv.value} numberOfLines={2}>{value}</Text>
    </View>
  );
}

const rvStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'flex-start',
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  label: { flex: 1, color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  value: { flex: 2, color: th.textPrimary,    fontSize: text.fieldLabel.size, fontWeight: '800', textAlign: 'right' },
});

// ─── Date parsing ─────────────────────────────────────────────────────────────
// Form fields store the canonical ISO date (YYYY-MM-DD) the picker produces —
// never a locale-formatted string. Re-parsing a human string like "Sep 16,
// 2026" via `new Date(string)` is implementation-defined per spec and not
// reliably supported by Hermes on-device (it can format a Date into that
// string fine, but can't necessarily parse it back), which is why free-text
// entry broke validation. Bare ISO dates are spec-guaranteed parseable
// everywhere, so this only ever has to validate/pass through that form.

function parseFormDate(input: string): string | null {
  const trimmed = input.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const d = new Date(`${trimmed}T00:00:00`);
  return isNaN(d.getTime()) ? null : trimmed;
}

// Formats a stored ISO date for display, e.g. "2026-09-16" → "Sep 16, 2026".
function formatDisplayDate(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// "HH:MM" → a Date carrying only that wall-clock time, for seeding the picker.
function parseFormTime(input: string): Date | null {
  const m = /^(\d{2}):(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const d = new Date();
  d.setHours(h, min, 0, 0);
  return d;
}

// "14:30" → "2:30 PM". Empty when unset, so the field can read "Optional".
function formatDisplayTime(hhmm: string): string {
  const d = parseFormTime(hhmm);
  if (!d) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// ─── Validation ───────────────────────────────────────────────────────────────

type Errors = Partial<Record<keyof FormState, string>>;

function validateStep(step: StepKey, form: FormState, stripeOnboarded: boolean): Errors {
  const e: Errors = {};

  if (step === 'basics') {
    if (!form.name.trim())   e.name  = 'Tournament name is required';
    if (!form.venue.trim())  e.venue = 'Venue / location is required';
    if (!form.city.trim())   e.city  = 'City is required';
    if (!form.state.trim())  e.state = 'State is required';
  }

  if (step === 'dates') {
    if (!form.date.trim())                       e.date = 'Tournament date is required';
    else if (!parseFormDate(form.date))           e.date = 'Pick a tournament date';

    if (!form.registrationCloseDate.trim())       e.registrationCloseDate = 'Registration close date is required';
    else if (!parseFormDate(form.registrationCloseDate)) e.registrationCloseDate = 'Pick a registration close date';

    if (form.registrationOpenDate.trim() && !parseFormDate(form.registrationOpenDate))
      e.registrationOpenDate = 'Pick a registration open date';

    // Both mirror database CHECK constraints (check_reg_before_event,
    // check_reg_dates). Reproduced 2026-09-04: an event on Sep 5 with
    // registration closing Sep 6 passed every per-field check above, reached
    // Supabase, and failed there with the constraint name in a console log
    // nobody sees — surfacing to the director as "Failed to create tournament.
    // Please try again." with no hint which date was wrong.
    const eventDate  = parseFormDate(form.date);
    const closeDate  = parseFormDate(form.registrationCloseDate);
    const openDate   = form.registrationOpenDate.trim() ? parseFormDate(form.registrationOpenDate) : null;

    if (!e.registrationCloseDate && eventDate && closeDate && closeDate > eventDate) {
      e.registrationCloseDate = 'Registration must close on or before the tournament date';
    }
    if (!e.registrationOpenDate && !e.registrationCloseDate && openDate && closeDate && openDate >= closeDate) {
      e.registrationOpenDate = 'Registration must open before it closes';
    }
  }

  if (step === 'registration') {
    const entry = parseFloat(form.entryFee);
    const hold  = parseFloat(form.holdFee);
    const draw  = parseInt(form.drawSize, 10);

    if (!form.entryFee.trim() || isNaN(entry) || entry < 0)
      e.entryFee = 'Entry fee must be $0 or more';
    else if (entry > 0 && !stripeOnboarded)
      // Names where to go rather than a website with no link. The screen is
      // reachable from Account Settings > Payouts; a validation message cannot
      // navigate, so it points instead of dead-ending.
      e.entryFee = 'Set up payouts in Account Settings before charging an entry fee';

    if (!form.holdFee.trim() || isNaN(hold) || hold < 0)
      e.holdFee = 'Deposit must be $0 or more';
    else if (!isNaN(entry) && entry === 0 && hold > 0)
      e.holdFee = 'Deposit must be $0 for a free tournament';
    else if (!isNaN(entry) && entry > 0 && hold >= entry)
      e.holdFee = 'Deposit must be less than the entry fee';

    if (!form.drawSize.trim() || isNaN(draw) || draw <= 0)
      e.drawSize = 'Draw size must be greater than 0';
  }

  return e;
}

function validateAll(form: FormState, stripeOnboarded: boolean): Errors {
  return {
    ...validateStep('basics', form, stripeOnboarded),
    ...validateStep('dates', form, stripeOnboarded),
    ...validateStep('registration', form, stripeOnboarded),
  };
}

function fmt(dollarStr: string): string {
  const n = parseFloat(dollarStr);
  return isNaN(n) ? dollarStr : `$${n.toFixed(2)}`;
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function CreateTournamentScreen() {
  const f = useThemedStyles(fStyles);
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets       = useSafeAreaInsets();
  const { user, loading: authLoading } = useSession();
  const { profile } = useProfile();
  const stripeOnboarded = !!profile?.stripe_connect_onboarded_at;

  useEffect(() => {
    if (!authLoading && !user) router.replace('/sign-in' as never);
  }, [user, authLoading]);

  const [stepIdx, setStepIdx]   = useState(0);
  const [form, setForm]         = useState<FormState>(EMPTY);
  const [amenities, setAmenities] = useState<string[]>([]);
  const [errors, setErrors]     = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [facilityId,   setFacilityId]   = useState<string | null>(null);
  // Local file:// URI staged by the Hero Image step. Nothing is uploaded until
  // submit(), because the storage path is keyed on a tournament id that does
  // not exist yet.
  const [coverUri,     setCoverUri]     = useState<string | null>(null);

  // Multi-step form with its own sticky bottom action bar -- minimized per §7's create-* rule.
  useSupportContext({ feature: 'event_creation', visibility: 'minimized', metadata: { is_director: true } });
  const [pickerValue,  setPickerValue]  = useState<FacilityPickerValue | null>(null);
  // Courts reserved at the venue, by real name. Optional here; also settable
  // later from the Command Center (and on the day, from the court picker).
  const [courts,       setCourts]       = useState<string[]>([]);
  // Tournament structure, mirroring web's create dialog (same keys/default).
  const [tournamentFormat, setTournamentFormat] = useState<TournamentFormatKey>('single_elim');
  const [poolCount,        setPoolCount]        = useState(DEFAULT_POOL_COUNT);
  const [activeDateField, setActiveDateField] = useState<
    'date' | 'registrationOpenDate' | 'registrationCloseDate' | null
  >(null);
  const [dateDraft, setDateDraft] = useState(new Date());

  function openDatePicker(field: 'date' | 'registrationOpenDate' | 'registrationCloseDate') {
    const iso = parseFormDate(form[field]);
    setDateDraft(iso ? new Date(`${iso}T00:00:00`) : new Date());
    setActiveDateField(field);
  }

  function confirmDate(d: Date) {
    if (!activeDateField) return;
    // Build ISO from local date components, not toISOString() (UTC-based
    // and can shift the date by a day depending on the device's timezone).
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    set(activeDateField, `${y}-${m}-${day}`);
  }

  function handleDateChange(_: DateTimePickerEvent, d?: Date) {
    if (Platform.OS === 'android') {
      setActiveDateField(null);
      if (d) confirmDate(d);
      return;
    }
    if (d) setDateDraft(d);
  }

  // ── Start time ──────────────────────────────────────────────────────────────
  // Kept separate from the date picker above: that one writes ISO dates into
  // three different fields, this one writes a wall-clock "HH:MM" into exactly
  // one, and mixing the two made confirmDate() have to branch on mode.
  const [timeOpen, setTimeOpen]   = useState(false);
  const [timeDraft, setTimeDraft] = useState(() => {
    const d = new Date();
    d.setHours(8, 0, 0, 0);   // 8:00 AM — a sane default for a tournament day
    return d;
  });

  function openTimePicker() {
    const existing = parseFormTime(form.startTime);
    if (existing) setTimeDraft(existing);
    setTimeOpen(true);
  }

  function confirmTime(d: Date) {
    set('startTime', `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  }

  function handleTimeChange(_: DateTimePickerEvent, d?: Date) {
    if (Platform.OS === 'android') {
      setTimeOpen(false);
      if (d) confirmTime(d);
      return;
    }
    if (d) setTimeDraft(d);
  }

  function handlePickerChange(v: FacilityPickerValue) {
    setPickerValue(v);
    if (v.mode === 'facility') {
      setFacilityId(v.facilityId);
      set('venue', v.name);
      set('city',  v.city);
      set('state', v.state);
    } else {
      setFacilityId(null);
    }
  }

  const currentStep = STEPS[stepIdx];

  function set(field: keyof FormState, value: string) {
    setForm(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => { const e = { ...prev }; delete e[field]; return e; });
  }

  function tryNext() {
    const e = validateStep(currentStep.key, form, stripeOnboarded);
    if (Object.keys(e).length > 0) {
      setErrors(e);
      return;
    }
    setErrors({});
    setStepIdx(i => i + 1);
  }

  function goBack() {
    if (stepIdx === 0) { router.back(); return; }
    setStepIdx(i => i - 1);
  }

  async function submit() {
    const e = validateAll(form, stripeOnboarded);
    if (Object.keys(e).length > 0) {
      setErrors(e);
      Alert.alert('Please fix errors', 'Review your entries and correct any issues before submitting.');
      return;
    }
    if (!user?.id) return;

    const eventDate = parseFormDate(form.date);
    const closesAt  = parseFormDate(form.registrationCloseDate);
    if (!eventDate || !closesAt) {
      Alert.alert('Please fix errors', 'Review your entries and correct any issues before submitting.');
      return;
    }

    setSubmitting(true);
    const t = await createDraftTournament({
      directorId:           user.id,
      amenities,
      name:                 form.name.trim(),
      venue:                form.venue.trim(),
      city:                 form.city.trim(),
      state:                form.state.trim().toUpperCase(),
      eventDate,
      startTime:            form.startTime.trim() || null,
      registrationOpensAt:  parseFormDate(form.registrationOpenDate),
      registrationClosesAt: closesAt,
      entryFeeCents:        Math.round(parseFloat(form.entryFee) * 100),
      holdFeeCents:         Math.round(parseFloat(form.holdFee)  * 100),
      drawSize:             parseInt(form.drawSize, 10),
      facilityId,
      courts,
      tournamentFormat,
      poolCount: tournamentFormat === 'pool_bracket' ? poolCount : null,
    });

    if (!t) {
      setSubmitting(false);
      Alert.alert('Error', 'Failed to create tournament. Please try again.');
      return;
    }

    // Cover goes up AFTER the insert: the tournamentCover storage path is
    // keyed on the tournament id, so there is nothing to upload against until
    // the row exists.
    //
    // A failure here must never lose the tournament -- it has already been
    // created, and the director has filled in five steps. So this is
    // best-effort: report it, say where to retry, and continue. replaceImage
    // rolls the uploaded object back if the DB write fails, so a failure
    // leaves no orphan either way.
    if (coverUri) {
      try {
        await replaceImage(
          { uri: coverUri, category: 'tournamentCover', entityId: t.id, ownerId: user.id, previousUrl: null },
          async (uploaded) => {
            const res = await setTournamentCover(t.id, uploaded.url);
            if (!res.ok) throw new Error(res.error);
          },
        );
      } catch (err) {
        console.warn('[create-tournament] cover upload failed:', err);
        Alert.alert(
          'Tournament created',
          'Your hero image could not be uploaded. You can add it from Edit Tournament — the tournament itself saved fine.',
        );
      }
    }

    router.replace(`/tournament/${t.id}/command-center` as never);
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* ── Header ── */}
      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={goBack} activeOpacity={0.7}>
          <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle}>Create Tournament</Text>
          <Text style={s.headerSub}>{currentStep.title}</Text>
        </View>
      </View>

      {/* ── Step progress ── */}
      <StepBar currentIdx={stepIdx} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={0}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 100 }]}
        >

          {/* ── STEP 1: Basics ── */}
          {currentStep.key === 'basics' && (
            <View style={s.stepBody}>
              <View style={s.stepHero}>
                <Ionicons name="create-outline" size={28} color={th.accent} />
                <Text style={s.stepHeroTitle}>Tournament Basics</Text>
                <Text style={s.stepHeroSub}>Give your tournament a name and location.</Text>
              </View>
              <Field
                label="Tournament Name *"
                value={form.name}
                onChange={v => set('name', v)}
                placeholder="e.g. Suncoast Summer Slam"
                error={errors.name}
              />
              {/* Facility picker — optional; auto-fills venue/city/state */}
              <View style={{ marginBottom: 6 }}>
                <Text style={f.label}>Facility Directory <Text style={{ color: th.textSecondary, fontWeight: '400' }}>(optional)</Text></Text>
                <FacilityPicker value={pickerValue} onChange={handlePickerChange} />
              </View>

              <Field
                label="Venue / Location *"
                value={form.venue}
                onChange={v => set('venue', v)}
                placeholder="e.g. Lakewood Ranch Sports Complex"
                error={errors.venue}
              />
              <Field
                label="City *"
                value={form.city}
                onChange={v => set('city', v)}
                placeholder="e.g. Bradenton"
                error={errors.city}
              />
              <Field
                label="State *"
                value={form.state}
                onChange={v => set('state', v)}
                placeholder="e.g. FL"
                error={errors.state}
              />

              <View style={{ marginTop: 6, marginBottom: 14 }}>
                <Text style={f.label}>Courts <Text style={{ color: th.textSecondary, fontWeight: '400' }}>(optional)</Text></Text>
                <CourtListEditor
                  value={courts}
                  onChange={setCourts}
                  venueCourtCount={pickerValue?.mode === 'facility' ? pickerValue.courtCount : null}
                />
              </View>

              <View style={{ marginTop: 6 }}>
                <AmenityPicker value={amenities} onChange={setAmenities} />
              </View>
            </View>
          )}

          {/* ── STEP 2: Dates ── */}
          {currentStep.key === 'dates' && (
            <View style={s.stepBody}>
              <View style={s.stepHero}>
                <Ionicons name="calendar-outline" size={28} color={th.accent} />
                <Text style={s.stepHeroTitle}>Tournament Dates</Text>
                <Text style={s.stepHeroSub}>Set when the tournament runs and when registration is open.</Text>
              </View>
              <DateField
                label="Tournament Date *"
                value={formatDisplayDate(form.date)}
                onPress={() => openDatePicker('date')}
                error={errors.date}
              />
              <DateField
                label="Start Time"
                value={formatDisplayTime(form.startTime)}
                onPress={openTimePicker}
                hint="Optional — leave blank if the schedule varies by division"
              />
              <DateField
                label="Registration Opens"
                value={formatDisplayDate(form.registrationOpenDate)}
                onPress={() => openDatePicker('registrationOpenDate')}
                hint="Optional — leave blank if open now"
                error={errors.registrationOpenDate}
              />
              <DateField
                label="Registration Closes *"
                value={formatDisplayDate(form.registrationCloseDate)}
                onPress={() => openDatePicker('registrationCloseDate')}
                hint="Must be on or before the tournament date"
                error={errors.registrationCloseDate}
              />
            </View>
          )}

          {/* ── STEP 3: Registration ── */}
          {currentStep.key === 'registration' && (
            <View style={s.stepBody}>
              <View style={s.stepHero}>
                <Ionicons name="card-outline" size={28} color={th.accent} />
                <Text style={s.stepHeroTitle}>Registration Settings</Text>
                <Text style={s.stepHeroSub}>Set your fees and draw size. Enter dollar amounts.</Text>
              </View>
              <Field
                label="Entry Fee (per player) *"
                value={form.entryFee}
                onChange={v => set('entryFee', v)}
                placeholder="e.g. 75.00"
                keyboardType="decimal-pad"
                hint={stripeOnboarded
                  ? 'Charged to EACH player, including both partners on a doubles team — a pair pays this twice.'
                  : 'Enter $0 — connect Stripe payouts on web to charge an entry fee'}
                error={errors.entryFee}
              />
              <Field
                label="Hold / Deposit Amount *"
                value={form.holdFee}
                onChange={v => set('holdFee', v)}
                placeholder="e.g. 10.00"
                keyboardType="decimal-pad"
                hint="Deposit to hold a spot — must be less than entry fee"
                error={errors.holdFee}
              />
              <Field
                label="Draw Size *"
                value={form.drawSize}
                onChange={v => set('drawSize', v)}
                placeholder="e.g. 32"
                keyboardType="numeric"
                hint="Maximum number of registered players"
                error={errors.drawSize}
              />
              <View style={{ marginTop: 6 }}>
                <Text style={f.label}>Tournament Format *</Text>
                <TournamentFormatPicker
                  value={tournamentFormat}
                  onChange={setTournamentFormat}
                  poolCount={poolCount}
                  onPoolCountChange={setPoolCount}
                />
              </View>
            </View>
          )}

          {/* ── STEP 4: Hero Image (optional) ── */}
          {currentStep.key === 'image' && (
            <View style={s.stepBody}>
              <View style={s.stepHero}>
                <Ionicons name="image-outline" size={28} color={th.accent} />
                <Text style={s.stepHeroTitle}>Hero Image</Text>
                <Text style={s.stepHeroSub}>
                  The photo players see on your tournament card and page. Optional — you can add or
                  change it later from Edit Tournament.
                </Text>
              </View>

              <CoverImagePicker
                value={coverUri}
                onChange={setCoverUri}
                badgeLabel={coverUri ? 'Change' : 'Add Photo'}
              />
              <Text style={s.coverHint}>
                {coverUri
                  ? 'Looks good. Continue to review your tournament.'
                  : 'No image yet — a default court photo will be used until you add one.'}
              </Text>
            </View>
          )}

          {/* ── STEP 5: Review ── */}
          {currentStep.key === 'review' && (
            <View style={s.stepBody}>
              <View style={s.stepHero}>
                <Ionicons name="checkmark-circle-outline" size={28} color={th.accent} />
                <Text style={s.stepHeroTitle}>Review & Create</Text>
                <Text style={s.stepHeroSub}>Confirm your tournament details before creating it.</Text>
              </View>

              {/* Show what was picked -- a hero chosen two steps ago is easy to
                  forget, and this is the last point it can be changed before the
                  tournament exists. */}
              <Image
                source={coverUri ? { uri: coverUri } : DEFAULT_EVENT_COVER}
                style={s.reviewCover}
                resizeMode="cover"
              />
              <Text style={s.coverHint}>
                {coverUri ? 'Your hero image' : 'Default hero image'}
              </Text>

              <View style={s.reviewCard}>
                <Text style={s.reviewSection}>TOURNAMENT DETAILS</Text>
                <ReviewRow label="Name"     value={form.name}  />
                <ReviewRow label="Venue"    value={form.venue} />
                <ReviewRow label="Location" value={`${form.city}, ${form.state.toUpperCase()}`} />

                <Text style={[s.reviewSection, { marginTop: 20 }]}>DATES</Text>
                <ReviewRow label="Tournament Date"       value={formatDisplayDate(form.date)} />
                <ReviewRow label="Registration Opens"    value={formatDisplayDate(form.registrationOpenDate) || '—'} />
                <ReviewRow label="Registration Closes"   value={formatDisplayDate(form.registrationCloseDate)} />

                <Text style={[s.reviewSection, { marginTop: 20 }]}>REGISTRATION</Text>
                <ReviewRow label="Entry Fee"    value={fmt(form.entryFee)} />
                <ReviewRow label="Hold Deposit" value={fmt(form.holdFee)}  />
                <ReviewRow label="Draw Size"    value={`${form.drawSize} players`} />
                <ReviewRow
                  label="Format"
                  value={tournamentFormat === 'pool_bracket'
                    ? `${TOURNAMENT_FORMAT_LABELS[tournamentFormat]} · ${poolCount} pools`
                    : TOURNAMENT_FORMAT_LABELS[tournamentFormat]}
                />
              </View>

              <View style={s.reviewNote}>
                <Ionicons name="information-circle-outline" size={16} color={th.textSecondary} />
                <Text style={s.reviewNoteText}>
                  After creating, you can add divisions in the Command Center. The tournament starts as a{' '}
                  <Text style={{ fontWeight: '700', color: th.textPrimary }}>Draft</Text> — submit it for approval when
                  you&rsquo;re ready to go live.
                </Text>
              </View>
            </View>
          )}

        </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Bottom nav ── */}
      <View style={[s.bottomBar, { paddingBottom: insets.bottom + 8 }]}>
        {stepIdx > 0 && (
          <TouchableOpacity style={s.backBtnBottom} activeOpacity={0.8} onPress={goBack}>
            <Ionicons name="chevron-back" size={16} color={th.textPrimary} />
            <Text style={s.backBtnText}>Back</Text>
          </TouchableOpacity>
        )}
        <View style={{ flex: 1 }} />
        {currentStep.key !== 'review' ? (
          <TouchableOpacity style={s.nextBtn} activeOpacity={0.85} onPress={tryNext}>
            <Text style={s.nextBtnText}>Continue</Text>
            <Ionicons name="chevron-forward" size={16} color={th.onPrimary} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[s.nextBtn, s.createBtn, submitting && s.btnDisabled]}
            activeOpacity={submitting ? 1 : 0.85}
            onPress={submitting ? undefined : submit}
          >
            <Ionicons name="add-circle-outline" size={16} color={th.onPrimary} />
            <Text style={s.nextBtnText}>{submitting ? 'Creating…' : 'Create Tournament'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ── Start time picker ── */}
      {timeOpen && Platform.OS === 'ios' && (
        <Modal transparent animationType="slide" onRequestClose={() => setTimeOpen(false)}>
          <View style={s.pickerSheetOverlay}>
            <TouchableOpacity style={{ flex: 1 }} onPress={() => setTimeOpen(false)} activeOpacity={1} />
            <View style={s.pickerSheet}>
              <View style={s.pickerSheetHeader}>
                <TouchableOpacity onPress={() => setTimeOpen(false)}>
                  <Text style={s.pickerCancel}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { confirmTime(timeDraft); setTimeOpen(false); }}>
                  <Text style={s.pickerDone}>Done</Text>
                </TouchableOpacity>
              </View>
              {/* No minimumDate here, unlike the date picker — a start time is a
                  wall-clock value, not a point in time, so "before now" is
                  meaningless for it. */}
              <DateTimePicker
                value={timeDraft}
                mode="time"
                display="spinner"
                onChange={handleTimeChange}
                themeVariant="light"
              />
            </View>
          </View>
        </Modal>
      )}
      {timeOpen && Platform.OS === 'android' && (
        <DateTimePicker
          value={timeDraft}
          mode="time"
          display="default"
          onChange={handleTimeChange}
        />
      )}

      {/* ── Date picker ── */}
      {activeDateField && Platform.OS === 'ios' && (
        <Modal transparent animationType="slide" onRequestClose={() => setActiveDateField(null)}>
          <View style={s.pickerSheetOverlay}>
            <TouchableOpacity style={{ flex: 1 }} onPress={() => setActiveDateField(null)} activeOpacity={1} />
            <View style={s.pickerSheet}>
              <View style={s.pickerSheetHeader}>
                <TouchableOpacity onPress={() => setActiveDateField(null)}>
                  <Text style={s.pickerCancel}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { confirmDate(dateDraft); setActiveDateField(null); }}>
                  <Text style={s.pickerDone}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={dateDraft}
                mode="date"
                display="spinner"
                onChange={handleDateChange}
                minimumDate={new Date()}
                themeVariant="light"
              />
            </View>
          </View>
        </Modal>
      )}
      {activeDateField && Platform.OS === 'android' && (
        <DateTimePicker
          value={dateDraft}
          mode="date"
          display="default"
          onChange={handleDateChange}
          minimumDate={new Date()}
        />
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 12,
    backgroundColor: th.surface,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  headerSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 1 },

  scroll: { paddingHorizontal: 20, paddingTop: 24 },

  stepBody: {},

  stepHero: { alignItems: 'center', marginBottom: 28, gap: 8 },
  stepHeroTitle: { color: th.textPrimary, fontSize: text.modalTitle.size, fontWeight: '900', textAlign: 'center' },
  stepHeroSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center', lineHeight: 19 },

  // No negative margin: this sits under two different elements (the picker
  // tile, which carries its own 20px bottom margin, and the review preview
  // below) and a negative top margin made it overlap the second one.
  coverHint: {
    color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500',
    textAlign: 'center', marginBottom: 16,
  },
  reviewCover: { width: '100%', height: 140, borderRadius: shape.panel, marginBottom: 8 },
  reviewCard: {
    backgroundColor: th.surface, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.card, padding: 16, marginBottom: 16,
  },
  reviewSection: {
    color: th.textSecondary, fontSize: 10, fontWeight: '900', letterSpacing: 0.8,
    marginBottom: 4,
  },
  reviewNote: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    backgroundColor: th.accentSurface, borderWidth: 1, borderColor: th.accentBorder,
    borderRadius: shape.panel, padding: 12,
  },
  reviewNoteText: { flex: 1, color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 18 },

  bottomBar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 20, paddingTop: 12,
    backgroundColor: th.surface,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: th.border,
  },
  backBtnBottom: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 14, paddingVertical: 12,
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
  },
  backBtnText: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700' },

  nextBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingHorizontal: 22, paddingVertical: 13,
  },
  nextBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
  createBtn: { backgroundColor: th.success },
  btnDisabled: { opacity: 0.5 },

  // Date picker sheet (iOS)
  pickerSheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.3)' },
  pickerSheet: {
    backgroundColor: th.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingBottom: 32,
  },
  pickerSheetHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: th.border,
  },
  pickerCancel: { color: th.textSecondary, fontSize: text.actionLarge.size, fontWeight: '800' },
  pickerDone: { color: th.accent, fontSize: text.actionLarge.size, fontWeight: '800' },
});

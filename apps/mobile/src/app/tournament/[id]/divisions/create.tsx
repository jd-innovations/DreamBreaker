import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useSession } from '@/hooks/useSession';
import { createDivision } from '@/lib/supabase/divisions';
import { fetchTournamentById } from '@/lib/supabase/tournaments';
import { DirectorOnly } from '@/components/DirectorOnly';

// ─── Theme ────────────────────────────────────────────────────────────────────


// ─── Types ────────────────────────────────────────────────────────────────────

type FormState = {
  name:       string;
  eventType:  string;
  gender:     string;
  skillMin:   string;
  skillMax:   string;
  capacity:   string;
  entryFee:   string;
};

type FormErrors = Partial<Record<keyof FormState, string>>;

const EVENT_TYPES = ['Singles', 'Doubles', 'Mixed Doubles'];
const GENDERS     = ["Men's", "Women's", 'Mixed', 'Open'];

// Event type and gender were picked independently and the name was
// `${gender} ${eventType}`, which produced "Men's Mixed Doubles" and "Mixed
// Mixed Doubles". The two picks now constrain each other:
//   * Mixed Doubles is always gender Mixed, named just "Mixed Doubles";
//   * Doubles + Mixed IS Mixed Doubles (saved as format mixed_doubles);
//   * Singles has no Mixed.
function gendersFor(eventType: string): string[] {
  if (eventType === 'Mixed Doubles') return ['Mixed'];
  if (eventType === 'Singles') return ["Men's", "Women's", 'Open'];
  return GENDERS;
}

function normalizePicks(eventType: string, gender: string): { eventType: string; gender: string } {
  if (eventType === 'Doubles' && gender === 'Mixed') return { eventType: 'Mixed Doubles', gender: 'Mixed' };
  if (eventType === 'Mixed Doubles') return { eventType, gender: 'Mixed' };
  if (eventType && gender && !gendersFor(eventType).includes(gender)) return { eventType, gender: '' };
  return { eventType, gender };
}

function composeName(eventType: string, gender: string): string {
  if (eventType === 'Mixed Doubles') return 'Mixed Doubles';
  if (!eventType || !gender) return '';
  return `${gender} ${eventType}`;
}

// ─── Components ───────────────────────────────────────────────────────────────

function Field({
  label, value, onChangeText, placeholder, keyboardType, error, hint,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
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
      <TextInput
        style={[f.input, !!error && f.inputError]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={th.textSecondary}
        keyboardType={keyboardType ?? 'default'}
        autoCapitalize="none"
      />
      {!!hint && !error && <Text style={f.hint}>{hint}</Text>}
      {!!error && <Text style={f.error}>{error}</Text>}
    </View>
  );
}

function ChipSelector({
  label, options, selected, onSelect, error, disabledOptions,
}: {
  label: string;
  options: string[];
  selected: string;
  onSelect: (v: string) => void;
  error?: string;
  disabledOptions?: string[];
}) {
  const cs = useThemedStyles(csStyles);
  return (
    <View style={cs.wrap}>
      <Text style={cs.label}>{label}</Text>
      <View style={cs.row}>
        {options.map(opt => {
          const disabled = !!disabledOptions?.includes(opt);
          return (
          <TouchableOpacity
            key={opt}
            style={[cs.chip, selected === opt && cs.chipActive, disabled && cs.chipDisabled]}
            onPress={() => onSelect(opt)}
            activeOpacity={0.75}
            disabled={disabled}
            accessibilityState={{ disabled, selected: selected === opt }}
          >
            <Text style={[cs.chipText, selected === opt && cs.chipTextActive]}>
              {opt}
            </Text>
          </TouchableOpacity>
          );
        })}
      </View>
      {!!error && <Text style={cs.error}>{error}</Text>}
    </View>
  );
}

// ─── Validation ───────────────────────────────────────────────────────────────

function validate(form: FormState): FormErrors {
  const errors: FormErrors = {};

  if (!form.name.trim()) {
    errors.name = 'Division name is required';
  }
  if (!form.eventType) {
    errors.eventType = 'Select an event type';
  }
  if (!form.gender) {
    errors.gender = 'Select a gender category';
  }

  const skillMin = parseFloat(form.skillMin);
  const skillMax = parseFloat(form.skillMax);
  if (!form.skillMin || isNaN(skillMin) || skillMin < 1 || skillMin > 7) {
    errors.skillMin = 'Enter a skill level between 1.0–7.0';
  }
  if (!form.skillMax || isNaN(skillMax) || skillMax < 1 || skillMax > 7) {
    errors.skillMax = 'Enter a skill level between 1.0–7.0';
  }
  if (!errors.skillMin && !errors.skillMax && skillMin >= skillMax) {
    errors.skillMax = 'Max must be greater than min';
  }

  const capacity = parseInt(form.capacity, 10);
  if (!form.capacity || isNaN(capacity) || capacity < 2) {
    errors.capacity = 'Capacity must be at least 2';
  }

  // Blank is legitimate and always was — the field's own hint promises "leave
  // blank to use the tournament's entry fee", which stores null and inherits.
  // Requiring > 0 contradicted that and made a free division impossible to
  // create: a $0 tournament's divisions had to be given a token fee to get past
  // this check, which then blocked manual registration.
  if (form.entryFee.trim() !== '') {
    const entryFee = parseFloat(form.entryFee);
    if (isNaN(entryFee) || entryFee < 0) {
      errors.entryFee = 'Entry fee must be $0 or more';
    }
  }

  return errors;
}

// ─── Screen ───────────────────────────────────────────────────────────────────

function CreateDivisionScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets           = useSafeAreaInsets();
  const { id }           = useLocalSearchParams<{ id: string }>();
  const { user, loading: authLoading } = useSession();
  const [tournamentName, setTournamentName] = useState('');

  useEffect(() => {
    if (!authLoading && !user) router.replace('/sign-in' as never);
  }, [user, authLoading]);

  useEffect(() => {
    fetchTournamentById(id).then(t => setTournamentName(t?.name ?? ''));
  }, [id]);

  const [form, setForm] = useState<FormState>({
    name:      '',
    eventType: '',
    gender:    '',
    skillMin:  '',
    skillMax:  '',
    capacity:  '',
    entryFee:  '',
  });
  const [errors, setErrors] = useState<FormErrors>({});
  // True once the director types their own name; auto-naming then stops.
  const [nameTouched, setNameTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function set<K extends keyof FormState>(key: K, value: string) {
    const updated = { ...form, [key]: value };
    setForm(updated);
    if (submitted) {
      setErrors(validate(updated));
    }
  }

  // Picks constrain each other (normalizePicks); the name follows them until
  // the director types their own.
  function applyPicks(eventType: string, gender: string) {
    const picks = normalizePicks(eventType, gender);
    const updated = { ...form, ...picks };
    if (!nameTouched) updated.name = composeName(picks.eventType, picks.gender);
    setForm(updated);
    if (submitted) setErrors(validate(updated));
  }

  function selectEventType(v: string) {
    applyPicks(v, form.gender);
  }

  function selectGender(v: string) {
    applyPicks(form.eventType, v);
  }

  function editName(v: string) {
    // Clearing the field hands naming back to the picks.
    setNameTouched(v.trim().length > 0);
    set('name', v);
  }

  async function submit() {
    setSubmitted(true);
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    if (submitting) return;

    setSubmitting(true);
    try {
      const div = await createDivision({
        tournamentId:  id,
        name:          form.name.trim(),
        eventType:     form.eventType,
        gender:        form.gender,
        skillMin:      parseFloat(form.skillMin),
        skillMax:      parseFloat(form.skillMax),
        capacity:      parseInt(form.capacity, 10),
        // Blank -> undefined -> stored as null, meaning "inherit the
        // tournament's entry fee". An explicit 0 means this division is free
        // regardless of what the tournament charges.
        entryFeeCents: form.entryFee.trim() === ''
          ? undefined
          : Math.round(parseFloat(form.entryFee) * 100),
      });

      Alert.alert(
        'Division Created',
        `"${div.name}" has been added to ${tournamentName}.`,
        [{ text: 'Done', onPress: () => router.replace(`/tournament/${id}/command-center` as never) }],
      );
    } catch (e: unknown) {
      Alert.alert('Could not create division', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={s.root}>
        <StatusBar style={statusBarStyle} />

        {/* ── Header ── */}
        {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 14 }]}>
          <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
            <Ionicons name="chevron-back" size={24} color={th.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Add Division</Text>
            <Text style={s.sub} numberOfLines={1}>{tournamentName}</Text>
          </View>
        </View>

        {/* ── Form ── */}
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 32 }]}
        >
          {/* Division Info */}
          <View style={s.card}>
            <Text style={s.sectionTitle}>DIVISION INFO</Text>

            <ChipSelector
              label="Event Type"
              options={EVENT_TYPES}
              selected={form.eventType}
              onSelect={selectEventType}
              error={errors.eventType}
            />

            <ChipSelector
              label="Gender Category"
              options={GENDERS}
              selected={form.gender}
              onSelect={selectGender}
              error={errors.gender}
              disabledOptions={form.eventType ? GENDERS.filter(g => !gendersFor(form.eventType).includes(g)) : undefined}
            />

            <Field
              label="Division Name"
              value={form.name}
              onChangeText={editName}
              placeholder="e.g. Men's Doubles"
              error={errors.name}
            />
          </View>

          {/* Skill Level */}
          <View style={s.card}>
            <Text style={s.sectionTitle}>SKILL LEVEL</Text>
            <View style={s.row2}>
              <View style={{ flex: 1 }}>
                <Field
                  label="Min Rating"
                  value={form.skillMin}
                  onChangeText={v => set('skillMin', v)}
                  placeholder="e.g. 3.5"
                  keyboardType="decimal-pad"
                  error={errors.skillMin}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label="Max Rating"
                  value={form.skillMax}
                  onChangeText={v => set('skillMax', v)}
                  placeholder="e.g. 4.5"
                  keyboardType="decimal-pad"
                  error={errors.skillMax}
                />
              </View>
            </View>
          </View>

          {/* Capacity & Fees */}
          <View style={s.card}>
            <Text style={s.sectionTitle}>CAPACITY & FEES</Text>

            <Field
              label="Capacity (teams / players)"
              value={form.capacity}
              onChangeText={v => set('capacity', v)}
              placeholder="e.g. 64"
              keyboardType="numeric"
              error={errors.capacity}
            />

            <Field
              label="Entry Fee (per player, $)"
              value={form.entryFee}
              onChangeText={v => set('entryFee', v)}
              placeholder="e.g. 120"
              keyboardType="decimal-pad"
              error={errors.entryFee}
              hint="Charged to EACH player — both partners on a doubles team pay it separately. Leave blank to use the tournament's entry fee; any value here overrides it for this division only."
            />
          </View>

          {/* Submit */}
          <TouchableOpacity
            style={[s.submitBtn, submitting && s.submitBtnDisabled]}
            onPress={submitting ? undefined : submit}
            activeOpacity={submitting ? 1 : 0.85}
          >
            <Text style={s.submitBtnText}>{submitting ? 'Creating…' : 'Create Division'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 20, paddingVertical: 14,
    backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border,
  },
  backBtn: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: th.background, alignItems: 'center', justifyContent: 'center',
  },
  title: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', marginTop: 1 },

  scroll: { padding: 16, gap: 12 },
  card: { backgroundColor: th.surface, borderRadius: shape.card, padding: 16, gap: 14 },
  sectionTitle: {
    color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing, textTransform: 'uppercase', marginBottom: 2,
  },
  row2: { flexDirection: 'row', gap: 12 },

  submitBtn: {
    backgroundColor: th.primary, borderRadius: shape.cta,
    paddingVertical: 16, alignItems: 'center', marginTop: 8,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitBtnText: { color: th.onPrimary, fontSize: text.actionLarge.size, fontWeight: '800' },
});

const fStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap: { gap: 6 },
  label: { color: th.textSecondary, fontSize: text.fieldLabel.size, fontWeight: '800' },
  input: {
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
    borderRadius: shape.cta, paddingHorizontal: 14, paddingVertical: 12,
    color: th.textPrimary, fontSize: text.body.size, fontWeight: '500',
  },
  inputError: { borderColor: th.danger },
  hint: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 15 },
  error: { color: th.danger, fontSize: text.caption.size, fontWeight: '500' },
});

const csStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap: { gap: 8 },
  label: { color: th.textSecondary, fontSize: text.fieldLabel.size, fontWeight: '800' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: shape.pill,
    backgroundColor: th.background, borderWidth: 1, borderColor: th.border,
  },
  chipActive: { backgroundColor: th.primary, borderColor: th.textPrimary },
  chipDisabled: { opacity: 0.35 },
  chipText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  chipTextActive: { color: th.onPrimary },
  error: { color: th.danger, fontSize: text.caption.size, fontWeight: '500' },
});

// Director-only route. The screen body above is mounted only after
// DirectorOnly confirms the signed-in user directs this tournament, so its
// effects and fetches never run for anyone else.
export default function CreateDivisionScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <DirectorOnly tournamentId={id}>
      <CreateDivisionScreen />
    </DirectorOnly>
  );
}

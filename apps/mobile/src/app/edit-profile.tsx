import React, { useState, useEffect, useRef } from 'react';
import { BIO_MAX_LENGTH, PLAY_STYLE_KEYS, playStyleLabel } from '@shared/play-profile';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, Switch, Image, ActivityIndicator, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { goBack } from '@/lib/navigation';
import { StatusBar } from 'expo-status-bar';
import * as ImagePicker from 'expo-image-picker';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useSession } from '@/hooks/useSession';
import {
  fetchProfile, updateProfile,
  AVAILABILITY_DAYS, AVAILABILITY_BLOCKS,
  type AvailabilityDay, type AvailabilityBlock, type AvailabilitySchedule,
} from '@/lib/services/profile';
import { replaceImage } from '@/lib/media';
import { notifyProfileUpdated } from '@/lib/profileEvents';
import { FacilityPickerModal } from '@/components/FacilityPicker';
import { fetchFacilityById, type FacilityWithPrimaryPhoto } from '@/lib/supabase/facilities';
import { FALLBACK_LOCATION, useCurrentLocation } from '@/lib/location';
import { supabase } from '@/lib/supabase';
import {
  checkHandleAvailable, setMyHandle, normalizeHandle,
  HANDLE_MIN, HANDLE_MAX, type HandleCheck,
} from '@/lib/supabase/handles';
import { GAME_TYPES, type GameType } from '@/lib/partnerLookingFor';

const GAME_TYPE_SUBS: Record<GameType, string> = {
  "Men's Singles": "Play men's singles",
  "Women's Singles": "Play women's singles",
  "Men's Doubles": "Play men's doubles",
  "Women's Doubles": "Play women's doubles",
  'Mixed Doubles': 'Play mixed doubles',
  'Community Play': 'Join community games',
  'Tournament Partner': 'Find partners for tournaments',
};

// Theme-backed alias — brand values resolve from @/theme.
// blue = iOS system color for Cancel/Done modal actions (kept intentionally).


// ─── Section header ───────────────────────────────────────────────────────────

function SectionHeader({ label }: { label: string }) {
  const s = useThemedStyles(sStyles);
  return <Text style={s.sectionHeader}>{label}</Text>;
}

// ─── Group container ──────────────────────────────────────────────────────────

function Group({ children }: { children: React.ReactNode }) {
  const s = useThemedStyles(sStyles);
  return <View style={s.group}>{children}</View>;
}

// ─── Thin divider ─────────────────────────────────────────────────────────────

function Div() {
  const s = useThemedStyles(sStyles);
  return <View style={s.div} />;
}

// ─── Plain text field row ─────────────────────────────────────────────────────

function FieldRow({
  label, value, onChangeText, placeholder, last,
}: {
  label: string; value: string;
  onChangeText: (t: string) => void;
  placeholder?: string; last?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <View style={s.fieldRow}>
        <Text style={s.fieldLabel}>{label}</Text>
        <TextInput
          style={s.fieldInput}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder ?? label}
          placeholderTextColor={th.textSecondary}
          selectionColor={th.textPrimary}
          underlineColorAndroid="transparent"
          returnKeyType="done"
        />
      </View>
      {!last && <Div />}
    </>
  );
}

// ─── Handle field ─────────────────────────────────────────────────────────────

/**
 * @handle. Optional, and the only field on this screen that is NOT saved by the
 * normal profile write -- a trigger blocks direct writes to the column, so it
 * goes through set_my_handle(). See lib/supabase/handles.ts.
 *
 * The status line is the whole point. A handle is the one thing here that can
 * be refused by the server for reasons the user cannot guess (already taken,
 * reserved, a 30-day cooldown), so the answer has to arrive while they type
 * rather than as an alert after they press Save.
 */
function HandleField({
  value, onChangeText, check, checking, savedHandle, last,
}: {
  value: string;
  onChangeText: (t: string) => void;
  check: HandleCheck | null;
  checking: boolean;
  savedHandle: string | null;
  last?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  const normalized = normalizeHandle(value);
  const unchanged = normalized === (savedHandle ?? '');

  let hint: string;
  let tone: 'muted' | 'good' | 'bad' = 'muted';

  if (!normalized) {
    // Says what it is FOR. "Optional" alone reads as "skip me".
    hint = savedHandle
      ? 'Clearing this box will not remove your handle.'
      : 'Optional. A short name others can find you by.';
  } else if (unchanged) {
    hint = 'This is your handle.';
  } else if (checking) {
    hint = 'Checking…';
  } else if (check?.state === 'available') {
    hint = `@${normalized} is available.`;
    tone = 'good';
  } else if (check?.state === 'taken') {
    hint = 'That handle is taken.';
    tone = 'bad';
  } else if (check?.state === 'reserved') {
    hint = 'That handle is not available.';
    tone = 'bad';
  } else if (check?.state === 'invalid') {
    hint = `${HANDLE_MIN}–${HANDLE_MAX} characters: letters, numbers and underscores.`;
    tone = 'bad';
  } else if (check?.state === 'error') {
    hint = 'Could not check right now.';
  } else {
    hint = 'Checking…';
  }

  return (
    <>
      <View style={s.fieldRow}>
        <Text style={s.fieldLabel}>Handle</Text>
        <View style={s.handleInputWrap}>
          <Text style={s.handleAt}>@</Text>
          <TextInput
            style={s.handleInput}
            value={value}
            onChangeText={onChangeText}
            placeholder="yourname"
            placeholderTextColor={th.textSecondary}
            selectionColor={th.textPrimary}
            underlineColorAndroid="transparent"
            returnKeyType="done"
            // The server lowercases anyway; letting the keyboard capitalise
            // would show the user something different from what gets stored.
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={HANDLE_MAX}
          />
        </View>
      </View>
      <Text
        style={[
          s.handleHint,
          tone === 'good' && s.handleHintGood,
          tone === 'bad' && s.handleHintBad,
        ]}
      >
        {hint}
      </Text>
      {!last && <Div />}
    </>
  );
}

// ─── Bio field ────────────────────────────────────────────────────────────────

// Its own full-width block (owner, 2026-10-02): the label/value row right-aligned
// a paragraph into half the width. maxLength trims a paste and always allows
// deleting; the old guard rejected every edit while a bio was over the limit,
// so a longer bio written on web could not even be shortened here.
function BioField({ value, onChangeText }: { value: string; onChangeText: (t: string) => void }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <Div />
      <View style={s.bioBlock}>
        <Text style={s.bioLabel}>Bio</Text>
        <TextInput
          style={s.bioInput}
          value={value}
          onChangeText={onChangeText}
          maxLength={BIO_MAX_LENGTH}
          placeholder="Tell players about yourself…"
          placeholderTextColor={th.textSecondary}
          selectionColor={th.textPrimary}
          underlineColorAndroid="transparent"
          multiline
          textAlignVertical="top"
          accessibilityLabel="Bio"
        />
        <Text style={s.bioCount}>{value.length}/{BIO_MAX_LENGTH}</Text>
      </View>
    </>
  );
}

// ─── Rating row (tappable, shows gold value + chevron) ────────────────────────

function RatingRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <TouchableOpacity style={s.fieldRow} activeOpacity={0.7}>
        <Text style={s.fieldLabel}>{label}</Text>
        <View style={s.ratingRight}>
          <Text style={s.ratingValue}>{value}</Text>
          <Ionicons name="chevron-forward" size={16} color={th.textSecondary} />
        </View>
      </TouchableOpacity>
      {!last && <Div />}
    </>
  );
}

// ─── Segmented control ────────────────────────────────────────────────────────

function SegmentRow({
  label, options, value, onChange,
}: {
  label: string; options: string[]; value: string; onChange: (v: string) => void;
}) {
  const s = useThemedStyles(sStyles);
  return (
    <>
      <Div />
      <View style={s.fieldRow}>
        <Text style={s.fieldLabel}>{label}</Text>
        <View style={s.segmented}>
          {options.map((opt, i) => {
            const active = opt === value;
            return (
              <TouchableOpacity
                key={opt}
                style={[
                  s.segBtn,
                  i === 0 && s.segBtnLeft,
                  i === options.length - 1 && s.segBtnRight,
                  active && s.segBtnActive,
                ]}
                onPress={() => onChange(opt)}
                activeOpacity={0.8}
              >
                <Text style={[s.segText, active && s.segTextActive]}>{opt.charAt(0).toUpperCase() + opt.slice(1)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </>
  );
}

// ─── Stepper row ──────────────────────────────────────────────────────────────

function StepperRow({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const s = useThemedStyles(sStyles);
  return (
    <>
      <Div />
      <View style={s.fieldRow}>
        <Text style={s.fieldLabel}>{label}</Text>
        <View style={s.stepper}>
          <TouchableOpacity style={s.stepBtn} onPress={() => onChange(Math.max(0, value - 1))}>
            <Text style={s.stepIcon}>−</Text>
          </TouchableOpacity>
          <Text style={s.stepValue}>{value}</Text>
          <TouchableOpacity style={s.stepBtn} onPress={() => onChange(value + 1)}>
            <Text style={s.stepIcon}>+</Text>
          </TouchableOpacity>
        </View>
      </View>
    </>
  );
}

// ─── Play style field (chips + "Other" free text) ─────────────────────────────


function PlayStyleField({
  value,
  onChange,
}: {
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const s = useThemedStyles(sStyles);
  // Multi-select over the shared key set, with no "Other" escape hatch.
  //
  // This used to be single-select chips plus an "Other" free-text box, and that
  // box is where "Banger", "Third-Shot Specialist" and "Soft Game / Dinker" came
  // from — values no query could filter on and no two users spelled alike.
  // `profiles.play_style` is now a text[] CHECK-constrained to these keys, so a
  // free-text value would be rejected by the database outright.
  //
  // A player is genuinely more than one thing, which is why this is multi-select
  // rather than a tidier single choice: "Soft Game / Dinker" was one user
  // already trying to say two.
  const toggle = (key: string) => {
    onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  };

  return (
    <>
      <Div />
      <View style={s.chipSection}>
        <Text style={s.fieldLabel}>Play Style</Text>
        <View style={s.chipWrap}>
          {PLAY_STYLE_KEYS.map((key) => {
            const active = value.includes(key);
            return (
              <TouchableOpacity
                key={key}
                style={[s.chip, active && s.chipActive]}
                onPress={() => toggle(key)}
                activeOpacity={0.75}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>
                  {playStyleLabel(key)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </>
  );
}

// ─── Chip selector row (single-select) ───────────────────────────────────────

function ChipRow({
  label, options, value, onChange,
}: {
  label: string; options: string[]; value: string; onChange: (v: string) => void;
}) {
  const s = useThemedStyles(sStyles);
  return (
    <>
      <Div />
      <View style={s.chipSection}>
        <Text style={s.fieldLabel}>{label}</Text>
        <View style={s.chipWrap}>
          {options.map((opt) => {
            const active = opt === value;
            return (
              <TouchableOpacity
                key={opt}
                style={[s.chip, active && s.chipActive]}
                onPress={() => onChange(active ? '' : opt)}
                activeOpacity={0.75}
              >
                <Text style={[s.chipText, active && s.chipTextActive]}>{opt}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </>
  );
}

// ─── Availability week grid (Google Maps hours-style) ─────────────────────────

const DAY_LABELS: Record<AvailabilityDay, string> = {
  mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday',
  fri: 'Friday', sat: 'Saturday', sun: 'Sunday',
};
const BLOCK_LABELS: Record<AvailabilityBlock, string> = {
  morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening',
};

function summarizeSchedule(schedule: AvailabilitySchedule): string {
  const days = AVAILABILITY_DAYS.filter(d => (schedule[d]?.length ?? 0) > 0);
  return days.map(d => DAY_LABELS[d].slice(0, 3)).join(', ');
}

function AvailabilityWeekGrid({
  value, onChange,
}: {
  value: AvailabilitySchedule;
  onChange: (v: AvailabilitySchedule) => void;
}) {
  const s = useThemedStyles(sStyles);
  const toggle = (day: AvailabilityDay, block: AvailabilityBlock) => {
    const current = value[day] ?? [];
    const next = current.includes(block)
      ? current.filter(b => b !== block)
      : [...current, block];
    onChange({ ...value, [day]: next });
  };

  return (
    <>
      <Div />
      <View style={s.availSection}>
        <Text style={s.fieldLabel}>Availability</Text>
        {AVAILABILITY_DAYS.map(day => (
          <View key={day} style={s.availRow}>
            <Text style={s.availDayLabel}>{DAY_LABELS[day]}</Text>
            <View style={s.availBlockRow}>
              {AVAILABILITY_BLOCKS.map(block => {
                const active = (value[day] ?? []).includes(block);
                return (
                  <TouchableOpacity
                    key={block}
                    style={[s.availPill, active && s.availPillActive]}
                    onPress={() => toggle(day, block)}
                    activeOpacity={0.75}
                  >
                    <Text style={[s.availPillText, active && s.availPillTextActive]}>
                      {BLOCK_LABELS[block]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

// ─── Toggle row ───────────────────────────────────────────────────────────────

function ToggleRow({
  label, sub, value, onChange, last,
}: {
  label: string; sub: string; value: boolean; onChange: (v: boolean) => void; last?: boolean;
}) {
  const s = useThemedStyles(sStyles);
  const { roles: th } = useTheme();
  return (
    <>
      <View style={s.toggleRow}>
        <View style={s.toggleText}>
          <Text style={s.toggleLabel}>{label}</Text>
          <Text style={s.toggleSub}>{sub}</Text>
        </View>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ false: '#D1D1D6', true: th.success }}
          thumbColor="#FFFFFF"
          ios_backgroundColor="#D1D1D6"
        />
      </View>
      {!last && <Div />}
    </>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function EditProfileScreen() {
  const s = useThemedStyles(sStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user, loading: authLoading } = useSession();

  const [loading,   setLoading]   = useState(true);
  const fetchedRef = useRef(false);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/sign-in' as never);
  }, [user, authLoading]);
  const [saving,    setSaving]    = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  // Remote URL the avatar had when the screen loaded — used to delete the old
  // object after a successful replace. Null for new/OAuth-only avatars.
  const originalAvatarUrl = useRef<string | null>(null);

  // Basic info
  const [firstName,   setFirstName]   = useState('');
  const [lastName,    setLastName]    = useState('');
  const [bio,         setBio]         = useState('');
  const [handle,      setHandle]      = useState('');
  // What the server currently holds, so the field can tell "unchanged" from
  // "available" -- your own handle reads as available and would otherwise
  // invite a pointless write that the cooldown then refuses.
  const [savedHandle, setSavedHandle] = useState<string | null>(null);
  const [handleCheck, setHandleCheck] = useState<HandleCheck | null>(null);
  const [handleChecking, setHandleChecking] = useState(false);

  // Debounced so a check fires per pause, not per keystroke. `cancelled`
  // matters more than usual here: results arriving out of order would show an
  // answer about a handle the user has already typed past.
  useEffect(() => {
    const normalized = normalizeHandle(handle);
    if (!normalized || normalized === (savedHandle ?? '')) {
      setHandleCheck(null);
      setHandleChecking(false);
      return;
    }
    setHandleChecking(true);
    let cancelled = false;
    const timer = setTimeout(async () => {
      const result = await checkHandleAvailable(normalized);
      if (cancelled) return;
      setHandleCheck(result);
      setHandleChecking(false);
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [handle, savedHandle]);
  const [dupr,        setDupr]        = useState('');
  const [city,        setCity]        = useState('');
  const [state,       setState_]      = useState('');
  const [playStyle,    setPlayStyle]    = useState<string[]>([]);
  const [selfRating,   setSelfRating]   = useState('');
  const [skillLevel,   setSkillLevel]   = useState('');
  const [schedule,     setSchedule]     = useState<AvailabilitySchedule>({});
  const [homeCourtId,   setHomeCourtId]   = useState<string | null>(null);
  const [homeCourtName, setHomeCourtName] = useState<string | null>(null);
  const [homeCourtCity, setHomeCourtCity] = useState<string | null>(null);
  const [homeCourtPickerOpen, setHomeCourtPickerOpen] = useState(false);
  const currentLocation = useCurrentLocation();

  // Pickleball
  const [hand, setHand] = useState<'left' | 'right'>('right');
  const [years, setYears] = useState(0);

  // Looking For — real, backed by partner_preferences (see
  // match/preferences.tsx, the other screen reading/writing this table).
  const [activelyLooking, setActivelyLooking] = useState(true);
  const [gameTypes,       setGameTypes]       = useState<string[]>([]);

  // Marketplace / Privacy toggles remain local-only — separate, pre-existing
  // gap, out of scope here.
  const [allowMarketplace,     setAllowMarketplace]     = useState(true);
  const [showSellerReputation, setShowSellerReputation] = useState(true);
  const [allowDMs,             setAllowDMs]             = useState(true);
  const [showCity,       setShowCity]       = useState(true);
  const [showDUPR,       setShowDUPR]       = useState(true);
  const [showLastActive, setShowLastActive] = useState(false);
  const [publicProfile,  setPublicProfile]  = useState(true);

  useEffect(() => {
    if (!user?.id || fetchedRef.current) return;
    fetchedRef.current = true;
    setLoading(true);
    fetchProfile(user.id).then((p) => {
      if (!p) return;
      const parts = (p.full_name ?? '').split(' ');
      setFirstName(parts[0] ?? '');
      setLastName(parts.slice(1).join(' '));
      setBio(p.bio ?? '');
      setHandle(p.handle ?? '');
      setSavedHandle(p.handle ?? null);
      setDupr(p.dupr != null ? String(p.dupr) : '');
      setCity(p.location_city ?? '');
      setState_(p.location_state ?? '');
      setPlayStyle(p.play_style ?? []);
      setSelfRating(p.self_rating ?? '');
      setSkillLevel(p.skill_level ?? '');
      setSchedule(p.availability_schedule ?? {});
      setHand(p.hand === 'left' ? 'left' : 'right');
      setAvatarUri(p.avatar_url ?? null);
      originalAvatarUrl.current = p.avatar_url ?? null;
      setHomeCourtId(p.home_court_id ?? null);
      if (p.home_court_id) {
        fetchFacilityById(p.home_court_id).then((facility) => {
          if (!facility) return;
          setHomeCourtName(facility.name);
          setHomeCourtCity(`${facility.city}, ${facility.state}`);
        });
      }
    }).finally(() => setLoading(false));

    // Own row — RLS permits owner read directly, no RPC needed (that's only
    // required for reading *other* users' rows, see useFinderCandidates.ts).
    supabase
      .from('partner_preferences')
      .select('actively_looking, game_types')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data: prefs }) => {
        if (!prefs) return; // no row yet -- table defaults (true / []) already match initial state
        setActivelyLooking(prefs.actively_looking);
        setGameTypes(prefs.game_types ?? []);
      });
  }, [user?.id, authLoading]);

  function toggleGameType(type: GameType) {
    setGameTypes((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]));
  }

  function handleSelectHomeCourt(facility: FacilityWithPrimaryPhoto) {
    setHomeCourtId(facility.id);
    setHomeCourtName(facility.name);
    setHomeCourtCity(`${facility.city}, ${facility.state}`);
  }

  async function pickAvatar() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      setAvatarUri(result.assets[0].uri);
    }
  }

  async function handleSave() {
    if (!user?.id) return;
    const userId = user.id;
    setSaving(true);

    // Non-avatar profile fields — written either directly, or as the commit
    // step of the avatar replace so the whole save is one DB write.
    const baseUpdates = {
      full_name:      `${firstName.trim()} ${lastName.trim()}`.trim(),
      bio:            bio.trim() || undefined,
      location_city:  city.trim(),
      location_state: state.trim(),
      hand,
      play_style:     playStyle.length ? playStyle : undefined,
      self_rating:    selfRating.trim() || undefined,
      skill_level:    skillLevel || undefined,
      availability:   summarizeSchedule(schedule) || undefined,
      availability_schedule: schedule,
      home_court_id:  homeCourtId,
    };

    try {
      const isNewAvatar = !!avatarUri && !avatarUri.startsWith('http');
      if (isNewAvatar) {
        // Pipeline validates → crops → compresses → uploads, then runs commit
        // (the profile write), then deletes the previous avatar object. On a
        // failed commit the new object is rolled back and the old avatar stays.
        await replaceImage(
          {
            uri: avatarUri!,
            category: 'avatar',
            entityId: userId,
            ownerId: userId,
            previousUrl: originalAvatarUrl.current,
          },
          async (result) => {
            await updateProfile(userId, { ...baseUpdates, avatar_url: result.url });
          },
        );
      } else {
        await updateProfile(userId, baseUpdates);
      }
      notifyProfileUpdated();

      // Separate table, separate write -- a failure here must not be reported
      // as if the whole save failed, since the profile fields above already
      // committed.
      // Handle is a separate write for a structural reason, not a stylistic
      // one: a trigger blocks direct writes to profiles.handle, so it cannot
      // ride along in baseUpdates even if we wanted it to. Same failure
      // posture as preferences below -- the profile fields already committed,
      // so a refusal here is reported as a partial save rather than a failure.
      //
      // Clearing the box is deliberately NOT a removal. set_my_handle() has no
      // way to unset one (only an admin can, via admin_clear_handle), and
      // silently doing nothing is better than an error about a field the user
      // was only tidying.
      const nextHandle = normalizeHandle(handle);
      if (nextHandle && nextHandle !== (savedHandle ?? '')) {
        const handleResult = await setMyHandle(nextHandle);
        if (!handleResult.ok) {
          Alert.alert('Handle not saved', `${handleResult.message} Everything else was saved.`);
          return;
        }
        setSavedHandle(handleResult.handle);
        // Again, deliberately. The broadcast above fired before this write, so
        // without a second one the profile header keeps rendering without the
        // handle until something else refetches.
        notifyProfileUpdated();
      }

      const { error: prefsError } = await supabase.from('partner_preferences').upsert({
        user_id: userId,
        actively_looking: activelyLooking,
        game_types: gameTypes,
      });
      if (prefsError) {
        Alert.alert('Partial save', 'Profile saved, but Looking For preferences could not be saved. Please try again.');
        return;
      }

      goBack();
    } catch (e: any) {
      // DB is unchanged on failure; avatarUri still holds the local pick, so
      // tapping Done again retries without re-selecting.
      Alert.alert('Save failed', e?.message ?? 'The new photo was not saved. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: th.background, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={th.accent} size="large" />
      </View>
    );
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* ── Header (fixed) ── */}
      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. On the root, the status-bar
          strip takes the root's page grey and the header reads as a band
          floating below it. Pattern and rationale from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 13 }]}>
        <TouchableOpacity onPress={() => goBack()} style={s.headerSide}>
          <Text style={s.headerAction}>Cancel</Text>
        </TouchableOpacity>
        <Text style={s.headerTitle}>Edit Profile</Text>
        <TouchableOpacity onPress={handleSave} disabled={saving} style={[s.headerSide, s.headerRight]}>
          {saving
            ? <ActivityIndicator color={th.info} size="small" />
            : <Text style={[s.headerAction, s.headerDone]}>Done</Text>}
        </TouchableOpacity>
      </View>

      {/* No KeyboardAvoidingView. The props below stop iOS from auto-adjusting
          the scroll view's insets when the keyboard / safe area change, so the
          keyboard simply overlays the content instead of shifting the form
          past the visible edges. */}
      <ScrollView
        style={s.scrollView}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={false}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 160 }]}
      >
        {/* ── Avatar ── */}
        <View style={s.avatarSection}>
          <View style={s.avatarWrap}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={s.avatar} />
            ) : (
              <View style={[s.avatar, { backgroundColor: th.primary, alignItems: 'center', justifyContent: 'center' }]}>
                <Ionicons name="person" size={40} color="#fff" />
              </View>
            )}
            <View style={s.cameraOverlay}>
              <Ionicons name="camera" size={14} color="#FFFFFF" />
            </View>
          </View>
          <TouchableOpacity activeOpacity={0.7} onPress={pickAvatar}>
            <Text style={s.changePhoto}>Change Photo</Text>
          </TouchableOpacity>
        </View>

        {/* ── Basic Info ── */}
        <SectionHeader label="BASIC INFO" />
        <Group>
          <FieldRow label="First Name" value={firstName}   onChangeText={setFirstName} placeholder="First name" />
          <FieldRow label="Last Name"  value={lastName}    onChangeText={setLastName}  placeholder="Last name" />
          <HandleField
            value={handle}
            onChangeText={setHandle}
            check={handleCheck}
            checking={handleChecking}
            savedHandle={savedHandle}
          />
          <FieldRow label="City"       value={city}        onChangeText={setCity}      placeholder="City" />
          <FieldRow label="State"      value={state}       onChangeText={setState_}    placeholder="FL" last />
          <BioField value={bio} onChangeText={setBio} />
        </Group>

        {/* ── Pickleball ── */}
        <SectionHeader label="PICKLEBALL" />
        <Group>
          <FieldRow label="DUPR Rating"  value={dupr}       onChangeText={setDupr}       placeholder="e.g. 3.85" />
          <FieldRow label="Self Rating"  value={selfRating} onChangeText={setSelfRating} placeholder="e.g. 4.0" />
          <ChipRow
            label="Skill Level"
            options={['2.5-3.0', '3.0-3.5', '3.5-4.0', '4.0-4.5', '4.5+']}
            value={skillLevel}
            onChange={setSkillLevel}
          />
          <AvailabilityWeekGrid value={schedule} onChange={setSchedule} />
          <PlayStyleField value={playStyle} onChange={setPlayStyle} />
          <SegmentRow
            label="Dominant Hand"
            options={['left', 'right']}
            value={hand}
            onChange={v => setHand(v as 'left' | 'right')}
          />
          <StepperRow label="Years Playing" value={years} onChange={setYears} />
        </Group>

        {/* ── Home Court ── */}
        <SectionHeader label="HOME COURT" />
        <Group>
          {/* Stacked for the same reason as the availability grid: the label
              was a fixed 130pt and the value capped at maxWidth 200, so any
              real facility name was truncated mid-word ("Esplanade Golf and
              Cou…"). A venue name is the whole point of this row, and it is
              exactly the kind of string that does not fit a fixed column. */}
          <TouchableOpacity style={s.homeCourtRow} activeOpacity={0.7} onPress={() => setHomeCourtPickerOpen(true)}>
            <View style={s.homeCourtHead}>
              <Text style={[s.fieldLabel, s.homeCourtLabel]}>Home Court</Text>
              <Ionicons name="chevron-forward" size={16} color={th.textSecondary} />
            </View>
            <Text style={s.homeCourtValue} numberOfLines={2}>
              {homeCourtName ?? 'Not set'}
            </Text>
          </TouchableOpacity>
          {homeCourtCity && (
            <>
              <Div />
              <View style={[s.fieldRow, { paddingVertical: 8 }]}>
                <Text style={s.homeCourtSub}>{homeCourtCity}</Text>
              </View>
            </>
          )}
        </Group>

        {/* ── Looking For ── */}
        <SectionHeader label="LOOKING FOR" />
        <Group>
          <ToggleRow
            label="Actively Looking"
            sub="Show your profile in the Partner Finder"
            value={activelyLooking}
            onChange={setActivelyLooking}
          />
          {GAME_TYPES.map((type, i) => (
            <ToggleRow
              key={type}
              label={type}
              sub={GAME_TYPE_SUBS[type]}
              value={gameTypes.includes(type)}
              onChange={() => toggleGameType(type)}
              last={i === GAME_TYPES.length - 1}
            />
          ))}
        </Group>

        {/* ── Marketplace ── */}
        <SectionHeader label="MARKETPLACE" />
        <Group>
          <ToggleRow label="Allow Marketplace Profile" sub="Show your profile to buyers"      value={allowMarketplace}     onChange={setAllowMarketplace} />
          <ToggleRow label="Show Seller Reputation"    sub="Display your activity & ratings"  value={showSellerReputation} onChange={setShowSellerReputation} />
          <ToggleRow label="Allow Direct Messages"     sub="Allow buyers to message you"      value={allowDMs}             onChange={setAllowDMs} last />
        </Group>

        {/* ── Privacy ── */}
        <SectionHeader label="PRIVACY" />
        <Group>
          <ToggleRow label="Show City"        sub="Show your city on your profile"  value={showCity}       onChange={setShowCity} />
          <ToggleRow label="Show DUPR Rating" sub="Display your DUPR rating"        value={showDUPR}       onChange={setShowDUPR} />
          <ToggleRow label="Show Last Active" sub="Show when you were last active"  value={showLastActive} onChange={setShowLastActive} />
          <ToggleRow label="Public Profile"   sub="Allow others to find your profile" value={publicProfile} onChange={setPublicProfile} last />
        </Group>

        {/* ── Footer ── */}
        <Text style={s.footer}>Changes are saved automatically.</Text>
      </ScrollView>

      <FacilityPickerModal
        visible={homeCourtPickerOpen}
        onClose={() => setHomeCourtPickerOpen(false)}
        onSelectFacility={handleSelectHomeCourt}
        lat={currentLocation.lat ?? FALLBACK_LOCATION.lat}
        lng={currentLocation.lng ?? FALLBACK_LOCATION.lng}
      />
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  scrollView: { flex: 1 },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border,
    paddingHorizontal: 16, paddingVertical: 13,
  },
  headerSide: { minWidth: 70 },
  headerRight: { alignItems: 'flex-end' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  headerAction: { color: th.info, fontSize: 17, fontWeight: '400' },
  headerDone: { fontWeight: '600' },

  scroll: { padding: 20, gap: 0 },

  // Avatar
  avatarSection: { alignItems: 'center', marginBottom: 28 },
  avatarWrap: { position: 'relative', marginBottom: 10 },
  avatar: {
    width: 90, height: 90, borderRadius: 45,
    borderWidth: 2, borderColor: th.border,
  },
  cameraOverlay: {
    position: 'absolute', bottom: 0, right: 0,
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: th.primary, borderWidth: 2, borderColor: th.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  changePhoto: { color: th.info, fontSize: text.body.size, fontWeight: '500' },

  // Section header
  sectionHeader: {
    color: th.textSecondary, fontSize: text.sectionLabel.size, fontWeight: '800',
    letterSpacing: text.sectionLabel.letterSpacing, textTransform: 'uppercase',
    marginBottom: 8, marginTop: 24, paddingHorizontal: 4,
  },

  // Group
  group: {
    backgroundColor: th.surface, borderRadius: shape.panel,
    borderWidth: 1, borderColor: th.border,
  },

  // Divider
  div: { height: StyleSheet.hairlineWidth, backgroundColor: th.border, marginLeft: 16 },

  // Field row
  fieldRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 13, minHeight: 46,
  },
  fieldLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', width: 130 },

  // The "@" is a fixed prefix, not part of the value -- the stored handle has
  // no "@" and neither does anything the user types.
  handleInputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  handleAt: { color: th.textSecondary, fontSize: text.body.size, fontWeight: '500' },
  handleInput: {
    color: th.textPrimary, fontSize: text.body.size, fontWeight: '500',
    textAlign: 'right', padding: 0, minWidth: 90,
    borderWidth: 0, backgroundColor: 'transparent',
    shadowColor: 'transparent', elevation: 0,
  },
  handleHint: {
    color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500',
    paddingHorizontal: 16, paddingBottom: 12, marginTop: -6,
    textAlign: 'right',
  },
  handleHintGood: { color: th.success },
  handleHintBad:  { color: th.danger },
  fieldInput: {
    flex: 1, color: th.textPrimary, fontSize: text.body.size, fontWeight: '500',
    textAlign: 'right', padding: 0,
    borderWidth: 0, backgroundColor: 'transparent',
    // suppress iOS focus shadow
    shadowColor: 'transparent', elevation: 0,
  },

  // Bio
  bioBlock: { paddingHorizontal: 16, paddingTop: 13, paddingBottom: 10, gap: 8 },
  bioLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500' },
  bioInput: {
    color: th.textPrimary, fontSize: text.body.size, fontWeight: '500',
    textAlign: 'left', minHeight: 96,
    paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10,
    borderWidth: 1, borderColor: th.border, borderRadius: shape.panel,
    backgroundColor: 'transparent',
    shadowColor: 'transparent', elevation: 0,
  },
  bioCount: {
    color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500',
    textAlign: 'right', marginTop: 4,
  },

  // Rating
  ratingRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ratingValue: { color: th.accent, fontSize: text.body.size, fontWeight: '500' },

  // Home court
  // 'auto', not undefined: an undefined value can be skipped during style
  // merging, which would leave fieldLabel's fixed 130pt in place.
  homeCourtLabel: { width: 'auto' as const },
  homeCourtRow: { paddingHorizontal: 16, paddingVertical: 13, gap: 4 },
  // The chevron stays on the label line, so it reads as the row's affordance
  // rather than floating beside a two-line venue name.
  homeCourtHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  // No maxWidth: the name gets the full width and up to two lines.
  homeCourtValue: { color: th.accent, fontSize: text.body.size, fontWeight: '500' },
  homeCourtSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Segmented control
  segmented: { flexDirection: 'row', borderRadius: shape.cta, borderWidth: 1, borderColor: th.border, overflow: 'hidden' },
  segBtn: { paddingHorizontal: 16, paddingVertical: 6, backgroundColor: th.surface },
  segBtnLeft: { borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: th.border },
  segBtnRight: {},
  segBtnActive: { backgroundColor: th.primary },
  segText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  segTextActive: { color: th.onPrimary, fontWeight: '600' },

  // Chip selector
  chipSection: { paddingHorizontal: 14, paddingVertical: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: shape.pill, borderWidth: 1, borderColor: th.border, backgroundColor: th.surface },
  chipActive: { backgroundColor: th.primary, borderColor: th.textPrimary },
  chipText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  chipTextActive: { color: th.onPrimary, fontWeight: '600' },
  otherInput: {
    marginTop: 10, color: th.textPrimary, fontSize: text.body.size, fontWeight: '500',
    borderWidth: 1, borderColor: th.border, borderRadius: shape.cta,
    paddingHorizontal: 12, paddingVertical: 10,
    backgroundColor: th.background,
  },

  // Availability week grid
  availSection: { paddingHorizontal: 14, paddingVertical: 10, gap: 10 },
  // Stacked, not side by side. The label used to be a fixed 82pt with no
  // numberOfLines and no ellipsize, so anything wider simply spilled: at a
  // larger iOS text size (allowFontScaling is nowhere disabled) "Wednesday"
  // clipped and Thursday/Saturday collided with the Morning pill. Even at the
  // default size the row was over budget on a 375pt device once the three
  // pills and gaps were counted.
  availRow: { paddingVertical: 6, gap: 8 },
  availDayLabel: { color: th.textPrimary, fontSize: text.caption.size, fontWeight: '500' },
  // Equal thirds: "Afternoon" can no longer widen its own pill and push the
  // row past the screen, and each target is a third of the width rather than
  // as small as its label.
  availBlockRow: { flexDirection: 'row', gap: spacing.sm },
  availPill: {
    flex: 1, alignItems: 'center',
    paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: shape.pill,
    borderWidth: 1, borderColor: th.border, backgroundColor: th.surface,
  },
  availPillActive: { backgroundColor: th.primary, borderColor: th.textPrimary },
  availPillText: { color: th.textSecondary, fontSize: text.cardLabel.size, fontWeight: '800', letterSpacing: text.cardLabel.letterSpacing },
  availPillTextActive: { color: th.onPrimary },

  // Stepper
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 0, borderWidth: 1, borderColor: th.border, borderRadius: shape.cta, overflow: 'hidden' },
  stepBtn: { paddingHorizontal: 14, paddingVertical: 6, backgroundColor: th.background },
  stepIcon: { color: th.textPrimary, fontSize: 18, fontWeight: '400', lineHeight: 22 },
  stepValue: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', paddingHorizontal: 16, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, borderColor: th.border, paddingVertical: 6 },

  // Toggle row
  toggleRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 11,
  },
  toggleText: { flex: 1, marginRight: 12 },
  toggleLabel: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', marginBottom: 2 },
  toggleSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },

  // Footer
  footer: {
    color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500',
    textAlign: 'center', marginTop: 28,
  },
});

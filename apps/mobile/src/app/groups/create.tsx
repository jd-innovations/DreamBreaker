import React, { useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, TextInput, Switch, Image, Alert, ActivityIndicator, type AlertButton,
} from 'react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useSession } from '@/hooks/useSession';
import { createGroup, uploadGroupBanner } from '@/lib/groupService';


type Privacy = 'public' | 'private' | 'secret';
type SkillLevel = 'All Levels' | '3.0–3.5' | '3.5–4.0' | '4.0–4.5' | '4.5+';

const SKILL_LEVELS: SkillLevel[] = ['All Levels', '3.0–3.5', '3.5–4.0', '4.0–4.5', '4.5+'];

const PRIVACY_OPTIONS: { value: Privacy; label: string; icon: keyof typeof Ionicons.glyphMap; desc: string }[] = [
  { value: 'public',  label: 'Public',  icon: 'globe-outline',       desc: 'Anyone can find and join.' },
  { value: 'private', label: 'Private', icon: 'lock-closed-outline',  desc: 'Anyone can find and request to join. Approval required.' },
  { value: 'secret',  label: 'Secret',  icon: 'eye-off-outline',      desc: 'Only people with an invite link can join.' },
];

function CardSection({ title, children }: { title: string; children: React.ReactNode }) {
  const cs = useThemedStyles(csStyles);
  return (
    <View style={cs.wrap}>
      <Text style={cs.title}>{title}</Text>
      <View style={cs.card}>{children}</View>
    </View>
  );
}
const csStyles = (th: ThemeRoles) => StyleSheet.create({
  wrap: { marginBottom: 24 },
  title: { color: th.textPrimary, fontSize: text.sectionLabel.size, fontWeight: '800', letterSpacing: text.sectionLabel.letterSpacing, marginBottom: 10, marginLeft: 2 },
  card: {
    backgroundColor: th.surface, borderRadius: shape.card,
    borderWidth: 1, borderColor: th.border,
    overflow: 'hidden',
  },
});

export default function CreateGroupScreen() {
  const s = useThemedStyles(sStyles);
  const ph = useThemedStyles(phStyles);
  const gd = useThemedStyles(gdStyles);
  const prv = useThemedStyles(prvStyles);
  const st = useThemedStyles(stStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();

  const [groupName, setGroupName] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [skill, setSkill] = useState<SkillLevel>('All Levels');
  const [privacy, setPrivacy] = useState<Privacy>('private');
  const [allowInvites, setAllowInvites] = useState(true);
  const [allowPosts, setAllowPosts] = useState(true);
  const [photo, setPhoto] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function pickFromLibrary() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access to add a group photo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [16, 9],
      quality: 0.8,
    });
    if (!result.canceled) setPhoto(result.assets[0].uri);
  }

  async function pickFromCamera() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow camera access to take a photo.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [16, 9], quality: 0.8 });
    if (!result.canceled) setPhoto(result.assets[0].uri);
  }

  function handlePhotoPress() {
    const buttons: AlertButton[] = [
      { text: 'Take Photo', onPress: pickFromCamera },
      { text: 'Choose from Library', onPress: pickFromLibrary },
      { text: 'Cancel', style: 'cancel' },
    ];
    Alert.alert('Group Photo', undefined, buttons);
  }

  async function handleCreate() {
    if (!groupName.trim()) {
      Alert.alert('Group Name Required', 'Please enter a name for your group.');
      return;
    }
    if (!user?.id) {
      Alert.alert('Not signed in', 'Please sign in to create a group.');
      return;
    }

    setSaving(true);
    try {
      let imageUrl: string | undefined;
      if (photo) {
        try { imageUrl = await uploadGroupBanner(user.id, photo); } catch { /* non-fatal — create without banner */ }
      }

      const group = await createGroup({
        name: groupName.trim(),
        description: description.trim(),
        imageUrl: imageUrl ?? null,
        location: location.trim() || null,
        skill,
        privacy,
        allowInvites,
        allowPosts,
      }, user.id);

      router.replace(`/groups/${group.id}` as never);
    } catch (err: unknown) {
      Alert.alert('Could not create group', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* Header */}
      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.6}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.headerTitle}>Create Group</Text>
          <Text style={s.headerSub}>Build your pickleball community.</Text>
        </View>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 120 }]}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── Group Photo ── */}
        <CardSection title="GROUP PHOTO">
          <TouchableOpacity style={ph.uploadTile} activeOpacity={0.8} onPress={handlePhotoPress}>
            {photo ? (
              <Image source={{ uri: photo }} style={ph.preview} resizeMode="cover" />
            ) : (
              <>
                <Ionicons name="camera-outline" size={28} color={th.textSecondary} />
                <Text style={ph.uploadText}>Add Photo</Text>
                <Text style={ph.uploadSub}>Tap to add from gallery or camera</Text>
              </>
            )}
          </TouchableOpacity>
          <Text style={ph.label}>Optional</Text>
        </CardSection>

        {/* ── Group Details ── */}
        <CardSection title="GROUP DETAILS">
          <View style={gd.field}>
            <Text style={gd.fieldLabel}>Group Name</Text>
            <TextInput
              style={gd.input}
              placeholder="e.g. Lakewood Ranch Competitive"
              placeholderTextColor={th.textSecondary}
              value={groupName}
              onChangeText={setGroupName}
              maxLength={50}
            />
            <Text style={gd.charCount}>{groupName.length}/50</Text>
          </View>

          <View style={[gd.field, gd.fieldBorder]}>
            <Text style={gd.fieldLabel}>Description</Text>
            <TextInput
              style={[gd.input, gd.textArea]}
              placeholder="Tell people what your group is about..."
              placeholderTextColor={th.textSecondary}
              value={description}
              onChangeText={(t) => t.length <= 250 && setDescription(t)}
              multiline
              textAlignVertical="top"
            />
            <Text style={gd.charCount}>{description.length}/250</Text>
          </View>

          <View style={[gd.field, gd.fieldBorder]}>
            <Text style={gd.fieldLabel}>Skill Level Focus</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={gd.skillRow}>
              {SKILL_LEVELS.map((s) => (
                <TouchableOpacity
                  key={s}
                  style={[gd.skillChip, skill === s && gd.skillChipActive]}
                  onPress={() => setSkill(s)}
                >
                  <Text style={[gd.skillText, skill === s && gd.skillTextActive]}>{s}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          <View style={[gd.field, gd.fieldBorder]}>
            <Text style={gd.fieldLabel}>Location</Text>
            <TextInput
              style={gd.input}
              placeholder="e.g. Lakewood Ranch, FL"
              placeholderTextColor={th.textSecondary}
              value={location}
              onChangeText={setLocation}
            />
          </View>
        </CardSection>

        {/* ── Group Privacy ── */}
        <CardSection title="GROUP PRIVACY">
          {PRIVACY_OPTIONS.map((opt, i) => (
            <TouchableOpacity
              key={opt.value}
              style={[
                prv.row,
                i > 0 && prv.rowBorder,
                privacy === opt.value && prv.rowActive,
              ]}
              onPress={() => setPrivacy(opt.value)}
              activeOpacity={0.8}
            >
              <View style={[prv.iconCircle, privacy === opt.value && prv.iconCircleActive]}>
                <Ionicons
                  name={opt.icon}
                  size={18}
                  color={privacy === opt.value ? th.accent : th.textSecondary}
                />
              </View>
              <View style={prv.body}>
                <Text style={[prv.label, privacy === opt.value && prv.labelActive]}>{opt.label}</Text>
                <Text style={prv.desc}>{opt.desc}</Text>
              </View>
              <View style={[prv.radio, privacy === opt.value && prv.radioActive]}>
                {privacy === opt.value && <View style={prv.radioDot} />}
              </View>
            </TouchableOpacity>
          ))}
        </CardSection>

        {/* ── Settings ── */}
        <CardSection title="SETTINGS">
          <View style={st.row}>
            <View style={st.body}>
              <Text style={st.label}>Allow Member Invites</Text>
              <Text style={st.sub}>Members can invite others to join</Text>
            </View>
            <Switch
              value={allowInvites}
              onValueChange={setAllowInvites}
              trackColor={{ false: th.border, true: th.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={[st.row, st.rowBorder]}>
            <View style={st.body}>
              <Text style={st.label}>Allow Member Posts</Text>
              <Text style={st.sub}>Members can post to the group feed</Text>
            </View>
            <Switch
              value={allowPosts}
              onValueChange={setAllowPosts}
              trackColor={{ false: th.border, true: th.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
        </CardSection>
      </ScrollView>

      {/* ── Sticky CTA ── */}
      <View style={[s.cta, { paddingBottom: insets.bottom + 16 }]}>
        <TouchableOpacity style={s.ctaBtn} onPress={handleCreate} activeOpacity={0.85} disabled={saving}>
          {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.ctaBtnText}>Create Group</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const sStyles = (th: ThemeRoles) => StyleSheet.create({
  root: { flex: 1, backgroundColor: th.background },
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: spacing.screenH, paddingVertical: 12,
    backgroundColor: th.surface, borderBottomWidth: 1, borderBottomColor: th.border,
  },
  backBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { color: th.textPrimary, fontSize: text.titleSm.size, fontWeight: '800' },
  headerSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
  scroll: { padding: spacing.screenH, paddingTop: 20 },
  cta: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: th.surface, borderTopWidth: 1, borderTopColor: th.border,
    paddingHorizontal: spacing.screenH, paddingTop: 14,
    shadowColor: th.shadow, shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -3 },
    elevation: 8,
  },
  ctaBtn: {
    backgroundColor: th.accent, borderRadius: shape.cta,
    paddingVertical: 16, alignItems: 'center',
  },
  ctaBtnText: { color: th.onGold, fontSize: text.actionLarge.size, fontWeight: '800' },
});

const phStyles = (th: ThemeRoles) => StyleSheet.create({
  uploadTile: {
    minHeight: 140, borderRadius: shape.panel,
    borderWidth: 2, borderColor: th.border, borderStyle: 'dashed',
    alignItems: 'center', justifyContent: 'center', gap: 4,
    backgroundColor: th.background, margin: 14, overflow: 'hidden',
  },
  preview: { width: '100%', height: 140 },
  uploadText: { color: th.textPrimary, fontSize: text.action.size, fontWeight: '800' },
  uploadSub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'center' },
  label: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', paddingHorizontal: 14, paddingBottom: 10 },
});

const gdStyles = (th: ThemeRoles) => StyleSheet.create({
  field: { paddingHorizontal: 16, paddingVertical: 12 },
  fieldBorder: { borderTopWidth: 1, borderTopColor: th.border },
  fieldLabel: { color: th.textSecondary, fontSize: text.fieldLabel.size, fontWeight: '800', marginBottom: 6 },
  input: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', padding: 0 },
  textArea: { minHeight: 72, lineHeight: 22 },
  charCount: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', textAlign: 'right', marginTop: 4 },
  skillRow: { gap: 8, paddingVertical: 4 },
  skillChip: {
    borderRadius: shape.pill, borderWidth: 1.5, borderColor: th.border,
    paddingHorizontal: 14, paddingVertical: 7,
  },
  skillChipActive: { backgroundColor: th.primary, borderColor: th.primary },
  skillText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  skillTextActive: { color: th.onPrimary },
});

const prvStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 14,
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: th.border },
  rowActive: { backgroundColor: th.accentSurface },
  iconCircle: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: th.background, alignItems: 'center', justifyContent: 'center',
  },
  iconCircleActive: { backgroundColor: th.accentBg },
  body: { flex: 1 },
  label: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginBottom: 2 },
  labelActive: { color: th.textPrimary },
  desc: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 17 },
  radio: {
    width: 22, height: 22, borderRadius: 11,
    borderWidth: 2, borderColor: th.border,
    alignItems: 'center', justifyContent: 'center',
  },
  radioActive: { borderColor: th.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: th.accent },
});

const stStyles = (th: ThemeRoles) => StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14,
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: th.border },
  body: { flex: 1 },
  label: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginBottom: 2 },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

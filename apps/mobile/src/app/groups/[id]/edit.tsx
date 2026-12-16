import React, { useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity,
  StyleSheet, TextInput, Switch, Image, Alert, ActivityIndicator, type AlertButton,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { spacing, useThemedStyles, useTheme, type ThemeRoles } from '@/theme';
// Design standard, from the shared token source. See DESIGN_STANDARD.md.
import { radius as shape, text } from '@shared/tokens';
import { useSession } from '@/hooks/useSession';
import { fetchGroup, updateGroup, uploadGroupBanner, type Group, type GroupPrivacy } from '@/lib/groupService';


type SkillLevel = 'All Levels' | '3.0–3.5' | '3.5–4.0' | '4.0–4.5' | '4.5+';
const SKILL_LEVELS: SkillLevel[] = ['All Levels', '3.0–3.5', '3.5–4.0', '4.0–4.5', '4.5+'];

const PRIVACY_OPTIONS: { value: GroupPrivacy; label: string; icon: keyof typeof Ionicons.glyphMap; desc: string }[] = [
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
  card: { backgroundColor: th.surface, borderRadius: shape.card, borderWidth: 1, borderColor: th.border, overflow: 'hidden' },
});

export default function EditGroupScreen() {
  const s = useThemedStyles(sStyles);
  const ph = useThemedStyles(phStyles);
  const gd = useThemedStyles(gdStyles);
  const prv = useThemedStyles(prvStyles);
  const st = useThemedStyles(stStyles);
  const { roles: th, statusBarStyle } = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [skill, setSkill] = useState<SkillLevel>('All Levels');
  const [privacy, setPrivacy] = useState<GroupPrivacy>('private');
  const [allowInvites, setAllowInvites] = useState(true);
  const [allowPosts, setAllowPosts] = useState(true);
  const [photo, setPhoto] = useState<string | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchGroup(id).then((g: Group | null) => {
      if (!g) return;
      setGroupName(g.name);
      setDescription(g.description ?? '');
      setLocation(g.location ?? '');
      setSkill((g.skill as SkillLevel) || 'All Levels');
      setPrivacy(g.privacy as GroupPrivacy);
      setAllowInvites(g.allow_invites);
      setAllowPosts(g.allow_posts);
      setExistingImageUrl(g.image_url);
    }).finally(() => setLoading(false));
  }, [id]);

  async function pickFromLibrary() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('Permission needed', 'Allow photo library access to add a group photo.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: true, aspect: [16, 9], quality: 0.8,
    });
    if (!result.canceled) setPhoto(result.assets[0].uri);
  }

  async function pickFromCamera() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert('Permission needed', 'Allow camera access to take a photo.'); return; }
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

  async function handleSave() {
    if (!id || !user?.id) return;
    if (!groupName.trim()) { Alert.alert('Group Name Required', 'Please enter a name for your group.'); return; }

    setSaving(true);
    try {
      let imageUrl = existingImageUrl;
      if (photo) {
        try { imageUrl = await uploadGroupBanner(user.id, photo); } catch { /* non-fatal */ }
      }
      await updateGroup(id, {
        name: groupName.trim(),
        description: description.trim(),
        imageUrl,
        location: location.trim() || null,
        skill,
        privacy,
        allowInvites,
        allowPosts,
      });
      router.back();
    } catch (err: unknown) {
      Alert.alert('Could not save', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <View style={[s.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={th.accent} />
      </View>
    );
  }

  const bannerUri = photo ?? existingImageUrl;

  return (
    <View style={s.root}>
      <StatusBar style={statusBarStyle} />

      {/* Safe-area inset on the HEADER, not the root, so the white header
          colour runs to the top of the screen. Pattern from wallet.tsx. */}
      <View style={[s.header, { paddingTop: insets.top + 12 }]}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()} activeOpacity={0.6}>
          <Ionicons name="chevron-back" size={20} color={th.textPrimary} />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.headerTitle}>Group Settings</Text>
        </View>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + 120 }]}
        keyboardShouldPersistTaps="handled"
      >
        <CardSection title="GROUP PHOTO">
          <TouchableOpacity style={ph.uploadTile} activeOpacity={0.8} onPress={handlePhotoPress}>
            {bannerUri ? (
              <Image source={{ uri: bannerUri }} style={ph.preview} resizeMode="cover" />
            ) : (
              <>
                <Ionicons name="camera-outline" size={28} color={th.textSecondary} />
                <Text style={ph.uploadText}>Add Photo</Text>
              </>
            )}
          </TouchableOpacity>
        </CardSection>

        <CardSection title="GROUP DETAILS">
          <View style={gd.field}>
            <Text style={gd.fieldLabel}>Group Name</Text>
            <TextInput style={gd.input} value={groupName} onChangeText={setGroupName} maxLength={50} placeholderTextColor={th.textSecondary} />
          </View>
          <View style={[gd.field, gd.fieldBorder]}>
            <Text style={gd.fieldLabel}>Description</Text>
            <TextInput
              style={[gd.input, gd.textArea]}
              value={description}
              onChangeText={(t) => t.length <= 250 && setDescription(t)}
              multiline
              textAlignVertical="top"
              placeholderTextColor={th.textSecondary}
            />
          </View>
          <View style={[gd.field, gd.fieldBorder]}>
            <Text style={gd.fieldLabel}>Skill Level Focus</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={gd.skillRow}>
              {SKILL_LEVELS.map((sk) => (
                <TouchableOpacity key={sk} style={[gd.skillChip, skill === sk && gd.skillChipActive]} onPress={() => setSkill(sk)}>
                  <Text style={[gd.skillText, skill === sk && gd.skillTextActive]}>{sk}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
          <View style={[gd.field, gd.fieldBorder]}>
            <Text style={gd.fieldLabel}>Location</Text>
            <TextInput style={gd.input} value={location} onChangeText={setLocation} placeholderTextColor={th.textSecondary} />
          </View>
        </CardSection>

        <CardSection title="GROUP PRIVACY">
          {PRIVACY_OPTIONS.map((opt, i) => (
            <TouchableOpacity
              key={opt.value}
              style={[prv.row, i > 0 && prv.rowBorder, privacy === opt.value && prv.rowActive]}
              onPress={() => setPrivacy(opt.value)}
              activeOpacity={0.8}
            >
              <View style={[prv.iconCircle, privacy === opt.value && prv.iconCircleActive]}>
                <Ionicons name={opt.icon} size={18} color={privacy === opt.value ? th.accent : th.textSecondary} />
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

        <CardSection title="SETTINGS">
          <View style={st.row}>
            <View style={st.body}>
              <Text style={st.label}>Allow Member Invites</Text>
              <Text style={st.sub}>Members can invite others to join</Text>
            </View>
            <Switch value={allowInvites} onValueChange={setAllowInvites} trackColor={{ false: th.border, true: th.accent }} thumbColor="#FFFFFF" />
          </View>
          <View style={[st.row, st.rowBorder]}>
            <View style={st.body}>
              <Text style={st.label}>Allow Member Posts</Text>
              <Text style={st.sub}>Members can post to the group feed</Text>
            </View>
            <Switch value={allowPosts} onValueChange={setAllowPosts} trackColor={{ false: th.border, true: th.accent }} thumbColor="#FFFFFF" />
          </View>
        </CardSection>
      </ScrollView>

      <View style={[s.cta, { paddingBottom: insets.bottom + 16 }]}>
        <TouchableOpacity style={s.ctaBtn} onPress={handleSave} activeOpacity={0.85} disabled={saving}>
          {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.ctaBtnText}>Save Changes</Text>}
        </TouchableOpacity>
      </View>
    </View>
  );
}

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
  scroll: { padding: spacing.screenH, paddingTop: 20 },
  cta: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: th.surface, borderTopWidth: 1, borderTopColor: th.border,
    paddingHorizontal: spacing.screenH, paddingTop: 14,
    shadowColor: th.shadow, shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -3 },
    elevation: 8,
  },
  ctaBtn: { backgroundColor: th.accent, borderRadius: shape.cta, paddingVertical: 16, alignItems: 'center' },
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
});

const gdStyles = (th: ThemeRoles) => StyleSheet.create({
  field: { paddingHorizontal: 16, paddingVertical: 12 },
  fieldBorder: { borderTopWidth: 1, borderTopColor: th.border },
  fieldLabel: { color: th.textSecondary, fontSize: text.fieldLabel.size, fontWeight: '800', marginBottom: 6 },
  input: { color: th.textPrimary, fontSize: text.body.size, fontWeight: '500', padding: 0 },
  textArea: { minHeight: 72, lineHeight: 22 },
  skillRow: { gap: 8, paddingVertical: 4 },
  skillChip: { borderRadius: shape.pill, borderWidth: 1.5, borderColor: th.border, paddingHorizontal: 14, paddingVertical: 7 },
  skillChipActive: { backgroundColor: th.primary, borderColor: th.primary },
  skillText: { color: th.textSecondary, fontSize: text.controlLabel.size, fontWeight: '700' },
  skillTextActive: { color: th.onPrimary },
});

const prvStyles = (th: ThemeRoles) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: th.border },
  rowActive: { backgroundColor: th.accentSurface },
  iconCircle: { width: 38, height: 38, borderRadius: 19, backgroundColor: th.background, alignItems: 'center', justifyContent: 'center' },
  iconCircleActive: { backgroundColor: th.accentBg },
  body: { flex: 1 },
  label: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginBottom: 2 },
  labelActive: { color: th.textPrimary },
  desc: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500', lineHeight: 17 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: th.border, alignItems: 'center', justifyContent: 'center' },
  radioActive: { borderColor: th.accent },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: th.accent },
});

const stStyles = (th: ThemeRoles) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: th.border },
  body: { flex: 1 },
  label: { color: th.textPrimary, fontSize: text.rowTitle.size, fontWeight: '700', marginBottom: 2 },
  sub: { color: th.textSecondary, fontSize: text.caption.size, fontWeight: '500' },
});

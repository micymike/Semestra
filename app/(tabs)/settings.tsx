import { StudentJoinModal } from '@/components/admin/StudentJoinModal';
import { ClassInviteSection } from '@/components/settings/class-invite-section';
import { FadeIn } from '@/components/settings/setting-ui';
import { ACard, ARow, ASection } from '@/components/settings/account-ui';
import { StorageQuotaRow } from '@/components/settings/storage-quota-row';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { useActiveCourse } from '@/contexts/active-course-context';
import { useTheme } from '@/contexts/theme-context';
import { useEntitlements } from '@/hooks/use-entitlements';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { restorePurchases } from '@/lib/revenuecat-service';

export default function AccountScreen() {
  const { signOut, user, role: userRole, refreshUser } = useAuth();
  const { palette, isDark } = useTheme();
  const { classes, counts, activeClassId, setActiveClass, refresh: refreshCourses } = useActiveCourse();
  const router = useRouter();
  const isGuest = !user;
  const entitlements = useEntitlements(user?.id);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  // Inline profile editing — no separate screen. Tap the profile card to expand.
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftStudentId, setDraftStudentId] = useState('');
  const [newAvatarUri, setNewAvatarUri] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [showStudentJoin, setShowStudentJoin] = useState(false);
  const [referralCode, setReferralCode] = useState<string>('');
  const [referralCount, setReferralCount] = useState<number>(0);
  const [referralRewardPaid, setReferralRewardPaid] = useState<boolean>(false);

  const loadAvatarUrl = async () => {
    if (!user?.id) return;
    try {
      const { data } = await supabase
        .from('users')
        .select('avatar_url, student_id')
        .eq('id', user.id)
        .maybeSingle();
      if (data?.avatar_url) {
        setAvatarUrl(data.avatar_url);
      }
      if (typeof data?.student_id === 'string') {
        setDraftStudentId(data.student_id);
      }
    } catch {
      // Non-critical — silently ignore
    }
  };

  const loadReferralInfo = async () => {
    if (!user?.id) return;
    try {
      const { data, error: fetchError } = await supabase
        .from('users')
        .select('referral_code, referral_count, referral_reward_paid')
        .eq('id', user.id)
        .maybeSingle();

      if (fetchError || !data) return;

      if (data.referral_code) {
        setReferralCode(data.referral_code);
      } else {
        const code = 'SEM-' + user.id.substring(0, 6).toUpperCase();
        const { error: updateError } = await supabase
          .from('users')
          .update({ referral_code: code })
          .eq('id', user.id);
        if (!updateError) setReferralCode(code);
      }

      setReferralCount(data.referral_count || 0);
      setReferralRewardPaid(data.referral_reward_paid || false);
    } catch {
      // Non-critical
    }
  };

  React.useEffect(() => {
    if (user?.id) {
      loadAvatarUrl();
      loadReferralInfo();
    }
  }, [user?.id]);

  useFocusEffect(
    React.useCallback(() => {
      if (user?.id) {
        loadAvatarUrl();
      }
    }, [user?.id])
  );

  const startEditingProfile = () => {
    setDraftName(user?.user_metadata?.full_name || '');
    setNewAvatarUri(null);
    setEditingProfile(true);
  };

  const handlePickAvatar = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        allowsMultipleSelection: false,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      setNewAvatarUri(result.assets[0].uri);
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to pick image.');
    }
  };

  const handleSaveProfile = async () => {
    if (!user?.id) return;
    if (!draftName.trim()) {
      Alert.alert('Required', 'Please enter your full name.');
      return;
    }
    setSavingProfile(true);
    try {
      let finalAvatarUrl = avatarUrl;
      if (newAvatarUri) {
        const fileExt = newAvatarUri.split('.').pop()?.toLowerCase() || 'jpg';
        const fileName = `avatars/${user.id}/avatar-${Date.now()}.${fileExt}`;
        const response = await fetch(newAvatarUri);
        const blob = await response.blob();
        const { error: uploadError } = await supabase.storage
          .from('files')
          .upload(fileName, blob, {
            contentType: `image/${fileExt === 'jpg' ? 'jpeg' : fileExt}`,
            upsert: false,
          });
        if (uploadError) throw uploadError;
        finalAvatarUrl = supabase.storage.from('files').getPublicUrl(fileName).data.publicUrl;
      }
      const { error: dbError } = await supabase
        .from('users')
        .update({
          full_name: draftName.trim(),
          student_id: draftStudentId.trim() || null,
          avatar_url: finalAvatarUrl,
          updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);
      if (dbError) throw dbError;
      await supabase.auth.updateUser({ data: { full_name: draftName.trim() } });
      await refreshUser();
      if (finalAvatarUrl) setAvatarUrl(finalAvatarUrl);
      setNewAvatarUri(null);
      setEditingProfile(false);
      Alert.alert('Saved', 'Your profile has been updated.');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogout = () => {
    // RN's Alert.alert with multiple buttons doesn't fire onPress reliably on
    // Expo web (react-native-web) — the confirm dialog never calls back, so
    // the tap looks dead. Use the browser confirm on web instead.
    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined' && typeof window.confirm === 'function'
          ? window.confirm('Are you sure you want to logout?')
          : true;
      if (!confirmed) return;
      (async () => {
        await signOut();
        router.replace('/auth');
      })();
      return;
    }
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await signOut();
          router.replace('/auth');
        },
      },
    ]);
  };

  const displayName = user?.user_metadata?.full_name || 'Your Name';
  const planLabel = entitlements.isPremium ? 'Premium' : entitlements.isPro ? 'Pro' : 'Free';

  return (
    <SafeAreaView style={[s.container, { backgroundColor: palette.bg }]}>
      <LinearGradient colors={isDark ? ['#060D0C', '#0B1A17', '#060D0C'] : ['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.scroll}
        >
          <FadeIn delay={0}>
            <View style={s.header}>
              <Text style={[s.title, { color: palette.text }]}>{isGuest ? 'Explore' : 'Account'}</Text>
              <Text style={[s.subtitle, { color: palette.muted }]}>
                {isGuest ? 'Browse the app and sign in when you need personal tools' : 'Your classes, plan and rewards'}
              </Text>
            </View>
          </FadeIn>

          {isGuest && (
            <FadeIn delay={60}>
              <ACard style={s.guestCard}>
                <View style={[s.guestIcon, { backgroundColor: palette.primarySoft }]}>
                  <IconSymbol name="person.fill" size={22} color={palette.primary} />
                </View>
                <Text style={[s.guestTitle, { color: palette.text }]}>Guest mode is open</Text>
                <Text style={[s.guestSub, { color: palette.muted }]}>
                  You can explore the app freely. Sign in to download notes, upload files, sync progress, and use personalized study tools.
                </Text>
                <TouchableOpacity
                  style={[s.primaryBtn, { backgroundColor: palette.primary }]}
                  onPress={() => router.push('/auth')}
                  activeOpacity={0.85}
                >
                  <Text style={s.primaryBtnText}>Sign in</Text>
                </TouchableOpacity>
              </ACard>
            </FadeIn>
          )}

          <FadeIn delay={100}>
            <View style={s.section}>
              <TouchableOpacity
                activeOpacity={editingProfile ? 1 : 0.7}
                onPress={editingProfile ? undefined : startEditingProfile}
              >
                <ACard style={s.profileCard}>
                  <View style={s.profileRow}>
                    {(newAvatarUri || avatarUrl) ? (
                      <Image
                        source={newAvatarUri || avatarUrl}
                        style={s.profileAvatar}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={[s.profileAvatarFallback, { backgroundColor: palette.primarySoft }]}>
                        <Text style={[s.profileAvatarFallbackText, { color: palette.primary }]}>
                          {(displayName || '?').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={s.profileInfo}>
                      <Text style={[s.profileName, { color: palette.text }]} numberOfLines={1}>
                        {displayName}
                      </Text>
                      {!!user?.email && (
                        <Text style={[s.profileEmail, { color: palette.muted }]} numberOfLines={1}>
                          {user.email}
                        </Text>
                      )}
                      <View style={[s.planPill, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
                        <Text style={[s.planPillText, { color: palette.primary }]}>{planLabel} plan</Text>
                      </View>
                    </View>
                    {!editingProfile && (
                      <View style={[s.editBadge, { backgroundColor: palette.primarySoft }]}>
                        <IconSymbol name="pencil" size={14} color={palette.primary} />
                      </View>
                    )}
                  </View>

                  {editingProfile && (
                    <View style={s.profileEditor}>
                      <TouchableOpacity
                        style={s.editorAvatarWrap}
                        onPress={handlePickAvatar}
                        activeOpacity={0.8}
                      >
                        {(newAvatarUri || avatarUrl) ? (
                          <Image
                            source={newAvatarUri || avatarUrl}
                            style={s.editorAvatar}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={[s.editorAvatarFallback, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                            <Text style={[s.editorAvatarFallbackText, { color: palette.primary }]}>?</Text>
                          </View>
                        )}
                        <View style={[s.editorAvatarBadge, { backgroundColor: palette.primary }]}>
                          <IconSymbol name="camera" size={12} color="#FFFFFF" />
                        </View>
                      </TouchableOpacity>
                      <Text style={[s.editorHint, { color: palette.muted }]}>Tap photo to change</Text>
                      <Text style={[s.fieldLabel, { color: palette.muted }]}>Full name</Text>
                      <TextInput
                        style={[s.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.bg }]}
                        value={draftName}
                        onChangeText={setDraftName}
                        placeholder="Your full name"
                        placeholderTextColor={palette.muted}
                        autoCapitalize="words"
                      />
                      <Text style={[s.fieldLabel, { color: palette.muted }]}>Student ID (optional)</Text>
                      <TextInput
                        style={[s.input, { color: palette.text, borderColor: palette.border, backgroundColor: palette.bg }]}
                        value={draftStudentId}
                        onChangeText={setDraftStudentId}
                        placeholder="e.g. CT-2024-00123"
                        placeholderTextColor={palette.muted}
                        autoCapitalize="characters"
                      />
                      <View style={s.editorActions}>
                        <TouchableOpacity
                          style={[s.cancelBtn, { borderColor: palette.border }]}
                          onPress={() => { setEditingProfile(false); setNewAvatarUri(null); }}
                          disabled={savingProfile}
                          activeOpacity={0.7}
                        >
                          <Text style={[s.cancelBtnText, { color: palette.muted }]}>Cancel</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[s.saveBtn, { backgroundColor: palette.primary }, savingProfile && s.saveBtnDisabled]}
                          onPress={handleSaveProfile}
                          disabled={savingProfile}
                          activeOpacity={0.85}
                        >
                          <Text style={s.saveBtnText}>{savingProfile ? 'Saving…' : 'Save changes'}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </ACard>
              </TouchableOpacity>
            </View>
          </FadeIn>

          <FadeIn delay={120}>
            <ASection title="Classes">
              {classes.length === 0 ? (
                <ARow
                  icon="graduationcap.fill"
                  label="Not enrolled"
                  sub="Join a course below to get started"
                  last
                />
              ) : (
                classes.map((c) => {
                  const isActive = c.id === activeClassId;
                  return (
                    <ARow
                      key={c.id}
                      icon={isActive ? 'graduationcap.fill' : undefined}
                      label={c.name}
                      sub={`${c.code}${counts[c.id] !== undefined ? `  •  ${counts[c.id]} member${counts[c.id] !== 1 ? 's' : ''}` : ''}`}
                      onPress={
                        isActive
                          ? undefined
                          : () => {
                              setActiveClass(c.id);
                              Alert.alert('Switched', `Now showing ${c.name} across the app.`);
                            }
                      }
                      right={
                        isActive ? (
                          <View style={[s.activePill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                            <Text style={[s.activePillText, { color: palette.primary }]}>Active</Text>
                          </View>
                        ) : undefined
                      }
                      last={false}
                    />
                  );
                })
              )}
              <ARow
                icon="link"
                label="Join a course"
                sub="Use an invite code to join"
                onPress={() => setShowStudentJoin(true)}
                last
              />
            </ASection>
          </FadeIn>

          {!isGuest && (
            <ClassInviteSection
              classes={classes}
              activeClassId={activeClassId}
              setActiveClass={setActiveClass}
              counts={counts}
              userRole={userRole}
              isGuest={isGuest}
              delay={130}
            />
          )}

          <FadeIn delay={140}>
            <ASection title="Plan">
              <ARow
                icon="star"
                label={entitlements.isPremium ? 'Premium' : entitlements.isPro ? 'Pro' : 'Free plan'}
                sub={entitlements.isPremium ? 'All features unlocked' : entitlements.isPro ? 'Pro features active' : 'Upgrade to unlock more'}
              />
              <StorageQuotaRow />
              {entitlements.isFree && (
                <ARow
                  icon="sparkles"
                  label="Upgrade now"
                  sub="Pro from KES 250/mo  •  Premium from KES 500/mo"
                />
              )}
              {(entitlements.isPro || entitlements.isPremium) && (
                <ARow
                  icon="gearshape"
                  label="Manage subscription"
                  sub="Cancel, restore, or change plan"
                />
              )}
              <ARow
                icon="arrow.clockwise"
                label="Restore purchases"
                sub="Re-sync past subscriptions"
                onPress={async () => {
                  try {
                    await restorePurchases();
                    Alert.alert('Restored', 'Your purchases have been restored.');
                  } catch {
                    Alert.alert('Error', 'Could not restore purchases. Try again later.');
                  }
                }}
                last
              />
            </ASection>
          </FadeIn>

          {!isGuest && referralCode && (
            <FadeIn delay={170}>
              <View style={s.section}>
                <Text style={[s.sectionTitle, { color: palette.muted }]}>Share &amp; earn</Text>
                <ACard style={s.referralCard}>
                  <View style={s.referralHeader}>
                    <View style={[s.referralIcon, { backgroundColor: palette.primarySoft }]}>
                      <IconSymbol name="gift" size={20} color={palette.primary} />
                    </View>
                    <View style={s.referralTitleWrap}>
                      <Text style={[s.referralTitle, { color: palette.text }]}>Share with 10 friends, get 500 KES</Text>
                      <Text style={[s.referralSub, { color: palette.muted }]}>
                        {referralRewardPaid
                          ? 'Reward earned! We\'ll contact you shortly.'
                          : `${referralCount}/10 referrals — ${10 - referralCount} more to go`}
                      </Text>
                    </View>
                  </View>

                  <View style={[s.progressTrack, { backgroundColor: palette.border }]}>
                    <View style={[
                      s.progressFill,
                      {
                        width: `${Math.min(referralCount / 10 * 100, 100)}%`,
                        backgroundColor: referralRewardPaid ? palette.primary : '#f59e0b',
                      },
                    ]} />
                  </View>

                  <View style={s.codeRow}>
                    <View style={[s.codeTile, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
                      <IconSymbol name="ticket" size={16} color={palette.primary} />
                      <Text style={[s.codeText, { color: palette.primary }]}>{referralCode}</Text>
                    </View>
                    <TouchableOpacity
                      style={[s.copyBtn, { backgroundColor: palette.primary }]}
                      onPress={async () => {
                        await Clipboard.setStringAsync(referralCode);
                        Alert.alert('Copied!', 'Referral code copied to clipboard');
                      }}
                      activeOpacity={0.8}
                    >
                      <IconSymbol name="copy" size={14} color="#FFFFFF" />
                      <Text style={s.copyBtnText}>Copy</Text>
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity
                    style={[s.shareBtn, { borderColor: palette.border }]}
                    onPress={async () => {
                      const shareUrl = `https://play.google.com/store/apps/details?id=com.semestra.app&referrer=${referralCode}`;
                      const shareText = `Hey! Check out Semestra — the smart study app for students. Use my referral code ${referralCode} to sign up. Download: ${shareUrl}`;
                      try {
                        const { default: Sharing } = await import('expo-sharing');
                        if (await Sharing.isAvailableAsync()) {
                          await Sharing.shareAsync(shareUrl, {
                            dialogTitle: 'Share Semestra',
                            mimeType: 'text/plain',
                          });
                        } else {
                          await Clipboard.setStringAsync(shareText);
                          Alert.alert('Link Copied', 'Share link with your code has been copied to clipboard.');
                        }
                      } catch {
                        await Clipboard.setStringAsync(shareText);
                        Alert.alert('Link Copied', 'Share link with your code has been copied to clipboard.');
                      }
                    }}
                    activeOpacity={0.7}
                  >
                    <IconSymbol name="square.and.arrow.up" size={15} color={palette.primary} />
                    <Text style={[s.shareBtnText, { color: palette.primary }]}>Share the app</Text>
                  </TouchableOpacity>
                </ACard>
              </View>
            </FadeIn>
          )}

          <FadeIn delay={200}>
            <ASection title="General">
              <ARow
                icon="gearshape"
                label="App settings"
                sub="Appearance, semesters, invites, about"
                onPress={() => router.push('/app-settings')}
                last
              />
            </ASection>
          </FadeIn>

          {!isGuest && (
            <FadeIn delay={220}>
              <View style={s.section}>
                <ACard>
                  <ARow
                    icon="power"
                    label="Log out"
                    onPress={handleLogout}
                    danger
                    chevron={false}
                    last
                  />
                </ACard>
              </View>
            </FadeIn>
          )}

          <View style={{ height: 48 }} />
        </ScrollView>
      </LinearGradient>

      <StudentJoinModal
        visible={showStudentJoin}
        onClose={() => setShowStudentJoin(false)}
        onRefresh={() => { refreshCourses(); }}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1 },
  gradient: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  section: { marginBottom: 18 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  header: { paddingTop: 12, paddingBottom: 20 },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: -0.5, marginBottom: 4 },
  subtitle: { fontSize: 13, lineHeight: 19 },
  guestCard: { padding: 20, alignItems: 'center' },
  guestIcon: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 12,
  },
  guestTitle: { fontSize: 17, fontWeight: '800', marginBottom: 6 },
  guestSub: { fontSize: 13, lineHeight: 19, textAlign: 'center', marginBottom: 14 },
  primaryBtn: {
    alignSelf: 'stretch',
    borderRadius: 12, paddingVertical: 12, alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  profileCard: { padding: 16 },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  profileAvatar: { width: 62, height: 62, borderRadius: 31 },
  profileAvatarFallback: {
    width: 62, height: 62, borderRadius: 31,
    alignItems: 'center', justifyContent: 'center',
  },
  profileAvatarFallbackText: { fontSize: 24, fontWeight: '800' },
  profileInfo: { flex: 1, gap: 2 },
  profileName: { fontSize: 18, fontWeight: '800' },
  profileEmail: { fontSize: 13 },
  planPill: {
    alignSelf: 'flex-start',
    borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 10, paddingVertical: 3, marginTop: 6,
  },
  planPillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.5 },
  editBadge: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  activePill: {
    borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  activePillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  // ── Inline profile editor ──
  profileEditor: { paddingTop: 16, marginTop: 16, borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.06)' },
  editorAvatarWrap: { alignSelf: 'center', marginBottom: 4 },
  editorAvatar: { width: 76, height: 76, borderRadius: 38 },
  editorAvatarFallback: {
    width: 76, height: 76, borderRadius: 38,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  editorAvatarFallbackText: { fontSize: 28, fontWeight: '800' },
  editorAvatarBadge: {
    position: 'absolute', bottom: 0, right: 0,
    width: 26, height: 26, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center',
  },
  editorHint: { textAlign: 'center', fontSize: 11, marginBottom: 12 },
  fieldLabel: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 10 },
  input: {
    borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 13, paddingVertical: 11, fontSize: 15,
  },
  editorActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  cancelBtn: {
    flex: 1, borderWidth: 1, borderRadius: 12,
    paddingVertical: 12, alignItems: 'center',
  },
  cancelBtnText: { fontSize: 14, fontWeight: '700' },
  saveBtn: { flex: 2, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  saveBtnDisabled: { opacity: 0.5 },
  saveBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  // ── Referral highlight card ──
  referralCard: { padding: 16, gap: 14 },
  referralHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  referralIcon: {
    width: 44, height: 44, borderRadius: 13,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  referralTitleWrap: { flex: 1 },
  referralTitle: { fontSize: 15.5, fontWeight: '800', marginBottom: 2 },
  referralSub: { fontSize: 12.5, lineHeight: 17 },
  progressTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  codeTile: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10,
  },
  codeText: {
    fontSize: 16, fontWeight: '800', letterSpacing: 2,
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
  },
  copyBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10,
  },
  copyBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  shareBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    borderWidth: 1, borderRadius: 12, paddingVertical: 12,
  },
  shareBtnText: { fontSize: 14, fontWeight: '800' },
});

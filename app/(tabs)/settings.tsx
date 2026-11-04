import { StudentJoinModal } from '@/components/admin/StudentJoinModal';
import { ClassInviteSection } from '@/components/settings/class-invite-section';
import { Card, FadeIn, SectionLabel, SettingRow, ui } from '@/components/settings/setting-ui';
import { useAuth } from '@/contexts/auth-context';
import { useActiveCourse } from '@/contexts/active-course-context';
import { useTheme } from '@/contexts/theme-context';
import { useEntitlements } from '@/hooks/use-entitlements';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Dimensions, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';
import { error } from '@/lib/logger';
import { useFocusEffect } from '@react-navigation/native';
import { restorePurchases } from '@/lib/revenuecat-service';

const { width } = Dimensions.get('window');

export default function AccountScreen() {
  const { signOut, user, role: userRole, refreshUser } = useAuth();
  const { palette, isDark } = useTheme();
  const { classes, counts, activeClassId, setActiveClass, refresh: refreshCourses } = useActiveCourse();
  const router = useRouter();
  const isGuest = !user;
  const entitlements = useEntitlements(user?.id);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  // Inline profile editing — no separate screen. Tap the profile row to expand.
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

  return (
    <SafeAreaView style={[s.container, { backgroundColor: palette.bg }]}>
      <View style={s.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[s.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={s.glowOrb} pointerEvents="none" />

      <LinearGradient colors={isDark ? ['#060D0C', '#0B1A17', '#060D0C'] : ['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={s.gradient}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={s.scroll}
        >
          <FadeIn delay={0}>
            <View style={s.header}>
              <View style={[s.badge, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                <Text style={[s.badgeText, { color: palette.primary }]}>◧ ACCOUNT</Text>
              </View>
              <Text style={[s.title, { color: palette.text }]}>{isGuest ? 'Explore.' : 'Account.'}</Text>
              <View style={[s.titleLine, { backgroundColor: palette.primary }]} />
              <Text style={[s.subtitle, { color: palette.muted }]}>
                {isGuest ? 'Browse the app and sign in when you need personal tools' : 'Your classes, plan and rewards'}
              </Text>
            </View>
          </FadeIn>

          {isGuest && (
            <FadeIn delay={80}>
              <Card>
                <View style={s.guestCard}>
                  <Text style={[s.guestTitle, { color: palette.text }]}>Guest mode is open</Text>
                  <Text style={[s.guestSub, { color: palette.muted }]}>
                    You can explore the app freely. Sign in to download notes, upload files, sync progress, and use personalized study tools.
                  </Text>
                  <TouchableOpacity
                    style={s.guestButton}
                    onPress={() => router.push('/auth')}
                  >
                    <Text style={s.guestButtonText}>Sign in</Text>
                  </TouchableOpacity>
                </View>
              </Card>
            </FadeIn>
          )}

          <FadeIn delay={100}>
            <View style={s.section}>
              <SectionLabel text="◉ PROFILE" />
              <Card>
                <SettingRow
                  glyph="👤"
                  label={user?.user_metadata?.full_name || 'Your Name'}
                  sub={user?.email || ''}
                  onPress={editingProfile ? undefined : startEditingProfile}
                  right={
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      {(newAvatarUri || avatarUrl) && (
                        <Image
                          source={newAvatarUri || avatarUrl}
                          style={{ width: 32, height: 32, borderRadius: 16, marginRight: 8 }}
                          contentFit="cover"
                        />
                      )}
                      <Text style={[ui.arrow, { color: palette.muted }]}>{editingProfile ? '✓' : '✎'}</Text>
                    </View>
                  }
                  last={!editingProfile}
                />
                {editingProfile && (
                  <View style={s.profileEditor}>
                    <TouchableOpacity
                      style={s.profileAvatarWrap}
                      onPress={handlePickAvatar}
                      activeOpacity={0.8}
                    >
                      {(newAvatarUri || avatarUrl) ? (
                        <Image
                          source={newAvatarUri || avatarUrl}
                          style={s.profileAvatar}
                          contentFit="cover"
                        />
                      ) : (
                        <View style={[s.profileAvatarFallback, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                          <Text style={[s.profileAvatarFallbackText, { color: palette.primary }]}>?</Text>
                        </View>
                      )}
                      <View style={[s.profileAvatarBadge, { backgroundColor: palette.primary }]}>
                        <Text style={s.profileAvatarBadgeText}>✎</Text>
                      </View>
                    </TouchableOpacity>
                    <Text style={[s.profileEditorHint, { color: palette.muted }]}>Tap photo to change</Text>
                    <Text style={[s.profileFieldLabel, { color: palette.muted }]}>FULL NAME</Text>
                    <TextInput
                      style={[s.profileInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.card }]}
                      value={draftName}
                      onChangeText={setDraftName}
                      placeholder="Your full name"
                      placeholderTextColor={palette.muted}
                      autoCapitalize="words"
                    />
                    <Text style={[s.profileFieldLabel, { color: palette.muted }]}>STUDENT ID (OPTIONAL)</Text>
                    <TextInput
                      style={[s.profileInput, { color: palette.text, borderColor: palette.border, backgroundColor: palette.card }]}
                      value={draftStudentId}
                      onChangeText={setDraftStudentId}
                      placeholder="e.g. CT-2024-00123"
                      placeholderTextColor={palette.muted}
                      autoCapitalize="characters"
                    />
                    <View style={s.profileEditorActions}>
                      <TouchableOpacity
                        style={[s.profileCancelBtn, { borderColor: palette.border }]}
                        onPress={() => { setEditingProfile(false); setNewAvatarUri(null); }}
                        disabled={savingProfile}
                        activeOpacity={0.7}
                      >
                        <Text style={[s.profileCancelText, { color: palette.muted }]}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[s.profileSaveBtn, { backgroundColor: palette.primary }, savingProfile && s.profileSaveBtnDisabled]}
                        onPress={handleSaveProfile}
                        disabled={savingProfile}
                        activeOpacity={0.85}
                      >
                        <Text style={s.profileSaveText}>{savingProfile ? 'Saving…' : 'Save'}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </Card>

              <Card>
                <View style={[ui.row, ui.rowBorder]}>
                  <View style={ui.rowGlyph}>
                    <Text style={ui.rowGlyphText}>◈</Text>
                  </View>
                  <View style={ui.rowContent}>
                    <Text style={[s.courseCode, { color: palette.primary }]}>MY CLASSES</Text>
                    <Text style={[s.courseName, { color: palette.text }]}>
                      {classes.length > 0
                        ? classes.find((c) => c.id === activeClassId)?.name ?? classes[0].name
                        : 'Not enrolled'}
                    </Text>
                    {classes.length > 1 && (
                      <Text style={[ui.rowSub, { color: palette.muted }]}>Tap a class below to switch</Text>
                    )}
                  </View>
                </View>
                {classes.map((c, i) => {
                  const isActive = c.id === activeClassId;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      style={[ui.row, i < classes.length - 1 && ui.rowBorder]}
                      onPress={() => {
                        if (!isActive) {
                          setActiveClass(c.id);
                          Alert.alert('Switched', `Now showing ${c.name} across the app.`);
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      <View style={ui.rowContent}>
                        <Text style={[ui.rowLabel, { color: palette.text }]}>{c.name}</Text>
                        <Text style={[ui.rowSub, { color: palette.muted }]}>
                          {c.code}{counts[c.id] !== undefined ? ` • ${counts[c.id]} member${counts[c.id] !== 1 ? 's' : ''}` : ''}
                        </Text>
                      </View>
                      {isActive ? (
                        <View style={[s.activePill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                          <Text style={[s.activePillText, { color: palette.primary }]}>ACTIVE</Text>
                        </View>
                      ) : (
                        <Text style={[ui.arrow, { color: palette.muted }]}>›</Text>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </Card>
              <Card>
                <SettingRow
                  glyph="🔗"
                  label="Join Course"
                  sub="Use an invite code to join a course"
                  onPress={() => setShowStudentJoin(true)}
                  right={<Text style={[ui.arrow, { color: palette.muted }]}>›</Text>}
                  last
                />
              </Card>
            </View>
          </FadeIn>

          {!isGuest && (
            <ClassInviteSection
              classes={classes}
              activeClassId={activeClassId}
              setActiveClass={setActiveClass}
              counts={counts}
              userRole={userRole}
              isGuest={isGuest}
              delay={115}
            />
          )}

          <FadeIn delay={130}>
            <View style={s.section}>
              <SectionLabel text="💎 SUBSCRIPTION" />
              <Card>
                <SettingRow
                  glyph="✨"
                  label={entitlements.isPremium ? 'Premium' : entitlements.isPro ? 'Pro' : 'Free Plan'}
                  sub={entitlements.isPremium ? 'All features unlocked' : entitlements.isPro ? 'Pro features active' : 'Upgrade to unlock more'}
                  right={<Text style={[ui.arrow, { color: palette.muted }]}>{entitlements.isFree ? '↑' : '›'}</Text>}
                />
                {entitlements.isFree && (
                  <SettingRow
                    glyph="🚀"
                    label="Upgrade Now"
                    sub="Pro from KES 250/mo · Premium from KES 500/mo"
                    last
                  />
                )}
                {(entitlements.isPro || entitlements.isPremium) && (
                  <SettingRow
                    glyph="⚙️"
                    label="Manage Subscription"
                    sub="Cancel, restore, or change plan"
                    last
                  />
                )}
                <SettingRow
                  glyph="↻"
                  label="Restore Purchases"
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
              </Card>
            </View>
          </FadeIn>

          {!isGuest && referralCode && (
            <FadeIn delay={170}>
              <View style={s.section}>
                <SectionLabel text="🎁 SHARE & EARN" />
                <Card>
                  <View style={[ui.row, ui.rowBorder]}>
                    <View style={ui.rowGlyph}>
                      <Text style={ui.rowGlyphText}>💰</Text>
                    </View>
                    <View style={ui.rowContent}>
                      <Text style={[ui.rowLabel, { color: palette.text }]}>Share with 10 friends = 500 KES</Text>
                      <Text style={[ui.rowSub, { color: palette.muted }]}>
                        {referralRewardPaid
                          ? '🎉 Reward earned! We\'ll contact you shortly.'
                          : `${referralCount}/10 referrals — ${10 - referralCount} more to earn 500 KES`}
                      </Text>
                    </View>
                  </View>

                  <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
                    <View style={{
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: palette.border,
                      overflow: 'hidden',
                    }}>
                      <View style={{
                        height: '100%',
                        width: `${Math.min(referralCount / 10 * 100, 100)}%`,
                        backgroundColor: referralRewardPaid ? palette.primary : '#f59e0b',
                        borderRadius: 3,
                      }} />
                    </View>
                  </View>

                  <View style={[ui.row, ui.rowBorder]}>
                    <View style={ui.rowGlyph}>
                      <Text style={ui.rowGlyphText}>🎫</Text>
                    </View>
                    <View style={ui.rowContent}>
                      <Text style={[ui.rowLabel, { color: palette.text }]}>Your referral code</Text>
                      <Text style={[s.courseCode, { fontSize: 16, color: palette.primary, fontWeight: '800', letterSpacing: 2, marginTop: 2 }]}>
                        {referralCode}
                      </Text>
                    </View>
                    <View style={ui.rowRight}>
                      <TouchableOpacity
                        onPress={async () => {
                          await Clipboard.setStringAsync(referralCode);
                          Alert.alert('Copied!', 'Referral code copied to clipboard');
                        }}
                        style={{
                          backgroundColor: palette.primarySoft,
                          borderWidth: 1,
                          borderColor: palette.tintBorder,
                          borderRadius: 8,
                          paddingHorizontal: 12,
                          paddingVertical: 8,
                        }}
                      >
                        <Text style={{ color: palette.primary, fontSize: 11, fontWeight: '700' }}>COPY</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <SettingRow
                    glyph="📤"
                    label="Share the app"
                    sub="Send the Play Store link with your code"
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
                    right={<Text style={[ui.arrow, { color: palette.muted }]}>›</Text>}
                    last
                  />
                </Card>
              </View>
            </FadeIn>
          )}

          <FadeIn delay={200}>
            <View style={s.section}>
              <Card>
                <SettingRow
                  glyph="⚙"
                  label="App Settings"
                  sub="Appearance, semesters, invites, about"
                  onPress={() => router.push('/app-settings')}
                  right={<Text style={[ui.arrow, { color: palette.muted }]}>›</Text>}
                  last
                />
              </Card>
            </View>
          </FadeIn>

          {!isGuest && (
            <FadeIn delay={220}>
              <View style={s.section}>
                <TouchableOpacity style={s.logoutBtn} onPress={handleLogout} activeOpacity={0.7}>
                  <View style={s.logoutGlyph}>
                    <Text style={s.logoutGlyphText}>◧</Text>
                  </View>
                  <Text style={s.logoutLabel}>LOGOUT</Text>
                  <Text style={s.logoutArrow}>›</Text>
                </TouchableOpacity>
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
  grid: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0,
  },
  gridLine: {
    position: 'absolute', top: 0, bottom: 0, width: 1,
    backgroundColor: 'rgba(20,184,166,0.04)',
  },
  glowOrb: {
    position: 'absolute', bottom: -80, left: -60,
    width: 260, height: 260, borderRadius: 130,
    backgroundColor: 'rgba(20,184,166,0.05)', zIndex: 0,
  },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  section: { marginBottom: 20 },
  header: { paddingTop: 16, paddingBottom: 36 },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1, borderColor: '#99F6E4',
    paddingHorizontal: 12, paddingVertical: 5,
    borderRadius: 2, marginBottom: 20,
  },
  badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 2.5 },
  title: { fontSize: 52, fontWeight: '900', letterSpacing: -1.5, marginBottom: 14 },
  titleLine: { width: 48, height: 2, marginBottom: 12 },
  subtitle: { fontSize: 12, letterSpacing: 1, textTransform: 'uppercase' },
  guestCard: { padding: 16, gap: 8 },
  guestTitle: { fontSize: 16, fontWeight: '700' },
  guestSub: { fontSize: 12, lineHeight: 18 },
  guestButton: {
    marginTop: 6, backgroundColor: '#14B8A6', borderRadius: 8,
    paddingVertical: 10, alignItems: 'center',
  },
  guestButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  courseCode: { fontSize: 9, fontWeight: '700', letterSpacing: 2, marginBottom: 4 },
  courseName: { fontSize: 15, fontWeight: '800' },
  activePill: {
    borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  activePillText: { fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  logoutBtn: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)',
    backgroundColor: 'rgba(239,68,68,0.06)',
    borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16, gap: 14,
  },
  logoutGlyph: {
    width: 34, height: 34, borderRadius: 2,
    backgroundColor: 'rgba(239,68,68,0.08)', borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.2)',
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  logoutGlyphText: { fontSize: 16, color: '#ef4444' },
  logoutLabel: { flex: 1, fontSize: 14, fontWeight: '700', color: '#ef4444', letterSpacing: 1 },
  logoutArrow: { fontSize: 22, color: '#ef4444', fontWeight: '300' },
  // ── Inline profile editor (no separate screen) ──
  profileEditor: { paddingHorizontal: 16, paddingBottom: 16, paddingTop: 4 },
  profileAvatarWrap: { alignSelf: 'center', marginBottom: 4 },
  profileAvatar: { width: 72, height: 72, borderRadius: 36 },
  profileAvatarFallback: {
    width: 72, height: 72, borderRadius: 36,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  profileAvatarFallbackText: { fontSize: 26, fontWeight: '800' },
  profileAvatarBadge: {
    position: 'absolute', bottom: 0, right: 0,
    width: 24, height: 24, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  profileAvatarBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  profileEditorHint: { textAlign: 'center', fontSize: 11, marginBottom: 14 },
  profileFieldLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.5, marginBottom: 6, marginTop: 10 },
  profileInput: {
    borderWidth: 1, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 11, fontSize: 14,
  },
  profileEditorActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  profileCancelBtn: {
    flex: 1, borderWidth: 1, borderRadius: 10,
    paddingVertical: 12, alignItems: 'center',
  },
  profileCancelText: { fontSize: 13, fontWeight: '700' },
  profileSaveBtn: { flex: 2, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  profileSaveBtnDisabled: { opacity: 0.5 },
  profileSaveText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});

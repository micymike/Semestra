import { useAuth } from '@/contexts/auth-context';
import { AdminService } from '@/lib/admin-service';
import { InviteCodeService } from '@/lib/invite-code-service';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useRef, useState } from 'react';
import { Dimensions, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Circle } from 'react-native-svg';
import AdminContact from '@/components/admin-contact';

const { width } = Dimensions.get('window');

// --- Icon Components ---

const StudentIcon = ({ color = '#0F766E' }: { color?: string }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Path
      d="M22 10v6M2 10l10-5 10 5-10 5z"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M6 12v5c3 3 9 3 12 0v-5"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const RepIcon = ({ color = '#4B5563' }: { color?: string }) => (
  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
    <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={1.5} />
    <Path
      d="M4 20c0-4 3.6-7 8-7s8 3 8 7"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
    />
    <Path
      d="M18 14l2 2 4-4"
      stroke={color}
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const CheckIcon = () => (
  <Svg width={8} height={8} viewBox="0 0 8 8" fill="none">
    <Path
      d="M1.5 4L3.5 6L6.5 2"
      stroke="#000"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

// --- Main Component ---

export default function RoleSelectionScreen() {
  const [selectedRole, setSelectedRole] = useState<'student' | 'class_rep'>('student');
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { user, refreshUser } = useAuth();

  // Class search (Nov 5): by course name / class code / rep name.
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ id: string; code: string; name: string; course_name: string; rep_name: string | null; member_count?: number }[]>([]);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef<any>(null);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const results = await InviteCodeService.searchClasses(q);
        setSearchResults(results);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 400);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [searchQuery]);

  const handleJoinResult = async (code: string, className: string) => {
    if (!user?.id) {
      Alert.alert('Error', 'Please sign in first');
      return;
    }
    setLoading(true);
    try {
      await InviteCodeService.joinWithCode(code.trim().toUpperCase(), user.id);
      Alert.alert('Success', `You have successfully joined ${className} as a student.`, [
        {
          text: 'Continue',
          onPress: async () => {
            await refreshUser();
            setTimeout(() => {
              router.replace('/(tabs)/unit-dashboard');
            }, 500);
          },
        },
      ]);
    } catch (error) {
      Alert.alert('Error', error instanceof Error ? error.message : 'Failed to join class. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinAsStudent = async () => {
    if (!inviteCode.trim()) {
      Alert.alert('Error', 'Please enter an invite code');
      return;
    }
    if (!user?.id) {
      Alert.alert('Error', 'Please sign in first');
      return;
    }

    setLoading(true);
    try {
      const processedCode = inviteCode.trim().toUpperCase();
      const classDetails = await InviteCodeService.getClassDetailsByInviteCode(processedCode);

      if (!classDetails) {
        throw new Error('Invalid code — ask your class rep for the current class code');
      }

      await InviteCodeService.joinWithCode(processedCode, user.id);

      const className = classDetails.classData?.name || classDetails.classData?.course_name || 'Class';

      Alert.alert(
        'Success',
        `You have successfully joined ${className} as a student.`,
        [
          {
            text: 'Continue',
            onPress: async () => {
              await refreshUser();
              setTimeout(() => {
                router.replace('/(tabs)/unit-dashboard');
              }, 500);
            },
          },
        ]
      );
    } catch (error) {
      console.error('Student join error:', error);
      Alert.alert('Error', error instanceof Error ? error.message : 'Failed to join class. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoinAsClassRep = async () => {
    if (!user?.id) {
      Alert.alert('Error', 'Please sign in first');
      return;
    }

    setLoading(true);
    try {
      const { error: roleError } = await supabase
        .from('users')
        .update({ role: 'class_rep' })
        .eq('id', user.id);

      if (roleError) throw roleError;

      Alert.alert(
        'Welcome, Class Rep!',
        'You can now create and manage your class space. Let\u2019s get your class set up.',
        [
          {
            text: 'Create my class',
            onPress: async () => {
              await refreshUser();
              setTimeout(() => {
                router.replace('/class-management/class-creation-screen');
              }, 500);
            },
          },
        ]
      );
    } catch (error) {
      console.error('Class rep registration error:', error);
      Alert.alert('Error', error instanceof Error ? error.message : 'Failed to register as class representative. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = () => {
    if (selectedRole === 'student') {
      handleJoinAsStudent();
    } else {
      handleJoinAsClassRep();
    }
  };

  const isStudent = selectedRole === 'student';
  const canSubmit = (!isStudent || inviteCode.trim().length > 0) && !loading;

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={styles.gradient}>
        <KeyboardAvoidingView
          behavior="padding"
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
          style={styles.keyboardAvoid}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >

            {/* Header */}
            <View style={styles.header}>
              <TouchableOpacity style={styles.backBtn} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/unit-dashboard'); }} hitSlop={12}>
                <Text style={styles.backBtnText}>‹</Text>
              </TouchableOpacity>
              <Text style={styles.eyebrow}>SEMESTRA</Text>
              <Text style={styles.title}>Class access</Text>
              <Text style={styles.subtitle}>Use this path only if your account is tied to a class or you manage one</Text>
            </View>

            {/* Role Selection */}
            <View style={styles.roleList}>

              {/* Student Card */}
              <TouchableOpacity
                style={[styles.roleCard, isStudent && styles.roleCardSelected]}
                onPress={() => setSelectedRole('student')}
                activeOpacity={0.8}
              >
                <View style={[styles.roleIconWrap, isStudent && styles.roleIconWrapSelected]}>
                  <StudentIcon color={isStudent ? '#14B8A6' : '#6b7280'} />
                </View>
                <View style={styles.roleText}>
                  <Text style={[styles.roleTitle, isStudent && styles.roleTitleSelected]}>
                    Student
                  </Text>
                  <Text style={[styles.roleDesc, isStudent && styles.roleDescSelected]}>
                    Access materials, assignments, and study tools
                  </Text>
                </View>
                <View style={[styles.radioOuter, isStudent && styles.radioOuterSelected]}>
                  {isStudent && (
                    <View style={styles.radioInner}>
                      <CheckIcon />
                    </View>
                  )}
                </View>
              </TouchableOpacity>

              {/* Class Rep Card */}
              <TouchableOpacity
                style={[styles.roleCard, !isStudent && styles.roleCardSelected]}
                onPress={() => setSelectedRole('class_rep')}
                activeOpacity={0.8}
              >
                <View style={[styles.roleIconWrap, !isStudent && styles.roleIconWrapSelected]}>
                  <RepIcon color={!isStudent ? '#14B8A6' : '#6b7280'} />
                </View>
                <View style={styles.roleText}>
                  <Text style={[styles.roleTitle, !isStudent && styles.roleTitleSelected]}>
                    Class representative
                  </Text>
                  <Text style={[styles.roleDesc, !isStudent && styles.roleDescSelected]}>
                    Manage class spaces, post announcements, and support students
                  </Text>
                </View>
                <View style={[styles.radioOuter, !isStudent && styles.radioOuterSelected]}>
                  {!isStudent && (
                    <View style={styles.radioInner}>
                      <CheckIcon />
                    </View>
                  )}
                </View>
              </TouchableOpacity>

            </View>

            {/* Invite Code Input — only for students */}
            {isStudent && (
            <View style={styles.inputSection}>
              <Text style={styles.inputLabel}>CLASS CODE</Text>
              <TextInput
                style={styles.input}
                value={inviteCode}
                onChangeText={setInviteCode}
                placeholder="e.g. 2024SE11"
                placeholderTextColor="#4B5563"
                autoCapitalize="characters"
                autoFocus
              />
              <Text style={styles.inputHint}>
                Enter the class code provided by your class representative.
              </Text>

              {/* Class search — course name / class code / rep name */}
              <View style={{ marginTop: 18 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: '#E5E7EB' }} />
                  <Text style={{ fontSize: 10, color: '#4B5563', letterSpacing: 1.5, fontWeight: '600' }}>OR SEARCH YOUR CLASS</Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: '#E5E7EB' }} />
                </View>
                <TextInput
                  style={[styles.input, { fontSize: 15, letterSpacing: 0, textAlign: 'left', fontFamily: undefined }]}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search course, code, or rep name…"
                  placeholderTextColor="#4B5563"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Text style={[styles.inputHint, { marginTop: 6 }]}>
                  e.g. Data Science, 2024SE11, or rep name.
                </Text>
                {searching && (
                  <Text style={{ fontSize: 12, color: '#0F766E', marginTop: 10, textAlign: 'center' }}>Searching…</Text>
                )}
                {!searching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                  <Text style={{ fontSize: 12, color: '#4B5563', marginTop: 10, textAlign: 'center' }}>
                    No classes found. Check spelling or ask your rep for the code.
                  </Text>
                )}
                {searchResults.map((c) => (
                  <View
                    key={c.id}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, padding: 12, marginTop: 8 }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: '#11181C' }} numberOfLines={1}>{c.name || c.course_name}</Text>
                      <Text style={{ fontSize: 11, color: '#4B5563', marginTop: 2 }} numberOfLines={1}>
                        {c.code}{c.course_name ? ` • ${c.course_name}` : ''}{c.rep_name ? ` • ${c.rep_name}` : ''}{c.member_count !== undefined ? ` • ${c.member_count} members` : ''}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={{ backgroundColor: '#14B8A6', borderRadius: 8, paddingVertical: 9, paddingHorizontal: 14 }}
                      onPress={() => handleJoinResult(c.code, c.name || c.course_name || 'Class')}
                      disabled={loading}
                      activeOpacity={0.85}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Join</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            </View>
            )}

            {/* Class Rep info — no code needed */}
            {!isStudent && (
              <View style={styles.inputSection}>
                <View style={{ backgroundColor: 'rgba(20,184,166,0.06)', borderWidth: 1, borderColor: '#99F6E4', borderRadius: 10, padding: 14, gap: 6 }}>
                  <Text style={{ color: '#0F766E', fontSize: 13, fontWeight: '600' }}>
                    No invite code needed
                  </Text>
                  <Text style={{ color: '#4B5563', fontSize: 12, lineHeight: 17 }}>
                    You can register as a class representative and create your class space right away. We trust you \u2014 just make sure you\u2019re actually a class rep for your course.
                  </Text>
                </View>
              </View>
            )}

            {/* Submit Button */}
            <TouchableOpacity
              style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
              onPress={handleSubmit}
              disabled={!canSubmit}
              activeOpacity={0.85}
            >
              <Text style={[styles.submitText, !canSubmit && styles.submitTextDisabled]}>
                {loading
                  ? 'Joining...'
                  : isStudent
                    ? 'Join as student'
                    : 'Join as class representative'}
              </Text>
            </TouchableOpacity>

            {/* Instructions */}
            <View style={styles.instructions}>
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerLabel}>HOW IT WORKS</Text>
                <View style={styles.dividerLine} />
              </View>

              <View style={styles.stepList}>
                <View style={styles.step}>
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepNum}>1</Text>
                  </View>
                  <Text style={styles.stepText}>
                    {isStudent
                      ? 'Get the class code from your class representative'
                      : 'Pick your course and set up your class space \u2014 no code needed'}
                  </Text>
                </View>
                <View style={styles.step}>
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepNum}>2</Text>
                  </View>
                  <Text style={styles.stepText}>
                    {isStudent
                      ? 'Enter the code above and tap join'
                      : 'Share the generated class code with your classmates so they can join'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Admin Contact for users who need help */}
            <AdminContact 
              message={`${isStudent 
                ? "Need help getting started? Don't have a code?" 
                : "Want class rep access or need help with class management?"} Get help from the administrator.`}
              customMessage={`Hi Semestra Admin, I need help with Semestra. I want to join as a ${isStudent ? 'student' : 'class representative'} and I’m not blocked by a class rep. My email is ${user?.email || 'N/A'}. Can you please assist me?`}
            />

          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  gradient: {
    flex: 1,
  },
  keyboardAvoid: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 48,
    paddingBottom: 56,
    gap: 28,
  },

  // Header
  header: {
    gap: 6,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  backBtnText: { fontSize: 24, color: '#0F766E', fontWeight: '300', marginTop: -4 },
  eyebrow: {
    fontSize: 11,
    color: '#0F766E',
    letterSpacing: 3,
    fontWeight: '600',
    marginBottom: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '500',
    color: '#11181C',
    lineHeight: 32,
  },
  subtitle: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },

  // Role Cards
  roleList: {
    gap: 10,
  },
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    padding: 16,
  },
  roleCardSelected: {
    borderColor: '#14B8A6',
    backgroundColor: 'rgba(16, 185, 129, 0.05)',
  },
  roleIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleIconWrapSelected: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: '#99F6E4',
  },
  roleText: {
    flex: 1,
    gap: 3,
  },
  roleTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: '#4B5563',
  },
  roleTitleSelected: {
    color: '#11181C',
  },
  roleDesc: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 16,
  },
  roleDescSelected: {
    color: '#4B5563',
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  radioOuterSelected: {
    borderColor: '#14B8A6',
    backgroundColor: '#14B8A6',
  },
  radioInner: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Input
  inputSection: {
    gap: 8,
  },
  inputLabel: {
    fontSize: 11,
    color: '#0F766E',
    letterSpacing: 2,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    fontSize: 20,
    color: '#11181C',
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    letterSpacing: 6,
    textAlign: 'center',
  },
  inputHint: {
    fontSize: 12,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 16,
  },

  // Submit Button
  submitBtn: {
    backgroundColor: '#14B8A6',
    borderRadius: 8,
    paddingVertical: 15,
    alignItems: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.35,
  },
  submitText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  submitTextDisabled: {
    color: '#11181C',
  },

  // Instructions
  instructions: {
    gap: 16,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#FFFFFF',
  },
  dividerLabel: {
    fontSize: 10,
    color: '#4B5563',
    letterSpacing: 1.5,
    fontWeight: '600',
  },
  stepList: {
    gap: 12,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  stepNum: {
    fontSize: 11,
    color: '#0F766E',
    fontWeight: '600',
  },
  stepText: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 20,
    flex: 1,
  },
  // WhatsApp Button
  whatsappButton: {
    backgroundColor: '#25D366',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#128C7E',
  },
  whatsappButtonText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#11181C',
  },
});

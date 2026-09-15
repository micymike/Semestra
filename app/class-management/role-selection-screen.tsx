import { useAuth } from '@/contexts/auth-context';
import { AdminService } from '@/lib/admin-service';
import { InviteCodeService } from '@/lib/invite-code-service';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Dimensions, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path, Circle } from 'react-native-svg';
import AdminContact from '@/components/admin-contact';

const { width } = Dimensions.get('window');

// --- Icon Components ---

const StudentIcon = ({ color = '#10b981' }: { color?: string }) => (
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

const RepIcon = ({ color = '#6b7280' }: { color?: string }) => (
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
        throw new Error('Invalid or expired student invite code');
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
    if (!inviteCode.trim()) {
      Alert.alert('Error', 'Please enter a class representative invite code');
      return;
    }
    if (!user?.id) {
      Alert.alert('Error', 'Please sign in first');
      return;
    }

    setLoading(true);
    try {
      const processedCode = inviteCode.trim().toUpperCase();
      console.log('[RoleSelection] Processing class rep code:', processedCode);
      
      const result = await AdminService.joinWithCode(processedCode);
      
      console.log('[RoleSelection] AdminService result:', result);

      if (!result.success) {
        console.log('[RoleSelection] AdminService failed - throwing error:', result.error);
        throw new Error(result.error || 'Failed to redeem class rep invite code');
      }

      Alert.alert(
        'Success',
        result.message || 'You are now a Class Representative.',
        [
          {
            text: 'Continue',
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
      console.error('Class rep join error:', error);
      Alert.alert('Error', error instanceof Error ? error.message : 'Failed to redeem invite code. Please try again.');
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
  const canSubmit = inviteCode.trim().length > 0 && !loading;

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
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
              <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} hitSlop={12}>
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
                  <StudentIcon color={isStudent ? '#10b981' : '#6b7280'} />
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
                  <RepIcon color={!isStudent ? '#10b981' : '#6b7280'} />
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

            {/* Invite Code Input */}
            <View style={styles.inputSection}>
              <Text style={styles.inputLabel}>INVITE CODE</Text>
              <TextInput
                style={styles.input}
                value={inviteCode}
                onChangeText={setInviteCode}
                placeholder={isStudent ? 'e.g. 2024SE11' : 'e.g. A3X7K9'}
                placeholderTextColor="#3a3a3a"
                autoCapitalize="characters"
                autoFocus
              />
              <Text style={styles.inputHint}>
                {isStudent
                  ? 'Enter a class code if your class uses one.'
                  : 'Contact your administrator only if you need class rep access'}
              </Text>
              {!isStudent && (
                <TouchableOpacity 
                  style={styles.whatsappButton}
                  onPress={() => {
                    const message = encodeURIComponent(`Hi Semestra Admin, I need a class representative invite code. My email is ${user?.email || 'N/A'}. Can you please provide me with a code?`);
                    const whatsappUrl = `https://wa.me/254703222614?text=${message}`;
                    Linking.openURL(whatsappUrl).catch(err => 
                      console.error('Failed to open WhatsApp:', err)
                    );
                  }}
                >
                  <Text style={styles.whatsappButtonText}>📱 Request Code via WhatsApp</Text>
                </TouchableOpacity>
              )}
            </View>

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
                      ? 'Use a student code if your class provides one, otherwise continue and explore'
                      : 'Class rep access is optional and only needed for managing class spaces'}
                  </Text>
                </View>
                <View style={styles.step}>
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepNum}>2</Text>
                  </View>
                  <Text style={styles.stepText}>
                    Enter your code in the field above and tap join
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
    backgroundColor: '#000000',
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
    borderColor: 'rgba(16,185,129,0.2)',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  backBtnText: { fontSize: 24, color: '#10b981', fontWeight: '300', marginTop: -4 },
  eyebrow: {
    fontSize: 11,
    color: '#10b981',
    letterSpacing: 3,
    fontWeight: '600',
    marginBottom: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '500',
    color: '#ffffff',
    lineHeight: 32,
  },
  subtitle: {
    fontSize: 13,
    color: '#6b7280',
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
    borderColor: '#2a2a2a',
    borderRadius: 10,
    padding: 16,
  },
  roleCardSelected: {
    borderColor: '#10b981',
    backgroundColor: 'rgba(16, 185, 129, 0.05)',
  },
  roleIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleIconWrapSelected: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: 'rgba(16, 185, 129, 0.2)',
  },
  roleText: {
    flex: 1,
    gap: 3,
  },
  roleTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: '#9ca3af',
  },
  roleTitleSelected: {
    color: '#ffffff',
  },
  roleDesc: {
    fontSize: 12,
    color: '#4b5563',
    lineHeight: 16,
  },
  roleDescSelected: {
    color: '#6b7280',
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#374151',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  radioOuterSelected: {
    borderColor: '#10b981',
    backgroundColor: '#10b981',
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
    color: '#10b981',
    letterSpacing: 2,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#0d0d0d',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    borderRadius: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    fontSize: 20,
    color: '#ffffff',
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    letterSpacing: 6,
    textAlign: 'center',
  },
  inputHint: {
    fontSize: 12,
    color: '#4b5563',
    textAlign: 'center',
    lineHeight: 16,
  },

  // Submit Button
  submitBtn: {
    backgroundColor: '#10b981',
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
    color: '#000000',
    letterSpacing: 0.3,
  },
  submitTextDisabled: {
    color: '#000000',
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
    backgroundColor: '#1f1f1f',
  },
  dividerLabel: {
    fontSize: 10,
    color: '#374151',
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
    borderColor: 'rgba(16, 185, 129, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    flexShrink: 0,
  },
  stepNum: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
  },
  stepText: {
    fontSize: 13,
    color: '#6b7280',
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
    color: '#ffffff',
  },
});

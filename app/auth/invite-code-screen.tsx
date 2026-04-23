import { useAuth } from '@/contexts/auth-context';
import { InviteCodeService } from '@/lib/invite-code-service';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AdminContact from '@/components/admin-contact';

const { width } = Dimensions.get('window');

export default function InviteCodeScreen() {
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { user, refreshUser } = useAuth();

  const handleJoinUnit = async () => {
    console.log('[InviteCodeScreen] Starting join process...');
    console.log('[InviteCodeScreen] Invite code entered:', inviteCode);
    console.log('[InviteCodeScreen] User:', user?.email, user?.id);
    
    if (!inviteCode.trim()) {
      console.log('[InviteCodeScreen] Error: No invite code provided');
      Alert.alert('Error', 'Please enter an invite code');
      return;
    }

    if (!user?.id) {
      console.log('[InviteCodeScreen] Error: No user found');
      Alert.alert('Error', 'Please sign in first');
      return;
    }

    setLoading(true);
    try {
      const processedCode = inviteCode.trim().toUpperCase();
      console.log('[InviteCodeScreen] Processing code:', processedCode);
      
      // Get class details from invite code (same as StudentJoinModal)
      console.log('[InviteCodeScreen] Looking up invite code in classes table...');
      const classDetails = await InviteCodeService.getClassDetailsByInviteCode(processedCode);
      
      console.log('[InviteCodeScreen] Class details result:', JSON.stringify(classDetails, null, 2));
      
      if (!classDetails) {
        console.log('[InviteCodeScreen] Error: No class found for code:', processedCode);
        throw new Error('Invalid or expired invite code');
      }

      console.log('[InviteCodeScreen] Class found:', classDetails.classData);
      console.log('[InviteCodeScreen] Joining class with user ID:', user.id);

      // Join class directly (same as StudentJoinModal)
      console.log('[InviteCodeScreen] Calling joinWithCode...');
      await InviteCodeService.joinWithCode(processedCode, user.id);
      
      console.log('[InviteCodeScreen] Successfully joined class!');
      
      const className = classDetails.classData?.name || classDetails.classData?.course_name || 'Class';
      console.log('[InviteCodeScreen] Class name for success message:', className);
      
      Alert.alert(
        'Success! 🎉',
        `You have successfully joined ${className}!`,
        [
          {
            text: 'OK',
            onPress: async () => {
              console.log('[InviteCodeScreen] User clicked OK, navigating to unit dashboard...');
              // Refresh user data to update enrollment status
              await refreshUser();
              // Add small delay to ensure state updates
              setTimeout(() => {
                // Navigate to unit dashboard
                router.replace('/(tabs)/unit-dashboard');
              }, 500);
            },
          },
        ]
      );
    } catch (error) {
      console.error('[InviteCodeScreen] Join error:', error);
      console.error('[InviteCodeScreen] Error stack:', error instanceof Error ? error.stack : 'No stack available');
      Alert.alert('Error', error instanceof Error ? error.message : 'Failed to join class. Please try again.');
    } finally {
      console.log('[InviteCodeScreen] Join process completed');
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboardAvoid}>
          <View style={styles.content}>
            {/* Header */}
            <View style={styles.header}>
              <Text style={styles.title}>Join Your Unit</Text>
              <Text style={styles.subtitle}>Enter the invite code from your Class Representative</Text>
            </View>

            {/* Invite Code Input */}
            <View style={styles.inputContainer}>
              <Text style={styles.inputLabel}>INVITE CODE</Text>
              <TextInput
                style={styles.input}
                value={inviteCode}
                onChangeText={setInviteCode}
                placeholder="Enter class code (e.g., 2024SE11)"
                placeholderTextColor="#6b7280"
                autoCapitalize="characters"
                autoFocus
              />
            </View>

            {/* Action Buttons */}
            <View style={styles.buttonContainer}>
              <TouchableOpacity
                style={[styles.button, styles.joinButton, loading && styles.buttonDisabled]}
                onPress={handleJoinUnit}
                disabled={loading}
              >
                <Text style={styles.buttonText}>
                  {loading ? 'JOINING...' : 'JOIN UNIT →'}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Instructions */}
            <View style={styles.instructions}>
              <Text style={styles.instructionTitle}>How to get an invite code:</Text>
              <Text style={styles.instructionText}>
                1. Ask your Class Representative for the invite code
              </Text>
              <Text style={styles.instructionText}>
                2. Enter the 4-character code above
              </Text>
              <Text style={styles.instructionText}>
                3. Tap "Join Unit" to access your class materials
              </Text>
            </View>

            {/* Admin Contact for users who need help */}
            <AdminContact 
              message="Don't have a class rep contact? Can't find your invite code? Get help from the administrator."
              customMessage={`Hi Semestra Admin, I need help getting my class invite code. I've downloaded the Semestra app but don't have access to my class code yet. My email is ${user?.email || 'N/A'}. Can you please assist me?`}
            />
          </View>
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
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 60,
    paddingBottom: 40,
  },
  header: {
    alignItems: 'center',
    marginBottom: 40,
  },
  title: {
    fontSize: 32,
    fontWeight: '900',
    color: '#ffffff',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#10b981',
    textAlign: 'center',
    lineHeight: 22,
  },
  inputContainer: {
    marginBottom: 32,
  },
  inputLabel: {
    fontSize: 12,
    color: '#10b981',
    fontWeight: '600',
    marginBottom: 8,
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  input: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    borderRadius: 8,
    padding: 16,
    fontSize: 20,
    color: '#ffffff',
    fontFamily: 'monospace',
    letterSpacing: 4,
    textAlign: 'center',
    marginBottom: 24,
  },
  buttonContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 32,
  },
  button: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  joinButton: {
    backgroundColor: '#10b981',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000000',
  },
    instructions: {
    backgroundColor: '#0a0a0a',
    borderRadius: 8,
    padding: 20,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  instructionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#10b981',
    marginBottom: 12,
  },
  instructionText: {
    fontSize: 14,
    color: '#d1d5db',
    lineHeight: 20,
    marginBottom: 4,
  },
});

import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { AdminService } from '@/lib/admin-service';

const { width } = Dimensions.get('window');

export default function InviteCodeScreen() {
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleJoinUnit = async () => {
    if (!inviteCode.trim()) {
      Alert.alert('Error', 'Please enter an invite code');
      return;
    }

    setLoading(true);
    try {
      const result = await AdminService.joinUnitWithCode(inviteCode.trim());
      
      if (result.success) {
        Alert.alert(
          'Success! 🎉',
          `You have successfully joined "${result.unitName}". The app will refresh to show your new unit.`,
          [
            {
              text: 'OK',
              onPress: () => {
                // Navigate to main app
                router.replace('/(tabs)/unit-dashboard');
              },
            },
          ]
        );
      } else {
        Alert.alert('Join Failed', result.error || 'Invalid or expired invite code');
      }
    } catch (error: any) {
      console.error('Join unit error:', error);
      Alert.alert('Error', 'Failed to join unit. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSkip = () => {
    // Navigate to main app without joining a unit
    router.replace('/(tabs)/unit-dashboard');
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
                placeholder="Enter 4-character code"
                placeholderTextColor="#6b7280"
                autoCapitalize="characters"
                maxLength={4}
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
                <Text style={styles.joinButtonText}>
                  {loading ? 'Joining...' : 'Join Unit'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.button, styles.skipButton]}
                onPress={handleSkip}
                disabled={loading}
              >
                <Text style={styles.skipButtonText}>Skip for Now</Text>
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
  joinButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000000',
  },
  skipButton: {
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  skipButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#6b7280',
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

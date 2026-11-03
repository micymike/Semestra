import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { InviteCodeService } from '@/lib/invite-code-service';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';

interface StudentJoinModalProps {
  visible: boolean;
  onClose: () => void;
  onRefresh?: () => void;
}

export function StudentJoinModal({ visible, onClose, onRefresh }: StudentJoinModalProps) {
  const { user, refreshUser } = useAuth();
  const { palette, isDark } = useTheme();
  const [inviteCode, setInviteCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [joinedCourse, setJoinedCourse] = useState<string | null>(null);

  const handleJoinCourse = async () => {
    if (!inviteCode.trim()) {
      Alert.alert('Error', 'Please enter an invite code');
      return;
    }

    if (!user?.id) {
      Alert.alert('Error', 'You must be logged in to join a course');
      return;
    }

    setLoading(true);
    try {
      // Single-code rule: the join key is ALWAYS the permanent class code.
      // Class codes never expire — a failure means the code is wrong, not old.
      console.log('Looking up class code:', inviteCode.trim().toUpperCase());
      const classDetails = await InviteCodeService.getClassDetailsByInviteCode(inviteCode.trim().toUpperCase());
      
      console.log('Class details result:', classDetails);
      
      if (!classDetails) {
        throw new Error('Invalid code — ask your class rep for the current class code');
      }

      // Join the class directly
      await InviteCodeService.joinWithCode(inviteCode.trim().toUpperCase(), user.id);
      
      setJoinedCourse(classDetails.classData?.name || classDetails.classData?.course_name || 'Class');
      
      // Refresh user enrollment status
      await refreshUser();
      
      Alert.alert(
        'Success! \ud83c\udf89',
        `You have successfully joined ${classDetails.classData?.name || classDetails.classData?.course_name || 'Class'}!`
      );
      
      // Auto-close after success
      setTimeout(() => {
        onClose();
        setInviteCode('');
        setJoinedCourse(null);
        // Refresh parent component to show updated class info
        onRefresh?.();
      }, 2000);
    } catch (error: any) {
      console.error('Error joining course:', error);
      Alert.alert('Join Failed', error.message || 'Invalid code — ask your class rep for the current class code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={[styles.container, { backgroundColor: palette.bg }]}>
        <LinearGradient colors={isDark ? ['#060D0C', '#0B1A17', '#060D0C'] : ['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={styles.gradient}>
          <View style={[styles.header, { borderBottomColor: palette.border }]}>
            <Text style={[styles.title, { color: palette.text }]}>Join Course</Text>
            <Text style={[styles.subtitle, { color: palette.primary }]}>Enter the class code from your Class Rep</Text>
            <TouchableOpacity style={styles.closeButton} onPress={onClose}>
              <Text style={[styles.closeText, { color: palette.muted }]}>×</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.content}>
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: palette.primary }]}>◈ ENTER CLASS CODE</Text>
              
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: palette.primary }]}>Class Code — permanent, never expires</Text>
                <TextInput
                  style={[styles.input, { backgroundColor: palette.card, borderColor: palette.border, color: palette.text }]}
                  value={inviteCode}
                  onChangeText={setInviteCode}
                  placeholder="Enter class code (e.g., 2024SE11)"
                  placeholderTextColor={palette.muted}
                  autoCapitalize="characters"
                  autoFocus
                />
              </View>
              
              <TouchableOpacity
                style={[styles.joinButton, loading && styles.joinButtonDisabled]}
                onPress={handleJoinCourse}
                disabled={loading}
              >
                <Text style={styles.joinButtonText}>
                  {loading ? 'Joining...' : 'Join Course'}
                </Text>
              </TouchableOpacity>
            </View>

            {joinedCourse && (
              <View style={[styles.successSection, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
                <Text style={[styles.successText, { color: palette.primary }]}>
                  Successfully joined course!
                </Text>
                <Text style={[styles.successSubtext, { color: palette.muted }]}>
                  App will refresh to show your new units
                </Text>
              </View>
            )}
          </ScrollView>
        </LinearGradient>
      </View>
    </Modal>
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
  header: {
    padding: 20,
    paddingTop: 60,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    color: '#11181C',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: '#0F766E',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  closeButton: {
    position: 'absolute',
    top: 60,
    right: 20,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 18,
    color: '#4B5563',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '600',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 6,
    padding: 16,
    color: '#11181C',
    fontSize: 18,
    fontFamily: 'monospace',
    letterSpacing: 2,
  },
  joinButton: {
    backgroundColor: '#14B8A6',
    borderRadius: 6,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  joinButtonDisabled: {
    opacity: 0.5,
  },
  joinButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  successSection: {
    backgroundColor: '#F0FDFA',
    borderRadius: 8,
    padding: 20,
    borderWidth: 1,
    borderColor: '#14B8A6',
    marginBottom: 20,
  },
  successText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F766E',
    marginBottom: 4,
  textAlign: 'center',
  },
  successSubtext: {
    fontSize: 12,
    color: '#4B5563',
    textAlign: 'center',
  },
});

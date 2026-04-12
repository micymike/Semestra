import { useAuth } from '@/contexts/auth-context';
import { InviteCodeService } from '@/lib/invite-code-service';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

interface StudentJoinModalProps {
  visible: boolean;
  onClose: () => void;
}

export function StudentJoinModal({ visible, onClose }: StudentJoinModalProps) {
  const { user } = useAuth();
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
      // Get complete course details from invite code
      const courseDetails = await InviteCodeService.getCourseDetailsByInviteCode(inviteCode.trim().toUpperCase());
      
      // Use the invite code
      await InviteCodeService.useInviteCode(inviteCode.trim().toUpperCase(), user.id);
      
      // Create student academic info record
      const { error: academicError } = await supabase
        .from('student_academic_info')
        .upsert({
          user_id: user.id,
          course_id: courseDetails.course.id,
          course_code: courseDetails.course.code,
          course_name: courseDetails.course.name,
          joining_year: new Date().getFullYear(),
          current_year: 1,
          current_period: 'First Semester',
          group_name: 'General Class'
        })
        .select()
        .single();

      if (academicError) throw academicError;

      // Enroll user in all course units
      for (const unit of courseDetails.units) {
        await supabase
          .from('enrollments')
          .upsert({
            user_id: user.id,
            course_id: courseDetails.course.id,
            unit_id: unit.id,
            role: 'student'
          });
      }

            
      setJoinedCourse(courseDetails.course.name);
      Alert.alert(
        'Success! \ud83c\udf89',
        `You have successfully joined ${courseDetails.course.name}. The app will refresh to show your new units.`
      );
      
      // Auto-close after success
      setTimeout(() => {
        onClose();
        setInviteCode('');
        setJoinedCourse(null);
      }, 2000);
    } catch (error: any) {
      console.error('Error joining course:', error);
      Alert.alert('Join Failed', error.message || 'Invalid or expired invite code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={styles.container}>
        <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
          <View style={styles.header}>
            <Text style={styles.title}>Join Course</Text>
            <Text style={styles.subtitle}>Enter invite code from your Class Rep</Text>
            <TouchableOpacity style={styles.closeButton} onPress={onClose}>
              <Text style={styles.closeText}>×</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.content}>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>◈ ENTER INVITE CODE</Text>
              
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Invite Code</Text>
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
              <View style={styles.successSection}>
                <Text style={styles.successText}>
                  Successfully joined course!
                </Text>
                <Text style={styles.successSubtext}>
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
    backgroundColor: '#000000',
  },
  gradient: {
    flex: 1,
  },
  header: {
    padding: 20,
    paddingTop: 60,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    color: '#ffffff',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: '#10b981',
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
    color: '#6b7280',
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
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 16,
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 12,
    color: '#10b981',
    fontWeight: '600',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  input: {
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: '#2a2a2a',
    borderRadius: 6,
    padding: 16,
    color: '#ffffff',
    fontSize: 18,
    fontFamily: 'monospace',
    letterSpacing: 2,
  },
  joinButton: {
    backgroundColor: '#10b981',
    borderRadius: 6,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  joinButtonDisabled: {
    opacity: 0.5,
  },
  joinButtonText: {
    color: '#000000',
    fontSize: 16,
    fontWeight: '700',
  },
  successSection: {
    backgroundColor: '#0a4f0a',
    borderRadius: 8,
    padding: 20,
    borderWidth: 1,
    borderColor: '#10b981',
    marginBottom: 20,
  },
  successText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#10b981',
    marginBottom: 4,
  textAlign: 'center',
  },
  successSubtext: {
    fontSize: 12,
    color: '#6b7280',
    textAlign: 'center',
  },
});

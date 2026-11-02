import { supabase } from '@/lib/supabase-client';
import { Fragment, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';

interface ClassRepManagementProps {
  visible: boolean;
  onClose: () => void;
  onOpenInviteModal?: () => void;
}

interface UnitInfo {
  id: string;
  code: string;
  name: string;
  course_id: string;
  created_at: string;
}

interface UserInfo {
  id: string;
  email: string;
  full_name: string;
  class_id?: string;
  role?: string;
}

export function ClassRepManagement({ visible, onClose, onOpenInviteModal }: ClassRepManagementProps) {
  const [loading, setLoading] = useState(false);
  const [newClassRepEmail, setNewClassRepEmail] = useState('');
  const [currentClassReps, setCurrentClassReps] = useState<UserInfo[]>([]);
  const [activeTab, setActiveTab] = useState<'add' | 'remove'>('add');

  useEffect(() => {
    if (visible) {
      loadAllClassReps();
    }
  }, [visible]);

  const loadAllClassReps = async () => {
    setLoading(true);
    try {
      // Get class enrollments and join with users table manually
      const { data: enrollments, error: enrollmentError } = await supabase
        .from('class_enrollments')
        .select(`
          user_id,
          class_id,
          role,
          is_active,
          joined_at
        `)
        .eq('role', 'class_rep')
        .eq('is_active', true)
        .order('joined_at', { ascending: false });

      if (enrollmentError) throw enrollmentError;
      
      // Get user details for each class rep from the users table
      const reps = await Promise.all(
        (enrollments || []).map(async (enrollment: any) => {
          const { data: userData, error: userError } = await supabase
            .from('users')
            .select('id, email, full_name')
            .eq('id', enrollment.user_id)
            .single();
          
          if (userError) {
            console.warn('Failed to get user data:', userError);
            return null;
          }
          
          return {
            id: userData.id,
            email: userData.email,
            full_name: userData.full_name,
            class_id: enrollment.class_id,
            role: enrollment.role,
            joined_at: enrollment.joined_at
          };
        })
      );
      
      setCurrentClassReps(reps.filter(Boolean));
    } catch (error) {
      console.error('Error loading all class reps:', error);
      Alert.alert('Error', 'Failed to load class representatives');
    } finally {
      setLoading(false);
    }
  };

  
  const handleAddClassRep = async () => {
    if (!newClassRepEmail.trim()) {
      Alert.alert('Error', 'Please enter an email address');
      return;
    }

    setLoading(true);
    try {
      console.log('[ClassRepManagement] Attempting to add class rep:', { email: newClassRepEmail });
      
      // Get the user by email from the users table
      const { data: targetUser, error: userError } = await supabase
        .from('users')
        .select('id, email, full_name')
        .eq('email', newClassRepEmail.toLowerCase())
        .maybeSingle();
      
      console.log('[ClassRepManagement] Found user:', { targetUser, userError });

      if (userError) throw userError;

      if (!targetUser) {
        Alert.alert('Error', 'User with this email not found');
        setLoading(false);
        return;
      }

      // Get current user's enrolled classes to determine where to assign class rep role
      const { data: currentUserClasses, error: classError } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', targetUser.id)
        .eq('is_active', true);

      if (classError) throw classError;

      if (!currentUserClasses || currentUserClasses.length === 0) {
        Alert.alert('Error', 'User must be enrolled in at least one class to become a class representative');
        setLoading(false);
        return;
      }

      // Check if user is already a class rep in any class
      const { data: existingRep, error: repCheckError } = await supabase
        .from('class_enrollments')
        .select('*')
        .eq('user_id', targetUser.id)
        .eq('role', 'class_rep')
        .eq('is_active', true)
        .maybeSingle();

      if (repCheckError) throw repCheckError;

      if (existingRep) {
        Alert.alert('Error', 'User is already a class representative in another class');
        setLoading(false);
        return;
      }

      // Assign class rep role in their first enrolled class
      const { data, error: updateError } = await supabase
        .from('class_enrollments')
        .update({ role: 'class_rep' })
        .eq('user_id', targetUser.id)
        .eq('class_id', currentUserClasses[0].class_id)
        .select();

      console.log('[ClassRepManagement] Update result:', { data, error: updateError });

      if (updateError) throw updateError;

      Alert.alert('Success', `${newClassRepEmail} is now a class representative`);
      setNewClassRepEmail('');
      loadAllClassReps();
      setLoading(false);
    } catch (error) {
      console.error('[ClassRepManagement] Error adding class rep:', error);
      Alert.alert('Error', 'Failed to add class representative');
      setLoading(false);
    }
  };

  const handleRemoveClassRep = async (user: UserInfo) => {
    Alert.alert(
      'Remove Class Representative',
      `Are you sure you want to remove ${user.email} as a class representative?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              // First, get the user's class enrollment with class_rep role
              const { data: currentEnrollment, error: fetchError } = await supabase
                .from('class_enrollments')
                .select('class_id, role')
                .eq('user_id', user.id)
                .eq('role', 'class_rep')
                .eq('is_active', true)
                .single();

              if (fetchError) {
                console.error('[ClassRepManagement] Error fetching current enrollment:', fetchError);
                throw fetchError;
              }

              console.log('[ClassRepManagement] Current enrollment:', currentEnrollment);
              
              // Only update if they're actually a class_rep
              if (!currentEnrollment) {
                Alert.alert('Info', 'This user is not currently a class representative');
                setLoading(false);
                return;
              }

              console.log('[ClassRepManagement] Attempting to remove class rep:', { userId: user.id, email: user.email, classId: currentEnrollment.class_id });
              
              // Update role back to student in class_enrollments
              const { data, error } = await supabase
                .from('class_enrollments')
                .update({ role: 'student' })
                .eq('user_id', user.id)
                .eq('class_id', currentEnrollment.class_id)
                .eq('role', 'class_rep') // Only update if current role is class_rep
                .select();

              console.log('[ClassRepManagement] Update result:', { data, error });

              if (error) {
                console.error('[ClassRepManagement] Supabase error:', error);
                throw error;
              }

              if (data && data.length === 0) {
                Alert.alert('Info', 'No changes made - user may already be a student');
              } else {
                Alert.alert('Success', 'Class representative removed successfully');
              }
              
              loadAllClassReps();
            } catch (error: any) {
              console.error('[ClassRepManagement] Error removing class rep:', error);
              Alert.alert('Error', error.message || 'Failed to remove class representative');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  return (
    <Fragment>
      <Modal
        visible={visible}
        animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Manage Class Representatives</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeButtonText}>×</Text>
            </TouchableOpacity>
          </View>

          {/* Tab Selection */}
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tab, activeTab === 'add' && styles.tabActive]}
              onPress={() => setActiveTab('add')}
            >
              <Text style={[styles.tabText, activeTab === 'add' && styles.tabTextActive]}>
                Add Class Rep
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tab, activeTab === 'remove' && styles.tabActive]}
              onPress={() => setActiveTab('remove')}
            >
              <Text style={[styles.tabText, activeTab === 'remove' && styles.tabTextActive]}>
                Current Class Reps
              </Text>
            </TouchableOpacity>
          </View>

          {/* Add Class Rep Tab */}
          {activeTab === 'add' && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Add Class Representative</Text>
              <Text style={styles.sectionSubtitle}>Invite Code System</Text>
              
              <View style={styles.inputContainer}>
                <Text style={styles.inputLabel}>Email Address</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Enter email address"
                  placeholderTextColor="#4B5563"
                  value={newClassRepEmail}
                  onChangeText={setNewClassRepEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />

                <TouchableOpacity
                  style={[styles.button, styles.addButton]}
                  onPress={handleAddClassRep}
                  disabled={loading || !newClassRepEmail.trim()}
                >
                  {loading ? (
                    <ActivityIndicator color="#11181C" size="small" />
                  ) : (
                    <Text style={styles.buttonText}>Add Existing User</Text>
                  )}
                </TouchableOpacity>

                <View style={styles.divider}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerText}>OR</Text>
                  <View style={styles.dividerLine} />
                </View>

                <TouchableOpacity
                  style={[styles.button, styles.inviteButton]}
                  onPress={() => {
                    // Open ClassRepInviteModal
                    if (onOpenInviteModal) {
                      onOpenInviteModal();
                    }
                  }}
                >
                  <Text style={styles.buttonText}>Generate Invite Code</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Remove Class Rep Tab */}
          {activeTab === 'remove' && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Current Class Representatives</Text>
              <Text style={styles.sectionSubtitle}>Global System</Text>
              
              {loading ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator color="#059669" />
                </View>
              ) : currentClassReps.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyText}>No class representatives found</Text>
                </View>
              ) : (
                currentClassReps.map((rep) => (
                  <View key={rep.id} style={styles.repCard}>
                    <View style={styles.repInfo}>
                      <Text style={styles.repEmail}>{rep.email}</Text>
                      <Text style={styles.repName}>
                        {rep.full_name || 'No name'}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.removeButton}
                      onPress={() => handleRemoveClassRep(rep)}
                    >
                      <Text style={styles.removeButtonText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </View>
          )}

          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator color="#059669" size="large" />
            </View>
          )}
        </View>
      </View>
      </Modal>

          </Fragment>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#11181C',
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: 18,
    color: '#11181C',
    fontWeight: 'bold',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 4,
    marginBottom: 20,
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: '#10b981',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
  },
  tabTextActive: {
    color: '#11181C',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#11181C',
    marginBottom: 8,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#4B5563',
    marginBottom: 16,
  },
  inputContainer: {
    gap: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: '#11181C',
    marginBottom: 16,
  },
  button: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
  },
  addButton: {
    backgroundColor: '#10b981',
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  emptyText: {
    fontSize: 14,
    color: '#4B5563',
  },
  repCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 8,
  },
  repInfo: {
    flex: 1,
  },
  repEmail: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
    marginBottom: 4,
  },
  repName: {
    fontSize: 12,
    color: '#4B5563',
  },
  removeButton: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  removeButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#11181C',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 16,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#FFFFFF',
  },
  dividerText: {
    paddingHorizontal: 12,
    fontSize: 12,
    color: '#4B5563',
  },
  inviteButton: {
    backgroundColor: '#3b82f6',
  },
});



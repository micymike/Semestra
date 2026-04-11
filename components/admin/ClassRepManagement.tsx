import { supabase } from '@/lib/supabase-client';
import { useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';

interface ClassRepManagementProps {
  visible: boolean;
  onClose: () => void;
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
}

export function ClassRepManagement({ visible, onClose }: ClassRepManagementProps) {
  const [loading, setLoading] = useState(false);
  const [units, setUnits] = useState<UnitInfo[]>([]);
  const [selectedUnit, setSelectedUnit] = useState<UnitInfo | null>(null);
  const [newClassRepEmail, setNewClassRepEmail] = useState('');
  const [currentClassReps, setCurrentClassReps] = useState<UserInfo[]>([]);
  const [activeTab, setActiveTab] = useState<'add' | 'remove'>('add');

  useEffect(() => {
    if (visible) {
      loadUnits();
    }
  }, [visible]);

  useEffect(() => {
    if (selectedUnit) {
      loadClassReps();
    }
  }, [selectedUnit]);

  const loadUnits = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('units')
        .select('*')
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      setUnits(data || []);
    } catch (error) {
      console.error('Error loading units:', error);
      Alert.alert('Error', 'Failed to load units');
    } finally {
      setLoading(false);
    }
  };

  const loadClassReps = async () => {
    if (!selectedUnit) return;

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('enrollments')
        .select(`
          user_id,
          users!inner(
            id,
            email,
            full_name
          )
        `)
        .eq('unit_id', selectedUnit.id)
        .eq('role', 'class_rep')
        .eq('is_active', true);

      if (error) throw error;

      const reps = data?.map((item: any) => item.users) || [];
      setCurrentClassReps(reps);
    } catch (error) {
      console.error('Error loading class reps:', error);
      Alert.alert('Error', 'Failed to load class representatives');
    } finally {
      setLoading(false);
    }
  };

  const handleAddClassRep = async () => {
    if (!selectedUnit || !newClassRepEmail.trim()) {
      Alert.alert('Error', 'Please select a unit and enter an email');
      return;
    }

    setLoading(true);
    try {
      // Get the user by email from the public users table
      const { data: targetUser, error: userError } = await supabase
        .from('users')
        .select('id, email')
        .eq('email', newClassRepEmail.toLowerCase())
        .maybeSingle();
      
      if (userError) throw userError;

      if (!targetUser) {
        Alert.alert('Error', 'User with this email not found');
        setLoading(false);
        return;
      }

      // Check if user is already a class rep for this unit
      const { data: existingEnrollment } = await supabase
        .from('enrollments')
        .select('*')
        .eq('user_id', targetUser.id)
        .eq('unit_id', selectedUnit.id)
        .eq('role', 'class_rep')
        .eq('is_active', true)
        .maybeSingle();

      if (existingEnrollment) {
        Alert.alert('Error', 'User is already a class representative for this unit');
        setLoading(false);
        return;
      }

      // Add as class rep (using upsert in case they were inactive)
      const { error: enrollmentError } = await supabase
        .from('enrollments')
        .upsert({
          user_id: targetUser.id,
          unit_id: selectedUnit.id,
          role: 'class_rep',
          is_active: true,
          enrolled_at: new Date().toISOString(),
        }, { onConflict: 'user_id,unit_id' });

      if (enrollmentError) throw enrollmentError;

      // Update user role in users table
      await supabase
        .from('users')
        .update({ role: 'class_rep' })
        .eq('id', targetUser.id);

      Alert.alert('Success', `${targetUser.email} has been added as a class representative`);
      setNewClassRepEmail('');
      loadClassReps();
    } catch (error: any) {
      console.error('Error adding class rep:', error);
      Alert.alert('Error', error.message || 'Failed to add class representative');
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveClassRep = async (user: UserInfo) => {
    if (!selectedUnit) return;

    Alert.alert(
      'Remove Class Representative',
      `Are you sure you want to remove ${user.email} as a class representative for this unit?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            try {
              const { error } = await supabase
                .from('enrollments')
                .update({ is_active: false })
                .eq('user_id', user.id)
                .eq('unit_id', selectedUnit.id)
                .eq('role', 'class_rep');

              if (error) throw error;

              Alert.alert('Success', 'Class representative removed successfully');
              loadClassReps();
            } catch (error: any) {
              console.error('Error removing class rep:', error);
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

          {/* Unit Selection */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Select Unit</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.classScroll}>
              {units.map((unit) => (
                <TouchableOpacity
                  key={unit.id}
                  style={[
                    styles.classCard,
                    selectedUnit?.id === unit.id && styles.classCardSelected,
                  ]}
                  onPress={() => setSelectedUnit(unit)}
                >
                  <Text style={styles.classCode}>{unit.code}</Text>
                  <Text style={styles.className}>{unit.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {selectedUnit && (
            <>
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
                  <Text style={styles.sectionTitle}>Add New Class Representative</Text>
                  <Text style={styles.sectionSubtitle}>Unit: {selectedUnit.name}</Text>
                  
                  <TextInput
                    style={styles.input}
                    placeholder="Enter email address"
                    placeholderTextColor="#666"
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
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Text style={styles.buttonText}>Add Class Representative</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}

              {/* Remove Class Rep Tab */}
              {activeTab === 'remove' && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Current Class Representatives</Text>
                  <Text style={styles.sectionSubtitle}>Unit: {selectedUnit.name}</Text>
                  
                  {loading ? (
                    <View style={styles.loadingContainer}>
                      <ActivityIndicator color="#10b981" />
                    </View>
                  ) : currentClassReps.length === 0 ? (
                    <View style={styles.emptyContainer}>
                      <Text style={styles.emptyText}>No class representatives found for this unit</Text>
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
            </>
          )}

          {loading && (
            <View style={styles.loadingOverlay}>
              <ActivityIndicator color="#10b981" size="large" />
            </View>
          )}
        </View>
      </View>
    </Modal>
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
    backgroundColor: '#0a0a0a',
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#ffffff',
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1e1e1e',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonText: {
    fontSize: 18,
    color: '#666',
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#ffffff',
    marginBottom: 8,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 16,
  },
  classScroll: {
    marginBottom: 16,
  },
  classCard: {
    backgroundColor: '#1e1e1e',
    borderRadius: 12,
    padding: 16,
    marginRight: 12,
    minWidth: 120,
    borderWidth: 1,
    borderColor: '#333',
  },
  classCardSelected: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: '#10b981',
  },
  classCode: {
    fontSize: 12,
    color: '#10b981',
    fontWeight: '600',
    marginBottom: 4,
  },
  className: {
    fontSize: 14,
    color: '#ffffff',
    fontWeight: '500',
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#1e1e1e',
    borderRadius: 8,
    padding: 4,
    marginBottom: 24,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 6,
  },
  tabActive: {
    backgroundColor: '#10b981',
  },
  tabText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  tabTextActive: {
    color: '#000',
  },
  input: {
    backgroundColor: '#1e1e1e',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333',
    padding: 16,
    color: '#ffffff',
    fontSize: 16,
    marginBottom: 16,
  },
  button: {
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 8,
    alignItems: 'center',
  },
  addButton: {
    backgroundColor: '#10b981',
  },
  buttonText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '600',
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
    color: '#666',
    fontSize: 14,
  },
  repCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e1e1e',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  repInfo: {
    flex: 1,
  },
  repEmail: {
    fontSize: 14,
    color: '#ffffff',
    fontWeight: '500',
    marginBottom: 4,
  },
  repName: {
    fontSize: 12,
    color: '#666',
  },
  removeButton: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  removeButtonText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
});

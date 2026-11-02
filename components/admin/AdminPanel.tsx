import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Modal } from 'react-native';
import { Alert } from '@/lib/alert';
import { AdminService, UnitMember } from '@/lib/admin-service';
import { LinearGradient } from 'expo-linear-gradient';

interface AdminPanelProps {
  visible: boolean;
  onClose: () => void;
  unitId: string;
  unitName: string;
}

export function AdminPanel({ visible, onClose, unitId, unitName }: AdminPanelProps) {
  const [members, setMembers] = useState<UnitMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedMember, setSelectedMember] = useState<UnitMember | null>(null);
  const [showRoleModal, setShowRoleModal] = useState(false);

  useEffect(() => {
    if (visible) {
      loadMembers();
    }
  }, [visible, unitId]);

  const loadMembers = async () => {
    setLoading(true);
    try {
      const unitMembers = await AdminService.getUnitMembers(unitId);
      setMembers(unitMembers);
    } catch (error) {
      Alert.alert('Error', 'Failed to load members');
    } finally {
      setLoading(false);
    }
  };

  const handleAssignRole = async (userId: string, newRole: 'student' | 'class_rep' | 'lecturer') => {
    try {
      await AdminService.updateMemberRole(unitId, userId, newRole);
      Alert.alert('Success', `Role updated to ${newRole}`);
      loadMembers();
      setShowRoleModal(false);
      setSelectedMember(null);
    } catch (error) {
      Alert.alert('Error', 'Failed to update role');
    }
  };

  const handleRemoveMember = async (userId: string, memberName: string) => {
    Alert.alert(
      'Remove Member',
      `Are you sure you want to remove ${memberName} from this unit?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await AdminService.removeMember(unitId, userId);
              Alert.alert('Success', 'Member removed');
              loadMembers();
            } catch (error) {
              Alert.alert('Error', 'Failed to remove member');
            }
          },
        },
      ]
    );
  };

  const getRoleColor = (role: string) => {
    switch (role) {
      case 'class_rep': return '#14B8A6';
      case 'lecturer': return '#3b82f6';
      default: return '#6b7280';
    }
  };

  const getRoleLabel = (role: string) => {
    switch (role) {
      case 'class_rep': return 'Class Rep';
      case 'lecturer': return 'Lecturer';
      default: return 'Student';
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={styles.container}>
        <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={styles.gradient}>
          <View style={styles.header}>
            <Text style={styles.title}>Admin Panel</Text>
            <Text style={styles.subtitle}>{unitName}</Text>
            <TouchableOpacity style={styles.closeButton} onPress={onClose}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.content}>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>◈ UNIT MEMBERS ({members.length})</Text>
              
              {loading ? (
                <Text style={styles.loadingText}>Loading members...</Text>
              ) : (
                members.map((member) => (
                  <View key={member.id} style={styles.memberCard}>
                    <View style={styles.memberInfo}>
                      <Text style={styles.memberName}>{member.full_name}</Text>
                      <Text style={styles.memberEmail}>{member.email}</Text>
                      {member.student_id && (
                        <Text style={styles.studentId}>ID: {member.student_id}</Text>
                      )}
                    </View>
                    
                    <View style={styles.memberActions}>
                      <View style={[styles.roleBadge, { backgroundColor: getRoleColor(member.role) + '20' }]}>
                        <Text style={[styles.roleText, { color: getRoleColor(member.role) }]}>
                          {getRoleLabel(member.role)}
                        </Text>
                      </View>
                      
                      <TouchableOpacity
                        style={styles.actionButton}
                        onPress={() => {
                          setSelectedMember(member);
                          setShowRoleModal(true);
                        }}
                      >
                        <Text style={styles.actionText}>Change Role</Text>
                      </TouchableOpacity>
                      
                      <TouchableOpacity
                        style={[styles.actionButton, styles.removeButton]}
                        onPress={() => handleRemoveMember(member.id, member.full_name)}
                      >
                        <Text style={[styles.actionText, styles.removeText]}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              )}
            </View>
          </ScrollView>
        </LinearGradient>
      </View>

      <Modal
        visible={showRoleModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowRoleModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.roleModal}>
            <Text style={styles.modalTitle}>Assign Role</Text>
            <Text style={styles.modalSubtitle}>
              {selectedMember?.full_name}
            </Text>
            
            <View style={styles.roleOptions}>
              {['student', 'class_rep', 'lecturer'].map((role) => (
                <TouchableOpacity
                  key={role}
                  style={[
                    styles.roleOption,
                    selectedMember?.role === role && styles.roleOptionActive
                  ]}
                  onPress={() => selectedMember && handleAssignRole(selectedMember.id, role as any)}
                >
                  <Text style={[
                    styles.roleOptionText,
                    selectedMember?.role === role && styles.roleOptionTextActive
                  ]}>
                    {getRoleLabel(role)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={() => {
                setShowRoleModal(false);
                setSelectedMember(null);
              }}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 16,
  },
  loadingText: {
    color: '#4B5563',
    textAlign: 'center',
    padding: 20,
  },
  memberCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    flexDirection: 'row',
    alignItems: 'center',
  },
  memberInfo: {
    flex: 1,
  },
  memberName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#11181C',
    marginBottom: 4,
  },
  memberEmail: {
    fontSize: 14,
    color: '#4B5563',
    marginBottom: 2,
  },
  studentId: {
    fontSize: 12,
    color: '#4B5563',
  },
  memberActions: {
    alignItems: 'flex-end',
    gap: 8,
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  roleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  actionButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
  },
  removeButton: {
    backgroundColor: '#ef444420',
  },
  actionText: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '600',
  },
  removeText: {
    color: '#ef4444',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  roleModal: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 24,
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#11181C',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#4B5563',
    marginBottom: 20,
  },
  roleOptions: {
    gap: 12,
    marginBottom: 20,
  },
  roleOption: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  roleOptionActive: {
    borderColor: '#14B8A6',
    backgroundColor: '#14B8A620',
  },
  roleOptionText: {
    fontSize: 16,
    color: '#11181C',
    textAlign: 'center',
  },
  roleOptionTextActive: {
    color: '#0F766E',
    fontWeight: '600',
  },
  cancelButton: {
    padding: 12,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 14,
    color: '#4B5563',
  },
});
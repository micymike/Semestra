import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Modal,
  TextInput,
  ScrollView,
  Share,
  Clipboard,
} from 'react-native';
import { AdminService, InviteCode } from '@/lib/admin-service';
import { LinearGradient } from 'expo-linear-gradient';

interface ClassRepInviteModalProps {
  visible: boolean;
  onClose: () => void;
  unitId: string;
  unitName: string;
}

export function ClassRepInviteModal({ visible, onClose, unitId, unitName }: ClassRepInviteModalProps) {
  const [inviteCodes, setInviteCodes] = useState<InviteCode[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [maxUses, setMaxUses] = useState('50');
  const [expiresHours, setExpiresHours] = useState('24');

  useEffect(() => {
    if (visible) {
      loadInviteCodes();
    }
  }, [visible, unitId]);

  const loadInviteCodes = async () => {
    setLoading(true);
    try {
      const codes = await AdminService.getUnitInviteCodes(unitId);
      setInviteCodes(codes);
    } catch (error) {
      Alert.alert('Error', 'Failed to load invite codes');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateInviteCode = async () => {
    const maxUsesNum = parseInt(maxUses);
    const expiresHoursNum = parseInt(expiresHours);

    if (isNaN(maxUsesNum) || maxUsesNum < 1 || maxUsesNum > 100) {
      Alert.alert('Invalid Input', 'Max uses must be between 1 and 100');
      return;
    }

    if (isNaN(expiresHoursNum) || expiresHoursNum < 1 || expiresHoursNum > 168) {
      Alert.alert('Invalid Input', 'Expiry hours must be between 1 and 168 (7 days)');
      return;
    }

    setCreating(true);
    try {
      await AdminService.generateInviteCode(unitId, maxUsesNum, expiresHoursNum);
      Alert.alert('Success', 'Invite code created successfully');
      loadInviteCodes();
    } catch (error) {
      Alert.alert('Error', 'Failed to create invite code');
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeCode = async (codeId: string, code: string) => {
    Alert.alert(
      'Revoke Invite Code',
      `Are you sure you want to revoke the code "${code}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            try {
              await AdminService.revokeInviteCode(codeId);
              Alert.alert('Success', 'Invite code revoked');
              loadInviteCodes();
            } catch (error) {
              Alert.alert('Error', 'Failed to revoke invite code');
            }
          },
        },
      ]
    );
  };

  const handleShareCode = async (code: string) => {
    const message = `Join our class unit "${unitName}" on Semestra!\n\nInvite Code: ${code}\n\nDownload Semestra and use this code to join our unit.`;
    
    try {
      await Share.share({
        message,
        title: `Join ${unitName} on Semestra`,
      });
    } catch (error) {
      // Fallback to clipboard
      Clipboard.setString(code);
      Alert.alert('Code Copied', 'Invite code copied to clipboard');
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const isExpired = (expiresAt: string) => {
    return new Date(expiresAt) < new Date();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <View style={styles.container}>
        <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
          <View style={styles.header}>
            <Text style={styles.title}>Invite Class Members</Text>
            <Text style={styles.subtitle}>{unitName}</Text>
            <TouchableOpacity style={styles.closeButton} onPress={onClose}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.content}>
            {/* Create New Invite Code */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>◈ CREATE INVITE CODE</Text>
              
              <View style={styles.createForm}>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Max Uses</Text>
                  <TextInput
                    style={styles.input}
                    value={maxUses}
                    onChangeText={setMaxUses}
                    placeholder="50"
                    keyboardType="numeric"
                    placeholderTextColor="#6b7280"
                  />
                </View>
                
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Expires in (hours)</Text>
                  <TextInput
                    style={styles.input}
                    value={expiresHours}
                    onChangeText={setExpiresHours}
                    placeholder="24"
                    keyboardType="numeric"
                    placeholderTextColor="#6b7280"
                  />
                </View>
                
                <TouchableOpacity
                  style={[styles.createButton, creating && styles.createButtonDisabled]}
                  onPress={handleCreateInviteCode}
                  disabled={creating}
                >
                  <Text style={styles.createButtonText}>
                    {creating ? 'Creating...' : 'Create Invite Code'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Active Invite Codes */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>◈ ACTIVE INVITE CODES</Text>
              
              {loading ? (
                <Text style={styles.loadingText}>Loading invite codes...</Text>
              ) : inviteCodes.length === 0 ? (
                <Text style={styles.emptyText}>No active invite codes</Text>
              ) : (
                inviteCodes.map((inviteCode) => (
                  <View key={inviteCode.id} style={[
                    styles.codeCard,
                    isExpired(inviteCode.expires_at) && styles.codeCardExpired
                  ]}>
                    <View style={styles.codeHeader}>
                      <Text style={styles.codeText}>{inviteCode.code}</Text>
                      <View style={styles.codeActions}>
                        <TouchableOpacity
                          style={styles.shareButton}
                          onPress={() => handleShareCode(inviteCode.code)}
                        >
                          <Text style={styles.shareButtonText}>Share</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.revokeButton}
                          onPress={() => handleRevokeCode(inviteCode.id, inviteCode.code)}
                        >
                          <Text style={styles.revokeButtonText}>Revoke</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                    
                    <View style={styles.codeDetails}>
                      <Text style={styles.codeDetail}>
                        Uses: {inviteCode.uses_count}/{inviteCode.max_uses}
                      </Text>
                      <Text style={styles.codeDetail}>
                        Expires: {formatDate(inviteCode.expires_at)}
                      </Text>
                      {isExpired(inviteCode.expires_at) && (
                        <Text style={styles.expiredText}>EXPIRED</Text>
                      )}
                    </View>
                  </View>
                ))
              )}
            </View>

            {/* Instructions */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>◈ HOW TO USE</Text>
              <View style={styles.instructionsCard}>
                <Text style={styles.instructionText}>
                  1. Create an invite code with your preferred settings
                </Text>
                <Text style={styles.instructionText}>
                  2. Share the code with your classmates via WhatsApp, email, or other messaging apps
                </Text>
                <Text style={styles.instructionText}>
                  3. Students can use the code to join this unit directly
                </Text>
                <Text style={styles.instructionText}>
                  4. Monitor usage and revoke codes when needed
                </Text>
              </View>
            </View>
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
  createForm: {
    backgroundColor: '#080808',
    borderRadius: 8,
    padding: 20,
    borderWidth: 1,
    borderColor: '#1a1a1a',
  },
  inputGroup: {
    marginBottom: 16,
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
    padding: 12,
    color: '#ffffff',
    fontSize: 16,
  },
  createButton: {
    backgroundColor: '#10b981',
    borderRadius: 6,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  createButtonDisabled: {
    opacity: 0.5,
  },
  createButtonText: {
    color: '#000000',
    fontSize: 16,
    fontWeight: '700',
  },
  loadingText: {
    color: '#6b7280',
    textAlign: 'center',
    padding: 20,
  },
  emptyText: {
    color: '#6b7280',
    textAlign: 'center',
    padding: 20,
    fontStyle: 'italic',
  },
  codeCard: {
    backgroundColor: '#080808',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#1a1a1a',
  },
  codeCardExpired: {
    opacity: 0.6,
    borderColor: '#ef4444',
  },
  codeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  codeText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#10b981',
    fontFamily: 'monospace',
  },
  codeActions: {
    flexDirection: 'row',
    gap: 8,
  },
  shareButton: {
    backgroundColor: '#10b981',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  },
  shareButtonText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '600',
  },
  revokeButton: {
    backgroundColor: '#ef444420',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
  },
  revokeButtonText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '600',
  },
  codeDetails: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codeDetail: {
    fontSize: 12,
    color: '#6b7280',
  },
  expiredText: {
    fontSize: 12,
    color: '#ef4444',
    fontWeight: '700',
  },
  instructionsCard: {
    backgroundColor: '#080808',
    borderRadius: 8,
    padding: 20,
    borderWidth: 1,
    borderColor: '#1a1a1a',
  },
  instructionText: {
    fontSize: 14,
    color: '#d1d5db',
    marginBottom: 12,
    lineHeight: 20,
  },
});
import { AdminService, InviteCode } from '@/lib/admin-service';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Clipboard, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Share } from '@/lib/share';

interface ClassRepInviteModalProps {
  visible: boolean;
  onClose: () => void;
  unitId: string | null;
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
      // For class rep invites, we load all class rep codes globally
      const codes = await AdminService.getClassRepInviteCodes();
      setInviteCodes(codes);
    } catch (error) {
      Alert.alert('Error', 'Failed to load invite codes');
    } finally {
      setLoading(false);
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
// to be fixed 
  const handleShareCode = async (code: string) => {
    const message = `Become a Class Representative on Semestra!\n\nInvite Code: ${code}\n\nDownload Semestra and use this code to join automatically as a class representative.`;
    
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

  const handleCreateInviteCode = async () => {
    if (!maxUses.trim() || !expiresHours.trim()) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }

    setCreating(true);
    try {
      // Generate a random 6-character code for class reps
      const code = Math.random().toString(36).substring(2, 8).toUpperCase();
      
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) throw new Error('User not authenticated');

      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + parseInt(expiresHours));

      const { data, error } = await supabase
        .from('invite_codes')
        .insert({
          class_id: null, // Global class rep code
          code,
          created_by: userData.user.id,
          max_uses: parseInt(maxUses),
          uses_count: 0,
          expires_at: expiresAt.toISOString(),
          is_active: true,
          is_class_rep: true,
        })
        .select()
        .maybeSingle();

      if (error) throw error;

      Alert.alert('Success', `Class rep invite code created: ${code}`);
      setMaxUses('50');
      setExpiresHours('24');
      loadInviteCodes();
    } catch (error: any) {
      console.error('Create invite code error:', error);
      Alert.alert('Error', error.message || 'Failed to create invite code');
    } finally {
      setCreating(false);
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
        <LinearGradient colors={['#FFFFFF', '#ECFDF5', '#FFFFFF']} style={styles.gradient}>
          <View style={styles.header}>
            <Text style={styles.title}>Class Representative Invites</Text>
            <Text style={styles.subtitle}>Global Invite Codes</Text>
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
                    placeholderTextColor="#4B5563"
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
                    placeholderTextColor="#4B5563"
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
                      <View style={styles.codeTypeContainer}>
                        <Text style={[
                          styles.codeTypeBadge,
                          inviteCode.is_class_rep && styles.codeTypeBadgeClassRep
                        ]}>
                          {inviteCode.is_class_rep ? 'CLASS REP' : 'STUDENT'}
                        </Text>
                      </View>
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
                  2. Share the code with potential class representatives via WhatsApp, email, or other messaging apps
                </Text>
                <Text style={styles.instructionText}>
                  3. New users can use CLASS REP codes to join automatically as class representatives
                </Text>
                <Text style={styles.instructionText}>
                  4. Students can use regular codes to join this unit directly
                </Text>
                <Text style={styles.instructionText}>
                  5. Monitor usage and revoke codes when needed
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
    color: '#059669',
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
    color: '#059669',
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 16,
  },
  createForm: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 12,
    color: '#059669',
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
    padding: 12,
    color: '#11181C',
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
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  loadingText: {
    color: '#4B5563',
    textAlign: 'center',
    padding: 20,
  },
  emptyText: {
    color: '#4B5563',
    textAlign: 'center',
    padding: 20,
    fontStyle: 'italic',
  },
  codeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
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
    color: '#059669',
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
    color: '#FFFFFF',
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
    color: '#4B5563',
  },
  expiredText: {
    fontSize: 12,
    color: '#ef4444',
    fontWeight: '700',
  },
  codeTypeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  codeTypeBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    marginRight: 12,
  },
  codeTypeBadgeClassRep: {
    backgroundColor: '#10b981',
  },
  instructionsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  instructionText: {
    fontSize: 14,
    color: '#4B5563',
    marginBottom: 12,
    lineHeight: 20,
  },
});
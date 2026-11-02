import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import { InviteCode, InviteCodeService } from '@/lib/invite-code-service';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { Clipboard, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { Share } from '@/lib/share';

interface InviteCodesDisplayProps {
  visible: boolean;
  onClose: () => void;
}

export function InviteCodesDisplay({ visible, onClose }: InviteCodesDisplayProps) {
  const { user } = useAuth();
  const [inviteCodes, setInviteCodes] = useState<InviteCode[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (visible && user?.id) {
      loadInviteCodes();
    }
  }, [visible, user?.id]);

  const loadInviteCodes = async () => {
    try {
      setLoading(true);
      const codes = await InviteCodeService.getInviteCodesByCreator(user!.id);
      setInviteCodes(codes);
    } catch (error) {
      console.error('Error loading invite codes:', error);
      Alert.alert('Error', 'Failed to load invite codes');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = async (code: string) => {
    try {
      await Clipboard.setString(code);
      Alert.alert('Copied!', `Code ${code} copied to clipboard`);
    } catch (error) {
      Alert.alert('Error', 'Failed to copy code');
    }
  };

  const shareCode = async (code: string) => {
    try {
      const playStoreLink = 'https://play.google.com/store/apps/details?id=com.semestra.app';
      const result = await Share.share({
        message: `Join my class on Semestra!\n\n1. Download the app: ${playStoreLink}\n2. Login and use class code: ${code}\n\nSee you in class!`,
        title: 'Join my class on Semestra'
      });

      if (result.action === Share.sharedAction) {
        console.log('Content shared successfully');
      }
    } catch (error) {
      console.error('Error sharing code:', error);
      Alert.alert('Error', 'Failed to share code');
    }
  };

  const formatExpiryDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const getUsageProgress = (uses: number, max: number) => {
    const percentage = (uses / max) * 100;
    if (percentage > 80) return { color: '#ef4444', label: 'Almost Full' };
    if (percentage > 50) return { color: '#f59e0b', label: 'Half Used' };
    return { color: '#0F766E', label: 'Available' };
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <LinearGradient
            colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']}
            style={styles.gradient}
          >
            <View style={styles.header}>
              <Text style={styles.title}>Your Invite Codes</Text>
              <TouchableOpacity style={styles.closeButton} onPress={onClose}>
                <IconSymbol name="xmark" size={20} color="#11181C" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
              {loading ? (
                <View style={styles.loadingContainer}>
                  <Text style={styles.loadingText}>Loading invite codes...</Text>
                </View>
              ) : inviteCodes.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <IconSymbol name="person.2" size={48} color="#4B5563" />
                  <Text style={styles.emptyTitle}>No Invite Codes</Text>
                  <Text style={styles.emptyText}>
                    You don't have any active invite codes yet. They are created when you set up your class.
                  </Text>
                </View>
              ) : (
                <View style={styles.codesList}>
                  {inviteCodes.map((inviteCode) => {
                    const usage = getUsageProgress(inviteCode.uses_count, inviteCode.max_uses);
                    return (
                      <View key={inviteCode.id} style={styles.codeCard}>
                        <View style={styles.codeHeader}>
                          <View style={styles.codeBadge}>
                            <Text style={styles.codeText}>{inviteCode.code}</Text>
                          </View>
                          <View style={[styles.statusIndicator, { backgroundColor: usage.color }]}>
                            <Text style={styles.statusText}>{usage.label}</Text>
                          </View>
                        </View>

                        <View style={styles.codeDetails}>
                          <View style={styles.detailRow}>
                            <Text style={styles.detailLabel}>Uses:</Text>
                            <Text style={styles.detailValue}>
                              {inviteCode.uses_count} / {inviteCode.max_uses}
                            </Text>
                          </View>
                          <View style={styles.detailRow}>
                            <Text style={styles.detailLabel}>Expires:</Text>
                            <Text style={styles.detailValue}>
                              {formatExpiryDate(inviteCode.expires_at)}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.progressContainer}>
                          <View style={styles.progressBar}>
                            <View 
                              style={[
                                styles.progressFill, 
                                { 
                                  width: `${(inviteCode.uses_count / inviteCode.max_uses) * 100}%`,
                                  backgroundColor: usage.color 
                                }
                              ]} 
                            />
                          </View>
                        </View>

                        <View style={styles.actionButtons}>
                          <TouchableOpacity
                            style={styles.actionButton}
                            onPress={() => copyToClipboard(inviteCode.code)}
                          >
                            <IconSymbol name="doc.on.doc" size={16} color="#0F766E" />
                            <Text style={styles.actionButtonText}>Copy Code</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.actionButton}
                            onPress={() => shareCode(inviteCode.code)}
                          >
                            <IconSymbol name="square.and.arrow.up" size={16} color="#0F766E" />
                            <Text style={styles.actionButtonText}>Share</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </ScrollView>
          </LinearGradient>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
  },
  modalContent: {
    width: '90%',
    maxWidth: 500,
    height: '80%',
    maxHeight: 600,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  gradient: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#99F6E4',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#11181C',
  },
  closeButton: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#F9FAFB',
  },
  scrollView: {
    flex: 1,
    paddingHorizontal: 20,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#4B5563',
    fontSize: 14,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#11181C',
    marginTop: 16,
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 20,
  },
  codesList: {
    paddingVertical: 20,
    gap: 16,
  },
  codeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    gap: 12,
  },
  codeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codeBadge: {
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  codeText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F766E',
    letterSpacing: 1,
  },
  statusIndicator: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#11181C',
    textTransform: 'uppercase',
  },
  codeDetails: {
    gap: 8,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  detailLabel: {
    fontSize: 12,
    color: '#4B5563',
  },
  detailValue: {
    fontSize: 12,
    color: '#11181C',
    fontWeight: '500',
  },
  progressContainer: {
    marginVertical: 4,
  },
  progressBar: {
    height: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 8,
  },
  actionButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F766E',
  },
});

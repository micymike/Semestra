import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Dimensions } from 'react-native';
import { Alert } from '@/lib/alert';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../utils/styles';

const { width } = Dimensions.get('window');

interface InviteCode {
  code: string;
  expiresAt: Date;
  used: boolean;
}

interface Member {
  id: number;
  name: string;
  email: string;
  joinedAt: string;
}

export default function InviteSystem() {
  const [inviteCodes, setInviteCodes] = useState<InviteCode[]>([]);
  const [members, setMembers] = useState<Member[]>([
    { id: 1, name: 'John Doe', email: 'john@example.com', joinedAt: '2024-01-15' },
    { id: 2, name: 'Jane Smith', email: 'jane@example.com', joinedAt: '2024-01-20' },
  ]);

  const generateInviteCode = () => {
    const code = Math.random().toString(36).substring(2, 10).toUpperCase();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    setInviteCodes([{ code, expiresAt, used: false }, ...inviteCodes]);
  };

  const copyToClipboard = async (code: string) => {
    await Clipboard.setStringAsync(code);
    Alert.alert('Copied', 'Invite code copied to clipboard');
  };

  const kickMember = (id: number) => {
    Alert.alert('Kick Member', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Kick', onPress: () => setMembers(members.filter(m => m.id !== id)), style: 'destructive' },
    ]);
  };

  const banMember = (id: number) => {
    Alert.alert('Ban Member', 'This will permanently ban the user.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Ban', onPress: () => setMembers(members.filter(m => m.id !== id)), style: 'destructive' },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View style={styles.header}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>◈ ACCESS</Text>
            </View>
            <Text style={styles.title}>Access{'\n'}Control</Text>
            <View style={styles.titleLine} />
            <Text style={styles.subtitle}>Manage cohort permissions</Text>
          </View>
          
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Invite Codes</Text>
            <TouchableOpacity style={styles.primaryButton} onPress={generateInviteCode}>
              <Text style={styles.primaryButtonText}>Generate 24h Code</Text>
            </TouchableOpacity>
            
            {inviteCodes.map((invite, index) => (
              <View key={index} style={styles.codeCard}>
                <View style={styles.codeRow}>
                  <View>
                    <Text style={styles.codeText}>{invite.code}</Text>
                    <Text style={styles.metaText}>Expires: {invite.expiresAt.toLocaleString()}</Text>
                  </View>
                  <TouchableOpacity style={styles.secondaryButton} onPress={() => copyToClipboard(invite.code)}>
                    <Text style={styles.secondaryButtonText}>Copy</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Cohort Members ({members.length})</Text>
            {members.map((member) => (
              <View key={member.id} style={styles.memberCard}>
                <Text style={styles.memberName}>{member.name}</Text>
                <Text style={styles.memberEmail}>{member.email}</Text>
                <Text style={styles.metaText}>Joined: {member.joinedAt}</Text>
                <View style={styles.actionRow}>
                  <TouchableOpacity style={styles.buttonKick} onPress={() => kickMember(member.id)}>
                    <Text style={styles.actionButtonText}>Kick</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.buttonBan} onPress={() => banMember(member.id)}>
                    <Text style={styles.actionButtonText}>Ban</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>

          <View style={{ height: 48 }} />
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glow: { position: 'absolute', top: -100, right: -60, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(16,185,129,0.06)', zIndex: 0 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  header: { paddingTop: 16, paddingBottom: 32 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2, marginBottom: 20 },
  badgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5 },
  title: { fontSize: 48, fontWeight: '900', color: '#ffffff', letterSpacing: -1.5, lineHeight: 52, marginBottom: 14 },
  titleLine: { width: 48, height: 2, backgroundColor: '#10b981', marginBottom: 12 },
  subtitle: { fontSize: 12, color: '#4a4a4a', letterSpacing: 1, textTransform: 'uppercase' },
  card: { backgroundColor: '#080808', borderRadius: 8, borderWidth: 1, borderColor: '#141414', padding: 16, marginBottom: 16 },
  cardTitle: { fontSize: 18, fontWeight: '700', color: '#ffffff', marginBottom: 16 },
  primaryButton: { backgroundColor: '#10b981', paddingVertical: 12, borderRadius: 8, marginBottom: 16 },
  primaryButtonText: { color: '#000000', fontWeight: '700', textAlign: 'center', fontSize: 14, letterSpacing: 1 },
  codeCard: { backgroundColor: '#1e1e1e', borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#10b981' },
  codeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  codeText: { color: '#ffffff', fontWeight: '700', fontSize: 16 },
  metaText: { color: '#6b7280', fontSize: 11, marginTop: 4 },
  secondaryButton: { backgroundColor: '#f59e0b', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  secondaryButtonText: { color: '#000000', fontWeight: '700', fontSize: 12, letterSpacing: 1 },
  memberCard: { backgroundColor: '#1e1e1e', borderRadius: 8, padding: 12, marginBottom: 12 },
  memberName: { color: '#ffffff', fontWeight: '600', fontSize: 16, marginBottom: 4 },
  memberEmail: { color: '#9ca3af', fontSize: 13, marginBottom: 8 },
  actionRow: { flexDirection: 'row', gap: 8 },
  buttonKick: { backgroundColor: '#d97706', flex: 1, paddingVertical: 8, borderRadius: 8 },
  buttonBan: { backgroundColor: '#dc2626', flex: 1, paddingVertical: 8, borderRadius: 8 },
  actionButtonText: { color: '#ffffff', textAlign: 'center', fontWeight: '600', fontSize: 12 },
});

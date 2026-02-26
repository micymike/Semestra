import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Alert, StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { colors } from '../utils/styles';

export default function InviteSystem() {
  const [inviteCodes, setInviteCodes] = useState([]);
  const [members, setMembers] = useState([
    { id: 1, name: 'John Doe', email: 'john@example.com', joinedAt: '2024-01-15' },
    { id: 2, name: 'Jane Smith', email: 'jane@example.com', joinedAt: '2024-01-20' },
  ]);

  const generateInviteCode = () => {
    const code = Math.random().toString(36).substring(2, 10).toUpperCase();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    setInviteCodes([{ code, expiresAt, used: false }, ...inviteCodes]);
  };

  const copyToClipboard = async (code) => {
    await Clipboard.setStringAsync(code);
    Alert.alert('Copied', 'Invite code copied to clipboard');
  };

  const kickMember = (id) => {
    Alert.alert('Kick Member', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Kick', onPress: () => setMembers(members.filter(m => m.id !== id)), style: 'destructive' },
    ]);
  };

  const banMember = (id) => {
    Alert.alert('Ban Member', 'This will permanently ban the user.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Ban', onPress: () => setMembers(members.filter(m => m.id !== id)), style: 'destructive' },
    ]);
  };

  return (
    <ScrollView style={s.container}>
      <View style={s.padding}>
        <Text style={s.title}>Access Control</Text>
        
        <View style={s.card}>
          <Text style={s.subtitle}>Invite Codes</Text>
          <TouchableOpacity style={s.button} onPress={generateInviteCode}>
            <Text style={s.buttonText}>Generate 24h Code</Text>
          </TouchableOpacity>
          
          {inviteCodes.map((invite, i) => (
            <View key={i} style={s.codeCard}>
              <View style={s.codeRow}>
                <View>
                  <Text style={s.codeText}>{invite.code}</Text>
                  <Text style={s.textGray}>Expires: {invite.expiresAt.toLocaleString()}</Text>
                </View>
                <TouchableOpacity style={s.buttonAccent} onPress={() => copyToClipboard(invite.code)}>
                  <Text style={s.buttonText}>Copy</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>

        <View style={s.card}>
          <Text style={s.subtitle}>Cohort Members ({members.length})</Text>
          {members.map(member => (
            <View key={member.id} style={s.memberCard}>
              <Text style={s.memberName}>{member.name}</Text>
              <Text style={s.textGray}>{member.email}</Text>
              <Text style={s.textGraySmall}>Joined: {member.joinedAt}</Text>
              <View style={s.actionRow}>
                <TouchableOpacity style={s.buttonKick} onPress={() => kickMember(member.id)}>
                  <Text style={s.text}>Kick</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.buttonBan} onPress={() => banMember(member.id)}>
                  <Text style={s.text}>Ban</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.secondary },
  padding: { padding: 16 },
  title: { fontSize: 30, fontWeight: 'bold', color: colors.primary, marginBottom: 24 },
  subtitle: { fontSize: 20, color: colors.white, marginBottom: 12 },
  card: { backgroundColor: colors.dark, borderRadius: 8, padding: 16, marginBottom: 16 },
  button: { backgroundColor: colors.primary, paddingVertical: 12, borderRadius: 8, marginBottom: 16 },
  buttonAccent: { backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  buttonText: { color: colors.secondary, fontWeight: 'bold', textAlign: 'center' },
  codeCard: { backgroundColor: colors.secondary, borderRadius: 8, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: colors.primary },
  codeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  codeText: { color: colors.white, fontWeight: 'bold', fontSize: 18 },
  textGray: { color: '#999', fontSize: 12, marginTop: 4 },
  textGraySmall: { color: '#666', fontSize: 10, marginTop: 4, marginBottom: 8 },
  memberCard: { backgroundColor: colors.secondary, borderRadius: 8, padding: 12, marginBottom: 12 },
  memberName: { color: colors.white, fontWeight: 'bold', fontSize: 16 },
  actionRow: { flexDirection: 'row', gap: 8 },
  buttonKick: { backgroundColor: '#D97706', flex: 1, paddingVertical: 8, borderRadius: 8 },
  buttonBan: { backgroundColor: '#DC2626', flex: 1, paddingVertical: 8, borderRadius: 8 },
  text: { color: colors.white, textAlign: 'center', fontWeight: 'bold' },
});

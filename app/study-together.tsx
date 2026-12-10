import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/contexts/auth-context';
import { useTheme } from '@/contexts/theme-context';
import { useCollaborativeStudy } from '@/contexts/collaborative-study-context';
import { listOpenRooms } from '@/lib/collaborative-study-api';
import { OpenRoomSummary } from '@/lib/collaborative-study-types';
const WEB_STUDY_URL = 'https://app.semestra.co.ke/study-together';
export default function StudyTogetherScreen() {
  const { palette } = useTheme(); const router = useRouter(); const { user } = useAuth();
  const study = useCollaborativeStudy();
  const params = useLocalSearchParams<{ invite?: string; room?: string }>();
  const initialInvite = Array.isArray(params.invite) ? params.invite[0] : params.invite || '';
  const [invite, setInvite] = useState(initialInvite);
  const [name, setName] = useState('Study together');
  const [camera, setCamera] = useState(false); const [microphone, setMicrophone] = useState(false);
  const [message, setMessage] = useState('');
  const [listPublicly, setListPublicly] = useState(false);
  const [openRooms, setOpenRooms] = useState<OpenRoomSummary[]>([]);
  const web = Platform.OS === 'web';
  useEffect(() => {
    if (!web) return;
    try {
      const pending = sessionStorage.getItem('semestra:study-invite');
      if (!initialInvite && pending) setInvite(pending);
      if (initialInvite && !user) sessionStorage.setItem('semestra:study-invite', initialInvite);
    } catch { /* Storage is optional. */ }
  }, [initialInvite, user?.id, web]);
  useEffect(() => {
    if (!web || !user || study.room) return;
    let cancelled = false;
    const load = async () => {
      try {
        const rooms = await listOpenRooms();
        if (!cancelled) setOpenRooms(rooms);
      } catch { /* Lobby is best-effort; creating and joining still work. */ }
    };
    void load();
    const timer = setInterval(() => { void load(); }, 10000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [web, user?.id, study.room]);
  useEffect(() => {
    if (!web) return;
    const current = Array.isArray(params.room) ? params.room[0] : params.room;
    if (study.room && current !== study.room.id) router.setParams({ room: study.room.id });
    else if (!study.room && !study.resuming && current) router.setParams({ room: undefined });
  }, [web, study.room, study.resuming, params.room]);
  const openBrowser = async () => {
    try { await Linking.openURL(WEB_STUDY_URL + (initialInvite ? '?invite=' + encodeURIComponent(initialInvite) : '')); }
    catch { Alert.alert('Could not open your browser', 'Open app.semestra.co.ke/study-together in your browser.'); }
  };
  const enter = async (creating: boolean) => {
    setMessage('');
    try {
      if (creating) await study.create(name.trim(), { camera, microphone }, listPublicly);
      else {
        let code = invite.trim();
        if (code.startsWith('https://')) {
          const url = new URL(code);
          if (url.hostname !== 'app.semestra.co.ke') throw new Error('Use a Semestra study invitation.');
          code = url.searchParams.get('invite') || '';
        }
        if (!/^[a-f0-9]{48}$/.test(code)) throw new Error('Paste the complete invitation link your friend shared.');
        await study.join(code, { camera, microphone });
      }
      try { sessionStorage.removeItem('semestra:study-invite'); } catch { /* Optional. */ }
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not enter the study room.'); }
  };
  const enterQuick = async () => {
    setMessage('');
    try { await study.quick({ camera, microphone }); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not start a room.'); }
  };
  const enterOpen = async (roomId: string) => {
    setMessage('');
    try { await study.joinOpen(roomId, { camera, microphone }); }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not join that room.'); }
  };
  const buttonStyle = [styles.button, { backgroundColor: '#14b8a6', opacity: study.busy ? 0.5 : 1 }];
  return <SafeAreaView style={{ flex: 1, backgroundColor: palette.bg }}>
    <ScrollView contentContainerStyle={styles.page}>
      <TouchableOpacity onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')} style={styles.back} accessibilityLabel="Back to Semestra">
        <Ionicons name="arrow-back" size={22} color={palette.text} /><Text style={{ color: palette.text }}>Semestra</Text>
      </TouchableOpacity>
      <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
        <Ionicons name="people-outline" size={38} color="#14b8a6" />
        <Text style={[styles.title, { color: palette.text }]}>Study together</Text>
        <Text style={[styles.subtitle, { color: palette.muted }]}>A quiet space for your study group. Go private with up to five, or join an open room with up to ten — all with a shared Pomodoro timer.</Text>
        <View style={styles.badges}><Text style={styles.badge}>Up to 10 in open rooms</Text><Text style={styles.badge}>2-hour room</Text><Text style={styles.badge}>Private invitation</Text></View>
        {!web ? <>
          <Text style={[styles.heading, { color: palette.text }]}>Join in your browser</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>Live video runs in your browser—no new app build is needed. Sign in to your Semestra account there to create or join a room.</Text>
          <TouchableOpacity onPress={() => { void openBrowser(); }} style={buttonStyle}><Text style={styles.buttonText}>Open Study Together in browser ↗</Text></TouchableOpacity>
          <Text style={[styles.note, { color: palette.muted }]}>You can return here to study, but your phone may pause the browser’s camera or audio when you switch apps. For the most reliable call, use Semestra in the browser with the floating study panel, or use a second device.</Text>
        </> : !user ? <>
          <Text style={[styles.heading, { color: palette.text }]}>Sign in to join your group</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>Study rooms are private and require your Semestra account.</Text>
          <TouchableOpacity onPress={() => {
            try { if (invite) sessionStorage.setItem('semestra:study-invite', invite); } catch { /* Optional. */ }
            router.push('/auth');
          }} style={buttonStyle}><Text style={styles.buttonText}>Sign in</Text></TouchableOpacity>
        </> : study.room ? <>
          <Text style={[styles.heading, { color: palette.text }]}>You’re in {study.room.name}</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>Your study panel stays open while you browse notes, flashcards, or other Semestra pages. Minimize it whenever you need more space.</Text>
          <TouchableOpacity onPress={() => router.push('/(tabs)')} style={buttonStyle}><Text style={styles.buttonText}>Continue studying in Semestra</Text></TouchableOpacity>
        </> : study.resuming ? <>
          <Text style={[styles.heading, { color: palette.text }]}>Reconnecting…</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>Picking up your study room where you left off.</Text>
          <ActivityIndicator size="large" color="#14b8a6" style={{ marginVertical: 20 }} />
        </> : <>
          <Text style={[styles.heading, { color: palette.text }]}>Before you join</Text>
          <Text style={[styles.subtitle, { color: palette.muted }]}>Camera and microphone are off by default. Enable them only when you’re ready; you can also join to listen.</Text>
          <View style={styles.option}><Text style={{ color: palette.text }}>Start with camera</Text><Switch accessibilityLabel="Start with camera" value={camera} onValueChange={setCamera} trackColor={{ true: '#14b8a6' }} /></View>
          <View style={styles.option}><Text style={{ color: palette.text }}>Start with microphone</Text><Switch accessibilityLabel="Start with microphone" value={microphone} onValueChange={setMicrophone} trackColor={{ true: '#14b8a6' }} /></View>
          <Text style={[styles.heading, { color: palette.text }]}>Join a friend’s session</Text>
          <TextInput accessibilityLabel="Study invitation link" placeholder="Paste your invitation link" placeholderTextColor={palette.muted} value={invite} onChangeText={setInvite} autoCapitalize="none" autoCorrect={false} style={[styles.input, { borderColor: palette.border, color: palette.text }]} />
          <TouchableOpacity disabled={study.busy || !invite.trim()} onPress={() => { void enter(false); }} style={[buttonStyle, !invite.trim() && { opacity: 0.5 }]}><Text style={styles.buttonText}>{study.busy ? 'Connecting…' : 'Join study room'}</Text></TouchableOpacity>
          <Text style={[styles.heading, { color: palette.text }]}>Or create your own room</Text>
          <TextInput accessibilityLabel="Study room name" placeholder="What are you studying?" placeholderTextColor={palette.muted} value={name} onChangeText={setName} maxLength={80} style={[styles.input, { borderColor: palette.border, color: palette.text }]} />
          <View style={styles.option}><Text style={{ color: palette.text }}>List publicly for anyone to join</Text><Switch accessibilityLabel="List publicly for anyone to join" value={listPublicly} onValueChange={setListPublicly} trackColor={{ true: '#14b8a6' }} /></View>
          <TouchableOpacity disabled={study.busy || !name.trim()} onPress={() => { void enter(true); }} style={[buttonStyle, !name.trim() && { opacity: 0.5 }]}><Text style={styles.buttonText}>Create study room</Text></TouchableOpacity>
          <Text style={[styles.note, { color: palette.muted }]}>The two-hour limit starts when the room is created. Late joiners share the remaining time. Video uses your internet data; low-bandwidth video is used by default.</Text>
          <Text style={[styles.heading, { color: palette.text }]}>Or jump straight in</Text>
          <TouchableOpacity disabled={study.busy} onPress={() => { void enterQuick(); }} style={buttonStyle}><Text style={styles.buttonText}>{study.busy ? 'Connecting…' : 'Start an open room now'}</Text></TouchableOpacity>
          <Text style={[styles.heading, { color: palette.text }]}>Open rooms right now</Text>
          {!openRooms.length
            ? <Text style={[styles.subtitle, { color: palette.muted }]}>No open rooms at the moment. Start one and others can join you.</Text>
            : openRooms.map(room => {
              const full = room.members >= room.maxParticipants;
              const mins = Math.max(0, Math.ceil((room.expiresAt - Date.now()) / 60000));
              const left = mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' : mins + 'm';
              return <View key={room.id} style={[styles.roomRow, { borderColor: palette.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.text, fontWeight: '700' }}>{room.name}</Text>
                  <Text style={{ color: palette.muted, fontSize: 12 }}>{room.locked ? 'Locked by host' : `${room.members}/${room.maxParticipants} studying · ends in ${left}`}</Text>
                </View>
                <TouchableOpacity disabled={study.busy || full || room.locked} onPress={() => { void enterOpen(room.id); }}
                  accessibilityLabel={'Join ' + room.name} style={[styles.joinButton, (study.busy || full || room.locked) && { opacity: 0.5 }]}>
                  <Text style={styles.joinButtonText}>{full ? 'Full' : room.locked ? 'Locked' : 'Join'}</Text>
                </TouchableOpacity>
              </View>;
            })}
        </>}
        {!!(message || (!study.room && study.error)) && <Text accessibilityRole="alert" style={{ color: '#ef4444', marginTop: 12 }}>{message || study.error}</Text>}
      </View>
    </ScrollView>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  page: { padding: 20, paddingBottom: 120, maxWidth: 700, width: '100%', alignSelf: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
  card: { padding: 24, borderRadius: 20, borderWidth: 1 },
  title: { fontSize: 30, fontWeight: '700', marginTop: 16, marginBottom: 10 },
  subtitle: { fontSize: 15, lineHeight: 23, marginBottom: 12 },
  heading: { fontSize: 17, fontWeight: '600', marginTop: 24, marginBottom: 12 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 8 },
  badge: { fontSize: 11, color: '#14b8a6', backgroundColor: 'rgba(20,184,166,0.1)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  option: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 6 },
  roomRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 8 },
  joinButton: { backgroundColor: '#14b8a6', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  joinButtonText: { color: '#042f2e', fontSize: 13, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, padding: 13, fontSize: 14, marginBottom: 12 },
  button: { padding: 15, borderRadius: 10, alignItems: 'center' },
  buttonText: { color: '#042f2e', fontSize: 14, fontWeight: '700' },
  note: { fontSize: 12, lineHeight: 19, marginTop: 14 },
});

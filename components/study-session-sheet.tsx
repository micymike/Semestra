/**
 * StudySessionSheet — live room: who is studying, for how long,
 * active/away, plus anon 1-1 academic DMs.
 *
 * Rules (Mkuu's spec): max 20 chars per message, max 5 messages per
 * person per DM thread, anonymous nicknames, academic-only.
 */
import React, { useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  MAX_DM_CHARS,
  MAX_DM_PER_PERSON,
  elapsedLabel,
  type HallDM,
  type StudyPeer,
} from '@/lib/study-hall';

interface Props {
  visible: boolean;
  onClose: () => void;
  nickname: string;
  peers: StudyPeer[];
  dms: Record<string, HallDM[]>;
  sendDM: (toSession: string, body: string) => Promise<string | null>;
  mySentTo: (peerSession: string) => number;
  dark?: boolean;
}

export function StudySessionSheet({ visible, onClose, nickname, peers, dms, sendDM, mySentTo, dark }: Props) {
  const [now, setNow] = useState(Date.now());
  const [activePeer, setActivePeer] = useState<StudyPeer | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  React.useEffect(() => {
    if (!visible) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [visible]);

  React.useEffect(() => {
    if (!visible) { setActivePeer(null); setDraft(''); setError(null); }
  }, [visible]);

  const thread: HallDM[] = activePeer ? (dms[activePeer.sessionId] ?? []) : [];
  const mineSent = activePeer ? mySentTo(activePeer.sessionId) : 0;
  const theirsSent = thread.filter((m) => !m.mine).length;
  const exhausted = mineSent >= MAX_DM_PER_PERSON;

  const onSend = async () => {
    if (!activePeer || sending) return;
    setError(null);
    setSending(true);
    try {
      const err = await sendDM(activePeer.sessionId, draft);
      if (err) setError(err);
      else setDraft('');
    } catch {
      // sendDM isn't supposed to throw (it returns error strings), but an
      // uncaught throw here would be an unhandled rejection → JS fatal in
      // release. Belt and suspenders.
      setError('Send failed — tap to retry.');
    } finally {
      setSending(false);
    }
  };

  const c = {
    bg: dark ? '#0B1512' : '#fff',
    card: dark ? '#122019' : '#f0fdfa',
    text: dark ? '#e6fffa' : '#11181C',
    muted: dark ? '#6b9e94' : '#5f6b6b',
    border: dark ? '#134e4a' : '#ccfbf1',
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.root, { backgroundColor: c.bg }]}>
        <View style={[styles.header, { borderBottomColor: c.border }]}>
          <View>
            <Text style={[styles.title, { color: c.text }]}>📚 Study Hall</Text>
            <Text style={[styles.sub, { color: c.muted }]}>
              {peers.length} studying now · you are {nickname || '…'}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Close study hall">
            <Text style={[styles.close, { color: c.muted }]}>✕</Text>
          </TouchableOpacity>
        </View>

        {activePeer ? (
          <View style={{ flex: 1 }}>
            <TouchableOpacity onPress={() => { setActivePeer(null); setDraft(''); setError(null); }} style={styles.backRow}>
              <Text style={[styles.back, { color: '#0F766E' }]}>‹ Back to room</Text>
              <Text style={[styles.sub, { color: c.muted }]}>
                {activePeer.nickname} · {activePeer.away ? 'away' : 'active'} · {mineSent}/{MAX_DM_PER_PERSON} sent
              </Text>
            </TouchableOpacity>
            <FlatList
              data={thread}
              keyExtractor={(m) => m.id}
              contentContainerStyle={styles.thread}
              ListEmptyComponent={
                <Text style={[styles.empty, { color: c.muted }]}>
                  Say hey — ask what they&apos;re learning. Short bursts only ({MAX_DM_CHARS} chars), {MAX_DM_PER_PERSON} each.
                </Text>
              }
              renderItem={({ item }) => (
                <View style={[styles.bubble, item.mine ? styles.mine : styles.theirs]}>
                  <Text style={styles.bubbleText}>{item.body}</Text>
                </View>
              )}
            />
            {theirsSent >= MAX_DM_PER_PERSON && mineSent >= MAX_DM_PER_PERSON ? (
              <Text style={[styles.cap, { color: c.muted }]}>Chat complete — 5 each. Start fresh next session. 🎓</Text>
            ) : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <View style={[styles.inputRow, { borderTopColor: c.border }]}>
              <TextInput
                value={draft}
                onChangeText={(t) => setDraft(t.slice(0, MAX_DM_CHARS))}
                placeholder={exhausted ? `That's your ${MAX_DM_PER_PERSON} — their turn` : `Hi (${MAX_DM_CHARS} chars max)…`}
                placeholderTextColor={c.muted}
                editable={!exhausted && !sending}
                style={[styles.input, { color: c.text, borderColor: c.border }]}
                maxLength={MAX_DM_CHARS}
                returnKeyType="send"
                onSubmitEditing={onSend}
              />
              <TouchableOpacity
                onPress={onSend}
                disabled={exhausted || sending || !draft.trim()}
                style={[styles.send, (exhausted || !draft.trim()) && styles.sendOff]}
              >
                <Text style={styles.sendText}>Send</Text>
              </TouchableOpacity>
            </View>
            <Text style={[styles.hint, { color: c.muted }]}>
              {draft.length}/{MAX_DM_CHARS} · academic only · no contacts/IDs
            </Text>
          </View>
        ) : (
          <FlatList
            data={peers}
            keyExtractor={(p) => p.sessionId}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: c.muted }]}>
                You&apos;re the first one here — stay on this screen and others studying will appear. 🌱
              </Text>
            }
            renderItem={({ item }) => {
              const threadLen = (dms[item.sessionId] ?? []).length;
              return (
                <View style={[styles.peer, { backgroundColor: c.card, borderColor: c.border }]}>
                  <Text style={styles.peerDot}>{item.away ? '🌙' : '🟢'}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.peerName, { color: c.text }]}>{item.nickname}</Text>
                    <Text style={[styles.sub, { color: c.muted }]}>
                      studying {elapsedLabel(item.startedAt, now)} · {item.away ? 'away' : 'active'}
                      {threadLen ? ` · 💬 ${threadLen}` : ''}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setActivePeer(item)}
                    style={styles.chatBtn}
                    accessibilityLabel={`Chat ${item.nickname}`}
                  >
                    <Text style={styles.chatBtnText}>Chat</Text>
                  </TouchableOpacity>
                </View>
              );
            }}
          />
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: 1 },
  title: { fontSize: 18, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 2 },
  close: { fontSize: 20, padding: 6 },
  list: { padding: 16, gap: 10 },
  peer: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1 },
  peerDot: { fontSize: 14 },
  peerName: { fontSize: 15, fontWeight: '700' },
  chatBtn: { backgroundColor: '#0F766E', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  chatBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  empty: { textAlign: 'center', marginTop: 32, fontSize: 14, lineHeight: 22, paddingHorizontal: 24 },
  backRow: { padding: 12, gap: 2 },
  back: { fontSize: 14, fontWeight: '700' },
  thread: { padding: 16, gap: 8, flexGrow: 1 },
  bubble: { maxWidth: '80%', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#0F766E' },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#e6f4f1' },
  bubbleText: { fontSize: 14 },
  cap: { textAlign: 'center', fontSize: 12, paddingVertical: 6 },
  error: { color: '#ef4444', textAlign: 'center', fontSize: 12, paddingVertical: 4 },
  inputRow: { flexDirection: 'row', gap: 8, padding: 12, borderTopWidth: 1, alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
  send: { backgroundColor: '#0F766E', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  sendOff: { opacity: 0.4 },
  sendText: { color: '#fff', fontWeight: '700' },
  hint: { textAlign: 'center', fontSize: 11, paddingBottom: 12 },
});

export default StudySessionSheet;

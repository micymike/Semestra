import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { IconSymbol } from '@/components/ui/icon-symbol';

export interface MatchCard {
  id: string;
  front: string;
  back: string;
}

interface Tile {
  key: string;
  cardId: string;
  text: string;
}

const PAIRS = 4;

/**
 * Match race (Oct 10) — Quizlet-style dessert for the flashcard loop.
 * 8 tiles, 4 pairs, tap-two-to-match. Timer + mistakes, best time per deck.
 */
export function MatchGame({
  cards,
  deckName,
  storageKey,
  onClose,
}: {
  cards: MatchCard[];
  deckName: string;
  storageKey: string;
  onClose: () => void;
}) {
  const tiles = useMemo<Tile[]>(() => {
    const pool = [...cards].sort(() => Math.random() - 0.5).slice(0, PAIRS);
    const strip = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    const list: Tile[] = [];
    pool.forEach((c, i) => {
      list.push({ key: `f-${i}`, cardId: c.id, text: strip(c.front) || '(front)' });
      list.push({ key: `b-${i}`, cardId: c.id, text: strip(c.back) || '(back)' });
    });
    return list.sort(() => Math.random() - 0.5);
  }, [cards, storageKey]);

  const [open, setOpen] = useState<string[]>([]);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [moves, setMoves] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const [newBest, setNewBest] = useState(false);
  const lock = useRef(false);
  const timer = useRef<any>(null);

  useEffect(() => {
    AsyncStorage.getItem(`match-best-${storageKey}`).then((v) => {
      if (v) setBest(Number(v));
    }).catch(() => {});
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, [storageKey]);

  const done = tiles.length > 0 && matched.size >= tiles.length / 2;

  useEffect(() => {
    if (done) {
      if (timer.current) clearInterval(timer.current);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (best == null || elapsed < best) {
        setNewBest(true);
        setBest(elapsed);
        AsyncStorage.setItem(`match-best-${storageKey}`, String(elapsed)).catch(() => {});
      }
    }
  }, [done]);

  const tap = (t: Tile) => {
    if (matched.has(t.cardId) || open.includes(t.key) || lock.current || done) return;
    if (startedAtRef.current == null) {
      startedAtRef.current = Date.now();
      timer.current = setInterval(() => {
        setElapsed(Math.floor((Date.now() - (startedAtRef.current ?? Date.now())) / 1000));
      }, 500);
    }
    Haptics.selectionAsync().catch(() => {});
    const next = [...open, t.key];
    setOpen(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = next.map((k) => tiles.find((x) => x.key === k)!);
      if (a.cardId === b.cardId) {
        setMatched((prev) => new Set(prev).add(a.cardId));
        setOpen([]);
      } else {
        lock.current = true;
        setTimeout(() => {
          setOpen([]);
          lock.current = false;
        }, 650);
      }
    }
  };

  const startedAtRef = useRef<number | null>(null);

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Match race</Text>
          <Text style={styles.sub} numberOfLines={1}>{deckName}</Text>
        </View>
        <View style={styles.stats}>
          <Text style={styles.stat}>{fmt(elapsed)}</Text>
          <Text style={styles.statSub}>{moves} moves{best != null ? ` • best ${fmt(best)}` : ''}</Text>
        </View>
        <TouchableOpacity onPress={onClose} hitSlop={10} style={styles.x}>
          <IconSymbol name="xmark" size={18} color="#9ca3af" />
        </TouchableOpacity>
      </View>

      {done ? (
        <View style={styles.win}>
          <IconSymbol name="checkmark.circle.fill" size={40} color="#10b981" />
          <Text style={styles.winTitle}>{fmt(elapsed)} — cleared!</Text>
          <Text style={styles.winSub}>
            {moves} moves{moves <= PAIRS + 1 ? ' — flawless memory' : moves <= PAIRS + 4 ? ' — sharp' : ' — good grind'}
            {newBest ? ' • new best!' : ''}
          </Text>
          <TouchableOpacity style={styles.again} onPress={onClose}>
            <Text style={styles.againText}>Back to decks</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.grid}>
          {tiles.map((t) => {
            const faceUp = open.includes(t.key) || matched.has(t.cardId);
            const isMatched = matched.has(t.cardId);
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.tile, faceUp && styles.tileUp, isMatched && styles.tileDone]}
                onPress={() => tap(t)}
                activeOpacity={0.85}
                disabled={isMatched}
              >
                <Text style={[styles.tileText, !faceUp && styles.tileHidden]} numberOfLines={4}>
                  {faceUp ? t.text : '?'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
      <Text style={styles.hint}>Tap two tiles that belong together.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  title: { color: '#fff', fontSize: 18, fontWeight: '800' },
  sub: { color: '#4b5563', fontSize: 11, marginTop: 2 },
  stats: { alignItems: 'flex-end' },
  stat: { color: '#10b981', fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statSub: { color: '#4b5563', fontSize: 10 },
  x: { padding: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    flexBasis: '23%', flexGrow: 1, minHeight: 86, borderRadius: 10,
    borderWidth: 1, borderColor: '#1b2b25', backgroundColor: '#101614',
    alignItems: 'center', justifyContent: 'center', padding: 6,
  },
  tileUp: { backgroundColor: '#0b1512', borderColor: 'rgba(16,185,129,0.5)' },
  tileDone: { backgroundColor: 'rgba(16,185,129,0.12)', borderColor: '#10b981' },
  tileText: { color: '#e5e7eb', fontSize: 11, textAlign: 'center', lineHeight: 15 },
  tileHidden: { color: '#10b981', fontSize: 22, fontWeight: '800' },
  win: { alignItems: 'center', paddingVertical: 20 },
  winTitle: { color: '#fff', fontSize: 20, fontWeight: '800', marginTop: 10 },
  winSub: { color: '#9ca3af', fontSize: 13, marginTop: 6 },
  again: { backgroundColor: '#10b981', borderRadius: 10, paddingVertical: 12, paddingHorizontal: 24, marginTop: 14 },
  againText: { color: '#04110b', fontWeight: '800', fontSize: 14 },
  hint: { color: '#4b5563', fontSize: 11, textAlign: 'center', marginTop: 12 },
});

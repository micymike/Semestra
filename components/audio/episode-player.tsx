import { createElement, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Audio } from 'expo-av';
import { IconSymbol } from '@/components/ui/icon-symbol';

const RATES = [1, 1.25, 1.5, 2];

/**
 * Semestra-styled episode player (Oct 10).
 * Web: hidden <audio> + custom UI (seekable). Native: expo-av + progress UI.
 */
export function EpisodePlayer({ url }: { url: string }) {
  const isWeb = Platform.OS === 'web';
  const audioRef = useRef<any>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [rateIdx, setRateIdx] = useState(0);
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const rate = RATES[rateIdx];

  // Web wiring (native <audio> hidden; UI is ours).
  useEffect(() => {
    if (!isWeb) return;
    const el = audioRef.current;
    if (!el || !el.addEventListener) return;
    const onTime = () => setPos(el.currentTime || 0);
    const onMeta = () => setDur(el.duration || 0);
    const onEnd = () => setPlaying(false);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('ended', onEnd);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('ended', onEnd);
    };
  }, [isWeb, url]);

  useEffect(() => {
    return () => {
      sound?.unloadAsync().catch(() => {});
    };
  }, [sound]);

  const toggle = async () => {
    if (isWeb) {
      const el = audioRef.current;
      if (!el) return;
      if (playing) {
        el.pause();
        setPlaying(false);
      } else {
        el.playbackRate = rate;
        await el.play().catch(() => {});
        setPlaying(true);
      }
      return;
    }
    try {
      if (sound) {
        if (playing) {
          await sound.pauseAsync();
          setPlaying(false);
        } else {
          await sound.setRateAsync(rate, true);
          await sound.playAsync();
          setPlaying(true);
        }
        return;
      }
      const { sound: s } = await Audio.Sound.createAsync(
        { uri: url },
        { rate, shouldPlay: true, progressUpdateIntervalMillis: 500 },
      );
      setSound(s);
      setPlaying(true);
      s.setOnPlaybackStatusUpdate((st: any) => {
        if (st?.positionMillis != null) setPos(st.positionMillis / 1000);
        if (st?.durationMillis != null) setDur(st.durationMillis / 1000);
        if (st?.didJustFinish) setPlaying(false);
      });
    } catch {
      setPlaying(false);
    }
  };

  const cycleRate = async () => {
    const next = (rateIdx + 1) % RATES.length;
    setRateIdx(next);
    if (isWeb && audioRef.current) audioRef.current.playbackRate = RATES[next];
    if (!isWeb && sound && playing) {
      await sound.setRateAsync(RATES[next], true).catch(() => {});
    }
  };

  const seekTo = async (ratio: number) => {
    const target = Math.max(0, Math.min(0.999, ratio)) * dur;
    if (isWeb && audioRef.current) {
      audioRef.current.currentTime = target;
      setPos(target);
    } else if (sound) {
      await sound.setPositionAsync(target * 1000).catch(() => {});
    }
  };

  const fmt = (s: number) => {
    const v = Math.max(0, Math.floor(s || 0));
    return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
  };

  return (
    <View style={styles.wrap}>
      {isWeb &&
        createElement('audio', {
          ref: (el: any) => {
            audioRef.current = el;
          },
          src: url,
          preload: 'metadata',
          style: { display: 'none' },
        } as any)}
      <View style={styles.row}>
        <TouchableOpacity style={styles.playBtn} onPress={toggle} activeOpacity={0.8}>
          <IconSymbol name={playing ? 'pause.fill' : 'play.fill'} size={22} color="#059669" />
        </TouchableOpacity>
        <View style={styles.mid}>
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={(e: any) => {
              // Web: tap-to-seek via offsetX; native: display-only bar.
              const x = e?.nativeEvent?.offsetX ?? e?.nativeEvent?.locationX;
              const w = e?.currentTarget?.offsetWidth;
              if (x != null && w) seekTo(x / w);
            }}
            style={styles.barTouch}
          >
            <View style={styles.bar}>
              <View style={[styles.fill, { width: `${dur > 0 ? Math.min(100, (pos / dur) * 100) : 0}%` }]} />
            </View>
          </TouchableOpacity>
          <View style={styles.times}>
            <Text style={styles.time}>{fmt(pos)}</Text>
            <Text style={styles.time}>{fmt(dur)}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.rateBtn} onPress={cycleRate} activeOpacity={0.8}>
          <Text style={styles.rateText}>{rate}x</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  playBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#10b981',
    alignItems: 'center', justifyContent: 'center',
  },
  mid: { flex: 1 },
  barTouch: { paddingVertical: 6 },
  bar: { height: 5, borderRadius: 3, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  fill: { height: 5, borderRadius: 3, backgroundColor: '#10b981' },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 3 },
  time: { color: '#4B5563', fontSize: 11, fontVariant: ['tabular-nums'] },
  rateBtn: {
    minWidth: 44, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 8,
    borderWidth: 1, borderColor: '#E5E7EB', alignItems: 'center',
  },
  rateText: { color: '#d1fae5', fontSize: 12, fontWeight: '800' },
});

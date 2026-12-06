import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import type { WrapSnapshot } from '@/lib/wrap-service';

export const WRAP_COLORS = {
  teal: { background: '#073F3A', ink: '#FFFFFF', secondary: '#D1E9DF', highlight: '#F4C76A' },
  amber: { background: '#F4C76A', ink: '#073F3A', secondary: '#28493E', highlight: '#073F3A' },
  lilac: { background: '#B7AAE8', ink: '#242342', secondary: '#373255', highlight: '#073F3A' },
};
type Card = WrapSnapshot['cards'][number];

export function WrapStoryCard({ card, paused, reducedMotion, onNext, onPrevious, onHold }: {
  card: Card; paused: boolean; reducedMotion: boolean; onNext: () => void; onPrevious: () => void; onHold: (held: boolean) => void;
}) {
  const palette = WRAP_COLORS[card.accent];
  const reveal = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const float = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(reducedMotion ? 1 : 0)).current;
  const heldLong = useRef(false);
  const [width, setWidth] = useState(300);

  useEffect(() => {
    reveal.setValue(reducedMotion ? 1 : 0); pop.setValue(reducedMotion ? 1 : 0);
    if (reducedMotion) return;
    const animation = Animated.parallel([
      Animated.timing(reveal, { toValue: 1, duration: 550, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.sequence([Animated.delay(180), Animated.spring(pop, { toValue: 1, friction: 5, tension: 65, useNativeDriver: true })]),
    ]);
    animation.start();
    return () => animation.stop();
  }, [card.id, pop, reducedMotion, reveal]);
  useEffect(() => {
    if (reducedMotion || paused) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(float, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(float, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [float, paused, reducedMotion]);

  const scene = card.scene ?? (card.id === 'notes' ? 'stack' : 'burst');
  const glyph = card.glyph ?? (card.id === 'opening' ? '✦' : '↗');
  return <Pressable testID="wrap-story-surface" accessible={false} delayLongPress={220}
    onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    onPressIn={() => { heldLong.current = false; onHold(true); }} onPressOut={() => onHold(false)}
    onLongPress={() => { heldLong.current = true; }}
    onPress={(event) => { if (!heldLong.current) { if (event.nativeEvent.locationX < width / 3) onPrevious(); else onNext(); } }}
    style={styles.surface}>
    <View pointerEvents="none" style={styles.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.halo, { borderColor: palette.highlight, transform: [{ rotate: float.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '12deg'] }) }, { scale: float.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.04] }) }] }]} />
      {scene === 'stack' && [0, 1, 2].map((i) => <Animated.View key={i} style={[styles.note, { backgroundColor: i === 1 ? '#F9F5E9' : '#B7AAE8', transform: [{ rotate: (i * 10 - 15) + 'deg' }, { translateY: float.interpolate({ inputRange: [0, 1], outputRange: [i * 7, i * 7 - 10] }) }] }]}><View style={styles.noteLine} /><View style={styles.noteLine} /><View style={[styles.noteLine, { width: 65 }]} /></Animated.View>)}
      {scene === 'cassette' && <View style={[styles.cassette, { backgroundColor: '#B7AAE8' }]}><View style={styles.tape}><Text style={styles.reels}>◉ ━ ◉</Text></View><Text style={styles.tapeLabel}>YOUR NOTES: THE SHOW</Text></View>}
      {scene === 'clock' && <View style={[styles.clock, { backgroundColor: '#F9F5E9' }]}><Text style={styles.clockFace}>12</Text><View style={styles.clockHand} /><View style={styles.clockHandSmall} /><View style={styles.clockDot} /></View>}
      {!['stack', 'cassette', 'clock'].includes(scene) && <Animated.View style={[styles.glyphDisk, { backgroundColor: palette.highlight, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] }) }, { rotate: float.interpolate({ inputRange: [0, 1], outputRange: ['-12deg', '8deg'] }) }] }]}><Text style={[styles.glyph, { color: palette.background }]}>{glyph}</Text></Animated.View>}
      {[0, 1, 2, 3, 4, 5].map((i) => <Animated.Text key={i} style={[styles.spark, { color: palette.ink, left: (i % 3) * 100 + 8, top: Math.floor(i / 3) * 120 + (i % 2) * 20, transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, i % 2 ? -12 : 10] }) }, { rotate: (i * 35) + 'deg' }] }]}>{i % 2 ? '✧' : '✦'}</Animated.Text>)}
      {card.id === 'opening' && <Text style={[styles.year, { color: palette.ink }]}>26</Text>}
    </View>
    <Animated.View style={{ opacity: reveal, transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }] }}>
      <Text style={[styles.eyebrow, { color: palette.secondary }]}>{card.eyebrow}</Text>
      {!!card.value && <Animated.Text style={[styles.value, { color: palette.ink, fontSize: card.id === 'appTime' ? 62 : 90, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }) }] }]}>{card.value}</Animated.Text>}
      {!!card.caption && <Text style={[styles.caption, { color: palette.secondary }]}>{card.caption}</Text>}
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.headline, { color: palette.ink }]}>{card.headline}</Text>
      <Text style={[styles.body, { color: palette.secondary }]}>{card.body}</Text>
    </Animated.View>
    <Animated.View style={[styles.sticker, { backgroundColor: palette.highlight, transform: [{ rotate: float.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '3deg'] }) }, { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}><Text style={[styles.stickerText, { color: palette.background }]}>{card.sticker ?? 'YOUR KIND OF YEAR'}</Text></Animated.View>
  </Pressable>;
}

const styles = StyleSheet.create({
  surface: { paddingTop: 4, paddingBottom: 20 }, art: { height: 190, alignItems: 'center', justifyContent: 'center', marginBottom: 18, overflow: 'hidden' },
  halo: { position: 'absolute', width: 260, height: 155, borderRadius: 100, borderWidth: 3, borderStyle: 'dashed' },
  glyphDisk: { width: 128, height: 128, borderRadius: 30, alignItems: 'center', justifyContent: 'center' }, glyph: { fontSize: 94, fontWeight: '900', lineHeight: 110 }, spark: { position: 'absolute', fontSize: 24 },
  year: { position: 'absolute', fontSize: 154, fontWeight: '900', letterSpacing: -12 },
  note: { position: 'absolute', width: 128, height: 142, padding: 18, borderRadius: 5, justifyContent: 'center', gap: 10 }, noteLine: { width: 90, height: 5, backgroundColor: '#073F3A', opacity: 0.6, borderRadius: 2 },
  cassette: { width: 210, height: 135, borderRadius: 18, padding: 14, transform: [{ rotate: '-8deg' }] }, tape: { backgroundColor: '#073F3A', borderRadius: 12, padding: 8 }, reels: { color: '#F9F5E9', fontSize: 34, textAlign: 'center' }, tapeLabel: { fontSize: 10, fontWeight: '900', textAlign: 'center', marginTop: 15, color: '#073F3A' },
  clock: { width: 135, height: 135, borderRadius: 70, borderWidth: 6, borderColor: '#073F3A' }, clockFace: { position: 'absolute', top: 8, width: '100%', textAlign: 'center', fontWeight: '900', color: '#073F3A' }, clockHand: { position: 'absolute', width: 5, height: 42, left: 59, top: 20, backgroundColor: '#073F3A', borderRadius: 3 }, clockHandSmall: { position: 'absolute', width: 35, height: 5, top: 60, left: 60, backgroundColor: '#073F3A', transform: [{ rotate: '30deg' }] }, clockDot: { position: 'absolute', left: 55, top: 55, width: 12, height: 12, backgroundColor: '#F4C76A', borderRadius: 6 },
  eyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.8 }, value: { fontWeight: '900', letterSpacing: -4, marginTop: 12 }, caption: { fontSize: 10, fontWeight: '800', letterSpacing: 2, marginTop: 8, marginBottom: 15 },
  headline: { fontSize: 37, lineHeight: 43, fontWeight: '900', letterSpacing: -1.3 }, body: { fontSize: 16, lineHeight: 24, marginTop: 18, maxWidth: 480 }, sticker: { alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 12, marginTop: 25, borderRadius: 8 }, stickerText: { fontSize: 11, fontWeight: '900', letterSpacing: 1.4 },
});

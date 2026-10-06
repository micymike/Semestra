import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { ReviewRating } from '@/lib/flashcard-service';

/**
 * The four grading buttons — shared by FlashcardStudio and FlashcardViewer.
 *
 * Replaces Anki jargon (Again/Hard/Good/Easy) with words that say what the
 * student actually feels, keeps the SM-2 interval preview (that little
 * "when you'll see it again" number is the magic of spaced repetition), and
 * pops the XP earned so grading feels like scoring, not paperwork.
 */

export interface GradeAward {
  xp: number;
  multiplier: number;
  nonce: number; // changes on every grade to retrigger the pop animation
}

interface GradeButtonsProps {
  onGrade: (rating: ReviewRating) => void;
  award?: GradeAward | null;
  combo?: number;
  showHint?: boolean;
  disabled?: boolean;
}

const OPTIONS: {
  rating: ReviewRating;
  label: string;
  sub: string;
  color: string;
  bg: string;
}[] = [
  { rating: 0, label: 'Forgot', sub: '<1m', color: '#f87171', bg: 'rgba(239,68,68,0.12)' },
  { rating: 1, label: 'Nearly', sub: '~6m', color: '#fbbf24', bg: 'rgba(251,191,36,0.12)' },
  { rating: 2, label: 'Got it', sub: '~1d', color: '#10b981', bg: 'rgba(16,185,129,0.12)' },
  { rating: 3, label: 'Nailed it', sub: '~4d', color: '#3b82f6', bg: 'rgba(59,130,246,0.12)' },
];

export function GradeButtons({ onGrade, award, showHint, disabled }: GradeButtonsProps) {
  const popOpacity = useRef(new Animated.Value(0)).current;
  const popTranslate = useRef(new Animated.Value(12)).current;
  const [popText, setPopText] = useState('');

  // Retrigger the floating "+XP" pop whenever a new award lands.
  useEffect(() => {
    if (!award) return;
    setPopText(
      award.multiplier > 1
        ? `+${award.xp} XP  ×${award.multiplier} 🔥`
        : `+${award.xp} XP`,
    );
    popOpacity.setValue(0);
    popTranslate.setValue(12);
    Animated.parallel([
      Animated.timing(popOpacity, { toValue: 1, duration: 140, useNativeDriver: true }),
      Animated.timing(popTranslate, { toValue: -18, duration: 480, useNativeDriver: true }),
    ]).start(() => {
      Animated.timing(popOpacity, { toValue: 0, duration: 260, useNativeDriver: true }).start();
    });
  }, [award?.nonce]);

  const handlePress = (rating: ReviewRating) => {
    if (disabled) return;
    Haptics.selectionAsync().catch(() => {});
    onGrade(rating);
  };

  return (
    <View style={styles.wrap}>
      {showHint ? (
        <Text style={styles.hint}>
          How did it feel? Pick one — we&apos;ll bring each card back right before you&apos;d forget it.
        </Text>
      ) : null}

      <View style={styles.row}>
        {OPTIONS.map((opt) => (
          <TouchableOpacity
            key={opt.rating}
            style={[styles.btn, { backgroundColor: opt.bg, borderColor: opt.color + '55' }]}
            onPress={() => handlePress(opt.rating)}
            disabled={disabled}
            activeOpacity={0.8}
          >
            <Text style={[styles.label, { color: opt.color }]}>{opt.label}</Text>
            <Text style={styles.sub}>{opt.sub}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {popText ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.pop, { opacity: popOpacity, transform: [{ translateY: popTranslate }] }]}
        >
          <Text style={styles.popText}>{popText}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  hint: {
    color: '#9ca3af',
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginBottom: 10,
    paddingHorizontal: 8,
  },
  row: { flexDirection: 'row', gap: 8 },
  btn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  label: { fontSize: 13, fontWeight: '800' },
  sub: { fontSize: 10, fontWeight: '600', color: '#6b7280', marginTop: 2 },
  pop: {
    position: 'absolute',
    top: -34,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  popText: {
    color: '#fbbf24',
    fontSize: 16,
    fontWeight: '900',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});

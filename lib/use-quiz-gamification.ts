import { useEffect, useRef, useState } from 'react';
import { Animated } from 'react-native';

export function useQuizGamification() {
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [points, setPoints] = useState(0);
  const [feedback, setFeedback] = useState('');
  const [feedbackCorrect, setFeedbackCorrect] = useState(false);

  const streakRef = useRef(0);
  const streakAnim = useRef(new Animated.Value(1)).current;

  const handleAnswer = (correct: boolean) => {
    if (correct) {
      const nextStreak = streakRef.current + 1;
      const earned = 10 + streakRef.current * 2;
      streakRef.current = nextStreak;
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setPoints((p) => p + earned);
      setFeedbackCorrect(true);
      if (nextStreak >= 5) setFeedback(`🔥🔥🔥 On fire! +${earned} pts`);
      else if (nextStreak >= 3) setFeedback(`🔥🔥 ${nextStreak} streak! +${earned} pts`);
      else if (nextStreak === 2) setFeedback(`🔥 2 in a row! +${earned} pts`);
      else setFeedback(`✅ Correct! +${earned} pts`);
    } else {
      if (streakRef.current >= 3) setFeedback(`💔 Streak broken at ${streakRef.current}`);
      else setFeedback(`😅 Not quite — keep going!`);
      streakRef.current = 0;
      setStreak(0);
      setFeedbackCorrect(false);
    }
  };

  const reset = () => {
    streakRef.current = 0;
    setStreak(0);
    setBestStreak(0);
    setPoints(0);
    setFeedback('');
    setFeedbackCorrect(false);
  };

  const clearFeedback = () => {
    setFeedback('');
  };

  useEffect(() => {
    if (streak >= 2) {
      streakAnim.setValue(0.5);
      Animated.spring(streakAnim, {
        toValue: 1,
        useNativeDriver: true,
        friction: 4,
        tension: 200,
      }).start();
    }
  }, [streak]);

  const getPerformanceLabel = (correctCount: number, total: number) => {
    if (correctCount === total) return '🏆 Perfect score!';
    if (correctCount / total >= 0.8) return '🔥 Excellent!';
    if (correctCount / total >= 0.6) return '💪 Great effort!';
    return '📚 Keep practicing!';
  };

  return {
    streak,
    bestStreak,
    points,
    feedback,
    feedbackCorrect,
    streakAnim,
    handleAnswer,
    reset,
    clearFeedback,
    getPerformanceLabel,
  };
}
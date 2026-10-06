import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';

export function FeedbackToast({
  message,
  correct,
  visible = true,
}: {
  message: string;
  correct: boolean;
  visible?: boolean;
}) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (visible && message) {
      anim.setValue(0);
      Animated.spring(anim, {
        toValue: 1,
        useNativeDriver: true,
        friction: 8,
        tension: 100,
      }).start();
    }
  }, [message, visible]);
  if (!visible || !message) return null;
  return (
    <Animated.View
      style={[
        styles.toast,
        correct ? styles.correct : styles.wrong,
        {
          opacity: anim,
          transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }],
        },
      ]}
    >
      <Text style={styles.text}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8, marginBottom: 12 },
  correct: { backgroundColor: 'rgba(16,185,129,0.1)', borderWidth: 1, borderColor: 'rgba(16,185,129,0.2)' },
  wrong: { backgroundColor: 'rgba(239,68,68,0.08)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.15)' },
  text: { fontSize: 13, fontWeight: '700', color: '#d1d5db' },
});
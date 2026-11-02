import React, { useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";

// Claude-style spinner verbs shown while the AI is thinking
const THINKING_WORDS = [
  "Pondering",
  "Cogitating",
  "Contemplating",
  "Ruminating",
  "Percolating",
  "Combobulating",
  "Ideating",
  "Enchanting",
  "Philosophizing",
  "Conjuring",
  "Wrangling",
  "Marinating",
  "Brewing",
  "Incubating",
  "Flibbertigibbeting",
  "Reticulating splines",
  "Clauding",
  "Vibing",
];

interface ThinkingStatusProps {
  color?: string;
  fontSize?: number;
}

export function ThinkingStatus({ color = "#0F766E", fontSize = 13 }: ThinkingStatusProps) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 500);
    return () => clearInterval(id);
  }, []);

  const word = THINKING_WORDS[Math.floor(tick / 4) % THINKING_WORDS.length];
  const dots = ".".repeat((tick % 3) + 1);

  return (
    <Text style={[styles.text, { color, fontSize }]}>
      {word}
      <Text style={styles.dots}>{dots}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  dots: {
    opacity: 0.55,
    fontWeight: "700",
  },
});

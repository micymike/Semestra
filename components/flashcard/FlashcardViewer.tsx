import { Flashcard, FlashcardSession, FlashcardStep, ReviewRating } from '@/types/flashcard.types';
import { queryAI } from '@/lib/services/ai-service';
import { renderLatex } from '@/lib/latex-renderer';
import { MarkdownText } from '@/components/markdown-text';
import { ThinkingStatus } from '@/components/ai/thinking-status';
import { GradeButtons, type GradeAward } from '@/components/flashcard/GradeButtons';
import { GamificationService, gradeCard, levelProgress, type SessionAward } from '@/lib/gamification';
import * as Haptics from 'expo-haptics';

import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconSymbol } from '../ui/icon-symbol';

const { width } = Dimensions.get('window');

interface FlashcardViewerProps {
  session: FlashcardSession;
  onClose: () => void;
  onComplete: () => void;
}

export function FlashcardViewer({ session, onClose, onComplete }: FlashcardViewerProps) {
  const [step, setStep] = useState<FlashcardStep>('picker');
  const [selectedCount, setSelectedCount] = useState<number>(Math.min(5, session.cards.length));
  const [sessionCards, setSessionCards] = useState<Flashcard[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [explanation, setExplanation] = useState<string>('');
  const [isExplaining, setIsExplaining] = useState(false);
  const [explanationVisible, setExplanationVisible] = useState(false);
  const [mcqSelected, setMcqSelected] = useState(-1);
  const [mcqLocked, setMcqLocked] = useState(false);
  const [typedAnswer, setTypedAnswer] = useState('');
  // gamification
  const [sessionXp, setSessionXp] = useState(0);
  const [combo, setCombo] = useState(0);
  const [popAward, setPopAward] = useState<GradeAward | null>(null);
  const [sessionAward, setSessionAward] = useState<SessionAward | null>(null);
  const [showHint, setShowHint] = useState(false);
  const sessionXpRef = useRef(0);
  const comboRef = useRef(0);
  const bestComboRef = useRef(0);
  const hintSeenRef = useRef(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    GamificationService.wasHintSeen()
      .then((seen) => {
        hintSeenRef.current = seen;
        setShowHint(!seen);
      })
      .catch(() => {});
  }, []);

  // animations
  const revealAnim = useRef(new Animated.Value(0)).current;
  const cardSlide = useRef(new Animated.Value(0)).current;
  const celebAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  const countOptions = [
    ...([5, 6, 7, 8, 9, 10].filter(n => n <= session.cards.length)),
    session.cards.length > 10 ? session.cards.length : null,
  ].filter((v): v is number => v !== null).filter((v, i, a) => a.indexOf(v) === i);

  const startSession = () => {
    const shuffled = [...session.cards].sort(() => Math.random() - 0.5).slice(0, selectedCount);
    setSessionCards(shuffled);
    setCurrentIndex(0);
    setRevealed(false);
    setCorrectCount(0);
    setSessionXp(0);
    setCombo(0);
    setSessionAward(null);
    sessionXpRef.current = 0;
    comboRef.current = 0;
    bestComboRef.current = 0;
    revealAnim.setValue(0);
    cardSlide.setValue(0);
    Animated.spring(progressAnim, { toValue: 1 / selectedCount, useNativeDriver: false }).start();
    setStep("session");
  };

  const handleReveal = () => {
    setRevealed(true);
    Animated.spring(revealAnim, { toValue: 1, useNativeDriver: true, friction: 8 }).start();
  };

  const getExplanation = async () => {
    const current = sessionCards[currentIndex];
    if (!current) return;

    setIsExplaining(true);
    setExplanationVisible(false);

    try {
      const prompt = `You are an expert educator. Please provide a detailed explanation for the following flashcard answer:

Question: ${current.question}
Answer: ${current.answer}

Your explanation should:
1. Break down the concept in simple, clear terms
2. Provide at least 2 real-world examples or scenarios where this concept applies
3. Explain why this concept is important in practical terms
4. Use analogies or comparisons to help with understanding
5. Keep it concise but thorough (150-250 words)

Focus on making the explanation practical and relatable for someone learning this concept.`;

      const response = await queryAI(prompt, {
        unitName: 'Flashcard Study',
        unitId: 'flashcard',
        conversationHistory: [],
        vaultContext: '',
        searchScope: ['general'],
        query: prompt,
      });

      setExplanation(response);
      setExplanationVisible(true);
    } catch (error) {
      console.error('Error getting explanation:', error);
      setExplanation('Unable to generate explanation. Please try again.');
      setExplanationVisible(true);
    } finally {
      setIsExplaining(false);
    }
  };

  const handleGrade = async (rating: ReviewRating) => {
    // Gamification: XP + combo bookkeeping (refs are the source of truth for
    // the final award — state updates are async).
    const graded = gradeCard(rating, comboRef.current);
    comboRef.current = graded.newCombo;
    bestComboRef.current = Math.max(bestComboRef.current, graded.newCombo);
    sessionXpRef.current += graded.xp;
    setCombo(graded.newCombo);
    setSessionXp(sessionXpRef.current);
    setPopAward({ xp: graded.xp, multiplier: graded.multiplier, nonce: Date.now() });
    if (graded.multiplier > 1) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    if (!hintSeenRef.current) {
      hintSeenRef.current = true;
      setShowHint(false);
      GamificationService.markHintSeen().catch(() => {});
    }

    if (rating >= 2) setCorrectCount(c => c + 1);
    const nextIndex = currentIndex + 1;
    const finishing = nextIndex >= sessionCards.length;

    if (finishing) {
      try {
        const award = await GamificationService.awardSession(
          sessionXpRef.current,
          bestComboRef.current,
        );
        setSessionAward(award);
      } catch (e) {
        console.error('[FlashcardViewer] XP award failed:', e);
        // Still show the XP/level block with lifetime state unknown (0).
        setSessionAward({
          xpEarned: sessionXpRef.current,
          totalXp: 0,
          ...levelProgress(0),
          leveledUp: false,
          newBestCombo: false,
          bestCombo: bestComboRef.current,
        });
      }
    }

    // Reset explanation and card-specific state when moving to next card
    setExplanation('');
    setExplanationVisible(false);
    setIsExplaining(false);
    setMcqSelected(-1);
    setMcqLocked(false);
    setTypedAnswer('');

    // slide card out
    Animated.timing(cardSlide, { toValue: -400, duration: 240, useNativeDriver: true }).start(() => {
      if (finishing) {
        // celebrate
        setStep("complete");
        Animated.spring(celebAnim, { toValue: 1, friction: 5, useNativeDriver: true }).start();
      } else {
        setCurrentIndex(nextIndex);
        setRevealed(false);
        revealAnim.setValue(0);
        cardSlide.setValue(400);
        Animated.spring(cardSlide, { toValue: 0, friction: 8, useNativeDriver: true }).start();
        Animated.spring(progressAnim, {
          toValue: (nextIndex + 1) / sessionCards.length,
          useNativeDriver: false,
        }).start();
      }
    });
  };

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  // ── Picker Screen ────────────────────────────────────────────────────────
  if (step === "picker") {
    return (
      <View style={fcStyles.overlay}>
        <View style={[fcStyles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          {/* Handle */}
          <View style={fcStyles.handle} />

          {/* Header */}
          <View style={fcStyles.pickerHeader}>
            <View style={fcStyles.pickerIconWrap}>
              <IconSymbol name="rectangle.stack.fill" size={18} color="#10b981" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={fcStyles.pickerTitle}>Flashcard Session</Text>
              <Text style={fcStyles.pickerSub} numberOfLines={1}>{session.sourceFileName}</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <IconSymbol name="xmark.circle.fill" size={22} color="#374151" />
            </TouchableOpacity>
          </View>

          {/* Card count total */}
          <View style={fcStyles.totalBadge}>
            <IconSymbol name="doc.text.fill" size={12} color="#10b981" />
            <Text style={fcStyles.totalBadgeText}>{session.cards.length} flashcards generated</Text>
          </View>

          {/* How many? */}
          <Text style={fcStyles.pickLabel}>How many cards to study?</Text>
          <View style={fcStyles.countGrid}>
            {countOptions.map(n => (
              <TouchableOpacity
                key={n}
                style={[fcStyles.countBtn, selectedCount === n && fcStyles.countBtnActive]}
                onPress={() => setSelectedCount(n)}
                activeOpacity={0.75}
              >
                <Text style={[fcStyles.countBtnNum, selectedCount === n && fcStyles.countBtnNumActive]}>
                  {n === session.cards.length && n > 10 ? "All" : n}
                </Text>
                <Text style={[fcStyles.countBtnLabel, selectedCount === n && fcStyles.countBtnLabelActive]}>
                  {n === 1 ? "card" : "cards"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={fcStyles.pickerHint}>
            Cards will be shuffled for every session
          </Text>

          {/* Start button */}
          <TouchableOpacity style={fcStyles.startBtn} onPress={startSession} activeOpacity={0.85}>
            <LinearGradient colors={["#10b981", "#059669"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={fcStyles.startBtnGrad}>
              <IconSymbol name="play.fill" size={14} color="#000000" />
              <Text style={fcStyles.startBtnText}>Start Session</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Complete Screen ──────────────────────────────────────────────────────
  if (step === "complete") {
    const pct = Math.round((correctCount / sessionCards.length) * 100);
    const isGreat = pct >= 80;
    const isGood = pct >= 50;
    const resultIcon = isGreat
      ? { name: "star" as const, color: "#fbbf24" }
      : isGood
      ? { name: "arrow.up" as const, color: "#10b981" }
      : { name: "clock" as const, color: "#6b7280" };
    const headline = isGreat
      ? "You absolutely crushed it!"
      : isGood
      ? "Solid work, keep it up!"
      : "Keep grinding — you've got this!";
    const subline = isGreat
      ? "Your brain is basically a library at this point."
      : isGood
      ? "More reps and you'll be unstoppable."
      : "Every study session gets you closer to the top.";

    return (
      <View style={fcStyles.overlay}>
        <Animated.View
          style={[
            fcStyles.sheet,
            { paddingBottom: insets.bottom + 24 },
            { transform: [{ scale: celebAnim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] },
            { opacity: celebAnim },
          ]}
        >
          <View style={fcStyles.handle} />
          <View style={fcStyles.completeContent}>
            {/* Result icon */}
            <View style={fcStyles.completeEmojiWrap}>
              <IconSymbol name={resultIcon.name} size={44} color={resultIcon.color} />
            </View>

            <Text style={fcStyles.completeHeadline}>{headline}</Text>
            <Text style={fcStyles.completeSubline}>{subline}</Text>

            {/* XP + level (gamification) */}
            {sessionAward && (
              <View style={fcStyles.completeGamified}>
                <Text style={fcStyles.completeXp}>+{sessionAward.xpEarned} XP</Text>
                {sessionAward.leveledUp && (
                  <View style={fcStyles.levelUpWrap}>
                    <Text style={fcStyles.levelUpText}>
                      LEVEL UP! Now Level {sessionAward.level} 🎉
                    </Text>
                  </View>
                )}
                <View style={fcStyles.levelRow}>
                  <Text style={fcStyles.levelLabel}>Lv {sessionAward.level}</Text>
                  <View style={fcStyles.levelTrack}>
                    <View
                      style={[
                        fcStyles.levelFill,
                        { width: `${Math.max(2, Math.round(sessionAward.progress * 100))}%` },
                      ]}
                    />
                  </View>
                  <Text style={fcStyles.levelLabel}>{sessionAward.xpToNextLevel} XP left</Text>
                </View>
              </View>
            )}

            {/* Score ring */}
            <View style={fcStyles.scoreRow}>
              <View style={[fcStyles.scoreCard, { borderColor: "rgba(16,185,129,0.3)" }]}>
                <Text style={fcStyles.scoreNum}>{correctCount}</Text>
                <Text style={fcStyles.scoreLabel}>Good</Text>
              </View>
              <View style={fcStyles.scoreDivider} />
              <View style={fcStyles.scoreCard}>
                <Text style={[fcStyles.scoreNum, { color: "#f87171" }]}>
                  {sessionCards.length - correctCount}
                </Text>
                <Text style={fcStyles.scoreLabel}>Again</Text>
              </View>
              <View style={fcStyles.scoreDivider} />
              <View style={[fcStyles.scoreCard, { borderColor: "rgba(251,191,36,0.3)" }]}>
                <Text style={[fcStyles.scoreNum, { color: "#fbbf24" }]}>{pct}%</Text>
                <Text style={fcStyles.scoreLabel}>Score</Text>
              </View>
            </View>

            {/* Buttons */}
            <TouchableOpacity style={fcStyles.startBtn} onPress={() => {
              setStep("picker");
              celebAnim.setValue(0);
            }} activeOpacity={0.85}>
              <LinearGradient colors={["#10b981", "#059669"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={fcStyles.startBtnGrad}>
                <IconSymbol name="arrow.clockwise" size={14} color="#000000" />
                <Text style={fcStyles.startBtnText}>Study Again</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={fcStyles.doneBtn} onPress={onComplete} activeOpacity={0.8}>
              <Text style={fcStyles.doneBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    );
  }

  // ── Session Screen ────────────────────────────────────────────────────────
  const current = sessionCards[currentIndex];
  const totalCards = sessionCards.length;

  return (
    <View style={fcStyles.overlay}>
      <View style={[fcStyles.sessionSheet, { paddingBottom: insets.bottom + 16 }]}>
        {/* Handle */}
        <View style={fcStyles.handle} />

        {/* Top bar */}
        <View style={fcStyles.sessionTopBar}>
          <TouchableOpacity
            onPress={() => {
              if (currentIndex > 0) {
                Alert.alert(
                  'End Session?',
                  'Your progress in this session will be lost. Are you sure?',
                  [
                    { text: 'Keep Studying', style: 'cancel' },
                    { text: 'End Session', style: 'destructive', onPress: onClose },
                  ]
                );
              } else {
                onClose();
              }
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={fcStyles.sessionCloseBtn}
          >
            <IconSymbol name="xmark" size={16} color="#f87171" />
          </TouchableOpacity>

          <Text style={fcStyles.sessionCounter}>
            {currentIndex + 1} <Text style={{ color: "#374151" }}>/ {totalCards}</Text>
          </Text>

          <View style={fcStyles.sessionScorePill}>
            <View style={fcStyles.sessionScoreDot} />
            <Text style={fcStyles.sessionScoreText}>
              {correctCount} correct{sessionXp > 0 ? `  ·  ⚡${sessionXp} XP` : ''}
              {combo >= 2 ? `  🔥×${combo}` : ''}
            </Text>
          </View>
        </View>

        {/* Progress bar */}
        <View style={fcStyles.progressTrack}>
          <Animated.View style={[fcStyles.progressFill, { width: progressWidth }]} />
        </View>

        {/* Card */}
        <Animated.View
          style={[
            fcStyles.card,
            { transform: [{ translateX: cardSlide }] },
          ]}
        >
          {/* Question side */}
          <View style={fcStyles.cardQuestion}>
            <View style={fcStyles.cardBadge}>
              <Text style={fcStyles.cardBadgeText}>
                {current.cardType === 'mcq' ? 'MULTIPLE CHOICE'
                  : current.cardType === 'cloze' ? 'FILL IN THE BLANK'
                  : current.cardType === 'type' ? 'TYPE THE ANSWER'
                  : 'QUESTION'}
              </Text>
            </View>

            {/* Cloze card — show text with blanks or filled in */}
            {current.cardType === 'cloze' && current.clozeText ? (
              <Text style={{ fontSize: 15, color: '#ffffff', lineHeight: 22, fontWeight: '600' }}>
                {revealed
                  ? renderLatex(current.clozeText.replace(/\{\{c\d+::(.*?)\}\}/g, '**$1**'))
                  : renderLatex(current.clozeText.replace(/\{\{c\d+::(.*?)\}\}/g, '_____'))}
              </Text>
            ) : (
              <MarkdownText
                text={renderLatex(current.question)}
                fontSize={15}
                color="#ffffff"
                lineHeight={22}
                style={fcStyles.cardQuestionText}
              />
            )}
          </View>

          {/* MCQ options */}
          {current.cardType === 'mcq' && current.options && (
            <View style={{ marginTop: 14, gap: 8 }}>
              {current.options.map((opt, i) => {
                const isCorrect = i === current.correctIndex;
                const isSelected = i === mcqSelected;
                return (
                  <TouchableOpacity
                    key={i}
                    style={[
                      fcStyles.mcqOption,
                      mcqLocked && isCorrect && { borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.1)' },
                      mcqLocked && isSelected && !isCorrect && { borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,0.1)' },
                    ]}
                    onPress={() => {
                      if (!mcqLocked) {
                        setMcqSelected(i);
                        setMcqLocked(true);
                        setRevealed(true);
                        Animated.spring(revealAnim, { toValue: 1, useNativeDriver: true, friction: 8 }).start();
                      }
                    }}
                  >
                    <Text style={[
                      { color: '#d1d5db', fontSize: 13 },
                      mcqLocked && isCorrect && { color: '#10b981' },
                      mcqLocked && isSelected && !isCorrect && { color: '#ef4444' },
                    ]}>
                      {String.fromCharCode(65 + i)}) {renderLatex(opt.replace(/^[A-Za-z][).]\s*/, ''))}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Type-the-answer input */}
          {current.cardType === 'type' && !revealed && (
            <View style={{ marginTop: 14, gap: 8 }}>
              <TextInput
                style={fcStyles.typeInput}
                placeholder="Type your answer..."
                placeholderTextColor="#4a4a4a"
                value={typedAnswer}
                onChangeText={setTypedAnswer}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={[fcStyles.revealBtn, !typedAnswer.trim() && { opacity: 0.5 }]}
                onPress={() => {
                  if (typedAnswer.trim()) {
                    setRevealed(true);
                    Animated.spring(revealAnim, { toValue: 1, useNativeDriver: true, friction: 8 }).start();
                  }
                }}
                disabled={!typedAnswer.trim()}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={["#10b981", "#059669"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={fcStyles.revealBtnGrad}
                >
                  <Text style={fcStyles.revealBtnText}>Submit Answer</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}

          {/* Answer side (revealed) — for basic, cloze, and type cards */}
          {revealed && current.cardType !== 'mcq' && (
            <Animated.View
              style={[
                fcStyles.cardAnswer,
                {
                  opacity: revealAnim,
                  transform: [{ translateY: revealAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
                },
              ]}
            >
              <View style={fcStyles.cardAnswerDivider} />
              <View style={fcStyles.cardAnswerBadge}>
                <IconSymbol name="checkmark.circle.fill" size={11} color="#10b981" />
                <Text style={fcStyles.cardAnswerBadgeText}>ANSWER</Text>
              </View>
              <MarkdownText
                text={renderLatex(current.answer)}
                fontSize={14}
                color="#d1fae5"
                lineHeight={20}
                style={fcStyles.cardAnswerText}
              />
              
              {/* Explanation Button */}
              <TouchableOpacity 
                style={fcStyles.explanationBtn} 
                onPress={getExplanation} 
                disabled={isExplaining}
                activeOpacity={0.8}
              >
                {isExplaining ? (
                  <View style={fcStyles.explanationLoading}>
                    <ThinkingStatus fontSize={12} />
                  </View>
                ) : (
                  <View style={fcStyles.explanationBtnContent}>
                    <IconSymbol name="lightbulb.fill" size={12} color="#3b82f6" />
                    <Text style={fcStyles.explanationBtnText}>Explain with examples</Text>
                  </View>
                )}
              </TouchableOpacity>

              {/* Explanation Display */}
              {explanationVisible && (
                <Animated.View style={fcStyles.explanationContainer}>
                  <View style={fcStyles.explanationHeader}>
                    <IconSymbol name="lightbulb.circle.fill" size={14} color="#3b82f6" />
                    <Text style={fcStyles.explanationHeaderText}>Explanation</Text>
                  </View>
                  <MarkdownText
                    text={renderLatex(explanation)}
                    fontSize={12}
                    color="#e0e0e0"
                    lineHeight={18}
                    style={fcStyles.explanationText}
                  />
                </Animated.View>
              )}
            </Animated.View>
          )}
        </Animated.View>

        {/* Actions — SM-2 Graded Review (Anki-style) */}
        {!revealed && (!current.cardType || current.cardType === 'basic' || current.cardType === 'cloze') ? (
          <TouchableOpacity style={fcStyles.revealBtn} onPress={handleReveal} activeOpacity={0.85}>
            <LinearGradient
              colors={["#10b981", "#059669"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={fcStyles.revealBtnGrad}
            >
              <IconSymbol name="eye.fill" size={15} color="#000000" />
              <Text style={fcStyles.revealBtnText}>Reveal Answer</Text>
            </LinearGradient>
          </TouchableOpacity>
        ) : revealed ? (
          <GradeButtons
            onGrade={handleGrade}
            award={popAward}
            showHint={showHint && currentIndex === 0}
          />
        ) : null}

        {/* End Session button — always visible */}
        <TouchableOpacity
          style={fcStyles.endSessionBtn}
          onPress={() => {
            if (currentIndex > 0) {
              Alert.alert(
                'End Session?',
                'Your progress in this session will be lost. Are you sure?',
                [
                  { text: 'Keep Studying', style: 'cancel' },
                  { text: 'End Session', style: 'destructive', onPress: onClose },
                ]
              );
            } else {
              onClose();
            }
          }}
          activeOpacity={0.8}
        >
          <IconSymbol name="stop.fill" size={12} color="#9ca3af" />
          <Text style={fcStyles.endSessionBtnText}>End Session</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Typing dots styles ────────────────────────────────────────────────────────
const fcStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.85)",
    justifyContent: "center",
    alignItems: "center",
  },
  handle: {
    width: 36, height: 4, borderRadius: 2,
    backgroundColor: "#1f2937",
    alignSelf: "center", marginBottom: 18,
  },

  // ── Picker ───────────────────────────────────────────────────────────────
  sheet: {
    backgroundColor: "#060606",
    borderRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 14,
    borderWidth: 1,
    borderColor: "#141414",
    width: '92%',
    maxWidth: 520,
    maxHeight: '88%',
  },
  pickerHeader: {
    flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16,
  },
  pickerIconWrap: {
    width: 40, height: 40, borderRadius: 13,
    backgroundColor: "rgba(16,185,129,0.1)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)", alignItems: "center", justifyContent: "center",
  },
  pickerTitle: { fontSize: 17, fontWeight: "700", color: "#f9fafb", letterSpacing: -0.3 },
  pickerSub: { fontSize: 11, color: "#4b5563", fontWeight: "500", marginTop: 1 },
  totalBadge: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "rgba(16,185,129,0.06)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 12,
    paddingVertical: 7, borderRadius: 10, alignSelf: "flex-start", marginBottom: 20,
  },
  totalBadgeText: { fontSize: 12, color: "#10b981", fontWeight: "600" },
  pickLabel: { fontSize: 11, color: "#4b5563", fontWeight: "700", letterSpacing: 1.2, marginBottom: 12 },
  countGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  countBtn: {
    width: (width - 40 - 24) / 3, backgroundColor: "#0c0c0c", borderRadius: 12,
    borderWidth: 1, borderColor: "#1c1c1c",
    paddingVertical: 12, alignItems: "center", gap: 2,
  },
  countBtnActive: {
    backgroundColor: "rgba(16,185,129,0.08)",
    borderColor: "#10b981",
  },
  countBtnNum: { fontSize: 22, fontWeight: "800", color: "#374151", letterSpacing: -1 },
  countBtnNumActive: { color: "#10b981" },
  countBtnLabel: { fontSize: 10, color: "#2d3748", fontWeight: "600" },
  countBtnLabelActive: { color: "#10b981" },
  pickerHint: { fontSize: 10, color: "#1f2937", fontWeight: "500", textAlign: "center", marginBottom: 18 },
  startBtn: { borderRadius: 14, overflow: "hidden" },
  startBtnGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 16,
  },
  startBtnText: { fontSize: 15, fontWeight: "800", color: "#000", letterSpacing: -0.2 },

  // ── Session ──────────────────────────────────────────────────────────────
  sessionSheet: {
    backgroundColor: "#060606",
    borderRadius: 26,
    paddingHorizontal: 20, paddingTop: 14,
    borderWidth: 1, borderColor: "#141414",
    width: '92%',
    maxWidth: 520,
    maxHeight: '88%',
    minHeight: 480,
  },
  sessionTopBar: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", marginBottom: 14,
  },
  sessionCloseBtn: {
    width: 32, height: 32, borderRadius: 10,
    backgroundColor: "rgba(248,113,113,0.08)", borderWidth: 1,
    borderColor: "rgba(248,113,113,0.2)",
    alignItems: "center", justifyContent: "center",
  },
  sessionCounter: { fontSize: 15, fontWeight: "800", color: "#f9fafb", letterSpacing: -0.3 },
  sessionScorePill: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 9,
    paddingVertical: 4, borderRadius: 7,
  },
  sessionScoreDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: "#10b981" },
  sessionScoreText: { fontSize: 11, color: "#10b981", fontWeight: "600" },
  progressTrack: {
    height: 3, backgroundColor: "#111", borderRadius: 2, marginBottom: 20, overflow: "hidden",
  },
  progressFill: { height: 3, backgroundColor: "#10b981", borderRadius: 2 },

  // Card
  card: {
    backgroundColor: "#0a0a0a", borderRadius: 18,
    borderWidth: 1, borderColor: "#1a1a1a",
    padding: 20, marginBottom: 18, minHeight: 180,
  },
  cardQuestion: {
    flex: 1,
  },
  cardBadge: {
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 9,
    paddingVertical: 3, borderRadius: 6, alignSelf: "flex-start", marginBottom: 14,
  },
  cardBadgeText: { fontSize: 9, color: "#10b981", fontWeight: "700", letterSpacing: 1.5 },
  cardQuestionText: { fontSize: 16, color: "#f9fafb", fontWeight: "600", lineHeight: 24, letterSpacing: -0.2 },
  cardAnswerDivider: { height: StyleSheet.hairlineWidth, backgroundColor: "#1f2937", marginVertical: 14 },
  cardAnswerBadge: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 9,
    paddingVertical: 3, borderRadius: 6, alignSelf: "flex-start", marginBottom: 10,
  },
  cardAnswerBadgeText: { fontSize: 9, color: "#10b981", fontWeight: "700", letterSpacing: 1.5 },
  cardAnswerText: { fontSize: 14, color: "#d1fae5", lineHeight: 22 },
  cardAnswer: {},

  // Explanation
  explanationBtn: {
    marginTop: 16, paddingVertical: 10, paddingHorizontal: 12,
    backgroundColor: "rgba(59,130,246,0.08)", borderWidth: 1,
    borderColor: "rgba(59,130,246,0.2)", borderRadius: 10,
    alignItems: "center", minHeight: 36,
  },
  explanationBtnContent: {
    flexDirection: "row", alignItems: "center", gap: 6,
  },
  explanationBtnText: { fontSize: 12, color: "#3b82f6", fontWeight: "600" },
  explanationLoading: {
    flexDirection: "row", alignItems: "center", gap: 8,
  },
  explanationContainer: {
    marginTop: 16, padding: 14,
    backgroundColor: "rgba(59,130,246,0.04)", borderWidth: 1,
    borderColor: "rgba(59,130,246,0.15)", borderRadius: 12,
  },
  explanationHeader: {
    flexDirection: "row", alignItems: "center", gap: 6,
    marginBottom: 8,
  },
  explanationHeaderText: { fontSize: 11, color: "#3b82f6", fontWeight: "700", letterSpacing: 0.5 },
  explanationText: { fontSize: 12, color: "#d1d5db", lineHeight: 18, fontWeight: "400" },

  // Reveal
  revealBtn: { borderRadius: 14, overflow: "hidden" },
  revealBtnGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 16,
  },
  revealBtnText: { fontSize: 15, fontWeight: "800", color: "#000" },

  // MCQ option
  mcqOption: {
    paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10,
    borderWidth: 1, borderColor: "#1c1c1c", backgroundColor: "#0c0c0c",
  },

  // Type answer input
  typeInput: {
    backgroundColor: '#111111', borderWidth: 1, borderColor: '#1f1f1f',
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
    color: '#ffffff', fontSize: 14,
  },

  // SM-2 Graded Review Buttons (Anki-style)
  gradeRow: { flexDirection: "row", gap: 8 },
  againBtn: {
    flex: 1, alignItems: "center", gap: 2,
    backgroundColor: "rgba(248,113,113,0.08)", borderWidth: 1,
    borderColor: "rgba(248,113,113,0.2)", borderRadius: 14, paddingVertical: 14,
  },
  againBtnText: { fontSize: 13, fontWeight: "700", color: "#f87171" },
  hardBtn: {
    flex: 1, alignItems: "center", gap: 2,
    backgroundColor: "rgba(251,191,36,0.08)", borderWidth: 1,
    borderColor: "rgba(251,191,36,0.2)", borderRadius: 14, paddingVertical: 14,
  },
  hardBtnText: { fontSize: 13, fontWeight: "700", color: "#fbbf24" },
  goodBtn: {
    flex: 1, alignItems: "center", gap: 2,
    backgroundColor: "rgba(16,185,129,0.08)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)", borderRadius: 14, paddingVertical: 14,
  },
  goodBtnText: { fontSize: 13, fontWeight: "700", color: "#10b981" },
  easyBtn: {
    flex: 1, alignItems: "center", gap: 2,
    backgroundColor: "rgba(59,130,246,0.08)", borderWidth: 1,
    borderColor: "rgba(59,130,246,0.2)", borderRadius: 14, paddingVertical: 14,
  },
  easyBtnText: { fontSize: 13, fontWeight: "700", color: "#3b82f6" },
  gradeSubText: { fontSize: 9, color: "#4b5563", fontWeight: "500" },
  endSessionBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, marginTop: 14, paddingVertical: 10,
    borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(255,255,255,0.03)",
  },
  endSessionBtnText: { fontSize: 12, color: "#9ca3af", fontWeight: "600" },

  // ── Complete ─────────────────────────────────────────────────────────────
  completeContent: { alignItems: "center", paddingTop: 10, paddingBottom: 8 },
  completeEmojiWrap: {
    width: 80, height: 80, borderRadius: 24,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", alignItems: "center",
    justifyContent: "center", marginBottom: 18,
  },
  completeEmoji: { fontSize: 40 },
  completeHeadline: {
    fontSize: 22, fontWeight: "800", color: "#f9fafb",
    textAlign: "center", letterSpacing: -0.5, marginBottom: 8,
  },
  completeSubline: {
    fontSize: 13, color: "#4b5563", textAlign: "center",
    lineHeight: 20, marginBottom: 24,
  },
  completeGamified: { alignSelf: "stretch", marginBottom: 20, alignItems: "center" },
  completeXp: {
    fontSize: 30, fontWeight: "900", color: "#fbbf24",
    marginBottom: 8, letterSpacing: -0.5,
  },
  levelUpWrap: {
    backgroundColor: "rgba(251,191,36,0.12)", borderWidth: 1,
    borderColor: "rgba(251,191,36,0.45)", borderRadius: 10,
    paddingHorizontal: 14, paddingVertical: 7, marginBottom: 10,
  },
  levelUpText: { color: "#fbbf24", fontWeight: "900", fontSize: 13 },
  levelRow: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch" },
  levelLabel: { color: "#9ca3af", fontSize: 10, fontWeight: "700", width: 62 },
  levelTrack: {
    flex: 1, height: 8, borderRadius: 4, backgroundColor: "#1f2937",
    overflow: "hidden",
  },
  levelFill: { height: "100%", borderRadius: 4, backgroundColor: "#10b981" },
  scoreRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#0a0a0a", borderWidth: 1, borderColor: "#1a1a1a",
    borderRadius: 16, padding: 18, gap: 0, marginBottom: 24, alignSelf: "stretch",
  },
  scoreCard: { flex: 1, alignItems: "center", gap: 4 },
  scoreNum: { fontSize: 26, fontWeight: "800", color: "#10b981", letterSpacing: -1 },
  scoreLabel: { fontSize: 10, color: "#4b5563", fontWeight: "600", letterSpacing: 0.5 },
  scoreDivider: { width: 1, height: 36, backgroundColor: "#1f2937" },
  doneBtn: {
    marginTop: 12, paddingVertical: 15, alignSelf: "stretch",
    borderRadius: 14, borderWidth: 1.5, borderColor: "rgba(16,185,129,0.4)",
    alignItems: "center", backgroundColor: "rgba(16,185,129,0.08)",
  },
  doneBtnText: { fontSize: 15, color: "#10b981", fontWeight: "700" },
});

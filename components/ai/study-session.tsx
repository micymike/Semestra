/**
 * StudySession — Guided Learning UI
 *
 * A structured tutoring experience with phases, hints, and mastery tracking.
 * Renders as a full-screen overlay within the AI tutor.
 */

import { useAuth } from '@/contexts/auth-context';
import { supabase } from '@/lib/supabase-client';
import {
  StudySession,
  StudyMessage,
  SessionPhase,
  StudyTopic,
  createSession,
  getTopicMastery,
  updateTopicMastery,
  saveSession,
  buildSessionSummary,
  SessionSummary,
} from '@/lib/study-session';
import { buildGuidedLearningPrompt } from '@/lib/guided-learning-prompt';
import { simpleFreeAI } from '@/lib/simple-free-ai';
import { MCQBlock, parseMCQ } from '@/components/ai/mcq-block';
import { MathVisualization } from '@/components/ai/math-visualization';
import { renderLatex } from '@/lib/latex-renderer';
import { BACKEND_URL } from '@/lib/api-config';
import { VisualPlan } from '@/lib/visual-plan';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,

} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width, height } = Dimensions.get('window');
const EM = '#10b981';

interface StudySessionProps {
  topic: StudyTopic;
  onClose: () => void;
  unitContext?: string;
  vaultContext?: string;
}

export function StudySessionUI({ topic, onClose, unitContext, vaultContext }: StudySessionProps) {
  const { user } = useAuth();

  const [session, setSession] = useState<StudySession | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showHintPanel, setShowHintPanel] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [planTopics, setPlanTopics] = useState<string[]>([]);

  const scrollRef = useRef<ScrollView>(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  // Initialize session
  useEffect(() => {
    initSession();
    Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true }).start();
  }, []);

  const initSession = async () => {
    const existing = user?.id ? await getTopicMastery(user.id, topic.id) : null;
    const newSession = createSession(topic, existing);
    setSession(newSession);

    // Start in plan phase — ask the LLM to generate a study plan
    setTimeout(() => sendTutorMessage(newSession), 500);
  };

  const sendTutorMessage = async (currentSession: StudySession) => {
    if (!user?.id) return;
    setSending(true);

    try {
      // Build the guided learning prompt
      const systemPrompt = buildGuidedLearningPrompt(currentSession, {
        unitContext,
        vaultContext,
        requestedHintLevel: currentSession.hintLevel > 0 ? currentSession.hintLevel : undefined,
        studentName: user?.user_metadata?.full_name,
      });

      const messagesForAI = [
        { role: 'system', content: systemPrompt },
        ...currentSession.messages.slice(-8).map((m) => ({
          role: m.role === 'tutor' ? 'assistant' : 'user',
          content: m.content,
        })),
      ];

      const rawResponse = await simpleFreeAI.chatCompletion(messagesForAI, 'general', {
        temperature: 0.7,
        maxTokens: 4000,
      });

      // Handle response format — could be string or object with .content
      const response = typeof rawResponse === 'string'
        ? rawResponse
        : rawResponse?.choices?.[0]?.message?.content || rawResponse?.content || String(rawResponse);

      if (!response) {
        throw new Error('No response from tutor');
      }

      // Extract Visual Plan if the tutor emitted a VISUALIZE action
      const { plan: visualPlan, cleaned: withoutPlan } = extractVisualPlan(response);

      let visualizationId: string | undefined;
      if (visualPlan) {
        try {
          const vizRes = await fetch(`${BACKEND_URL}/study/visualizations`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              visualPlan,
              sessionId: currentSession.id,
            }),
          });
          if (vizRes.ok) {
            const vizData = await vizRes.json();
            visualizationId = vizData.id;
          }
        } catch {
          // Visualization failed to submit — not critical, continue without it
        }
      }

      // Clean up any stray markers the model might still emit
      const cleanResponse = withoutPlan
        .replace(/\[ACTION:[^\]]*\]/gi, '')
        .replace(/\[CONCEPT:[^\]]*\]/gi, '')
        .trim();

      const tutorMsg: StudyMessage = {
        id: `msg_${Date.now()}`,
        role: 'tutor',
        content: stripMarkdown(cleanResponse),
        phase: currentSession.phase,
        timestamp: new Date(),
        visualizationId,
        visualizationStatus: visualizationId ? 'pending' : undefined,
      };

      const updated = {
        ...currentSession,
        messages: [...currentSession.messages, tutorMsg],
      };

      setSession(updated);
    } catch (err) {
      const errorMsg: StudyMessage = {
        id: `msg_${Date.now()}`,
        role: 'tutor',
        content: "I'm having trouble connecting right now. Let's try again — what would you like to know?",
        action: 'ASK',
        phase: currentSession.phase,
        timestamp: new Date(),
      };
      setSession((s) =>
        s ? { ...s, messages: [...s.messages, errorMsg] } : s,
      );
    } finally {
      setSending(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  const handleSend = async () => {
    if (!input.trim() || sending || !session) return;

    const studentMsg: StudyMessage = {
      id: `msg_${Date.now()}`,
      role: 'student',
      content: input.trim(),
      phase: session.phase,
      timestamp: new Date(),
    };

    const updated = {
      ...session,
      messages: [...session.messages, studentMsg],
      questionsAsked: session.questionsAsked + 1,
    };

    setInput('');
    setSession(updated);

    // Brief delay before tutor responds
    setTimeout(() => sendTutorMessage(updated), 300);
  };

  const handleHint = async () => {
    if (!session || sending) return;

    // Just send a message asking for more help — the model will naturally explain more
    const hintRequest: StudyMessage = {
      id: `msg_${Date.now()}`,
      role: 'student',
      content: "Can you explain that a bit more? I'm not quite following.",
      phase: session.phase,
      timestamp: new Date(),
    };

    const updated = {
      ...session,
      messages: [...session.messages, hintRequest],
      hintsUsed: session.hintsUsed + 1,
    };

    setSession(updated);
    setShowHintPanel(false);

    setTimeout(() => sendTutorMessage(updated), 300);
  };

  const handleSelectPlanTopic = async (topicName: string, index: number) => {
    if (!session || sending) return;

    const studentMsg: StudyMessage = {
      id: `msg_${Date.now()}`,
      role: 'student',
      content: `Let's start with ${topicName}`,
      phase: 'plan',
      timestamp: new Date(),
    };

    const updated = {
      ...session,
      messages: [...session.messages, studentMsg],
      phase: 'diagnose' as SessionPhase,
      selectedTopicIndex: index,
      topicName: topicName,
    };

    setSession(updated);
    setPlanTopics([]);
    setInput('');

    // Send to LLM to start diagnosing
    setTimeout(() => sendTutorMessage(updated), 300);
  };

  const handleEndSession = async () => {
    if (!session || !user?.id) return;

    // Update mastery
    const correct = session.correctAnswers > 0;
    const newMastery = await updateTopicMastery(
      user.id,
      session.topicId,
      session.topicName,
      correct,
      session.hintsUsed,
    );

    const completedSession: StudySession = {
      ...session,
      mastery: newMastery,
      endTime: new Date(),
      completed: true,
    };

    await saveSession(user.id, completedSession);

    const summaryData = buildSessionSummary(completedSession);
    setSummary(summaryData);
    setShowSummary(true);
  };

  const handleMCQAnswers = async (answers: string[]) => {
    if (!session || sending) return;

    const answerText = "My answers:\n" + answers.join("\n");
    const studentMsg: StudyMessage = {
      id: `msg_${Date.now()}`,
      role: 'student',
      content: answerText,
      phase: session.phase,
      timestamp: new Date(),
    };

    const updated = {
      ...session,
      messages: [...session.messages, studentMsg],
    };

    setSession(updated);
    setTimeout(() => sendTutorMessage(updated), 300);
  };

  // ─── Render ────────────────────────────────────────────────────────────────────

  if (showSummary && summary) {
    return <SessionSummaryView summary={summary} onClose={onClose} />;
  }

  const phaseLabel = session?.phase
    ? session.phase.charAt(0).toUpperCase() + session.phase.slice(1)
    : 'Loading...';
  const masteryPercent = session ? Math.round(session.mastery.mastery * 100) : 0;

  return (
    <SafeAreaView style={s.container}>
      <LinearGradient colors={['#000', '#030d03', '#000']} style={s.gradient}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Header */}
          <View style={s.header}>
            <TouchableOpacity onPress={onClose} style={s.backBtn}>
              <Ionicons name="close" size={20} color="#fff" />
            </TouchableOpacity>

            <View style={s.headerCenter}>
              <Text style={s.headerTitle} numberOfLines={1}>
                {session?.topicName || 'Study Session'}
              </Text>
              <View style={s.phaseRow}>
                <View style={[s.phaseDot, { backgroundColor: getPhaseColor(session?.phase) }]} />
                <Text style={s.phaseText}>{phaseLabel}</Text>
                <Text style={s.masteryText}>{masteryPercent}%</Text>
              </View>
            </View>

            <TouchableOpacity onPress={handleEndSession} style={s.endBtn}>
              <Text style={s.endBtnText}>END</Text>
            </TouchableOpacity>
          </View>

          {/* Phase Progress Bar */}
          <View style={s.phaseBar}>
            {(['plan', 'diagnose', 'teach', 'practice', 'assess'] as SessionPhase[]).map((p, i) => {
              const isActive = session?.phase === p;
              const isPast =
                session &&
                ['diagnose', 'teach', 'practice', 'assess', 'summary'].indexOf(session.phase) > i;
              return (
                <View key={p} style={s.phaseBarItem}>
                  <View
                    style={[
                      s.phaseBarDot,
                      isActive && s.phaseBarDotActive,
                      isPast && s.phaseBarDotPast,
                    ]}
                  />
                  <Text
                    style={[
                      s.phaseBarLabel,
                      isActive && s.phaseBarLabelActive,
                      isPast && s.phaseBarLabelPast,
                    ]}
                  >
                    {p.charAt(0).toUpperCase() + p.slice(1)}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Messages */}
          <ScrollView
            ref={scrollRef}
            style={s.messagesScroll}
            contentContainerStyle={s.messagesContent}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
          >
            {(session?.messages || []).map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                onMCQAnswer={(answers) => handleMCQAnswers(answers)}
              />
            ))}

            {sending && (
              <View style={s.typingRow}>
                <View style={s.typingDot} />
                <View style={[s.typingDot, { opacity: 0.6 }]} />
                <View style={[s.typingDot, { opacity: 0.3 }]} />
              </View>
            )}

            {/* Plan phase: tappable topic buttons */}
            {session?.phase === 'plan' && planTopics.length > 0 && !sending && (
              <View style={s.planTopicsWrap}>
                {planTopics.map((topic, i) => (
                  <TouchableOpacity
                    key={i}
                    style={s.planTopicBtn}
                    onPress={() => handleSelectPlanTopic(topic, i)}
                    activeOpacity={0.7}
                  >
                    <View style={s.planTopicNum}>
                      <Text style={s.planTopicNumText}>{i + 1}</Text>
                    </View>
                    <Text style={s.planTopicText} numberOfLines={2}>{topic}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </ScrollView>

          {/* Hint Panel */}
          {showHintPanel && (
            <View style={s.hintPanel}>
              <Text style={s.hintPanelTitle}>Need help?</Text>
              <Text style={s.hintPanelSub}>I'll ask the tutor to explain more</Text>
              <TouchableOpacity
                style={s.hintConfirmBtn}
                onPress={handleHint}
                activeOpacity={0.7}
              >
                <Text style={s.hintConfirmText}>Ask for help</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Input Bar */}
          <View style={s.inputBar}>
            <TouchableOpacity
              style={s.hintBtn}
              onPress={() => setShowHintPanel(!showHintPanel)}
              activeOpacity={0.7}
            >
              <Ionicons name="bulb-outline" size={20} color={EM} />
            </TouchableOpacity>

            <TextInput
              style={s.textInput}
              value={input}
              onChangeText={setInput}
              placeholder={
                session?.phase === 'plan'
                  ? 'Pick a topic above or type a number...'
                  : session?.phase === 'diagnose'
                    ? 'Tell me what you know...'
                    : session?.phase === 'assess'
                      ? 'Your answer...'
                      : 'Type your response...'
              }
              placeholderTextColor="#555"
              multiline
              maxLength={2000}
              editable={!sending}
              onKeyPress={Platform.OS === 'web' ? (e: any) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.shiftKey) {
                  e.preventDefault?.();
                  if (input.trim() && !sending) handleSend();
                }
              } : undefined}
            />

            <TouchableOpacity
              style={[s.sendBtn, (!input.trim() || sending) && s.sendBtnDisabled]}
              onPress={handleSend}
              disabled={!input.trim() || sending}
              activeOpacity={0.7}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#000" />
              ) : (
                <Ionicons name="arrow-up" size={20} color="#000" />
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </LinearGradient>
    </SafeAreaView>
  );
}

// ─── Message Bubble ──────────────────────────────────────────────────────────────

function MessageBubble({ message, onMCQAnswer }: { message: StudyMessage; onMCQAnswer?: (answers: string[]) => void }) {
  const isTutor = message.role === 'tutor';
  const isHint = message.action === 'HINT';
  const mcqQuestions = isTutor ? parseMCQ(message.content) : null;

  return (
    <View
      style={[
        s.msgRow,
        !isTutor && s.msgRowStudent,
      ]}
    >
      {isTutor && (
        <View style={s.msgAvatar}>
          <Text style={s.msgAvatarText}>S</Text>
        </View>
      )}

      <View
        style={[
          s.msgBubble,
          isTutor ? s.msgBubbleTutor : s.msgBubbleStudent,
          isHint && s.msgBubbleHint,
        ]}
      >
        {mcqQuestions ? (
          <MCQBlock questions={mcqQuestions} onAllAnswered={onMCQAnswer || (() => {})} />
        ) : (
          <Text
            style={[
              s.msgText,
              !isTutor && s.msgTextStudent,
              isHint && s.msgTextHint,
            ]}
          >
            {isTutor ? renderLatex(message.content) : message.content}
          </Text>
        )}

        {message.visualizationId && (
          <MathVisualization jobId={message.visualizationId} />
        )}
      </View>
    </View>
  );
}

// ─── Session Summary View ────────────────────────────────────────────────────────

function SessionSummaryView({
  summary,
  onClose,
}: {
  summary: SessionSummary;
  onClose: () => void;
}) {
  const durationMin = Math.floor(summary.duration / 60);
  const durationSec = summary.duration % 60;

  return (
    <SafeAreaView style={s.container}>
      <LinearGradient colors={['#000', '#050f05', '#000']} style={s.gradient}>
        <ScrollView contentContainerStyle={s.summaryContent}>
          <Text style={s.summaryEmoji}>🎓</Text>
          <Text style={s.summaryTitle}>Session Complete!</Text>
          <Text style={s.summaryTopic}>{summary.topicName}</Text>

          {/* Stats Grid */}
          <View style={s.summaryStatsGrid}>
            <View style={s.summaryStat}>
              <Text style={s.summaryStatNumber}>{durationMin}:{durationSec.toString().padStart(2, '0')}</Text>
              <Text style={s.summaryStatLabel}>Duration</Text>
            </View>
            <View style={s.summaryStat}>
              <Text style={s.summaryStatNumber}>{summary.correctAnswers}/{summary.questionsAsked}</Text>
              <Text style={s.summaryStatLabel}>Correct</Text>
            </View>
            <View style={s.summaryStat}>
              <Text style={s.summaryStatNumber}>{summary.accuracy}%</Text>
              <Text style={s.summaryStatLabel}>Accuracy</Text>
            </View>
            <View style={s.summaryStat}>
              <Text style={s.summaryStatNumber}>{summary.hintsUsed}</Text>
              <Text style={s.summaryStatLabel}>Hints Used</Text>
            </View>
          </View>

          {/* Mastery Bar */}
          <View style={s.summaryCard}>
            <Text style={s.summaryCardTitle}>Mastery Level</Text>
            <View style={s.summaryProgressBar}>
              <View
                style={[
                  s.summaryProgressFill,
                  { width: `${Math.round(summary.finalMastery * 100)}%` },
                ]}
              />
            </View>
            <Text style={s.summaryProgressText}>
              {Math.round(summary.finalMastery * 100)}%
            </Text>
          </View>

          {/* Concepts */}
          {summary.concepts.length > 0 && (
            <View style={s.summaryCard}>
              <Text style={s.summaryCardTitle}>Concepts Covered</Text>
              <View style={s.summaryTagRow}>
                {summary.concepts.map((c, i) => (
                  <View key={i} style={s.summaryTag}>
                    <Text style={s.summaryTagText}>{c}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Misconceptions */}
          {summary.misconceptions.length > 0 && (
            <View style={s.summaryCard}>
              <Text style={s.summaryCardTitle}>Areas to Review</Text>
              {summary.misconceptions.map((m, i) => (
                <Text key={i} style={s.summaryMisconception}>• {m}</Text>
              ))}
            </View>
          )}

          <TouchableOpacity style={s.summaryDoneBtn} onPress={onClose} activeOpacity={0.7}>
            <Text style={s.summaryDoneText}>Done</Text>
          </TouchableOpacity>
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────────

function getPhaseColor(phase?: SessionPhase): string {
  switch (phase) {
    case 'plan': return '#06b6d4';
    case 'diagnose': return '#f59e0b';
    case 'teach': return '#3b82f6';
    case 'practice': return '#10b981';
    case 'assess': return '#8b5cf6';
    case 'summary': return '#ec4899';
    default: return '#6b7280';
  }
}

/** Strip markdown formatting for a natural chat feel */
function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')     // bold
    .replace(/\*(.*?)\*/g, '$1')          // italic
    .replace(/^#{1,3}\s+/gm, '')          // headers
    .replace(/^[-*]\s+/gm, '• ')          // bullet lists → simple bullet
    .replace(/^\d+\.\s+/gm, (m) => m)     // numbered lists keep as-is
    .replace(/`{1,3}[^`]*`{1,3}/g, (m) => m.replace(/`/g, ''))  // inline code
    .replace(/\[ACTION:[^\]]*\]/gi, '')   // strip action markers
    .replace(/\[CONCEPT:[^\]]*\]/gi, '')  // strip concept markers
    .replace(/\n{3,}/g, '\n\n')           // collapse triple newlines
    .trim();
}

function extractVisualPlan(raw: string): { plan: VisualPlan | null; cleaned: string } {
  const markerPattern = /\[ACTION:\s*VISUALIZE\]/i;
  const match = raw.match(markerPattern);
  if (!match) return { plan: null, cleaned: raw };

  const matchIndex = match.index ?? 0;
  const afterMarker = raw.slice(matchIndex + match[0].length);
  const jsonStart = afterMarker.indexOf('{');
  if (jsonStart === -1) return { plan: null, cleaned: raw };

  let depth = 0;
  let jsonEnd = -1;
  for (let i = jsonStart; i < afterMarker.length; i++) {
    if (afterMarker[i] === '{') depth++;
    else if (afterMarker[i] === '}') {
      depth--;
      if (depth === 0) { jsonEnd = i + 1; break; }
    }
  }
  if (jsonEnd === -1) return { plan: null, cleaned: raw };

  const jsonStr = afterMarker.slice(jsonStart, jsonEnd);
  try {
    const plan = JSON.parse(jsonStr) as VisualPlan;
    if (!plan.scenes || !Array.isArray(plan.scenes) || plan.scenes.length === 0) {
      return { plan: null, cleaned: raw };
    }
    const before = raw.slice(0, matchIndex);
    const after = afterMarker.slice(jsonEnd);
    const cleaned = (before + after).trim();
    return { plan, cleaned };
  } catch {
    return { plan: null, cleaned: raw };
  }
}

/** Parse numbered list items from a study plan response */
function parsePlanTopics(text: string): string[] {
  const topics: string[] = [];
  // Match patterns like "1. Topic Name" or "1) Topic Name" or "1. Topic Name — description"
  const pattern = /^\d+[\.\)]\s+(.+?)(?:\s*[—–-]\s*.+)?$/gm;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    const topic = match[1].trim();
    if (topic.length > 2 && topic.length < 80) {
      topics.push(topic);
    }
  }
  return topics;
}

function getPhaseTransitionMessage(phase: SessionPhase): string {
  switch (phase) {
    case 'teach':
      return '📚 **Now let me teach you the key concepts.** I\'ll break this down step by step.';
    case 'practice':
      return '🏋️ **Time for guided practice!** Try these problems — I\'ll give hints if you get stuck.';
    case 'assess':
      return '📝 **Assessment time!** Let\'s see what you\'ve learned. No hints this time.';
    case 'summary':
      return '✨ **Let\'s wrap up and see how far you\'ve come!**';
    default:
      return '';
  }
}

// ─── Styles ──────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  gradient: { flex: 1 },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.05)',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { flex: 1, alignItems: 'center', marginHorizontal: 8 },
  headerTitle: { color: '#fff', fontSize: 15, fontWeight: '700' },
  phaseRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 6 },
  phaseDot: { width: 6, height: 6, borderRadius: 3 },
  phaseText: { color: '#9ca3af', fontSize: 11, fontWeight: '600' },
  masteryText: { color: EM, fontSize: 11, fontWeight: '700' },
  endBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(239,68,68,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.3)',
  },
  endBtnText: { color: '#ef4444', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },

  // Phase Bar
  phaseBar: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    paddingVertical: 10,
    gap: 4,
  },
  phaseBarItem: { flex: 1, alignItems: 'center', gap: 4 },
  phaseBarDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  phaseBarDotActive: { backgroundColor: EM, width: 10, height: 10, borderRadius: 5 },
  phaseBarDotPast: { backgroundColor: 'rgba(16,185,129,0.4)' },
  phaseBarLabel: { color: '#4b5563', fontSize: 9, fontWeight: '600', letterSpacing: 0.3 },
  phaseBarLabelActive: { color: EM },
  phaseBarLabelPast: { color: '#6b7280' },

  // Messages
  messagesScroll: { flex: 1 },
  messagesContent: { padding: 16, paddingBottom: 8 },
  msgRow: { flexDirection: 'row', marginBottom: 12, alignItems: 'flex-start' },
  msgRowStudent: { justifyContent: 'flex-end' },
  msgAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(16,185,129,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    marginTop: 2,
  },
  msgAvatarText: { color: EM, fontSize: 12, fontWeight: '800' },
  msgBubble: {
    maxWidth: width * 0.78,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 16,
    borderTopLeftRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  msgBubbleTutor: {},
  msgBubbleStudent: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: 'rgba(16,185,129,0.2)',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 4,
  },
  msgBubbleHint: {
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderColor: 'rgba(245,158,11,0.2)',
  },
  msgText: { color: '#d1d5db', fontSize: 14, lineHeight: 20 },
  msgTextStudent: { color: '#fff' },
  msgTextHint: { color: '#fbbf24' },

  // Typing indicator
  typingRow: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 16,
    borderTopLeftRadius: 4,
    alignSelf: 'flex-start',
    marginBottom: 12,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#6b7280',
  },

  // Hint Panel
  hintPanel: {
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(245,158,11,0.15)',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  hintPanelTitle: { color: '#fbbf24', fontSize: 14, fontWeight: '700' },
  hintPanelSub: { color: '#92400e', fontSize: 12, marginTop: 4, marginBottom: 10 },
  hintConfirmBtn: {
    backgroundColor: 'rgba(245,158,11,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.3)',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  hintConfirmText: { color: '#fbbf24', fontSize: 13, fontWeight: '700' },

  // Plan topics
  planTopicsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 4,
    paddingTop: 8,
    paddingBottom: 4,
  },
  planTopicBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
    maxWidth: '100%',
  },
  planTopicNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(16,185,129,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  planTopicNumText: { color: EM, fontSize: 11, fontWeight: '800' },
  planTopicText: { color: '#d1d5db', fontSize: 13, flex: 1 },

  // Input Bar
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
    gap: 8,
  },
  hintBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textInput: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#fff',
    fontSize: 14,
    maxHeight: 100,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: EM,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.4 },

  // Summary
  summaryContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
    alignItems: 'center',
  },
  summaryEmoji: { fontSize: 48, marginBottom: 12 },
  summaryTitle: { color: '#fff', fontSize: 24, fontWeight: '800', marginBottom: 4 },
  summaryTopic: { color: '#6b7280', fontSize: 14, marginBottom: 24 },
  summaryStatsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    width: '100%',
    marginBottom: 16,
  },
  summaryStat: {
    flex: 1,
    minWidth: (width - 56) / 2,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
  },
  summaryStatNumber: { color: '#fff', fontSize: 22, fontWeight: '800' },
  summaryStatLabel: { color: '#6b7280', fontSize: 11, fontWeight: '600', marginTop: 4 },
  summaryCard: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
  },
  summaryCardTitle: { color: '#9ca3af', fontSize: 12, fontWeight: '600', letterSpacing: 0.5, marginBottom: 10 },
  summaryProgressBar: {
    height: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 5,
    overflow: 'hidden',
  },
  summaryProgressFill: { height: '100%', backgroundColor: EM, borderRadius: 5 },
  summaryProgressText: { color: EM, fontSize: 16, fontWeight: '700', marginTop: 8, textAlign: 'center' },
  summaryTagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  summaryTag: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  summaryTagText: { color: EM, fontSize: 11, fontWeight: '600' },
  summaryMisconception: { color: '#fbbf24', fontSize: 13, marginBottom: 4 },
  summaryDoneBtn: {
    backgroundColor: EM,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 40,
    marginTop: 8,
  },
  summaryDoneText: { color: '#000', fontSize: 15, fontWeight: '700' },
});

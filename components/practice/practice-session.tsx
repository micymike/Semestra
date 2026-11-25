import { useState, useRef, useEffect } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { PracticeService, PracticeProblem, ProblemType, DifficultyLevel, GenerationConfig } from '@/lib/practice-service';
import { MarkdownText } from '@/components/markdown-text';
import { renderLatex } from '@/lib/latex-renderer';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { GoalTrackerService } from '@/lib/goal-tracker-service';
import { AnimatedProgressBar } from '@/components/ui/animated-progress-bar';
import { FeedbackToast } from '@/components/ui/feedback-toast';
import { answerForProblem, isTextEntryProblem, normalizeProblemType } from '@/lib/practice-problem-utils';
import { getRoastForWrong, previewRoastForWrong, recordRight, getTier, TIER_NAMES, toSpokenRoastLine } from '@/lib/frustration';
import { VoiceService, playVoiceUri, prefetchRoastAudio, stopVoicePlayback, takeRoastAudioUri, ROAST_SPEAK_OPTIONS } from '@/lib/voice-service';
import { storage } from '@/lib/storage';

interface PracticeSessionProps {
  visible: boolean;
  onClose: () => void;
  sourceId: string;
  sourceTitle: string;
  sourceContent: string;
}

export const ROAST_VOICE_MUTE_KEY = '@semestra_roast_voice_muted';

/**
 * TEMPORARY kill switches (user request): roast voice + tier badge are off
 * while the voice pipeline is being reworked. Text roasts are unaffected.
 * To restore: flip both back to true — voice prefetch resumes automatically
 * and no backend change is needed.
 */
const ROAST_VOICE_ENABLED = false;
const ROAST_TIER_BADGE_ENABLED = false;

function topicsFromSource(sourceTitle: string): string {
  return (sourceTitle || 'this topic').trim() || 'this topic';
}

export function PracticeSession({ visible, onClose, sourceId, sourceTitle, sourceContent }: PracticeSessionProps) {
  const [phase, setPhase] = useState<'config' | 'generating' | 'study' | 'done'>('config');
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<DifficultyLevel | 0>(0);
  const [types, setTypes] = useState<ProblemType[]>(['mcq', 'fill-blank']);
  const [problems, setProblems] = useState<PracticeProblem[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [userAnswer, setUserAnswer] = useState('');
  const [selectedOption, setSelectedOption] = useState(-1);
  const [showSolution, setShowSolution] = useState(false);
  const [showHint, setShowHint] = useState(0);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [points, setPoints] = useState(0);
  const [quizFeedback, setQuizFeedback] = useState('');
  const [roastLine, setRoastLine] = useState('');
  const [roastTier, setRoastTier] = useState<0 | 1 | 2 | 3>(0);
  const [roastMeter, setRoastMeter] = useState(0);
  const [backgroundNote, setBackgroundNote] = useState('');
  const [roastMuted, setRoastMuted] = useState(false); // default ON (roast is meant to be heard)
  const [speakingRoast, setSpeakingRoast] = useState(false);
  const sessionStart = useRef<number | null>(null);
  // Generation token cancels background AI/TTS if user taps Next quickly.
  const backgroundTokenRef = useRef(0);
  const backgroundTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Voice cancel generation — mirrors AI Tutor's `readRun` in ai-tutor.tsx:581-582.
  // Incrementing + stopVoicePlayback() aborts an in-flight fetch AND cuts audio.
  const roastVoiceRunRef = useRef(0);
  // Sync mirror of roastMuted so fire-and-forget speakRoast() never reads stale state.
  const roastMutedRef = useRef(false);

  // Persisted mute (AsyncStorage via storage wrapper). Default ON — text shows either way.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await storage.getRawData<boolean>(ROAST_VOICE_MUTE_KEY);
        if (cancelled) return;
        if (typeof saved === 'boolean') {
          roastMutedRef.current = saved;
          setRoastMuted(saved);
        }
      } catch {
        /* unreadable store — keep default ON */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const cancelRoastVoice = () => {
    roastVoiceRunRef.current += 1;
    setSpeakingRoast(false);
    void stopVoicePlayback().catch(() => {});
  };

  // Fire-and-forget roast read-aloud — reuses the AI Tutor voice path
  // (VoiceService.speakToUri -> playVoiceUri, same stop mechanism) but with
  // the ROAST preset: frustrated-peer delivery (backend forces the Azure
  // SSML path with pitch -5% / volume 95% and no speed control — see
  // voice.service.ts isRoastSpeak). The served tier rides along so savage
  // streaks escalate to the angry style; tier 2 keeps unfriendly. The
  // general tutor read-aloud passes no options and keeps its calm delivery.
  // Never awaited by handleSubmit: text renders sync, voice follows.
  // Every wrong speaks Roast energy immediately (lib/frustration
  // servedTierForMeter) — the spoken line is short by construction
  // (≤2 sentences); toSpokenRoastLine() keeps it inside the ≤200-char
  // TTS budget by stripping the analogy clause first when it would overflow.
  // INSTANT: the line's audio was prefetched while the question rendered
  // (see the prefetch effect below), so a cache hit plays within a frame of
  // the tap. Misses (stale meter preview, unmuted mid-question) fall back to
  // one on-demand fetch — slower, but the text verdict never waits for it.
  const speakRoast = (line: string, backgroundToken: number, tier?: number) => {
    if (!ROAST_VOICE_ENABLED) return; // TEMPORARY: voice off (see flags above).
    if (roastMutedRef.current) return;
    const text = toSpokenRoastLine((line || '').trim());
    if (!text) return;
    const run = ++roastVoiceRunRef.current;
    // Rapid wrong submits: kill the previous utterance before fetching the new one.
    void stopVoicePlayback().catch(() => {});
    setSpeakingRoast(true);
    const playUri = (uri: string | null) => {
      // Superseded by a newer wrong / Next / close / mute, or background retired?
      if (roastVoiceRunRef.current !== run) return;
      if (backgroundTokenRef.current !== backgroundToken) return;
      if (roastMutedRef.current || !uri) {
        if (roastVoiceRunRef.current === run) setSpeakingRoast(false);
        return;
      }
      void playVoiceUri(uri, () => {
        if (roastVoiceRunRef.current === run) setSpeakingRoast(false);
      }).catch((e) => {
        // Play failures are always unexpected (fetch misses are handled by
        // the caller) — warn in Metro so a silent roast can be diagnosed.
        console.warn('[roast] voice play failed:', e?.message || e);
        if (roastVoiceRunRef.current === run) setSpeakingRoast(false);
      });
    };
    const cached = takeRoastAudioUri(text);
    if (cached) {
      playUri(cached);
      return;
    }
    (async () => {
      try {
        playUri(await VoiceService.speakToUri(text, { ...ROAST_SPEAK_OPTIONS, tier }));
      } catch (e) {
        // No voice permission / no session / TTS down — text already shown,
        // but warn in Metro so a silent roast can be diagnosed.
        console.warn('[roast] on-demand voice unavailable:', (e as any)?.message || e);
        if (roastVoiceRunRef.current === run) setSpeakingRoast(false);
      }
    })();
  };

  // Mute toggle: flips + persists the preference, and cuts any live roast.
  const toggleRoastMute = () => {
    const next = !roastMutedRef.current;
    roastMutedRef.current = next;
    setRoastMuted(next);
    void storage.saveRawData(ROAST_VOICE_MUTE_KEY, next).catch(() => {});
    if (next) cancelRoastVoice();
  };

  // Cancel any background roast explanation when moving to next question or unmounting.
  useEffect(() => {
    return () => {
      backgroundTokenRef.current++;
      if (backgroundTimerRef.current) clearTimeout(backgroundTimerRef.current);
      // Quiz exit: stop any in-flight / playing roast utterance.
      roastVoiceRunRef.current += 1;
      void stopVoicePlayback().catch(() => {});
    };
  }, []);

  // Roast TTS prefetch — the instant-voice trick: roast lines are
  // deterministic local templates, so while the student reads the question
  // we synthesize the line each plausible wrong pick would serve. A wrong
  // submit then plays cached audio within a frame of the tap. Skipped while
  // muted (nothing would play) and after the verdict shows (nothing left to
  // predict); a meter that hydrates mid-question can shift the tier, and
  // then speakRoast falls back to one on-demand fetch for that line.
  useEffect(() => {
    if (!ROAST_VOICE_ENABLED) return; // TEMPORARY: no prefetch while voice is off (saves TTS calls).
    if (!visible || phase !== 'study' || showSolution || roastMutedRef.current) return;
    const problem = problems[currentIdx];
    if (!problem) return;
    const topicId = problem.topic || sourceId;
    const base = {
      topicId,
      topicLabel: problem.topic || topicsFromSource(sourceTitle),
      correctAnswer: problem.correctAnswer,
      workedSolution: problem.workedSolution,
      hint: problem.hints?.[0],
    };
    // One candidate per wrong MCQ/true-false option (capped); free-text and
    // proof answers can't be predicted, so prefetch the generic line.
    const kind = normalizeProblemType(problem.type);
    const candidates: (string | undefined)[] =
      (kind === 'mcq' || kind === 'true-false') && problem.options?.length
        ? problem.options
            .filter((o) => (o || '').trim().toLowerCase() !== (problem.correctAnswer || '').trim().toLowerCase())
            .slice(0, 4)
        : [undefined];
    const previews = (candidates.length ? candidates : [undefined]).map((userAnswer) =>
      previewRoastForWrong({ ...base, userAnswer }),
    );
    // One meter read per question, so every candidate shares its tier.
    const lines = previews.map((p) => toSpokenRoastLine(p.roastLine));
    void prefetchRoastAudio(lines, previews[0].tier).catch(() => {});
  }, [visible, phase, currentIdx, showSolution, problems, sourceId, sourceTitle]);

  const toggleType = (t: ProblemType) => {
    setTypes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t]);
  };

  const handleGenerate = async () => {
    setPhase('generating');
    setError('');
    try {
      const seenIds = await PracticeService.getSeenProblemIds();
      const config: GenerationConfig = {
        sourceId,
        sourceTitle,
        sourceContent,
        difficulty: difficulty === 0 ? undefined : difficulty,
        problemTypes: types,
        count,
        excludeProblemIds: seenIds.slice(-200),
        adaptiveDifficulty: difficulty === 0,
      };
      const generated = await PracticeService.generate(config);
      if (generated.length === 0) throw new Error('No problems generated. Try different settings.');
      setProblems(generated);
      setCurrentIdx(0);
      setResults({});
      setStreak(0);
      setBestStreak(0);
      setPoints(0);
      setQuizFeedback('');
      sessionStart.current = Date.now();
      setPhase('study');
    } catch (e: any) {
      setError(e.message || 'Failed to generate problems');
      setPhase('config');
    }
  };

  /**
   * INSTANT submit — latency critical path (see lib/frustration.ts header).
   * Wrong feedback never waits for network:
   *  1) gradeAnswerLocal() is pure string match (sync, no fetch).
   *  2) Roast line is a local template lookup (sync, no LLM).
   *  3) Both render on the same frame as the tap.
   * Background work (proof AI grade, TTS/AI explanation) streams AFTER,
   * is cancelable via backgroundTokenRef, and can never delay step 1-3.
   */
  const handleSubmit = () => {
    const problem = problems[currentIdx];
    const answer = answerForProblem(problem.type, problem.options, selectedOption, userAnswer);
    if (!answer) return;

    const topicId = problem.topic || sourceId;

    // (a) Local grade — synchronous, no network.
    const { correct, feedback: fb } = PracticeService.gradeAnswerLocal(problem, answer);

    // Invalidate any prior background task (cancelable).
    backgroundTokenRef.current++;
    const token = backgroundTokenRef.current;
    if (backgroundTimerRef.current) clearTimeout(backgroundTimerRef.current);
    setBackgroundNote('');

    setResults((prev) => {
      const next = { ...prev, [problem.id]: correct };
      return next;
    });
    // On a wrong answer the roast restates the answer, so the label stays a
    // bare verdict — otherwise the answer shows three times in a row (label
    // + roast + worked solution).
    setFeedback(correct ? fb : 'Incorrect.');
    setShowSolution(true);

    const wasCorrect = correct;

    if (wasCorrect) {
      // Reset frustration on right — sync, persist in background.
      const { meter, tier } = recordRight(topicId);
      setRoastMeter(meter);
      setRoastTier(tier);
      setRoastLine('');
      // No roast to speak — a lingering prior roast voice must not outlive a right answer.
      cancelRoastVoice();
    } else {
      // (b) Roast is local template + meter — sync, no LLM on critical path.
      // Pass the actual wrong pick so the roast can riff on it by name.
      const { meter, tier, roastLine: line } = getRoastForWrong({
        topicId,
        topicLabel: problem.topic || topicsFromSource(sourceTitle),
        correctAnswer: problem.correctAnswer,
        workedSolution: problem.workedSolution,
        hint: problem.hints?.[0],
        userAnswer: answer,
      });
      setRoastMeter(meter);
      setRoastTier(tier);
      setRoastLine(line);
      // Voice follows text (fire-and-forget, cancelable) — never blocks the render above.
      speakRoast(line, token, tier);
    }

    // Streak / toast — unchanged behavior, but now after instant render.
    if (wasCorrect) {
      const nextStreak = streak + 1;
      const earned = 10 + streak * 2;
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setPoints((p) => p + earned);
      if (nextStreak >= 2) setQuizFeedback(`${nextStreak} in a row. +${earned} pts`);
      else setQuizFeedback(`Correct. +${earned} pts`);
    } else {
      if (streak >= 3) setQuizFeedback(`Streak ended at ${streak}.`);
      else setQuizFeedback(`Nah, wrong.`);
      setStreak(0);
    }

    // Goal tracking — fire-and-forget, off the instant path.
    GoalTrackerService.onCardStudied(sourceId, wasCorrect ? 3 : 0).catch(() => {});

    // (c) Anything slow (proof AI grade) happens in the background AFTER instant
    // feedback, cancelable if user hits Next. Roast TTS already fired above for the
    // instant local verdict; the AI-verified roast below re-speaks its final wording.
    if (problem.type === 'proof') {
      backgroundTimerRef.current = setTimeout(() => {
        if (backgroundTokenRef.current !== token) return;
        setBackgroundNote('Grading proof in background…');
        PracticeService.gradeAnswer(problem, answer)
          .then(({ correct: aiCorrect, feedback: aiFeedback }) => {
            if (backgroundTokenRef.current !== token) return; // user navigated away — dropped
            setResults((prev) => ({ ...prev, [problem.id]: aiCorrect }));
            setFeedback(aiFeedback);
            setBackgroundNote('');
            if (aiCorrect) {
              recordRight(topicId);
              setRoastLine('');
              cancelRoastVoice();
            } else {
              const roast = getRoastForWrong({
                topicId,
                topicLabel: problem.topic,
                correctAnswer: problem.correctAnswer,
                workedSolution: problem.workedSolution,
                userAnswer: answer,
              });
              setRoastMeter(roast.meter);
              setRoastTier(roast.tier);
              setRoastLine(roast.roastLine);
              // Final roast wording — speak it (replaces the provisional instant one).
              speakRoast(roast.roastLine, token, roast.tier);
            }
          })
          .catch(() => {
            if (backgroundTokenRef.current === token) setBackgroundNote('');
          });
      }, 400);
    }
  };

  const handleNext = () => {
    // Cancel any background grade/TTS from the prior question.
    backgroundTokenRef.current++;
    if (backgroundTimerRef.current) clearTimeout(backgroundTimerRef.current);
    cancelRoastVoice();
    setBackgroundNote('');
    if (currentIdx < problems.length - 1) {
      setCurrentIdx(i => i + 1);
      setUserAnswer('');
      setSelectedOption(-1);
      setShowSolution(false);
      setShowHint(0);
      setFeedback('');
      setQuizFeedback('');
      setRoastLine('');
      setRoastTier(0);
      setRoastMeter(0);
    } else {
      setPhase('done');
    }
  };

  const handleClose = () => {
    backgroundTokenRef.current++;
    if (backgroundTimerRef.current) clearTimeout(backgroundTimerRef.current);
    cancelRoastVoice();
    setBackgroundNote('');
    if (sessionStart.current) {
      const minutes = Math.max(1, Math.round((Date.now() - sessionStart.current) / 60000));
      GoalTrackerService.onMinutesStudied(minutes, sourceId).catch(() => {});
      sessionStart.current = null;
    }
    setPhase('config');
    setProblems([]);
    setCurrentIdx(0);
    setUserAnswer('');
    setSelectedOption(-1);
    setShowSolution(false);
    setResults({});
    setFeedback('');
    setError('');
    setRoastLine('');
    setRoastTier(0);
    setRoastMeter(0);
    onClose();
  };

  if (!visible) return null;

  const correctCount = Object.values(results).filter(r => r).length;

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={handleClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>

          {phase === 'config' && (
            <>
              <View style={styles.header}>
                <Text style={styles.title}>Practice Problems</Text>
                <TouchableOpacity onPress={handleClose}>
                  <IconSymbol name="xmark.circle.fill" size={22} color="#4B5563" />
                </TouchableOpacity>
              </View>
              <Text style={styles.subtitle} numberOfLines={1}>{sourceTitle}</Text>

              {error ? <Text style={styles.errorText}>{error}</Text> : null}

              <Text style={styles.label}>Number of Problems</Text>
              <View style={styles.countRow}>
                {[5, 10, 15, 20, 30].map(n => (
                  <TouchableOpacity key={n} style={[styles.countBtn, count === n && styles.countBtnActive]} onPress={() => setCount(n)}>
                    <Text style={[styles.countBtnText, count === n && styles.countBtnTextActive]}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Difficulty (0 = Adaptive)</Text>
              <View style={styles.countRow}>
                {[0, 1, 2, 3, 4, 5].map(n => (
                  <TouchableOpacity key={n} style={[styles.countBtn, difficulty === n && styles.countBtnActive]} onPress={() => setDifficulty(n as DifficultyLevel | 0)}>
                    <Text style={[styles.countBtnText, difficulty === n && styles.countBtnTextActive]}>
                      {n === 0 ? 'Auto' : n}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Problem Types</Text>
              <View style={styles.typeRow}>
                {([
                  { t: 'mcq' as const, label: 'MCQ' },
                  { t: 'fill-blank' as const, label: 'Fill Blank' },
                  { t: 'short-answer' as const, label: 'Short Answer' },
                  { t: 'proof' as const, label: 'Proof' },
                  { t: 'true-false' as const, label: 'True/False' },
                ]).map(({ t, label }) => (
                  <TouchableOpacity key={t} style={[styles.typeBtn, types.includes(t) && styles.typeBtnActive]} onPress={() => toggleType(t)}>
                    <Text style={[styles.typeBtnText, types.includes(t) && styles.typeBtnTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity style={styles.startBtn} onPress={handleGenerate} disabled={types.length === 0}>
                <Text style={styles.startBtnText}>Generate {count} Problems</Text>
              </TouchableOpacity>
            </>
          )}

          {phase === 'generating' && (
            <View style={styles.centerContent}>
              <ActivityIndicator size="large" color="#0F766E" />
              <Text style={styles.loadingText}>Generating all {count} practice problems...</Text>
              <Text style={[styles.loadingText, { textAlign: 'center' }]}>Large sets are built in smaller batches so questions are not silently cut off.</Text>
            </View>
          )}

          {phase === 'study' && problems[currentIdx] && (
            <PracticeView
              problem={problems[currentIdx]}
              index={currentIdx}
              total={problems.length}
              correctCount={correctCount}
              userAnswer={userAnswer}
              setUserAnswer={setUserAnswer}
              selectedOption={selectedOption}
              setSelectedOption={setSelectedOption}
              showSolution={showSolution}
              showHint={showHint}
              feedback={feedback}
              loading={loading}
              results={results}
              streak={streak}
              points={points}
              quizFeedback={quizFeedback}
              roastLine={roastLine}
              roastTier={roastTier}
              roastMuted={roastMuted}
              speakingRoast={speakingRoast}
              onToggleRoastMute={toggleRoastMute}
              backgroundNote={backgroundNote}
              progress={(currentIdx + (showSolution ? 1 : 0)) / problems.length}
              onSubmit={handleSubmit}
              onNext={handleNext}
              onHint={() => setShowHint(h => Math.min(h + 1, problems[currentIdx].hints.length))}
              onClose={handleClose}
            />
          )}

          {phase === 'done' && (
            <View style={styles.centerContent}>
              <IconSymbol name="checkmark.circle.fill" size={48} color="#0F766E" />
              <Text style={styles.doneTitle}>Session complete.</Text>
              <Text style={styles.doneScore}>{correctCount} / {problems.length} correct</Text>
              <Text style={styles.donePct}>{Math.round((correctCount / problems.length) * 100)}%</Text>
              <View style={styles.doneStatsRow}>
                <View style={styles.doneStat}>
                  <Text style={styles.doneStatValue}>{points}</Text>
                  <Text style={styles.doneStatLabel}>Points</Text>
                </View>
                <View style={styles.doneStat}>
                  <Text style={styles.doneStatValue}>{bestStreak}</Text>
                  <Text style={styles.doneStatLabel}>Best Streak</Text>
                </View>
              </View>
              <Text style={styles.donePerfLabel}>
                {correctCount === problems.length ? 'Perfect score.'
                  : correctCount / problems.length >= 0.8 ? 'Good result.'
                  : correctCount / problems.length >= 0.6 ? 'Decent result.'
                  : 'Needs more practice.'}
              </Text>
              <TouchableOpacity style={styles.startBtn} onPress={handleGenerate}>
                <Text style={styles.startBtnText}>Generate More</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.closeBtn} onPress={handleClose}>
                <Text style={styles.closeBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

function PracticeView({ problem, index, total, correctCount, userAnswer, setUserAnswer, selectedOption, setSelectedOption, showSolution, showHint, feedback, loading, results, streak, points, quizFeedback, roastLine, roastTier, roastMuted, speakingRoast, onToggleRoastMute, backgroundNote, progress, onSubmit, onNext, onHint, onClose }: any) {
  const tierName = roastTier !== undefined ? TIER_NAMES[roastTier as 0 | 1 | 2 | 3] : 'Teach';
  const tierColor = roastTier === 0 ? '#0F766E' : roastTier === 1 ? '#f59e0b' : roastTier === 2 ? '#f97316' : '#ef4444';
  return (
    <View style={styles.practiceRoot}>
      <AnimatedProgressBar progress={progress || 0} />
      <View style={styles.examTopBar}>
        <TouchableOpacity onPress={onClose}>
          <IconSymbol name="xmark.circle.fill" size={22} color="#4B5563" />
        </TouchableOpacity>
        <Text style={styles.counterText}>{index + 1} / {total} • {correctCount} correct{streak >= 2 ? ` • ${streak} in a row` : ''}</Text>
        <View style={[styles.diffBadge, { backgroundColor: PracticeService.getDifficultyColor(problem.difficulty) + '20', borderColor: PracticeService.getDifficultyColor(problem.difficulty) + '40' }]}>
          <Text style={[styles.diffBadgeText, { color: PracticeService.getDifficultyColor(problem.difficulty) }]}>
            {problem.difficulty}
          </Text>
        </View>
      </View>

      <FeedbackToast message={quizFeedback} correct={!!results?.[problem.id]} visible={showSolution} />

      <ScrollView
        style={styles.examScroll}
        contentContainerStyle={styles.examScrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.questionBox}>
          <View style={styles.questionBadge}>
            <Text style={styles.questionBadgeText}>{problem.type.toUpperCase()}</Text>
          </View>
          <MarkdownText text={renderLatex(problem.question)} fontSize={15} color="#11181C" lineHeight={22} />
        </View>

        {problem.type === 'mcq' && problem.options && (
          <View style={styles.optionsContainer}>
            {problem.options.map((opt: string, i: number) => (
              <TouchableOpacity key={i} style={[styles.optionBtn, selectedOption === i && styles.optionBtnSelected]} onPress={() => setSelectedOption(i)} disabled={showSolution}>
                <Text style={[styles.optionText, selectedOption === i && styles.optionTextSelected]}>
                  {String.fromCharCode(65 + i)}) {renderLatex(opt.replace(/^[A-Za-z][).]\s*/, ''))}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {isTextEntryProblem(problem.type) && (
          <TextInput
            style={[styles.textInput, problem.type === 'short-answer' && { minHeight: 60 }, problem.type === 'proof' && { minHeight: 100 }]}
            placeholder="Type your answer..."
            placeholderTextColor="#4B5563"
            value={userAnswer}
            onChangeText={setUserAnswer}
            multiline={problem.type !== 'fill-blank'}
            editable={!showSolution}
          />
        )}

        {problem.type === 'true-false' && (
          <View style={styles.optionsContainer}>
            {['True', 'False'].map((opt, i) => (
              <TouchableOpacity key={i} style={[styles.optionBtn, selectedOption === i && styles.optionBtnSelected]} onPress={() => setSelectedOption(i)} disabled={showSolution}>
                <Text style={[styles.optionText, selectedOption === i && styles.optionTextSelected]}>{opt}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {showHint > 0 && problem.hints && (
          <View style={styles.hintBox}>
            <Text style={styles.hintLabel}>Hint {showHint}</Text>
            <Text style={styles.hintText}>{renderLatex(problem.hints[showHint - 1])}</Text>
          </View>
        )}

        {showSolution && (
          <View style={styles.solutionBox}>
            <Text style={[styles.solutionLabel, { color: results?.[problem.id] ? '#14B8A6' : '#ef4444' }]}>
              {feedback}
            </Text>
            {!!roastLine && !results?.[problem.id] && (
              <View style={[styles.roastBox, { borderColor: tierColor + '55', backgroundColor: tierColor + '12' }]}>
                <View style={[styles.roastHeaderRow, !ROAST_TIER_BADGE_ENABLED && styles.roastHeaderRowEnd]}>
                  {ROAST_TIER_BADGE_ENABLED && (
                    <Text style={[styles.roastBadge, { color: tierColor }]}>{tierName} level</Text>
                  )}
                  <TouchableOpacity
                    onPress={onToggleRoastMute}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityLabel={roastMuted ? 'Unmute roast voice' : 'Mute roast voice'}
                    accessibilityHint={roastMuted ? 'Roast voice is off. Tap to hear future roasts.' : 'Roast is spoken aloud. Tap to mute.'}
                    accessibilityRole="button"
                    style={styles.roastMuteBtn}
                  >
                    <IconSymbol
                      name={roastMuted ? 'speaker.slash.fill' : speakingRoast ? 'stop.fill' : 'speaker.wave.2.fill'}
                      size={16}
                      color={roastMuted ? '#6B7280' : speakingRoast ? '#ef4444' : tierColor}
                    />
                  </TouchableOpacity>
                </View>
                <Text style={styles.roastText}>{roastLine}</Text>
                {!!speakingRoast && !roastMuted && <Text style={styles.speakingNote}>Speaking…</Text>}
                {!!backgroundNote && <Text style={styles.backgroundNote}>{backgroundNote}</Text>}
              </View>
            )}
            <Text style={styles.solutionTitle}>Worked Solution:</Text>
            <MarkdownText text={renderLatex(problem.workedSolution)} fontSize={12} color="#4B5563" lineHeight={18} />
            {!!backgroundNote && !roastLine && <Text style={styles.backgroundNote}>{backgroundNote}</Text>}
          </View>
        )}
      </ScrollView>

      <View style={styles.examActions}>
        {!showSolution ? (
          <>
            {problem.hints?.length > 0 && showHint < problem.hints.length && (
              <TouchableOpacity style={styles.hintBtn} onPress={onHint}>
                <Text style={styles.hintBtnText}>Hint</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.nextBtn, (selectedOption === -1 && !userAnswer) && { opacity: 0.5 }]}
              onPress={onSubmit}
              disabled={loading || (selectedOption === -1 && !userAnswer)}
            >
              {loading ? <ActivityIndicator size="small" color="#0F766E" /> : <Text style={styles.nextBtnText}>Submit</Text>}
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity style={styles.nextBtn} onPress={onNext}>
            <Text style={styles.nextBtnText}>{index < total - 1 ? 'Next →' : 'Finish'}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center', alignItems: 'center' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1, borderColor: '#E5E7EB',
    padding: 20, paddingBottom: 30,
    width: '92%',
    maxWidth: 520,
    maxHeight: '88%',
    // Mobile-safe: allow the sheet to shrink instead of pushing the
    // ScrollView to zero height on small screens.
    flexGrow: 0,
    flexShrink: 1,
  },
  handle: { width: 36, height: 4, backgroundColor: '#FFFFFF', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '800', color: '#11181C' },
  subtitle: { fontSize: 12, color: '#4B5563', marginBottom: 20 },
  label: { fontSize: 11, color: '#4B5563', fontWeight: '700', letterSpacing: 1.2, marginBottom: 10, marginTop: 8 },
  errorText: { color: '#ef4444', fontSize: 13, marginBottom: 12 },
  countRow: { flexDirection: 'row', gap: 8, marginBottom: 8, flexWrap: 'wrap' },
  countBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' },
  countBtnActive: { backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#14B8A6' },
  countBtnText: { fontSize: 13, color: '#4B5563', fontWeight: '700' },
  countBtnTextActive: { color: '#0F766E' },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  typeBtn: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB' },
  typeBtnActive: { backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#14B8A6' },
  typeBtnText: { fontSize: 11, color: '#4B5563', fontWeight: '600' },
  typeBtnTextActive: { color: '#0F766E' },
  startBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#14B8A6', alignItems: 'center', marginTop: 12 },
  startBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  centerContent: { alignItems: 'center', paddingVertical: 40, gap: 10 },
  loadingText: { color: '#4B5563', fontSize: 13 },
  doneTitle: { fontSize: 20, fontWeight: '800', color: '#11181C' },
  doneScore: { fontSize: 16, color: '#0F766E', fontWeight: '700', marginTop: 8 },
  donePct: { fontSize: 36, fontWeight: '900', color: '#0F766E' },
  closeBtn: { marginTop: 8, paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', paddingHorizontal: 30 },
  closeBtnText: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
  examTopBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexShrink: 0, width: '100%' },
  counterText: { fontSize: 13, fontWeight: '700', color: '#4B5563' },
  diffBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1 },
  diffBadgeText: { fontSize: 11, fontWeight: '800' },
  // Mobile fix: NEVER use flex:1 on a ScrollView inside an auto-sized modal
  // sheet — on small phones the parent has no bounded flex height so flex:1
  // collapses to 0 and questions disappear. flexShrink lets it take available
  // space and scroll the rest.
  practiceRoot: { width: '100%', flexGrow: 0, flexShrink: 1 },
  examScroll: { flexGrow: 0, flexShrink: 1, width: '100%', minHeight: 120, maxHeight: 420 },
  examScrollContent: { flexGrow: 0, paddingBottom: 8 },
  questionBox: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB', padding: 18, marginBottom: 16 },
  questionBadge: { backgroundColor: 'rgba(20,184,166,0.07)', borderWidth: 1, borderColor: '#99F6E4', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start', marginBottom: 12 },
  questionBadgeText: { fontSize: 9, color: '#0F766E', fontWeight: '700', letterSpacing: 1.5 },
  optionsContainer: { gap: 8, marginBottom: 16 },
  optionBtn: { paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF' },
  optionBtnSelected: { borderColor: '#14B8A6', backgroundColor: 'rgba(20,184,166,0.1)' },
  optionText: { color: '#4B5563', fontSize: 13 },
  optionTextSelected: { color: '#0F766E', fontWeight: '700' },
  textInput: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: '#11181C', fontSize: 14, marginBottom: 16 },
  hintBtn: { paddingVertical: 10, borderRadius: 10, alignItems: 'center', backgroundColor: 'rgba(251,191,36,0.08)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.2)', marginBottom: 8 },
  hintBtnText: { color: '#fbbf24', fontSize: 13, fontWeight: '700' },
  hintBox: { backgroundColor: 'rgba(251,191,36,0.06)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.15)', borderRadius: 10, padding: 12, marginBottom: 12 },
  hintLabel: { fontSize: 11, color: '#fbbf24', fontWeight: '700', marginBottom: 4 },
  hintText: { fontSize: 12, color: '#4B5563' },
  solutionBox: { backgroundColor: 'rgba(20,184,166,0.06)', borderWidth: 1, borderColor: '#99F6E4', borderRadius: 10, padding: 14, marginBottom: 12 },
  solutionLabel: { fontSize: 14, fontWeight: '700', marginBottom: 8 },
  solutionTitle: { fontSize: 11, color: '#4B5563', fontWeight: '700', letterSpacing: 1, marginBottom: 6 },
  roastBox: { borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 10, marginTop: 4 },
  roastHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  // TEMPORARY: keeps the mute button right-aligned while the tier badge is hidden.
  roastHeaderRowEnd: { justifyContent: 'flex-end' },
  roastBadge: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  roastMuteBtn: { padding: 6, borderRadius: 6 },
  roastText: { fontSize: 13, color: '#11181C', lineHeight: 19, fontWeight: '600' },
  speakingNote: { fontSize: 11, color: '#6B7280', marginTop: 4 },
  backgroundNote: { fontSize: 11, color: '#6B7280', marginTop: 6, fontStyle: 'italic' },
  examActions: { marginTop: 8, flexShrink: 0, width: '100%' },
  nextBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: '#14B8A6', alignItems: 'center' },
  nextBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },

  doneStatsRow: { flexDirection: 'row', gap: 24, marginTop: 12 },
  doneStat: { alignItems: 'center' },
  doneStatValue: { fontSize: 20, fontWeight: '900', color: '#11181C' },
  doneStatLabel: { fontSize: 11, color: '#4B5563', fontWeight: '600', marginTop: 2 },
  donePerfLabel: { fontSize: 15, fontWeight: '700', color: '#0F766E', marginTop: 10 },
});

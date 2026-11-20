/**
 * MCQ Component — renders selectable multiple choice questions
 * detected from the tutor's response text.
 *
 * Format detected:
 *   Q1: What is X?
 *   A) option
 *   B) option
 *   C) option
 *   D) option
 */

import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View, ViewStyle } from 'react-native';
import { MathMarkdownText } from '@/components/math-markdown';
import { useTheme } from '@/contexts/theme-context';

const EM = '#14B8A6';
const RED = '#ef4444';

export interface MCQQuestion {
  question: string;
  options: string[];
  correctIndex: number | null; // null until graded
}

interface MCQBlockProps {
  questions: MCQQuestion[];
  onAllAnswered: (answers: string[]) => void;
}

interface QuizAnswerInputProps {
  onSubmit: (answer: string) => void;
}

export function QuizAnswerInput({ onSubmit }: QuizAnswerInputProps) {
  const { palette } = useTheme();
  const mcqStyles = useMemo(() => makeMcqStyles(palette as unknown as Record<string, string>), [palette]);
  const [answer, setAnswer] = useState('');
  const canSubmit = answer.trim().length > 0;

  return (
    <View style={mcqStyles.freeResponse}>
      <TextInput
        value={answer}
        onChangeText={setAnswer}
        placeholder="Type your answer…"
        placeholderTextColor={palette.muted}
        multiline
        style={mcqStyles.answerInput}
        accessibilityLabel="Type your quiz answer"
      />
      <TouchableOpacity
        style={[mcqStyles.submitBtn, !canSubmit && mcqStyles.submitBtnDisabled]}
        onPress={() => {
          if (!canSubmit) return;
          onSubmit(answer.trim());
          setAnswer('');
        }}
        activeOpacity={0.7}
        disabled={!canSubmit}
        accessibilityRole="button"
      >
        <Text style={mcqStyles.submitText}>Submit answer</Text>
      </TouchableOpacity>
    </View>
  );
}

export function MCQBlock({ questions, onAllAnswered }: MCQBlockProps) {
  const { palette } = useTheme();
  const mcqStyles = useMemo(() => makeMcqStyles(palette as unknown as Record<string, string>), [palette]);
  const [answers, setAnswers] = useState<(number | null)[]>(
    new Array(questions.length).fill(null),
  );
  const [submitted, setSubmitted] = useState(false);
  const [showCorrect, setShowCorrect] = useState(false);

  const hasKnownAnswers = questions.some(q => q.correctIndex !== null);

  const handleSelect = (qIndex: number, optionIndex: number) => {
    if (submitted) return;
    const next = [...answers];
    next[qIndex] = optionIndex;
    setAnswers(next);
  };

  const allAnswered = answers.every((a) => a !== null);

  const handleSubmit = () => {
    if (!allAnswered || submitted) return;
    setSubmitted(true);
    if (hasKnownAnswers) setShowCorrect(true);

    // Format answers for the tutor
    const formatted = questions.map((q, i) => {
      const chosen = String.fromCharCode(65 + (answers[i] ?? 0));
      return `Q${i + 1}: ${chosen}`;
    });
    onAllAnswered(formatted);
  };

  return (
    <View style={mcqStyles.container}>
      {questions.map((q, qi) => {
        const selected = answers[qi];
        return (
          <View key={qi} style={mcqStyles.questionBlock}>
              <MathMarkdownText
                text={q.question}
                fontSize={14}
                color={palette.text}
                lineHeight={20}
                fontWeight="600"
              />
              {q.options.map((opt, oi) => {
              const isSelected = selected === oi;
              const isCorrect = hasKnownAnswers && showCorrect && oi === q.correctIndex;
              const isWrong = hasKnownAnswers && showCorrect && isSelected && oi !== q.correctIndex;

              let optionStyle: ViewStyle = mcqStyles.option;
              let optionTextColor = '#9ca3af';

              if (isSelected && !showCorrect) {
                optionStyle = { ...mcqStyles.option, ...mcqStyles.optionSelected };
                optionTextColor = '#fff';
              }
              if (isCorrect) {
                optionStyle = { ...mcqStyles.option, ...mcqStyles.optionCorrect };
                optionTextColor = EM;
              }
              if (isWrong) {
                optionStyle = { ...mcqStyles.option, ...mcqStyles.optionWrong };
                optionTextColor = RED;
              }

              return (
                <TouchableOpacity
                  key={oi}
                  style={optionStyle}
                  onPress={() => handleSelect(qi, oi)}
                  activeOpacity={0.7}
                  disabled={submitted}
                  accessibilityRole="radio"
                  accessibilityLabel={`${String.fromCharCode(65 + oi)}: ${opt}`}
                  accessibilityState={{ selected: isSelected, disabled: submitted }}
                >
                  <View style={[
                    mcqStyles.radio,
                    isSelected ? mcqStyles.radioSelected : undefined,
                    isCorrect ? mcqStyles.radioCorrect : undefined,
                    isWrong ? mcqStyles.radioWrong : undefined,
                  ]}>
                    {isSelected && !submitted && <View style={mcqStyles.radioDot} />}
                    {isCorrect && <Text style={mcqStyles.radioCheck}>✓</Text>}
                    {isWrong && <Text style={mcqStyles.radioX}>✗</Text>}
                  </View>
                  <View style={mcqStyles.optionContent}>
                    <MathMarkdownText
                      text={opt}
                      fontSize={13}
                      color={optionTextColor}
                      lineHeight={19}
                    />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        );
      })}

      {!submitted && allAnswered && (
        <TouchableOpacity
          style={mcqStyles.submitBtn}
          onPress={handleSubmit}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <Text style={mcqStyles.submitText}>
            {hasKnownAnswers ? 'Check answer' : questions.length === 1 ? 'Submit answer' : 'Submit answers'}
          </Text>
        </TouchableOpacity>
      )}

      {submitted && (
        <View style={mcqStyles.resultBar}>
          <Text style={mcqStyles.resultText}>
            {hasKnownAnswers
              ? `${questions.filter((q, i) => answers[i] === q.correctIndex).length} / ${questions.length} correct`
              : 'Answers submitted ✓'}
          </Text>
        </View>
      )}
    </View>
  );
}

const QUESTION_HEADER = /^\s*(?:Q(?:uestion)?\s*\d*\s*[:.)–—-]|Question\s+\d+\s*[–—:-])\s*(.*?)\s*$/i;
const OPTION_LINE = /^\s*(?:[-*+]\s+)?(?:\*\*)?([A-D])(?:[).:]|\s+-)(?:\*\*)?\s*(.+?)\s*$/i;
const ANSWER_SECTION = /^\s*(?:answer(?:\s*(?:key|sketch|s))?|correct answers?|solutions?|explanations?)(?:\s*:|\s*$|\s+(?:follows?|below|are)\b)/i;

// Single-test gate for the per-chunk stream path: parseMCQ and
// sanitizeQuizResponse can only change text that contains a question header,
// an answer-key section, or an A-option line (the headerless A–D fallback
// requires all four options, so an A line must exist). Ordinary replies skip
// 3+ full-text parses per chunk. Composed from the real marker sources (no
// drift); may only over-fire (harmless — that just runs the old path),
// never under-fire. The parser strips ** before matching, so the gate does
// too — otherwise **Question 1:** would slip through.
const MAYBE_QUIZ_RE = new RegExp(
  `(?:${QUESTION_HEADER.source})|(?:${ANSWER_SECTION.source})|(?:^\\s*(?:[-*+]\\s+)?A(?:[).:]|\\s+-))`,
  'im',
);
export function maybeHasQuiz(text: string): boolean {
  return MAYBE_QUIZ_RE.test(text.indexOf('**') === -1 ? text : text.replace(/\*\*/g, ''));
}

export interface ParsedMCQ {
  question: MCQQuestion;
  startLine: number;
  endLine: number;
}

interface ParsedOpenQuizQuestion {
  question: string;
  startLine: number;
  endLine: number;
}

export function parseOpenQuizQuestion(text: string): ParsedOpenQuizQuestion | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  for (let startLine = 0; startLine < lines.length; startLine++) {
    const line = lines[startLine].replace(/\*\*/g, '').trim();
    const header = line.match(QUESTION_HEADER);
    if (!header || ANSWER_SECTION.test(line)) continue;

    const questionLines = header?.[1] ? [header[1]] : [];

    let endLine = startLine;
    for (let lineIndex = startLine + 1; lineIndex < lines.length; lineIndex++) {
      const nextLine = lines[lineIndex].replace(/\*\*/g, '').trim();
      if (ANSWER_SECTION.test(nextLine) || QUESTION_HEADER.test(nextLine)) break;
      if (!nextLine && questionLines.length > 0) break;
      if (nextLine) questionLines.push(lines[lineIndex]);
      endLine = lineIndex;
    }

    const question = questionLines.join('\n').trim();
    if (question) return { question, startLine, endLine };
  }

  return null;
}

function parseFirstMCQ(text: string): ParsedMCQ | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  const parseCandidate = (questionLines: string[], optionStart: number, startLine: number) => {
    const options = new Map<string, string>();
    let endLine = optionStart;
    for (let lineIndex = optionStart; lineIndex < lines.length; lineIndex++) {
      const line = lines[lineIndex];
      if (ANSWER_SECTION.test(line) || QUESTION_HEADER.test(line)) break;

      const option = line.match(OPTION_LINE);
      if (option) {
        options.set(option[1].toUpperCase(), option[2].trim());
        endLine = lineIndex;
      } else if (options.size > 0 && line.trim()) {
        break;
      }

      if (options.size === 4) break;
    }

    const orderedOptions = ['A', 'B', 'C', 'D'].map((letter) => options.get(letter));
    const question = questionLines.join('\n').trim();
    if (question && orderedOptions.every((option): option is string => !!option)) {
      return {
        question: {
          question,
          options: orderedOptions,
          correctIndex: null,
        },
        startLine,
        endLine,
      };
    }
    return null;
  };

  for (let startLine = 0; startLine < lines.length; startLine++) {
    const normalizedHeader = lines[startLine].replace(/\*\*/g, '').trim();
    const header = normalizedHeader.match(QUESTION_HEADER);
    if (!header) continue;
    const questionLines = header[1] ? [header[1]] : [];
    for (let lineIndex = startLine + 1; lineIndex < lines.length; lineIndex++) {
      if (OPTION_LINE.test(lines[lineIndex])) {
        const parsed = parseCandidate(questionLines, lineIndex, startLine);
        if (parsed) return parsed;
        break;
      }
      if (QUESTION_HEADER.test(lines[lineIndex].replace(/\*\*/g, '').trim())) break;
      questionLines.push(lines[lineIndex]);
    }
  }

  // Some model responses omit a "Q1:" header. If they still provide the
  // complete A-D option set, treat the text immediately above it as the
  // question rather than leaving a requested quiz as unanswerable prose.
  for (let optionStart = 0; optionStart < lines.length; optionStart++) {
    const firstOption = lines[optionStart].match(OPTION_LINE);
    if (!firstOption || firstOption[1].toUpperCase() !== 'A') continue;

    let questionEnd = optionStart - 1;
    while (questionEnd >= 0 && !lines[questionEnd].trim()) questionEnd--;
    let questionStart = questionEnd;
    while (questionStart > 0 && lines[questionStart - 1].trim()) questionStart--;
    const questionLines = lines.slice(questionStart, questionEnd + 1);
    const parsed = parseCandidate(questionLines, optionStart, questionStart);
    if (parsed) return parsed;
  }
  return null;
}

/**
 * Count Q-prefixed question headers in a tutor reply (stops at an answer
 * key so leaked "Q1: A" rows are never counted). Used to size batch renders
 * and sanitizers to what the model actually emitted.
 */
export function countQuestionHeaders(text: string): number {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let n = 0;
  for (const line of lines) {
    const trimmed = line.replace(/\*\*/g, '').trim();
    if (ANSWER_SECTION.test(trimmed)) break;
    if (QUESTION_HEADER.test(trimmed)) n += 1;
  }
  return n;
}

/**
 * Parse up to maxQuestions complete radio-button questions, in order.
 * maxQuestions = 1 behaves exactly like the legacy first-only parse
 * (including the headerless A-D fallback); larger values collect
 * successive Q-headed blocks and never touch the answer key.
 */
export function parseAllMCQs(text: string, maxQuestions = 10): ParsedMCQ[] {
  const cap = Math.min(Math.max(maxQuestions, 1), 10);
  const out: ParsedMCQ[] = [];
  let remainingLines = text.replace(/\r\n?/g, '\n').split('\n');
  let offset = 0;
  while (out.length < cap) {
    const parsed = parseFirstMCQ(remainingLines.join('\n'));
    if (!parsed) break;
    out.push({
      question: parsed.question,
      startLine: parsed.startLine + offset,
      endLine: parsed.endLine + offset,
    });
    const consumed = parsed.endLine + 1;
    if (consumed >= remainingLines.length) break;
    remainingLines = remainingLines.slice(consumed);
    offset += consumed;
  }
  return out;
}

/**
 * Parse radio-button questions from tutor text. Defaults to the legacy
 * first-only behaviour; pass a larger maxQuestions to render an explicit
 * batch ("give me 5 questions"). The answer key is never included.
 */
export function parseMCQ(text: string, maxQuestions = 1): MCQQuestion[] | null {
  const parsed = parseAllMCQs(text, maxQuestions);
  return parsed.length ? parsed.map((p) => p.question) : null;
}

export function getMCQPreamble(text: string): string {
  const parsed = parseFirstMCQ(text);
  if (!parsed) return text.trim();
  return text.replace(/\r\n?/g, '\n').split('\n').slice(0, parsed.startLine).join('\n').trim();
}

/**
 * Keep quiz questions and their options in quiz turns. Defaults to the
 * legacy keep-one behaviour; pass a larger maxQuestions to keep an explicit
 * batch. Either way the text is used for display, persistence, and later
 * conversation context — and an answer key in the model's untrusted output
 * is always stripped so it can never leak into a later turn.
 */
export function sanitizeQuizResponse(text: string, requireQuestion = false, maxQuestions = 1): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const parsed = parseAllMCQs(text, maxQuestions);
  if (parsed.length > 0) {
    const prefix = lines.slice(0, parsed[0].startLine);
    const answerStart = prefix.findIndex((line) => ANSWER_SECTION.test(line));
    const kept: string[] = [];
    for (const block of parsed) {
      kept.push(lines[block.startLine]);
      kept.push(...lines.slice(block.startLine + 1, block.endLine + 1));
    }
    return [
      ...(answerStart === -1 ? prefix : prefix.slice(0, answerStart)),
      ...kept,
    ].join('\n').trim();
  }

  if (requireQuestion) {
    const openQuestion = parseOpenQuizQuestion(text);
    if (openQuestion) {
      return lines.slice(openQuestion.startLine, openQuestion.endLine + 1).join('\n').trim();
    }
    const unheadedQuestionLine = lines.findIndex((line) => /\?\s*$/.test(line.trim()));
    if (unheadedQuestionLine !== -1) {
      let questionStart = unheadedQuestionLine;
      while (questionStart > 0 && lines[questionStart - 1].trim()) questionStart--;
      const questionLines = lines.slice(questionStart, unheadedQuestionLine + 1);
      questionLines[0] = `Question: ${questionLines[0].trim()}`;
      return questionLines.join('\n').trim();
    }
    return 'I could not find a question to answer. Tap Retry to try again.';
  }

  let end = lines.findIndex((line) => ANSWER_SECTION.test(line));
  if (end === -1) {
    const firstQuestion = lines.findIndex((line) => QUESTION_HEADER.test(line));
    if (firstQuestion !== -1) {
      const nextQuestion = lines.findIndex((line, index) => index > firstQuestion && QUESTION_HEADER.test(line));
      if (nextQuestion !== -1) end = nextQuestion;
    }
  }
  const sanitized = (end === -1 ? lines : lines.slice(0, end)).join('\n').trim();
  return sanitized || 'I could not format a usable question. Please ask me to try again.';
}

const ANSWER_INPUT_PAIR = /\[ANSWER_INPUT\][\s\S]*\[\/ANSWER_INPUT\]/i;

/** True when the response contains a well-formed [ANSWER_INPUT]...[/ANSWER_INPUT] pair
 *  that the segment parser can render as a free-response field. */
export function hasAnswerInputPair(text: string): boolean {
  return ANSWER_INPUT_PAIR.test(text);
}

/**
 * Final-response policy shared by the AI Tutor chat flows (guided and general).
 *
 * 1. A complete MCQ block wins: keep the requested question(s) plus options
 *    and strip any leaked answer key.
 * 2. Otherwise a well-formed [ANSWER_INPUT]...[/ANSWER_INPUT] pair is the
 *    display contract for an answerable free-response question — keep it
 *    intact so the segment parser can render the response field and the tutor
 *    keeps seeing the marker in later conversation turns. This is why a quiz
 *    turn triggered by a submitted answer ("My answers: …") must NOT run the
 *    quiz sanitizer over the tutor's next [ANSWER_INPUT] question: that
 *    sanitizer has no answer-input awareness and would mangle it.
 * 3. On quiz turns with no structured output, force a question out of the
 *    response; otherwise return the text unchanged.
 */
export function sanitizeTutorFinalResponse(
  text: string,
  isQuizTurn: boolean,
  requestedQuestion = false,
  maxQuestions = 1,
): string {
  if (parseMCQ(text, maxQuestions)) {
    return sanitizeQuizResponse(text, requestedQuestion, maxQuestions);
  }

  if (hasAnswerInputPair(text)) {
    return text.trim();
  }

  if (isQuizTurn) {
    return sanitizeQuizResponse(text, requestedQuestion, maxQuestions);
  }

  return text.trim();
}

// Theme-driven so quiz questions/options stay readable in dark mode.
const makeMcqStyles = (p: Record<string, string>) => StyleSheet.create({
  container: { gap: 16, paddingVertical: 4 },
  questionBlock: { gap: 6 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: p.card,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  optionSelected: {
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderColor: p.tintBorder,
  },
  optionCorrect: {
    backgroundColor: 'rgba(20,184,166,0.12)',
    borderColor: EM,
  },
  optionWrong: {
    backgroundColor: 'rgba(239,68,68,0.1)',
    borderColor: RED,
  },
  optionContent: { flex: 1 },
  freeResponse: { gap: 8, paddingTop: 4 },
  answerInput: {
    minHeight: 72,
    maxHeight: 180,
    borderWidth: 1,
    borderColor: p.tintBorder,
    borderRadius: 10,
    padding: 10,
    color: p.text,
    backgroundColor: p.card,
    textAlignVertical: 'top',
  },
  submitBtnDisabled: { opacity: 0.45 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: p.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: EM },
  radioCorrect: { borderColor: EM, backgroundColor: 'rgba(20,184,166,0.2)' },
  radioWrong: { borderColor: RED, backgroundColor: 'rgba(239,68,68,0.2)' },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: EM },
  radioCheck: { color: EM, fontSize: 11, fontWeight: '800' },
  radioX: { color: RED, fontSize: 11, fontWeight: '800' },
  submitBtn: {
    backgroundColor: EM,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  submitText: { color: '#11181C', fontSize: 13, fontWeight: '700' },
  resultBar: {
    backgroundColor: 'rgba(20,184,166,0.08)',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
    marginTop: 4,
  },
  resultText: { color: EM, fontSize: 13, fontWeight: '700' },
});

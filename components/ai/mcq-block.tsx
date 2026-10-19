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

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { MathMarkdownText } from '@/components/math-markdown';

const EM = '#10b981';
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

export function MCQBlock({ questions, onAllAnswered }: MCQBlockProps) {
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
                color="#e5e7eb"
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

const QUESTION_HEADER = /^\s*(?:Q(?:uestion)?\s*\d+\s*[:.)-]|Question\s+\d+\s*[–—:-])\s*(.*?)\s*$/i;
const OPTION_LINE = /^\s*([A-D])[).:]\s*(.+?)\s*$/i;
const ANSWER_SECTION = /^\s*(?:answer(?:\s*(?:key|sketch|s))?|correct answers?|solutions?|explanations?)(?:\s*:|\s*$|\s+(?:follows?|below|are)\b)/i;

interface ParsedMCQ {
  question: MCQQuestion;
  startLine: number;
  endLine: number;
}

function parseFirstMCQ(text: string): ParsedMCQ | null {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  for (let startLine = 0; startLine < lines.length; startLine++) {
    const header = lines[startLine].match(QUESTION_HEADER);
    if (!header) continue;

    const questionLines = header[1] ? [header[1]] : [];
    const options = new Map<string, string>();
    let endLine = startLine;

    for (let lineIndex = startLine + 1; lineIndex < lines.length; lineIndex++) {
      const line = lines[lineIndex];
      if (ANSWER_SECTION.test(line) || QUESTION_HEADER.test(line)) break;

      const option = line.match(OPTION_LINE);
      if (option) {
        options.set(option[1].toUpperCase(), option[2].trim());
        endLine = lineIndex;
      } else if (options.size === 0) {
        questionLines.push(line);
        endLine = lineIndex;
      } else if (line.trim()) {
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
  }
  return null;
}

/**
 * Parse one radio-button question from tutor text. The answer key and later
 * questions are deliberately excluded from the rendered quiz.
 */
export function parseMCQ(text: string): MCQQuestion[] | null {
  const parsed = parseFirstMCQ(text);
  return parsed ? [parsed.question] : null;
}

export function getMCQPreamble(text: string): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const questionLine = lines.findIndex((line) => QUESTION_HEADER.test(line));
  return questionLine === -1 ? text.trim() : lines.slice(0, questionLine).join('\n').trim();
}

/**
 * Keep only one question and its options in quiz turns. This sanitized text is
 * used for display, persistence, and later conversation context so an answer
 * key in the model's untrusted output cannot leak into a later turn.
 */
export function sanitizeQuizResponse(text: string, requireQuestion = false): string {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const parsed = parseFirstMCQ(text);
  if (parsed) {
    const prefix = lines.slice(0, parsed.startLine);
    const answerStart = prefix.findIndex((line) => ANSWER_SECTION.test(line));
    return [
      ...(answerStart === -1 ? prefix : prefix.slice(0, answerStart)),
      lines[parsed.startLine],
      ...lines.slice(parsed.startLine + 1, parsed.endLine + 1),
    ].join('\n').trim();
  }

  if (requireQuestion) {
    return 'I could not format this as an in-chat multiple-choice question. Tap Retry to try again.';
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

const mcqStyles = StyleSheet.create({
  container: { gap: 16, paddingVertical: 4 },
  questionBlock: { gap: 6 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  optionSelected: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: 'rgba(16,185,129,0.4)',
  },
  optionCorrect: {
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderColor: EM,
  },
  optionWrong: {
    backgroundColor: 'rgba(239,68,68,0.1)',
    borderColor: RED,
  },
  optionContent: { flex: 1 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: EM },
  radioCorrect: { borderColor: EM, backgroundColor: 'rgba(16,185,129,0.2)' },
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
  submitText: { color: '#000', fontSize: 13, fontWeight: '700' },
  resultBar: {
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
    marginTop: 4,
  },
  resultText: { color: EM, fontSize: 13, fontWeight: '700' },
});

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
import { StyleSheet, Text, TouchableOpacity, View, ViewStyle, TextStyle } from 'react-native';
import { renderLatex } from '@/lib/latex-renderer';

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
            <Text style={mcqStyles.questionText}>{renderLatex(q.question)}</Text>
            {q.options.map((opt, oi) => {
              const isSelected = selected === oi;
              const isCorrect = hasKnownAnswers && showCorrect && oi === q.correctIndex;
              const isWrong = hasKnownAnswers && showCorrect && isSelected && oi !== q.correctIndex;

              let optionStyle: ViewStyle = mcqStyles.option;
              let textStyle: TextStyle = mcqStyles.optionText;

              if (isSelected && !showCorrect) {
                optionStyle = { ...mcqStyles.option, ...mcqStyles.optionSelected };
                textStyle = { ...mcqStyles.optionText, ...mcqStyles.optionTextSelected };
              }
              if (isCorrect) {
                optionStyle = { ...mcqStyles.option, ...mcqStyles.optionCorrect };
                textStyle = { ...mcqStyles.optionText, ...mcqStyles.optionTextCorrect };
              }
              if (isWrong) {
                optionStyle = { ...mcqStyles.option, ...mcqStyles.optionWrong };
                textStyle = { ...mcqStyles.optionText, ...mcqStyles.optionTextWrong };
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
                  <Text style={textStyle}>{renderLatex(opt)}</Text>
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

/**
 * Parse MCQ questions from tutor response text.
 * Returns null if no MCQ pattern is found.
 */
export function parseMCQ(text: string): MCQQuestion[] | null {
  // Match Q1: ... patterns
  const qPattern = /Q(\d+):\s*(.+?)(?=\n|$)/gi;
  const questions: MCQQuestion[] = [];
  let match: RegExpExecArray | null;

  while ((match = qPattern.exec(text)) !== null) {
    const qNum = parseInt(match[1], 10);
    const qText = match[2].trim();

    // Find options after this question
    const afterQ = text.slice(match.index + match[0].length);
    const optionLines = afterQ.match(/^[A-D]\)\s*.+$/gm);

    if (optionLines && optionLines.length >= 4) {
      const options = optionLines.slice(0, 4).map((line) =>
        line.replace(/^[A-D]\)\s*/, '').trim(),
      );
      questions.push({
        question: `Q${qNum}: ${qText}`,
        options,
        correctIndex: null, // not known until graded
      });
    }
  }

  return questions.length >= 1 ? questions : null;
}

const mcqStyles = StyleSheet.create({
  container: { gap: 16, paddingVertical: 4 },
  questionBlock: { gap: 6 },
  questionText: { color: '#e5e7eb', fontSize: 14, fontWeight: '600', lineHeight: 20 },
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
  optionText: { color: '#9ca3af', fontSize: 13, flex: 1 },
  optionTextSelected: { color: '#fff' },
  optionTextCorrect: { color: EM },
  optionTextWrong: { color: RED },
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

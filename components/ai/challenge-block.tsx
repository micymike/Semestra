/**
 * ChallengeBlock — interactive open-answer challenge card.
 *
 * Rendered from [CHALLENGE] blocks in tutor responses (see
 * lib/challenge-protocol.ts). The student writes their reasoning in an
 * exam-style textarea and submits it back to the tutor for marking —
 * the pedagogy is "mark the reasoning, not just the answer".
 *
 * Visual language matches MCQBlock (same green, same dark card treatment)
 * so mixed quiz content feels like one product.
 */

import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { MarkdownText } from '@/components/markdown-text';
import { renderLatex } from '@/lib/latex-renderer';
import { ChallengeData } from '@/lib/challenge-protocol';

const EM = '#10b981';

interface ChallengeBlockProps {
  challenge: ChallengeData;
  /** Fires when the student submits their attempt. */
  onSubmit?: (answer: string) => void;
}

export function ChallengeBlock({ challenge, onSubmit }: ChallengeBlockProps) {
  const [answer, setAnswer] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const canSubmit = !submitted && answer.trim().length > 0;

  const handleSubmit = () => {
    if (!canSubmit) return;
    setSubmitted(true);
    onSubmit?.(answer.trim());
  };

  return (
    <View style={styles.card}>
      {/* Header: topic label + marks badge */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>🎯 {challenge.title || 'Challenge'}</Text>
        {typeof challenge.marks === 'number' && challenge.marks > 0 && (
          <View style={styles.marksBadge}>
            <Text style={styles.marksText}>{challenge.marks} marks</Text>
          </View>
        )}
      </View>

      {/* Question — full LaTeX/markdown support */}
      <View style={styles.questionBox}>
        <MarkdownText
          text={renderLatex(challenge.question)}
          fontSize={13.5}
          color="#e5e7eb"
          lineHeight={21}
          fontWeight="500"
        />
      </View>

      {!submitted ? (
        <>
          <Text style={styles.instruction}>
            Write your solution as you would in an exam — show the reasoning, not just the final answer.
          </Text>

          <TextInput
            style={styles.input}
            multiline
            textAlignVertical="top"
            value={answer}
            onChangeText={setAnswer}
            placeholder={challenge.hint || 'Start here…'}
            placeholderTextColor="rgba(255,255,255,0.35)"
            editable={!submitted}
          />

          <TouchableOpacity
            style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={!canSubmit}
            activeOpacity={0.8}
          >
            <Text style={styles.submitText}>
              {submitted ? 'Sent for marking' : 'Submit my answer for marking'}
            </Text>
          </TouchableOpacity>
        </>
      ) : (
        <View style={styles.submittedBox}>
          <Text style={styles.submittedLabel}>✅ Sent for marking</Text>
          <Text style={styles.submittedAnswer}>{answer}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(16,185,129,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.28)',
    borderRadius: 14,
    padding: 14,
    gap: 10,
    marginVertical: 6,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerTitle: {
    color: '#e5e7eb',
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  marksBadge: {
    backgroundColor: 'rgba(16,185,129,0.15)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  marksText: {
    color: EM,
    fontSize: 11,
    fontWeight: '700',
  },
  questionBox: {
    gap: 2,
  },
  instruction: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
    lineHeight: 17,
    fontStyle: 'italic',
  },
  input: {
    minHeight: 96,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 10,
    color: '#ffffff',
    fontSize: 14,
    lineHeight: 20,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  submitBtn: {
    backgroundColor: EM,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  submitBtnDisabled: {
    opacity: 0.4,
  },
  submitText: {
    color: '#04110c',
    fontSize: 14,
    fontWeight: '700',
  },
  submittedBox: {
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderRadius: 10,
    padding: 10,
  },
  submittedLabel: {
    color: EM,
    fontSize: 12,
    fontWeight: '700',
  },
  submittedAnswer: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 13,
    lineHeight: 19,
  },
});

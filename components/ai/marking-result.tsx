/**
 * MarkingResult — structured rubric card for challenge marking.
 *
 * Renders the [MARKING] block from tutor responses (see
 * lib/marking-protocol.ts). Shows score, verdict badge, per-criterion
 * breakdown with checkmarks/X marks, and encouragement.
 *
 * Visual language matches ChallengeBlock and MCQBlock (same dark card treatment).
 */

import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MarkdownText } from '@/components/markdown-text';
import { renderLatex } from '@/lib/latex-renderer';
import { sanitizeMarking, validateMarking, type MarkingData } from '@/lib/marking-protocol';


const EM = '#10b981';
const RED = '#ef4444';
const ORANGE = '#f59e0b';

function verdictColor(verdict: string): string {
  const v = verdict.toLowerCase();
  if (v.includes('solid') || v.includes('excellent') || v.includes('great')) return EM;
  if (v.includes('good') || v.includes('almost')) return ORANGE;
  if (v.includes('needs') || v.includes('work')) return RED;
  return ORANGE;
}

interface MarkingResultProps {
  marking: MarkingData;
}

export function MarkingResult({ marking }: MarkingResultProps) {
  const [expanded, setExpanded] = useState(true);
  const safe = validateMarking(marking) ? marking : sanitizeMarking(marking);
  const vColor = verdictColor(safe.verdict);
  const pct = safe.max > 0 ? Math.round((safe.score / safe.max) * 100) : 0;

  return (
    <View style={styles.card}>
      {/* Encouragement line */}
      {safe.encouragement ? (
        <Text style={styles.encouragement}>{safe.encouragement}</Text>
      ) : null}

      {/* Score header */}
      <View style={styles.scoreHeader}>
        <View style={styles.scoreLeft}>
          <Text style={styles.scoreLabel}>Your marks</Text>
          <Text style={[styles.scoreValue, { color: vColor }]}>
            {safe.score}/{safe.max}
          </Text>
        </View>
        {safe.verdict ? (
          <View style={[styles.verdictBadge, { backgroundColor: `${vColor}20`, borderColor: `${vColor}60` }]}>
            <Text style={[styles.verdictText, { color: vColor }]}>{safe.verdict}</Text>
          </View>
        ) : null}
      </View>

      {/* Score bar */}
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: vColor }]} />
      </View>

      {/* Toggle */}
      <TouchableOpacity
        style={styles.toggleRow}
        onPress={() => setExpanded((e) => !e)}
        activeOpacity={0.7}
      >
        <Text style={styles.toggleText}>
          {expanded ? 'Hide breakdown' : 'Show breakdown'}
        </Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color="#9ca3af" />
      </TouchableOpacity>

      {/* Criteria breakdown */}
      {expanded && safe.criteria.length > 0 && (
        <View style={styles.criteriaList}>
          {safe.criteria.map((c) => (
            <View key={c.number} style={styles.criterionRow}>
              <View style={[styles.criterionIcon, { backgroundColor: c.correct ? `${EM}20` : `${RED}20` }]}>
                <Ionicons
                  name={c.correct ? 'checkmark' : 'close'}
                  size={14}
                  color={c.correct ? EM : RED}
                />
              </View>
              <View style={styles.criterionBody}>
                <View style={styles.criterionHeader}>
                  <Text style={styles.criterionName}>
                    {c.number}. {c.name}
                  </Text>
                  <Text style={[styles.criterionScore, { color: c.correct ? EM : RED }]}>
                    {c.score}/{c.max}
                  </Text>
                </View>
                <MarkdownText
                  text={renderLatex(c.feedback)}
                  fontSize={12}
                  color="rgba(255,255,255,0.6)"
                  lineHeight={17}
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 16,
    padding: 16,
    gap: 12,
    marginVertical: 8,
  },
  encouragement: {
    color: '#e5e7eb',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
  },
  scoreHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  scoreLabel: {
    color: '#9ca3af',
    fontSize: 13,
    fontWeight: '600',
  },
  scoreValue: {
    fontSize: 28,
    fontWeight: '800',
  },
  verdictBadge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
  },
  verdictText: {
    fontSize: 12,
    fontWeight: '700',
  },
  barTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  toggleText: {
    color: '#9ca3af',
    fontSize: 12,
    fontWeight: '600',
  },
  criteriaList: {
    gap: 10,
  },
  criterionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  criterionIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  criterionBody: {
    flex: 1,
    gap: 3,
  },
  criterionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: 8,
  },
  criterionName: {
    color: '#e5e7eb',
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  criterionScore: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 0,
  },
});
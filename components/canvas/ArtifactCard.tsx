/**
 * ArtifactCard — chat-embedded card for a Canvas artifact (slides / document).
 * Mirrors the MCQBlock/ChallengeBlock pattern: the raw payload never renders
 * as chat text; the card offers Open-in-Canvas (+ meta) instead.
 */

import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Artifact } from '@/lib/artifacts';
import { countWords, isDocumentPayload, isSlidesPayload } from '@/lib/artifacts';

interface ArtifactCardProps {
  artifact: Artifact;
  onOpen: (artifact: Artifact) => void;
}

export function ArtifactCard({ artifact, onOpen }: ArtifactCardProps) {
  const isSlides = artifact.kind === 'slides';
  const slideCount =
    isSlides && isSlidesPayload(artifact.payload) ? artifact.payload.deck.slides.length : 0;
  const words =
    !isSlides && isDocumentPayload(artifact.payload)
      ? countWords(`${artifact.payload.title} ${artifact.payload.body}`)
      : 0;

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.iconBox, isSlides ? styles.iconSlides : styles.iconDoc]}>
          <Ionicons
            name={isSlides ? 'easel-outline' : 'document-text-outline'}
            size={22}
            color="#10b981"
          />
        </View>
        <View style={styles.meta}>
          <Text style={styles.kind}>{isSlides ? 'SLIDES' : artifact.payload && isDocumentPayload(artifact.payload) && artifact.payload.flavor === 'report' ? 'REPORT' : 'ESSAY'}</Text>
          <Text style={styles.title} numberOfLines={2}>
            {artifact.title}
          </Text>
          <Text style={styles.sub}>
            {isSlides ? `${slideCount} slides · speaker notes` : `${words.toLocaleString()} words`}
          </Text>
        </View>
      </View>
      <TouchableOpacity style={styles.openBtn} onPress={() => onOpen(artifact)} activeOpacity={0.85}>
        <Ionicons name={isSlides ? 'play' : 'open-outline'} size={14} color="#000000" />
        <Text style={styles.openText}>{isSlides ? 'Present' : 'Open Canvas'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#0b0b0b',
    borderWidth: 1,
    borderColor: '#1c1c1c',
    borderRadius: 12,
    padding: 12,
    marginVertical: 6,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.25)',
    flexShrink: 0,
  },
  iconSlides: {},
  iconDoc: {},
  meta: { flex: 1, minWidth: 0 },
  kind: { fontSize: 9, fontWeight: '700', color: '#10b981', letterSpacing: 1.2 },
  title: { fontSize: 14, fontWeight: '600', color: '#ffffff', marginTop: 2 },
  sub: { fontSize: 11, color: '#6b7280', marginTop: 2 },
  openBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#10b981',
    borderRadius: 9,
    paddingVertical: 9,
    marginTop: 10,
  },
  openText: { fontSize: 13, fontWeight: '700', color: '#000000' },
});

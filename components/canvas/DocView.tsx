/**
 * DocView — Canvas reader for document artifacts (essay / report):
 * title header + full markdown body. Editing lives in the essay editor
 * (bare mode); reports are read-only v1.
 */

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { MathMarkdownText } from '@/components/math-markdown';
import { withoutLeadingH1 } from '@/lib/artifacts';
import type { CanvasFonts } from './canvas-types';

interface DocViewProps {
  title: string;
  body: string;
  meta: string;
  fonts?: CanvasFonts;
}

export function DocView({ title, body, meta, fonts }: DocViewProps) {
  return (
    <ScrollView style={d.root} contentContainerStyle={d.content} showsVerticalScrollIndicator={false}>
      <Text style={[d.title, fonts?.bold ? { fontFamily: fonts.bold } : { fontWeight: '700' }]}>
        {title}
      </Text>
      <Text style={d.meta}>{meta}</Text>
      <View style={d.divider} />
      <MathMarkdownText
        text={withoutLeadingH1(body)}
        fontSize={14}
        color="#e5e7eb"
        lineHeight={23}
        fontWeight="400"
        fontFamily={fonts?.body}
        boldFontFamily={fonts?.bold}
      />
    </ScrollView>
  );
}

const d = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingBottom: 32 },
  title: { fontSize: 22, color: '#ffffff', lineHeight: 30 },
  meta: { fontSize: 11, color: '#6b7280', marginTop: 6, letterSpacing: 0.3 },
  divider: { height: 1, backgroundColor: '#161616', marginVertical: 14 },
});

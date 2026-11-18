/**
 * MathBlock (native only) — real KaTeX typesetting for ONE display-math
 * block, matching what the web build renders.
 *
 * Only display math (equations, matrices, aligned derivations) goes through
 * a WebView. Inline math stays as lightweight Unicode text (see
 * math-markdown.tsx) — a WebView per inline span would kill scroll
 * performance in long tutor answers.
 */
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import katex from 'katex';
import { buildKatexDocument } from '@/lib/katex-webview';
import { renderLatex } from '@/lib/latex-renderer';

interface MathBlockProps {
  /** Raw LaTeX source (no delimiters): the inside of $$...$$ / \[...\] etc. */
  tex: string;
  color?: string;
  fontSize?: number;
}

const ESTIMATED_HEIGHT = 44;

/** Strip wrappers the model sometimes nests inside display blocks. */
function cleanTex(tex: string): string {
  let t = tex.trim();
  // \(...\) or \[...\] accidentally nested inside a lifted block.
  const mParen = t.match(/^\\\((.*)\\\)$/s);
  if (mParen) t = mParen[1];
  const mBracket = t.match(/^\\\[(.*)\\\]$/s);
  if (mBracket) t = mBracket[1];
  return t.trim();
}

export function MathBlock({ tex, color = '#11181C', fontSize = 17 }: MathBlockProps) {
  const [height, setHeight] = useState(ESTIMATED_HEIGHT);
  const [contentWidth, setContentWidth] = useState(0);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [failed, setFailed] = useState(false);

  const html = useMemo(() => {
    if (!tex.trim()) return null;
    try {
      const rendered = katex.renderToString(cleanTex(tex), {
        displayMode: true,
        throwOnError: true,
        strict: false,
        trust: false,
      });
      return buildKatexDocument(rendered, { color, fontSize });
    } catch {
      return null;
    }
  }, [tex, color, fontSize]);

  const onMessage = (event: { nativeEvent: { data: string } }) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data);
      const h = Math.round(Number(payload.height) || 0);
      if (h >= 20 && h <= 1200 && h !== height) setHeight(h);
      // Wide equations (long derivations, big matrices) report a scrollWidth
      // beyond the viewport — size the WebView to the content and let the
      // outer ScrollView pan sideways instead of clipping width-wise.
      const w = Math.round(Number(payload.width) || 0);
      if (w >= 20 && w <= 2400 && w !== contentWidth) setContentWidth(w);
    } catch {
      // Keep the estimated height — content is still visible, just maybe clipped.
    }
  };

  if (html === null) {
    // KaTeX rejected it: same Unicode fallback the old renderer used.
    return (
      <Text style={[styles.fallback, { color }]} selectable>
        {'  ' + renderLatex(tex, { blockDisplayMath: false })}
      </Text>
    );
  }

  return (
    <View
      style={[styles.container, { height }]}
      testID="math-block"
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0 && w !== availableWidth) setAvailableWidth(w);
      }}
    >
      <ScrollView
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator
        scrollEnabled={contentWidth > availableWidth && availableWidth > 0}
        contentContainerStyle={{ minWidth: '100%' }}
      >
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        style={[
          styles.webview,
          {
            height,
            width:
              contentWidth > availableWidth && availableWidth > 0
                ? contentWidth
                : '100%',
          },
        ]}
        scrollEnabled={false}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        javaScriptEnabled
        domStorageEnabled={false}
        cacheEnabled={false}
        androidLayerType="hardware"
        onMessage={onMessage}
        onError={() => setFailed(true)}
        onHttpError={() => setFailed(true)}
        renderError={() => (
          <Text style={[styles.fallback, { color }]} selectable>
            {'  ' + renderLatex(tex, { blockDisplayMath: false })}
          </Text>
        )}
      />
      {failed ? (
        <Text style={[styles.fallback, { color }]} selectable>
          {'  ' + renderLatex(tex, { blockDisplayMath: false })}
        </Text>
      ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: 'transparent',
    overflow: 'hidden',
    marginVertical: 2,
  },
  webview: {
    width: '100%',
    backgroundColor: 'transparent',
  },
  fallback: {
    fontSize: 15,
    lineHeight: 24,
  },
});

export default MathBlock;

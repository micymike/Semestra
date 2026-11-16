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
import { StyleSheet, Text, View } from 'react-native';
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
    <View style={[styles.container, { height }]} testID="math-block">
      <WebView
        originWhitelist={['*']}
        source={{ html }}
        style={[styles.webview, { height }]}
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

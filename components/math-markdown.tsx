/**
 * MathMarkdownText — native build.
 *
 * Same contract as the web build, split by cost:
 *  - display math ($$...$$, \[...\], LaTeX environments) → MathBlock,
 *    a real KaTeX WebView matching the web typesetting;
 *  - everything else → the lightweight Unicode MarkdownText path.
 *
 * A WebView per inline span would kill scroll performance in long tutor
 * answers, so inline math stays Unicode (identical to the old renderer).
 */
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { MarkdownText } from './markdown-text';
import { MathBlock } from './math-block';
import { renderLatex } from '@/lib/latex-renderer';
import { mathNormalise } from '@/lib/math-normalize';
import { extractDisplayMath, splitDisplaySegments } from '@/lib/math-display';
import type { MathMarkdownTextProps } from './math-markdown.types';

export * from './math-markdown.types';

export function MathMarkdownText(props: MathMarkdownTextProps) {
  const { text, fontSize = 15, color = '#11181C', deferMath, ...rest } = props;

  const segments = useMemo(() => {
    // Deferred (actively streaming): skip block splitting entirely — no
    // WebView may mount until the text settles (see deferMath docs).
    if (deferMath) return null;
    const normalised = mathNormalise(props.text ?? '');
    return splitDisplaySegments(extractDisplayMath(normalised));
  }, [props.text, deferMath]);

  // Fast path: deferred, or no display math — identical output to the old
  // renderer, zero WebViews.
  if (deferMath || !segments || (segments.length === 1 && segments[0].type === 'text')) {
    const { deferMath: _deferred, ...markdownProps } = props;
    return <MarkdownText {...markdownProps} text={renderLatex(mathNormalise(props.text ?? ''))} />;
  }

  return (
    <View>
      {segments.map((seg, i) =>
        seg.type === 'math' ? (
          <MathBlock key={`m-${i}`} tex={seg.tex} color={color} fontSize={fontSize} />
        ) : (
          <MarkdownText
            key={`t-${i}`}
            {...rest}
            fontSize={fontSize}
            color={color}
            text={renderLatex(seg.text)}
          />
        ),
      )}
    </View>
  );
}

export default MathMarkdownText;

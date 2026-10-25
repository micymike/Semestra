/**
 * MathMarkdownText — markdown + LaTeX renderer for tutor content.
 *
 * Shared contract for both platforms. The native build converts LaTeX
 * to readable Unicode and renders with the lightweight MarkdownText.
 * The web build (math-markdown.web.tsx) typesets math with KaTeX.
 */

import React from 'react';
import { MarkdownText } from './markdown-text';
import { renderLatex } from '@/lib/latex-renderer';
import { mathNormalise } from '@/lib/math-normalize';
import type { MathMarkdownTextProps } from './math-markdown.types';

export type { MathMarkdownTextProps } from './math-markdown.types';

export function MathMarkdownText(props: MathMarkdownTextProps) {
  return (
    <MarkdownText {...props} text={renderLatex(mathNormalise(props.text ?? ''))} />
  );
}

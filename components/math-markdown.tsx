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

export interface MathMarkdownTextProps {
  text: string;
  fontSize?: number;
  color?: string;
  lineHeight?: number;
  fontWeight?: 'normal' | 'bold' | '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900';
  style?: any;
  /** Custom families (e.g. Roboto). Native: exact family names.
      Web: presence switches the div to the Roboto web stack. */
  fontFamily?: string;
  boldFontFamily?: string;
}

export function MathMarkdownText(props: MathMarkdownTextProps) {
  return <MarkdownText {...props} text={renderLatex(props.text ?? '')} />;
}

/**
 * MathBlock (web stub) — never rendered on web. The web renderer
 * (math-markdown.web.tsx) typesets display math inline with KaTeX and never
 * imports this module; it exists so the cross-platform import in
 * math-markdown.tsx typechecks and Metro has a web entry point.
 */
import React from 'react';
import { Text } from 'react-native';
import { renderLatex } from '@/lib/latex-renderer';

interface MathBlockProps {
  tex: string;
  color?: string;
  fontSize?: number;
}

export function MathBlock({ tex, color = '#11181C' }: MathBlockProps) {
  return <Text style={{ color }}>{'  ' + renderLatex(tex, { blockDisplayMath: false })}</Text>;
}

export default MathBlock;

/**
 * artifacts.ts — Canvas artifact model.
 *
 * Canvas unifies everything the tutor *makes* (slides, essays, reports) into
 * one workspace. An artifact is the unit the chat references, the Canvas
 * shell renders, and the exporters serialize:
 *
 *   slides   → SlideDeck payload → present in-app + export .pptx
 *   document → { flavor: essay | report, title, markdown body }
 *              → read in-app + export .pdf / .docx
 *
 * Pure logic (no React Native imports) so it can be unit-tested with plain node.
 */

import type { SlideDeck } from './slide-deck';
import { sanitizeDeck } from './slide-deck';

export type ArtifactKind = 'slides' | 'document';
export type DocumentFlavor = 'essay' | 'report';

export interface SlidesPayload {
  deck: SlideDeck;
}

export interface DocumentPayload {
  flavor: DocumentFlavor;
  title: string;
  /** Markdown body (headings, bold, lists, tables). */
  body: string;
  topic?: string;
  pages?: number;
}

export interface Artifact {
  id: string;
  kind: ArtifactKind;
  title: string;
  createdAt: number;
  payload: SlidesPayload | DocumentPayload;
}

export function isSlidesPayload(p: Artifact['payload']): p is SlidesPayload {
  return (p as SlidesPayload).deck !== undefined;
}

export function isDocumentPayload(p: Artifact['payload']): p is DocumentPayload {
  return (p as DocumentPayload).flavor !== undefined;
}

let artifactSeq = 0;

export function makeArtifact(
  kind: ArtifactKind,
  title: string,
  payload: Artifact['payload'],
): Artifact {
  artifactSeq += 1;
  const clean = title.trim() || (kind === 'slides' ? 'Untitled deck' : 'Untitled document');
  return {
    id: `${Date.now().toString(36)}-${artifactSeq.toString(36)}`,
    kind,
    title: clean.slice(0, 120),
    createdAt: Date.now(),
    payload,
  };
}

/** File-safe base name for exports (mirrors essay-export convention). */
export function artifactFileBase(title: string): string {
  const safe = title.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 50);
  return safe || 'semestra_artifact';
}

/** Drop a leading "# Title" line — the Canvas header already shows the title. */
export function withoutLeadingH1(body: string): string {
  return (body || '').replace(/^\s*#\s+[^\n]*\n/, '').trimStart();
}

/** Rough word count for card subtitles. */
export function countWords(text: string): number {
  return (text || '').split(/\s+/).filter(Boolean).length;
}

/** "write me a lab report on titration" → "titration". Never returns empty. */
export function extractReportTopic(text: string): string {
  let t = (text || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(please\s+)?(write|make|create|generate|prepare|draft|do)\s+(me|us)?\s*/i, '');
  t = t.replace(/^(a|an|some|my)\b\s*/i, '');
  t = t.replace(/^(lab|research|business|annual|field|project|book)?\s*reports?\s*(about|on|for|of|covering|regarding)?\s*/i, '');
  t = t.replace(/^(about|on|for|of)\s+/i, '');
  t = t.trim();
  return t || (text || '').trim() || 'Untitled';
}

// ─── Chat persistence ─────────────────────────────────────────────────────
// Artifacts persist as fenced blocks inside ordinary chat messages (so
// Supabase history + reloads keep working). The renderer splits content
// into text/artifact segments and shows a card for artifact parts — the
// raw JSON/markdown never renders as chat text.

export const SLIDES_FENCE = 'slides';
export const REPORT_FENCE = 'report';

export type ArtifactSegment =
  | { type: 'text'; text: string }
  | { type: 'slides'; deck: SlideDeck }
  | { type: 'document'; doc: DocumentPayload };

function fencePattern(tag: string): RegExp {
  return new RegExp('```' + tag + '\\s*\\n([\\s\\S]*?)```', 'i');
}

function stripFencesForTitle(text: string): string {
  return text
    .replace(new RegExp('```' + SLIDES_FENCE + '[\\s\\S]*?```', 'i'), ' ')
    .replace(new RegExp('```' + REPORT_FENCE + '[\\s\\S]*?```', 'i'), ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Split chat content into renderable segments. Returns null when there is
 * no artifact block, so callers can fall through to other segment parsers.
 */
export function parseArtifactSegments(content: string): ArtifactSegment[] | null {
  if (!content || (content.indexOf('```' + SLIDES_FENCE) === -1 && content.indexOf('```' + REPORT_FENCE) === -1)) {
    return null;
  }
  const combined = /```(slides|report)\s*\n([\s\S]*?)```/gi;
  const segments: ArtifactSegment[] = [];
  let rest = content;
  let m: RegExpExecArray | null;
  const re = new RegExp(combined.source, combined.flags);
  while ((m = re.exec(rest)) !== null) {
    const before = rest.slice(0, m.index).trim();
    if (before) segments.push({ type: 'text', text: before });
    const tag = m[1].toLowerCase();
    const body = (m[2] || '').trim();
    if (tag === SLIDES_FENCE) {
      try {
        const deck = sanitizeDeck(JSON.parse(body));
        if (deck) segments.push({ type: 'slides', deck });
        else if (m[0].trim()) segments.push({ type: 'text', text: m[0].trim() });
      } catch {
        segments.push({ type: 'text', text: m[0].trim() });
      }
    } else {
      if (body) {
        const titleLine = body.split('\n').find((l) => l.trim().startsWith('#'));
        const title = titleLine
          ? titleLine.replace(/^#+\s*/, '').trim().slice(0, 120)
          : stripFencesForTitle(content).slice(0, 120) || 'Untitled report';
        segments.push({ type: 'document', doc: { flavor: 'report', title, body } });
      } else if (m[0].trim()) {
        segments.push({ type: 'text', text: m[0].trim() });
      }
    }
    rest = rest.slice(m.index + m[0].length);
    if (m[0].length === 0) break;
  }
  const after = rest.trim();
  if (after) segments.push({ type: 'text', text: after });
  if (!segments.some((s) => s.type !== 'text')) return null;
  return segments;
}

/** Wrap a deck for chat persistence (renderer hides the raw JSON). */
export function encodeSlidesBlock(deck: SlideDeck): string {
  return '```' + SLIDES_FENCE + '\n' + JSON.stringify(deck) + '\n```';
}

/** Wrap report markdown for chat persistence (renderer hides the raw md). */
export function encodeReportBlock(markdownBody: string): string {
  return '```' + REPORT_FENCE + '\n' + markdownBody.trim() + '\n```';
}

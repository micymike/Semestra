/**
 * artifacts.ts — Canvas artifact model.
 *
 * Canvas unifies everything the tutor *makes* (essays, reports) into
 * one workspace. An artifact is the unit the chat references, the Canvas
 * shell renders, and the exporters serialize:
 *
 *   document → { flavor: essay | report, title, markdown body }
 *              → read in-app + export .pdf / .docx
 *
 * Pure logic (no React Native imports) so it can be unit-tested with plain node.
 */

export type ArtifactKind = 'document';
export type DocumentFlavor = 'essay' | 'report';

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
  payload: DocumentPayload;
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
  const clean = title.trim() || 'Untitled document';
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
// raw markdown never renders as chat text.

export const REPORT_FENCE = 'report';
export const ESSAY_FENCE = 'essay';

const FENCE_PATTERN = /```(report|essay)\s*\n([\s\S]*?)```/gi;
const FENCE_PRESENCE = /```(report|essay)\b/i;

export type ArtifactSegment =
  | { type: 'text'; text: string }
  | { type: 'document'; doc: DocumentPayload };

function stripFencesForTitle(text: string): string {
  return text
    .replace(new RegExp(FENCE_PATTERN.source, 'i'), ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Split chat content into renderable segments. Returns null when there is
 * no artifact block, so callers can fall through to other segment parsers.
 */
export function parseArtifactSegments(content: string): ArtifactSegment[] | null {
  if (!content || !FENCE_PRESENCE.test(content)) {
    return null;
  }
  const segments: ArtifactSegment[] = [];
  let rest = content;
  let m: RegExpExecArray | null;
  const re = new RegExp(FENCE_PATTERN.source, FENCE_PATTERN.flags);
  while ((m = re.exec(rest)) !== null) {
    const before = rest.slice(0, m.index).trim();
    if (before) segments.push({ type: 'text', text: before });
    const flavor = m[1].toLowerCase() === 'essay' ? 'essay' : 'report';
    const body = (m[2] || '').trim();
    if (body) {
      const titleLine = body.split('\n').find((l) => l.trim().startsWith('#'));
      const title = titleLine
        ? titleLine.replace(/^#+\s*/, '').trim().slice(0, 120)
        : stripFencesForTitle(content).slice(0, 120) || `Untitled ${flavor}`;
      segments.push({ type: 'document', doc: { flavor, title, body } });
    } else if (m[0].trim()) {
      segments.push({ type: 'text', text: m[0].trim() });
    }
    rest = rest.slice(m.index + m[0].length);
    re.lastIndex = 0; // rest was re-sliced — restart the search from 0
    if (m[0].length === 0) break;
  }
  const after = rest.trim();
  if (after) segments.push({ type: 'text', text: after });
  if (!segments.some((s) => s.type !== 'text')) return null;
  return segments;
}

/** Wrap report markdown for chat persistence (renderer hides the raw md). */
export function encodeReportBlock(markdownBody: string): string {
  return '```' + REPORT_FENCE + '\n' + markdownBody.trim() + '\n```';
}

/** Wrap essay text for chat persistence (renderer shows a card instead). */
export function encodeEssayBlock(essayText: string): string {
  return '```' + ESSAY_FENCE + '\n' + essayText.trim() + '\n```';
}

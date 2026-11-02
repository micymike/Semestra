export interface TutorDiagramNode {
  id: string;
  label: string;
  x: number;
  y: number;
}

export interface TutorDiagramEdge {
  from: string;
  to: string;
  label?: string;
}

export interface TutorDiagram {
  type: 'diagram';
  title?: string;
  nodes: TutorDiagramNode[];
  edges: TutorDiagramEdge[];
}

export interface TutorGraphSeries {
  label?: string;
  color?: string;
  points: [number, number][];
}

export interface TutorGraph {
  type: 'graph';
  title?: string;
  xLabel?: string;
  yLabel?: string;
  xRange: [number, number];
  yRange: [number, number];
  series: TutorGraphSeries[];
}

export type TutorVisual = TutorDiagram | TutorGraph;

export type TutorVisualSegment =
  | { type: 'text'; text: string }
  | { type: 'visual'; visual: TutorVisual };

export const TUTOR_VISUAL_OPEN = '[VISUAL]';
export const TUTOR_VISUAL_CLOSE = '[/VISUAL]';

const MAX_BLOCK_LENGTH = 12_000;
const MAX_DIAGRAM_NODES = 8;
const MAX_GRAPH_SERIES = 3;
const MAX_GRAPH_POINTS = 40;
const DEFAULT_COLOR = '#14B8A6';
const HEX_COLOR_PATTERN = /^#[\da-f]{6}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

function isUnitCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

function isRange(value: unknown): value is [number, number] {
  return Array.isArray(value)
    && value.length === 2
    && value.every((part) => typeof part === 'number' && Number.isFinite(part) && Math.abs(part) <= 1_000_000)
    && value[0] < value[1];
}

function isColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value);
}

export function validateTutorVisual(value: unknown): value is TutorVisual {
  if (!isRecord(value)) return false;
  if (value.title !== undefined && !boundedText(value.title, 100)) return false;

  if (value.type === 'diagram') {
    if (!Array.isArray(value.nodes) || value.nodes.length < 2 || value.nodes.length > MAX_DIAGRAM_NODES) return false;
    if (!Array.isArray(value.edges) || value.edges.length > 12) return false;

    const ids = new Set<string>();
    for (const node of value.nodes) {
      if (!isRecord(node)
        || !boundedText(node.id, 40)
        || !boundedText(node.label, 80)
        || !isUnitCoordinate(node.x)
        || !isUnitCoordinate(node.y)
        || ids.has(node.id)) {
        return false;
      }
      ids.add(node.id);
    }

    return value.edges.every((edge) =>
      isRecord(edge)
      && typeof edge.from === 'string'
      && typeof edge.to === 'string'
      && ids.has(edge.from)
      && ids.has(edge.to)
      && edge.from !== edge.to
      && (edge.label === undefined || boundedText(edge.label, 60)),
    );
  }

  if (value.type === 'graph') {
    if (!isRange(value.xRange) || !isRange(value.yRange)) return false;
    if (value.xLabel !== undefined && !boundedText(value.xLabel, 24)) return false;
    if (value.yLabel !== undefined && !boundedText(value.yLabel, 24)) return false;
    if (!Array.isArray(value.series) || value.series.length < 1 || value.series.length > MAX_GRAPH_SERIES) return false;

    return value.series.every((series) => {
      if (!isRecord(series)
        || !Array.isArray(series.points)
        || series.points.length < 2
        || series.points.length > MAX_GRAPH_POINTS
        || (series.label !== undefined && !boundedText(series.label, 60))
        || (series.color !== undefined && !isColor(series.color))) {
        return false;
      }
      return series.points.every((point) =>
        Array.isArray(point)
        && point.length === 2
        && point.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
        && point[0] >= value.xRange[0]
        && point[0] <= value.xRange[1]
        && point[1] >= value.yRange[0]
        && point[1] <= value.yRange[1],
      );
    });
  }

  return false;
}

function parseVisualBlock(raw: string): TutorVisual | null {
  if (raw.length > MAX_BLOCK_LENGTH) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return validateTutorVisual(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function parseTutorVisualSegments(raw: string): TutorVisualSegment[] | null {
  if (!raw || !raw.includes(TUTOR_VISUAL_OPEN)) return null;

  const segments: TutorVisualSegment[] = [];
  let cursor = 0;

  while (cursor < raw.length) {
    const start = raw.indexOf(TUTOR_VISUAL_OPEN, cursor);
    if (start === -1) break;

    const before = raw.slice(cursor, start);
    if (before.trim()) segments.push({ type: 'text', text: before });

    const bodyStart = start + TUTOR_VISUAL_OPEN.length;
    const end = raw.indexOf(TUTOR_VISUAL_CLOSE, bodyStart);
    if (end === -1) {
      segments.push({
        type: 'text',
        text: 'This visual could not be displayed, but the explanation is still here.',
      });
      cursor = raw.length;
      break;
    }

    const visual = parseVisualBlock(raw.slice(bodyStart, end).trim());
    segments.push(
      visual
        ? { type: 'visual', visual }
        : { type: 'text', text: 'This visual could not be displayed, but the explanation is still here.' },
    );
    cursor = end + TUTOR_VISUAL_CLOSE.length;
  }

  const tail = raw.slice(cursor);
  if (tail.trim() && !tail.includes(TUTOR_VISUAL_OPEN)) {
    segments.push({ type: 'text', text: tail });
  }

  return segments.length > 0 ? segments : null;
}

export function stripTutorVisualBlocks(raw: string): string {
  return raw.replace(/\[VISUAL\][\s\S]*?(?:\[\/VISUAL\]|$)/gi, '').trim();
}

export const TUTOR_VISUAL_DEFAULT_COLOR = DEFAULT_COLOR;

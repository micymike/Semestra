/**
 * icons.ts — every slide gets a visual motif: a white glyph on an accent
 * disc. Icons render via react-icons → static SVG → sharp PNG (>=256px),
 * inserted as base64 data URIs. Results are cached per (name, color, size).
 *
 * Unknown keywords fall back to a disc with no glyph (never a broken image).
 */
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  FaLightbulb, FaFlask, FaAtom, FaBook, FaGlobe, FaLeaf, FaHeartbeat,
  FaChartBar, FaCogs, FaMicroscope, FaDna, FaSeedling, FaBolt, FaStar,
  FaCheck, FaQuestion, FaExclamation, FaArrowRight, FaCircle,
} from 'react-icons/fa';
import sharp from 'sharp';

const ICONS: Record<string, React.ComponentType<{ color?: string; size?: number | string }>> = {
  idea: FaLightbulb, lightbulb: FaLightbulb,
  flask: FaFlask, chemistry: FaFlask, lab: FaFlask,
  atom: FaAtom, physics: FaAtom,
  book: FaBook, study: FaBook, literature: FaBook,
  globe: FaGlobe, geography: FaGlobe, history: FaGlobe,
  leaf: FaLeaf, biology: FaLeaf, nature: FaSeedling,
  heart: FaHeartbeat, health: FaHeartbeat,
  chart: FaChartBar, stats: FaChartBar, data: FaChartBar,
  gears: FaCogs, process: FaCogs, machine: FaCogs,
  microscope: FaMicroscope, science: FaMicroscope,
  dna: FaDna, genetics: FaDna,
  bolt: FaBolt, energy: FaBolt,
  star: FaStar, key: FaStar, goal: FaStar,
  check: FaCheck, correct: FaCheck, done: FaCheck,
  question: FaQuestion, quiz: FaQuestion, why: FaQuestion,
  warning: FaExclamation, caution: FaExclamation,
  arrow: FaArrowRight, next: FaArrowRight,
};

const cache = new Map<string, string>();

export function iconKeyFor(slideTitle: string, visualSpec?: { name?: string }): string {
  const hint = (visualSpec?.name || slideTitle || '').toLowerCase();
  for (const key of Object.keys(ICONS)) {
    if (hint.includes(key)) return key;
  }
  return 'circle';
}

function svgFor(key: string, color: string, size: number): string {
  const Cmp = ICONS[key] ?? FaCircle;
  return renderToStaticMarkup(React.createElement(Cmp as any, { color, size }));
}

/**
 * Rasterized icon as a pptxgenjs-ready data URI. Cached. Falls back to null
 * (caller draws the bare accent disc) on any failure.
 */
export async function iconDataUri(
  key: string,
  color: string,
  size = 256,
): Promise<string | null> {
  const cacheKey = `${key}|${color}|${size}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;
  try {
    const svg = svgFor(key, color, size);
    const buf = await sharp(Buffer.from(svg)).resize(size, size).png().toBuffer();
    const uri = 'image/png;base64,' + buf.toString('base64');
    cache.set(cacheKey, uri);
    return uri;
  } catch {
    return null;
  }
}

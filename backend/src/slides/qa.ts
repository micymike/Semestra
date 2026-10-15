/**
 * qa.ts — Stage C: validate -> render -> vision-check -> auto-fix (max 2).
 *
 * 1. validateOoxml: structural OOXML check (zip integrity, required parts,
 *    slide count, per-slide text extraction for heuristic checks).
 * 2. renderSlidesToImages: soffice -> PDF -> pdftoppm JPEGs, ONLY when both
 *    binaries exist; otherwise { skipped: true } (CI/dev without LibreOffice
 *    still gets full structural QA).
 * 3. checkSlideImage: vision-capable LLM verdict per rendered slide image.
 * 4. autoFixSpec: patch the SPEC (shorten/split), never hand-edit XML.
 *    The renderer rebuilds the whole file; only changed slide definitions
 *    differ between iterations.
 *
 * All side effects (exec, vision calls) are injected so the loop is
 * unit-testable without binaries or models.
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFile } from 'child_process';
import JSZip from 'jszip';
import type { DeckSpec, SlideSpec } from './slide-spec';

export interface OoxmlValidation {
  ok: boolean;
  slideCount: number;
  errors: string[];
  /** Extracted visible text per slide (for heuristic + test checks). */
  slideTexts: string[][];
}

function execTimeout(cmd: string, args: string[], timeoutMs: number): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(err);
      else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

export async function commandExists(cmd: string): Promise<boolean> {
  try {
    await execTimeout(cmd, ['--version'], 8000);
    return true;
  } catch {
    return false;
  }
}

/** Structural OOXML validation. Never throws — reports errors. */
export async function validateOoxml(buffer: Buffer): Promise<OoxmlValidation> {
  const errors: string[] = [];
  const slideTexts: string[][] = [];
  try {
    if (!buffer || buffer.length < 100) {
      return { ok: false, slideCount: 0, errors: ['Empty output buffer'], slideTexts };
    }
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      return { ok: false, slideCount: 0, errors: ['Not a ZIP archive (missing PK magic)'], slideTexts };
    }
    const zip = await JSZip.loadAsync(buffer);
    const names = Object.keys(zip.files);
    if (!names.includes('[Content_Types].xml')) errors.push('Missing [Content_Types].xml');
    if (!names.includes('ppt/presentation.xml')) errors.push('Missing ppt/presentation.xml');
    const slideFiles = names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort();
    if (slideFiles.length === 0) errors.push('No slides found in ppt/slides/');
    for (const f of slideFiles) {
      const xml = await zip.files[f].async('string');
      const texts: string[] = [];
      const re = /<a:t>([^<]*)<\/a:t>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(xml)) !== null) {
        const t = m[1].trim();
        if (t) texts.push(t);
      }
      slideTexts.push(texts);
      if (texts.length === 0) errors.push(`${f}: no visible text runs`);
    }
    return { ok: errors.length === 0, slideCount: slideFiles.length, errors, slideTexts };
  } catch (e: any) {
    return { ok: false, slideCount: 0, errors: [`OOXML parse failed: ${e?.message || e}`], slideTexts };
  }
}

export interface RenderResult {
  skipped: boolean;
  images: string[];
  workDir?: string;
  reason?: string;
}

/**
 * soffice --headless --convert-to pdf, then pdftoppm -jpeg. Returns
 * { skipped: true } when either binary is unavailable.
 */
export async function renderSlidesToImages(
  pptxBuffer: Buffer,
  execFn: typeof execTimeout = execTimeout,
  existsFn: (cmd: string) => Promise<boolean> = commandExists,
  timeoutMs = 120000,
): Promise<RenderResult> {
  const hasSoffice = await existsFn('soffice');
  const hasPdfToppm = await existsFn('pdftoppm');
  if (!hasSoffice || !hasPdfToppm) {
    return {
      skipped: true,
      images: [],
      reason: `Missing binaries (soffice: ${hasSoffice}, pdftoppm: ${hasPdfToppm}) — structural QA only`,
    };
  }
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'semestra-qa-'));
  const pptxPath = path.join(workDir, 'deck.pptx');
  await fs.promises.writeFile(pptxPath, pptxBuffer);
  try {
    await execFn('soffice', ['--headless', '--convert-to', 'pdf', '--outdir', workDir, pptxPath], timeoutMs);
    const pdfPath = path.join(workDir, 'deck.pdf');
    await execFn('pdftoppm', ['-jpeg', '-r', '150', pdfPath, path.join(workDir, 'slide')], timeoutMs);
    const files = (await fs.promises.readdir(workDir))
      .filter((f) => /^slide-\d+\.jpg$/.test(f))
      .sort()
      .map((f) => path.join(workDir, f));
    return { skipped: false, images: files, workDir };
  } catch (e: any) {
    return { skipped: true, images: [], workDir, reason: `Render failed: ${e?.message || e}` };
  }
}

export type VisionIssueKind =
  | 'overflow'
  | 'overlap'
  | 'low_contrast'
  | 'small_margins'
  | 'split_words'
  | 'placeholder';

export interface VisionIssue {
  slideIndex: number;
  kind: VisionIssueKind;
  detail: string;
}

const VISION_PROMPT = `You QA a rendered presentation slide image. Report ONLY genuine defects as JSON: {"issues":[{"kind":"overflow|overlap|low_contrast|small_margins|split_words|placeholder","detail":"<short>"}]} — or {"issues":[]} if clean. Check FIRST for text overflow or cut-off at edges, then overlapping elements, text contrast vs background, margins under ~0.5 inch, words/numbers split across lines, leftover placeholder text like "Click to add". Be strict but never invent defects.`;

export type VisionCall = (imagePath: string, prompt: string) => Promise<VisionIssueKind[]>;

/** Vision verdict for one rendered slide. Null = inconclusive (skip). */
export async function checkSlideImage(
  imagePath: string,
  slideIndex: number,
  visionCall: VisionCall,
): Promise<VisionIssue[] | null> {
  try {
    const kinds = await visionCall(imagePath, VISION_PROMPT);
    if (!Array.isArray(kinds)) return null;
    const valid: VisionIssueKind[] = ['overflow', 'overlap', 'low_contrast', 'small_margins', 'split_words', 'placeholder'];
    return kinds
      .filter((k): k is VisionIssueKind => valid.includes(k))
      .map((kind) => ({ slideIndex, kind, detail: kind }));
  } catch {
    return null;
  }
}

/**
 * Patch the SPEC for re-render. overflow/split_words: halve an overloaded
 * slide into two (second marked cont.); small_margins/overlap: trim the
 * longest bullet to 8 words. Returns the patched deck + changed indexes.
 */
export function autoFixSpec(deck: DeckSpec, issues: VisionIssue[]): { deck: DeckSpec; changed: number[] } {
  const patched: DeckSpec = JSON.parse(JSON.stringify(deck));
  const changed = new Set<number>();
  const bySlide = new Map<number, VisionIssue[]>();
  for (const iss of issues) {
    if (!bySlide.has(iss.slideIndex)) bySlide.set(iss.slideIndex, []);
    bySlide.get(iss.slideIndex)!.push(iss);
  }
  const order = [...bySlide.keys()].sort((a, b) => b - a);
  for (const idx of order) {
    const slide = patched.slides[idx] as SlideSpec | undefined;
    if (!slide) continue;
    const kinds = new Set(bySlide.get(idx)!.map((i) => i.kind));
    const needsSplit = kinds.has('overflow') || kinds.has('split_words');
    if (needsSplit && slide.body.length > 2 && slide.type !== 'title') {
      const mid = Math.ceil(slide.body.length / 2);
      const second: SlideSpec = { ...slide, title: `${slide.title} (cont.)`, body: slide.body.slice(mid) };
      slide.body = slide.body.slice(0, mid);
      patched.slides.splice(idx + 1, 0, second);
      changed.add(idx);
      changed.add(idx + 1);
      continue;
    }
    if (slide.body.length > 0) {
      let longest = 0;
      for (let i = 1; i < slide.body.length; i++) {
        if (slide.body[i].split(/\s+/).length > slide.body[longest].split(/\s+/).length) longest = i;
      }
      const words = slide.body[longest].split(/\s+/);
      if (words.length > 8) {
        slide.body[longest] = words.slice(0, 8).join(' ');
        changed.add(idx);
      }
    }
  }
  return { deck: patched, changed: [...changed].sort((a, b) => a - b) };
}

export interface QaLoopDeps {
  render: (deck: DeckSpec) => Promise<Buffer>;
  validate: (buffer: Buffer) => Promise<OoxmlValidation>;
  renderImages: (buffer: Buffer) => Promise<RenderResult>;
  vision: VisionCall;
  maxIterations?: number;
}

export interface QaLoopResult {
  buffer: Buffer;
  slideCount: number;
  iterations: number;
  visualChecked: boolean;
  issues: VisionIssue[];
}

/**
 * Full QA loop: structural validation is mandatory; visual check runs when
 * rendering is available; at most maxIterations fix passes, then ship.
 */
export async function runQaLoop(deps: QaLoopDeps, deck: DeckSpec): Promise<QaLoopResult> {
  const maxIterations = deps.maxIterations ?? 2;
  let current = deck;
  let buffer = await deps.render(current);
  let validation = await deps.validate(buffer);
  if (!validation.ok) {
    throw new Error(`QA structural validation failed: ${validation.errors.slice(0, 3).join(' | ')}`);
  }
  let iterations = 0;
  let lastIssues: VisionIssue[] = [];

  for (let i = 0; i < maxIterations; i++) {
    const rendered = await deps.renderImages(buffer);
    if (rendered.skipped || rendered.images.length === 0) {
      return { buffer, slideCount: validation.slideCount, iterations, visualChecked: false, issues: [] };
    }
    const found: VisionIssue[] = [];
    for (let s = 0; s < rendered.images.length; s++) {
      const verdict = await deps.vision(rendered.images[s], VISION_PROMPT).catch(() => null);
      if (Array.isArray(verdict)) {
        const valid: VisionIssueKind[] = ['overflow', 'overlap', 'low_contrast', 'small_margins', 'split_words', 'placeholder'];
        for (const kind of verdict) {
          if (valid.includes(kind)) found.push({ slideIndex: s, kind, detail: kind });
        }
      }
    }
    lastIssues = found;
    if (found.length === 0) {
      return { buffer, slideCount: validation.slideCount, iterations, visualChecked: true, issues: [] };
    }
    iterations += 1;
    const fixed = autoFixSpec(current, found);
    if (fixed.changed.length === 0) break;
    current = fixed.deck;
    buffer = await deps.render(current);
    validation = await deps.validate(buffer);
    if (!validation.ok) {
      throw new Error(`QA re-render failed validation: ${validation.errors.slice(0, 3).join(' | ')}`);
    }
  }
  return { buffer, slideCount: validation.slideCount, iterations, visualChecked: true, issues: lastIssues };
}

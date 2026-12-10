import { AppearanceEffect, BackgroundEffect, FilterEffect, StudyEffect } from './collaborative-study-types';

export interface StudioPreset { id: 'amber' | 'ocean'; label: string; stops: [string, string] }
export const STUDIO_PRESETS: StudioPreset[] = [
  { id: 'amber', label: 'Studio amber', stops: ['#3b2a1a', '#14100a'] },
  { id: 'ocean', label: 'Studio ocean', stops: ['#123043', '#0a141d'] },
];
export const BLUR_OPTIONS = [
  { id: 'light', label: 'Slight blur', px: 10 },
  { id: 'heavy', label: 'Blur', px: 24 },
] as const;
export const SCENE_OPTIONS = [
  { id: 'night', label: 'Starry night' },
  { id: 'sunset', label: 'Sunset glow' },
  { id: 'ocean', label: 'Ocean depth' },
] as const;
export type SceneId = typeof SCENE_OPTIONS[number]['id'];
/** Immersive-style lighting match: grade the person toward the scene palette. */
const SCENE_TINT: Record<SceneId, string> = {
  night: 'saturate(0.85) brightness(0.95)',
  sunset: 'sepia(0.25) saturate(1.2)',
  ocean: 'hue-rotate(10deg) saturate(1.1)',
};
export const FILTER_OPTIONS = [
  { id: 'none', label: 'No filter', css: '' },
  { id: 'mono', label: 'Mono', css: 'grayscale(1)' },
  { id: 'sepia', label: 'Sepia', css: 'sepia(0.9)' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(1.6) contrast(1.12)' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.35) saturate(1.3) hue-rotate(-10deg)' },
  { id: 'cool', label: 'Cool', css: 'saturate(1.1) hue-rotate(15deg)' },
] as const;
export const APPEARANCE_OPTIONS = [
  { id: 'off', label: 'Natural' },
  { id: 'studio-light', label: 'Studio light' },
  { id: 'soft-glow', label: 'Soft glow' },
] as const;

export const EFFECT_WIDTH = 640;
export const EFFECT_HEIGHT = 360;

export function isEffectActive(effect: StudyEffect): boolean {
  return effect.background.kind !== 'off' || effect.filter.kind !== 'none' || effect.appearance.kind !== 'off';
}

/** Center-crop source rect that cover-fits src into dst. Pure; unit-tested. */
export function coverRect(srcW: number, srcH: number, dstW: number, dstH: number) {
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const sw = dstW / scale, sh = dstH / scale;
  return { sx: (srcW - sw) / 2, sy: (srcH - sh) / 2, sw, sh };
}

/** Deterministic 0..1 from an index — stable procedural scenes. */
function hash01(i: number, salt: number) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Narrow DOM seam so frame compositing is unit-testable with fakes. */
export interface EffectVideo {
  readonly element: unknown;
  readonly videoWidth: number;
  readonly videoHeight: number;
  setSource(track: unknown): void;
  play(): Promise<void>;
  clear(): void;
}
export interface EffectCtx {
  clear(w: number, h: number): void;
  setFilter(filter: string): void;
  setComposite(mode: string): void;
  drawImage(image: unknown, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
  gradientFill(stops: string[], w: number, h: number): void;
  dot(x: number, y: number, r: number, color: string): void;
  vignette(w: number, h: number): void;
}
export interface EffectCanvas {
  readonly element: unknown;
  readonly ctx: EffectCtx;
  captureTrack(fps: number): EffectTrack;
}
export interface EffectTrack { kind: string; enabled: boolean; stop(): void }
export interface EffectDom {
  createVideo(): EffectVideo;
  createCanvas(w: number, h: number): EffectCanvas;
}
export interface SegmentationBackend {
  load(): Promise<void>;
  segment(image: unknown): Promise<unknown>;
  close(): void;
}

class BrowserEffectDom implements EffectDom {
  createVideo(): EffectVideo {
    const element = document.createElement('video');
    element.muted = true; element.playsInline = true;
    return {
      element,
      get videoWidth() { return element.videoWidth; },
      get videoHeight() { return element.videoHeight; },
      setSource: (track: unknown) => { element.srcObject = new MediaStream([track as MediaStreamTrack]); },
      play: () => element.play(),
      clear: () => { element.srcObject = null; },
    };
  }
  createCanvas(w: number, h: number): EffectCanvas {
    const element = document.createElement('canvas');
    element.width = w; element.height = h;
    const ctx = element.getContext('2d');
    if (!ctx) throw new Error('Video effects need canvas support.');
    return {
      element,
      ctx: {
        clear: (cw, ch) => ctx.clearRect(0, 0, cw, ch),
        setFilter: filter => { ctx.filter = filter; },
        setComposite: mode => { ctx.globalCompositeOperation = mode as GlobalCompositeOperation; },
        drawImage: (image, sx, sy, sw, sh, dx, dy, dw, dh) => ctx.drawImage(image as CanvasImageSource, sx, sy, sw, sh, dx, dy, dw, dh),
        gradientFill: (stops, cw, ch) => {
          const gradient = ctx.createLinearGradient(0, 0, 0, ch);
          stops.forEach((stop, i) => gradient.addColorStop(stops.length < 2 ? 0 : i / (stops.length - 1), stop));
          ctx.fillStyle = gradient; ctx.fillRect(0, 0, cw, ch);
        },
        dot: (x, y, r, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); },
        vignette: (cw, ch) => {
          const gradient = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.35, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
          gradient.addColorStop(0, 'rgba(0,0,0,0)');
          gradient.addColorStop(1, 'rgba(0,0,0,0.38)');
          ctx.fillStyle = gradient; ctx.fillRect(0, 0, cw, ch);
        },
      },
      captureTrack: (fps: number) => {
        const [track] = element.captureStream(fps).getVideoTracks();
        if (!track) throw new Error('Video effects could not start.');
        return track;
      },
    };
  }
}

const MEDIAPIPE_VERSION = '0.1.1675465747';
const MEDIAPIPE_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@${MEDIAPIPE_VERSION}/`;
let mediapipeScript: Promise<void> | null = null;

/** Person segmentation in the browser. The model downloads once, on first use. */
export class MediaPipeBackend implements SegmentationBackend {
  private segmenter: any = null;
  private pending: { resolve: (mask: unknown) => void; reject: (error: unknown) => void } | null = null;
  async load(): Promise<void> {
    if (this.segmenter) return;
    mediapipeScript = mediapipeScript || new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = MEDIAPIPE_CDN + 'selfie_segmentation.js';
      script.onload = () => resolve();
      script.onerror = () => { mediapipeScript = null; reject(new Error('Could not download video effects. Check your connection.')); };
      document.head.appendChild(script);
    });
    await mediapipeScript;
    const factory = (window as any).SelfieSegmentation;
    if (!factory) throw new Error('Video effects are unavailable in this browser.');
    this.segmenter = new factory({ locateFile: (file: string) => MEDIAPIPE_CDN + file });
    this.segmenter.setOptions({ modelSelection: 0 });
    this.segmenter.onResults((results: any) => {
      const waiting = this.pending; this.pending = null;
      if (results.segmentationMask) waiting?.resolve(results.segmentationMask);
      else waiting?.reject(new Error('Video effects failed to process a frame.'));
    });
  }
  async segment(image: unknown): Promise<unknown> {
    if (!this.segmenter) throw new Error('Video effects are not loaded.');
    if (this.pending) throw new Error('Segmentation overrun.');
    return new Promise((resolve, reject) => {
      this.pending = { resolve, reject };
      this.segmenter.send({ image }).catch((error: unknown) => {
        this.pending = null; reject(error);
      });
    });
  }
  close(): void {
    try { this.segmenter?.close(); } catch { /* Teardown is best-effort. */ }
    this.segmenter = null; this.pending = null;
  }
}

function filterCss(filter: FilterEffect): string {
  return FILTER_OPTIONS.find(o => o.id === filter.kind)?.css || '';
}

function frameFilters(effect: StudyEffect): { person: string; bg: string } {
  const person: string[] = [];
  const bg: string[] = [];
  if (effect.appearance.kind === 'soft-glow') person.push('brightness(1.05)', 'saturate(0.9)');
  if (effect.appearance.kind === 'studio-light') { person.push('brightness(1.12)', 'contrast(1.05)'); bg.push('brightness(0.85)'); }
  if (effect.background.kind === 'scene') person.push(SCENE_TINT[effect.background.scene]);
  const color = filterCss(effect.filter);
  if (color) { person.push(color); bg.push(color); }
  return { person: person.join(' '), bg: bg.join(' ') };
}

/** Paints a procedural scene once; the result is cached and blitted per frame. */
function paintScene(ctx: EffectCtx, scene: SceneId) {
  const W = EFFECT_WIDTH, H = EFFECT_HEIGHT;
  if (scene === 'night') {
    ctx.gradientFill(['#060b26', '#0d1440'], W, H);
    ctx.dot(500, 92, 46, 'rgba(240,240,255,0.22)');
    ctx.dot(500, 92, 29, '#e8ecff');
    for (let i = 0; i < 90; i++) {
      ctx.dot(hash01(i, 1) * W, hash01(i, 2) * H, 0.6 + hash01(i, 3) * 1.6, `rgba(255,255,255,${(0.35 + hash01(i, 4) * 0.65).toFixed(2)})`);
    }
  } else if (scene === 'sunset') {
    ctx.gradientFill(['#2b1b4d', '#c14b7a', '#f08a4b', '#ffd97a'], W, H);
    ctx.dot(320, 228, 58, 'rgba(255,220,150,0.5)');
    ctx.dot(320, 228, 36, '#ffe9b0');
    for (let x = 0; x < W; x += 6) {
      const top = H - 44 - Math.sin(x / 90) * 18 - Math.sin(x / 31) * 8;
      for (let y = top; y < H; y += 6) ctx.dot(x, y, 4, '#1d1030');
    }
  } else {
    ctx.gradientFill(['#0a3d5c', '#062a44'], W, H);
    for (let i = 0; i < 46; i++) {
      ctx.dot(hash01(i, 5) * W, hash01(i, 6) * H, 1 + hash01(i, 7) * 3.2, `rgba(180,230,255,${(0.2 + hash01(i, 8) * 0.4).toFixed(2)})`);
    }
    ctx.dot(140, 70, 60, 'rgba(120,200,255,0.12)');
    ctx.dot(480, 120, 80, 'rgba(120,200,255,0.10)');
  }
}

/**
 * Meet-style stackable effects. With a background effect the raw camera feeds
 * a hidden video element; each frame is segmented and composited onto a canvas
 * whose captured track is what gets published. Pure color/appearance effects
 * skip segmentation (passthrough), so they work even if the model CDN fails.
 * Swapping effects mid-call uses replaceTrack: no republish, no renegotiation.
 */
export class StudyEffectProcessor {
  private state: {
    effect: StudyEffect; video: EffectVideo; main: EffectCanvas; person: EffectCanvas | null; output: EffectTrack;
  } | null = null;
  private backgrounds = new Map<string, EffectCanvas>();
  private processing = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(
    private readonly backend: SegmentationBackend = new MediaPipeBackend(),
    private readonly dom: EffectDom = new BrowserEffectDom(),
    private readonly autoLoop = true,
  ) {}
  get active() { return this.state !== null; }
  get outputTrack() { return this.state?.output || null; }
  retarget(effect: StudyEffect) { if (this.state) this.state.effect = effect; }
  async prepare(cameraTrack: { enabled: boolean }, effect: StudyEffect): Promise<EffectTrack> {
    this.stop();
    const full = effect.background.kind !== 'off';
    const video = this.dom.createVideo();
    video.setSource(cameraTrack);
    await video.play();
    const main = this.dom.createCanvas(EFFECT_WIDTH, EFFECT_HEIGHT);
    const person = full ? this.dom.createCanvas(EFFECT_WIDTH, EFFECT_HEIGHT) : null;
    if (full) await this.backend.load();
    const output = main.captureTrack(15);
    output.enabled = cameraTrack.enabled;
    this.state = { effect, video, main, person, output };
    if (this.autoLoop) this.schedule();
    return output;
  }
  async enable(cameraTrack: { enabled: boolean }, sender: { replaceTrack(track: any): Promise<void> } | undefined, effect: StudyEffect) {
    const output = await this.prepare(cameraTrack, effect);
    if (sender) await sender.replaceTrack(output);
  }
  async disable(sender?: { replaceTrack(track: any): Promise<void> }, rawTrack?: unknown) {
    if (!this.state) return;
    try {
      if (sender && rawTrack !== undefined) await sender.replaceTrack(rawTrack);
    } finally {
      this.stop();
    }
  }
  private backgroundSource(bg: BackgroundEffect): unknown {
    if (bg.kind === 'custom') return bg.image;
    const key = bg.kind === 'studio' ? 'studio:' + bg.preset : 'scene:' + (bg as { scene: SceneId }).scene;
    let cached = this.backgrounds.get(key);
    if (!cached) {
      cached = this.dom.createCanvas(EFFECT_WIDTH, EFFECT_HEIGHT);
      if (bg.kind === 'studio') {
        const preset = STUDIO_PRESETS.find(p => p.id === bg.preset) || STUDIO_PRESETS[0];
        cached.ctx.gradientFill(preset.stops, EFFECT_WIDTH, EFFECT_HEIGHT);
      } else {
        paintScene(cached.ctx, (bg as { scene: SceneId }).scene);
      }
      this.backgrounds.set(key, cached);
    }
    return cached.element;
  }
  async processOneFrame(): Promise<void> {
    const s = this.state;
    if (!s || this.processing) return;
    // The hidden video reports no dimensions until its first frame arrives.
    if (s.video.videoWidth === 0) return;
    const W = EFFECT_WIDTH, H = EFFECT_HEIGHT;
    const { sx, sy, sw, sh } = coverRect(s.video.videoWidth, s.video.videoHeight, W, H);
    const filters = frameFilters(s.effect);
    if (!s.person) {
      this.processing = true;
      try {
        s.main.ctx.clear(W, H);
        if (filters.person) s.main.ctx.setFilter(filters.person);
        s.main.ctx.drawImage(s.video.element, sx, sy, sw, sh, 0, 0, W, H);
        if (filters.person) s.main.ctx.setFilter('none');
        if (s.effect.appearance.kind === 'studio-light') s.main.ctx.vignette(W, H);
      } finally {
        this.processing = false;
      }
      return;
    }
    this.processing = true;
    try {
      const mask = await this.backend.segment(s.video.element);
      if (this.state !== s) return;
      s.person.ctx.clear(W, H);
      if (filters.person) s.person.ctx.setFilter(filters.person);
      s.person.ctx.drawImage(s.video.element, sx, sy, sw, sh, 0, 0, W, H);
      if (filters.person) s.person.ctx.setFilter('none');
      s.person.ctx.setComposite('destination-in');
      // The mask matches the input frame; stretch it onto the person layer.
      s.person.ctx.drawImage(mask, 0, 0, s.video.videoWidth, s.video.videoHeight, 0, 0, W, H);
      s.person.ctx.setComposite('source-over');
      s.main.ctx.clear(W, H);
      const bg = s.effect.background;
      if (bg.kind === 'blur') {
        const px = bg.strength === 'heavy' ? 24 : 10;
        s.main.ctx.setFilter([`blur(${px}px)`, filters.bg].filter(Boolean).join(' '));
        s.main.ctx.drawImage(s.video.element, sx, sy, sw, sh, 0, 0, W, H);
        s.main.ctx.setFilter('none');
      } else if (bg.kind !== 'off') {
        if (filters.bg) s.main.ctx.setFilter(filters.bg);
        s.main.ctx.drawImage(this.backgroundSource(bg), 0, 0, W, H, 0, 0, W, H);
        if (filters.bg) s.main.ctx.setFilter('none');
      }
      s.main.ctx.drawImage(s.person.element, 0, 0, W, H, 0, 0, W, H);
      if (s.effect.appearance.kind === 'studio-light') s.main.ctx.vignette(W, H);
    } finally {
      this.processing = false;
    }
  }
  stop() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const s = this.state; this.state = null;
    if (!s) return;
    try { s.output.stop(); } catch { /* Already stopped. */ }
    s.video.clear();
  }
  dispose() { this.stop(); this.backgrounds.clear(); this.backend.close(); }
  private schedule() {
    if (typeof requestAnimationFrame === 'function') {
      const tick = () => {
        if (!this.state) return;
        void this.processOneFrame().finally(() => { if (this.state) requestAnimationFrame(tick); });
      };
      requestAnimationFrame(tick);
      return;
    }
    const tick = () => {
      if (!this.state) return;
      void this.processOneFrame().finally(() => {
        if (this.state) this.timer = setTimeout(tick, 66);
      });
    };
    this.timer = setTimeout(tick, 66);
  }
}

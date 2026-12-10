import { coverRect, STUDIO_PRESETS, StudyEffectProcessor, isEffectActive } from '../study-video-effects';

const mask = { canvas: 'mask' };
const outputTrack = { kind: 'video', enabled: true, stop: jest.fn() };
const rawTrack = { kind: 'video', enabled: true };
const upload = { canvas: 'upload' };

const fx = (background: any, filter: any = { kind: 'none' }, appearance: any = { kind: 'off' }) => ({ background, filter, appearance });

function testCtx(log: string[], name: string) {
  return {
    clear: jest.fn(),
    setFilter: jest.fn((filter: string) => { log.push(`${name}:filter:${filter}`); }),
    setComposite: jest.fn((mode: string) => { log.push(`${name}:composite:${mode}`); }),
    drawImage: jest.fn((..._args: unknown[]) => { log.push(`${name}:draw`); }),
    gradientFill: jest.fn((..._args: unknown[]) => { log.push(`${name}:gradient`); }),
    dot: jest.fn((..._args: unknown[]) => { log.push(`${name}:dot`); }),
    vignette: jest.fn((..._args: unknown[]) => { log.push(`${name}:vignette`); }),
  };
}

function setup() {
  const log: string[] = [];
  const main = { element: { canvas: 'main' }, ctx: testCtx(log, 'main'), captureTrack: jest.fn((_fps: number) => outputTrack) };
  const person = { element: { canvas: 'person' }, ctx: testCtx(log, 'person'), captureTrack: jest.fn() };
  const video = {
    element: { video: true }, videoWidth: 640, videoHeight: 360,
    setSource: jest.fn(), play: jest.fn(async () => {}), clear: jest.fn(),
  };
  const backend = {
    load: jest.fn(async () => {}),
    segment: jest.fn(async (_image: unknown) => mask),
    close: jest.fn(),
  };
  let canvases = 0;
  const cached: any[] = [];
  const dom = {
    createVideo: jest.fn(() => video),
    createCanvas: jest.fn((_w: number, _h: number) => {
      canvases += 1;
      if (canvases === 1) return main;
      if (canvases === 2) return person;
      const extra = { element: { canvas: 'bg' + canvases }, ctx: testCtx(log, 'bg'), captureTrack: jest.fn() };
      cached.push(extra);
      return extra;
    }),
  };
  const sender = { track: rawTrack, replaceTrack: jest.fn(async (_track: unknown) => {}) };
  const processor = new StudyEffectProcessor(backend as any, dom as any, false);
  return { log, main, person, video, backend, dom, sender, processor, cached };
}

beforeEach(() => jest.clearAllMocks());

describe('study video effects', () => {
  it('computes cover-fit crops for landscape and portrait cameras', () => {
    expect(coverRect(640, 360, 640, 360)).toEqual({ sx: 0, sy: 0, sw: 640, sh: 360 });
    const portrait = coverRect(360, 640, 640, 360);
    expect(portrait.sw).toBeCloseTo(360, 5);
    expect(portrait.sh).toBeCloseTo(202.5, 5);
    expect(portrait.sx).toBeCloseTo(0, 5);
    expect(portrait.sy).toBeCloseTo(218.75, 5);
  });
  it('treats any non-default section as an active effect', () => {
    expect(isEffectActive(fx({ kind: 'off' }))).toBe(false);
    expect(isEffectActive(fx({ kind: 'blur', strength: 'light' }))).toBe(true);
    expect(isEffectActive(fx({ kind: 'off' }, { kind: 'mono' }))).toBe(true);
    expect(isEffectActive(fx({ kind: 'off' }, { kind: 'none' }, { kind: 'soft-glow' }))).toBe(true);
  });
  it('swaps the sender to the processed track on enable and back on disable', async () => {
    const { processor, sender, backend, video } = setup();
    await processor.enable(rawTrack, sender, fx({ kind: 'blur', strength: 'light' }));
    expect(backend.load).toHaveBeenCalledTimes(1);
    expect(video.setSource).toHaveBeenCalledWith(rawTrack);
    expect(sender.replaceTrack).toHaveBeenCalledWith(outputTrack);
    expect(processor.active).toBe(true);
    expect(processor.outputTrack).toBe(outputTrack);
    await processor.disable(sender, rawTrack);
    expect(sender.replaceTrack).toHaveBeenLastCalledWith(rawTrack);
    expect(outputTrack.stop).toHaveBeenCalled();
    expect(video.clear).toHaveBeenCalled();
    expect(processor.active).toBe(false);
  });
  it('composites the person over a blurred background', async () => {
    const { processor, backend, video, log } = setup();
    await processor.prepare(rawTrack, fx({ kind: 'blur', strength: 'light' }));
    await processor.processOneFrame();
    expect(backend.segment).toHaveBeenCalledWith(video.element);
    expect(log).toEqual([
      'person:draw', 'person:composite:destination-in', 'person:draw', 'person:composite:source-over',
      'main:filter:blur(10px)', 'main:draw', 'main:filter:none', 'main:draw',
    ]);
    processor.stop();
  });
  it('uses heavy blur strength and retargets without swapping tracks', async () => {
    const { processor, sender, log } = setup();
    await processor.enable(rawTrack, sender, fx({ kind: 'blur', strength: 'light' }));
    processor.retarget(fx({ kind: 'blur', strength: 'heavy' }));
    await processor.processOneFrame();
    expect(log.filter(e => e.startsWith('main:filter:'))).toEqual(['main:filter:blur(24px)', 'main:filter:none']);
    expect(sender.replaceTrack).toHaveBeenCalledTimes(1);
    processor.stop();
  });
  it('paints studio gradients once and reuses the cached background', async () => {
    const { processor, cached, log } = setup();
    await processor.prepare(rawTrack, fx({ kind: 'studio', preset: 'ocean' }));
    await processor.processOneFrame();
    await processor.processOneFrame();
    expect(cached).toHaveLength(1);
    expect(cached[0].ctx.gradientFill).toHaveBeenCalledTimes(1);
    expect(cached[0].ctx.gradientFill).toHaveBeenCalledWith(STUDIO_PRESETS[1].stops, 640, 360);
    expect(log.filter(e => e === 'main:draw')).toHaveLength(4);
    processor.stop();
  });
  it('paints procedural scenes and grades the person to match', async () => {
    const { processor, cached, log } = setup();
    await processor.prepare(rawTrack, fx({ kind: 'scene', scene: 'night' }));
    await processor.processOneFrame();
    expect(cached[0].ctx.gradientFill).toHaveBeenCalledWith(['#060b26', '#0d1440'], 640, 360);
    expect(cached[0].ctx.dot).toHaveBeenCalledTimes(92);
    expect(log).toContain('person:filter:saturate(0.85) brightness(0.95)');
    processor.stop();
  });
  it('blits uploaded custom backgrounds without painting', async () => {
    const { processor, main, dom, cached } = setup();
    await processor.prepare(rawTrack, fx({ kind: 'custom', image: upload, preview: 'data:image/png;base64,x' }));
    await processor.processOneFrame();
    expect(main.ctx.drawImage).toHaveBeenCalledWith(upload, 0, 0, 640, 360, 0, 0, 640, 360);
    expect(cached).toHaveLength(0);
    expect(dom.createCanvas).toHaveBeenCalledTimes(2);
    processor.stop();
  });
  it('stacks color filters onto the person and the background', async () => {
    const { processor, log } = setup();
    await processor.prepare(rawTrack, fx({ kind: 'blur', strength: 'light' }, { kind: 'mono' }));
    await processor.processOneFrame();
    expect(log).toContain('person:filter:grayscale(1)');
    expect(log).toContain('main:filter:blur(10px) grayscale(1)');
    processor.stop();
  });
  it('grades filter-only video without loading segmentation', async () => {
    const { processor, backend, log } = setup();
    await processor.prepare(rawTrack, fx({ kind: 'off' }, { kind: 'sepia' }));
    expect(backend.load).not.toHaveBeenCalled();
    await processor.processOneFrame();
    expect(backend.segment).not.toHaveBeenCalled();
    expect(log).toEqual(['main:filter:sepia(0.9)', 'main:draw', 'main:filter:none']);
    processor.stop();
  });
  it('lights the person, dims the background, and vignettes for studio light', async () => {
    const { processor, log } = setup();
    await processor.prepare(rawTrack, fx({ kind: 'blur', strength: 'light' }, { kind: 'none' }, { kind: 'studio-light' }));
    await processor.processOneFrame();
    expect(log).toContain('person:filter:brightness(1.12) contrast(1.05)');
    expect(log).toContain('main:filter:blur(10px) brightness(0.85)');
    expect(log).toContain('main:vignette');
    processor.stop();
  });
  it('skips overlapping frames while segmentation is in flight', async () => {
    const { processor, backend } = setup();
    await processor.prepare(rawTrack, fx({ kind: 'blur', strength: 'light' }));
    let release!: (m: any) => void;
    backend.segment.mockImplementationOnce(() => new Promise<any>(resolve => { release = resolve; }));
    const first = processor.processOneFrame();
    const second = processor.processOneFrame();
    release(mask);
    await first; await second;
    expect(backend.segment).toHaveBeenCalledTimes(1);
    processor.stop();
  });
  it('draws nothing when stopped mid-flight', async () => {
    const { processor, backend, log, video } = setup();
    await processor.prepare(rawTrack, fx({ kind: 'blur', strength: 'light' }));
    let release!: (m: any) => void;
    backend.segment.mockImplementationOnce(() => new Promise<any>(resolve => { release = resolve; }));
    const frame = processor.processOneFrame();
    processor.stop();
    release(mask);
    await frame;
    expect(log).toHaveLength(0);
    expect(video.clear).toHaveBeenCalled();
  });
  it('leaves idle senders alone on disable', async () => {
    const { processor, sender } = setup();
    await processor.disable(sender, rawTrack);
    expect(sender.replaceTrack).not.toHaveBeenCalled();
    expect(processor.active).toBe(false);
  });
});

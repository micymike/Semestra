import {
  parseTutorVisualSegments,
  stripTutorVisualBlocks,
  validateTutorVisual,
} from '@/lib/tutor-visual-protocol';

const graph = {
  type: 'graph',
  title: 'A parabola',
  xRange: [-2, 2],
  yRange: [0, 4],
  series: [{ label: 'y = x²', points: [[-2, 4], [-1, 1], [0, 0], [1, 1], [2, 4]] }],
};

const diagram = {
  type: 'diagram',
  nodes: [
    { id: 'space', label: 'Vector space', x: 0.2, y: 0.5 },
    { id: 'subspace', label: 'Subspace', x: 0.8, y: 0.5 },
  ],
  edges: [{ from: 'space', to: 'subspace', label: 'subset' }],
};

describe('tutor visual protocol', () => {
  it('parses diagram and graph blocks between the surrounding explanation', () => {
    const result = parseTutorVisualSegments(
      `Before.\n[VISUAL]${JSON.stringify(diagram)}[/VISUAL]\nThen.\n[VISUAL]${JSON.stringify(graph)}[/VISUAL]`,
    );

    expect(result).toEqual([
      { type: 'text', text: 'Before.\n' },
      { type: 'visual', visual: diagram },
      { type: 'text', text: '\nThen.\n' },
      { type: 'visual', visual: graph },
    ]);
  });

  it('rejects malformed visuals and displays a readable fallback', () => {
    expect(parseTutorVisualSegments('Before [VISUAL]{"type":"script"}[/VISUAL] after')).toEqual([
      { type: 'text', text: 'Before ' },
      { type: 'text', text: 'This visual could not be displayed, but the explanation is still here.' },
      { type: 'text', text: ' after' },
    ]);
  });

  it('ignores an incomplete visual block while the response is streaming', () => {
    expect(parseTutorVisualSegments(`Lesson text [VISUAL]${JSON.stringify(graph)}`)).toEqual([
      { type: 'text', text: 'Lesson text ' },
      { type: 'text', text: 'This visual could not be displayed, but the explanation is still here.' },
    ]);
    expect(stripTutorVisualBlocks(`Lesson text [VISUAL]${JSON.stringify(graph)}`)).toBe('Lesson text');
  });

  it('limits graph and diagram payloads to bounded, valid data', () => {
    expect(validateTutorVisual(graph)).toBe(true);
    expect(validateTutorVisual(diagram)).toBe(true);
    expect(validateTutorVisual({ ...graph, series: [{ points: [[0, 0]] }] })).toBe(false);
    expect(validateTutorVisual({
      ...graph,
      series: [{ points: [[0, 0], [3, 1]] }],
    })).toBe(false);
    expect(validateTutorVisual({
      ...diagram,
      edges: [{ from: 'space', to: 'missing' }],
    })).toBe(false);
    expect(validateTutorVisual({
      ...graph,
      series: [{ points: [[0, 0], [1, 1]], color: 'url(javascript:alert(1))' }],
    })).toBe(false);
  });
});

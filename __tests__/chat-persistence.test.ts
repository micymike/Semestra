import {
  decodeMessageExtras,
  encodeMessageExtras,
  stripAttachedImageNote,
  withAttachedImageNote,
} from '@/lib/chat-persistence';

const videos = [
  {
    title: 'Mitosis explained',
    url: 'https://youtube.com/watch?v=abc',
    channel: 'BioLab',
    duration: '10:00',
    videoId: 'abc',
    thumbnail: 'https://img.youtube.com/abc.jpg',
  },
];

describe('video extras round-trip', () => {
  it('encodes and decodes videos without touching the text', () => {
    const stored = encodeMessageExtras('Here is your answer.', { videos });
    expect(stored).toContain('videos-json');
    const decoded = decodeMessageExtras(stored);
    expect(decoded.content).toBe('Here is your answer.');
    expect(decoded.videos).toEqual(videos);
  });

  it('leaves plain content untouched', () => {
    expect(decodeMessageExtras('Just text')).toEqual({ content: 'Just text', videos: undefined });
    expect(encodeMessageExtras('Just text', {})).toBe('Just text');
  });

  it('drops malformed fences instead of crashing', () => {
    const decoded = decodeMessageExtras('Hello\n```videos-json\n{not json\n```');
    expect(decoded.content).toBe('Hello');
    expect(decoded.videos).toBeUndefined();
  });

  it('caps persisted videos at five', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ ...videos[0], videoId: `v${i}` }));
    const decoded = decodeMessageExtras(encodeMessageExtras('x', { videos: many }));
    expect(decoded.videos).toHaveLength(5);
  });
});

describe('attached image notes', () => {
  it('marks and strips the attachment note', () => {
    const stored = withAttachedImageNote('What is this?', 'photo_123.jpg');
    expect(stored).toContain('[Attached image: photo_123.jpg]');
    expect(stripAttachedImageNote(stored)).toBe('What is this?');
  });

  it('strip is a no-op without a marker', () => {
    expect(stripAttachedImageNote('plain question')).toBe('plain question');
  });
});

import { buddyEmbedUrl, DEFAULT_BUDDY_VIDEO_ID, parseYouTubeId } from '../study-buddy';

describe('study buddy links', () => {
  it('accepts watch, share, shorts, live, and embed URLs plus bare ids', () => {
    expect(parseYouTubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://www.youtube.com/watch?time_continue=3&v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://youtu.be/dQw4w9WgXcQ?t=42')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://www.youtube.com/live/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(parseYouTubeId('  dQw4w9WgXcQ  ')).toBe('dQw4w9WgXcQ');
  });
  it('rejects non-YouTube and malformed links', () => {
    expect(parseYouTubeId('')).toBeNull();
    expect(parseYouTubeId('not a link')).toBeNull();
    expect(parseYouTubeId('https://vimeo.com/12345678901')).toBeNull();
    expect(parseYouTubeId('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(parseYouTubeId('https://www.youtube.com/playlist?list=PL1234567890abcdef')).toBeNull();
  });
  it('ships a valid default study-with-me video', () => {
    expect(DEFAULT_BUDDY_VIDEO_ID).toMatch(/^[a-zA-Z0-9_-]{11}$/);
    expect(parseYouTubeId(DEFAULT_BUDDY_VIDEO_ID)).toBe(DEFAULT_BUDDY_VIDEO_ID);
  });
  it('builds a muted privacy-enhanced embed', () => {
    const url = buddyEmbedUrl('dQw4w9WgXcQ');
    expect(url).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(url).toContain('mute=1');
    expect(url).toContain('autoplay=1');
  });
});

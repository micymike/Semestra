import { TextDecoder, TextEncoder } from 'util';
import { joinOpenRoom, listOpenRooms, quickCreateRoom, streamStudyRoom, studyRequest } from '../collaborative-study-api';
import { BrowserStudyMedia, gatherStudyIce } from '../browser-study-media';
jest.mock('../supabase-client', () => ({ supabase: { auth: { getSession: jest.fn(async () => ({ data: { session: { access_token: 'private-token' } } })) } } }));
jest.mock('../api-config', () => ({ BACKEND_URL: 'https://api.example.test' }));
const originalFetch = global.fetch;
const originalDecoder = global.TextDecoder;
const originalTimeout = AbortSignal.timeout;
beforeEach(() => {
  global.TextDecoder = TextDecoder as any;
  if (!AbortSignal.timeout) AbortSignal.timeout = () => new AbortController().signal;
});
afterEach(() => { global.fetch = originalFetch; global.TextDecoder = originalDecoder; AbortSignal.timeout = originalTimeout; jest.restoreAllMocks(); });
function streaming(chunks: string[]) {
  const encoder = new TextEncoder(); let index = 0;
  const reader = { read: jest.fn(async () => index < chunks.length ? { done: false, value: encoder.encode(chunks[index++]) } : { done: true }), cancel: jest.fn(async () => {}), releaseLock: jest.fn() };
  global.fetch = jest.fn(async () => ({ ok: true, body: { getReader: () => reader } })) as any;
  return reader;
}
describe('browser study signaling', () => {
  it('finishes a short candidate batch after a usable relay arrives', async () => {
    jest.useFakeTimers();
    try {
      const listeners: Record<string, (event: any) => void> = {};
      const peer = {
        iceGatheringState: 'gathering',
        getConfiguration: () => ({ iceTransportPolicy: 'relay' }),
        addEventListener: jest.fn((name, callback) => { listeners[name] = callback; }),
        removeEventListener: jest.fn(),
      } as unknown as RTCPeerConnection;
      const ready = gatherStudyIce(peer);
      listeners.icecandidate({ candidate: { type: 'relay' } });
      jest.advanceTimersByTime(1000);
      await expect(ready).resolves.toBeUndefined();
      expect(jest.getTimerCount()).toBe(0);
      expect(peer.removeEventListener).toHaveBeenCalledWith('icecandidate', listeners.icecandidate);
    } finally { jest.useRealTimers(); }
  });
  it('uses gathered TURN candidates when another fallback address times out', async () => {
    jest.useFakeTimers();
    try {
      const peer = {
        iceGatheringState: 'gathering',
        localDescription: { sdp: 'a=candidate:1 1 udp 1 192.0.2.1 3478 typ relay\r\n' },
        getConfiguration: () => ({ iceTransportPolicy: 'relay' }),
        addEventListener: jest.fn(), removeEventListener: jest.fn(),
      } as unknown as RTCPeerConnection;
      const ready = gatherStudyIce(peer);
      jest.advanceTimersByTime(12000);
      await expect(ready).resolves.toBeUndefined();
      expect(peer.removeEventListener).toHaveBeenCalled();
    } finally { jest.useRealTimers(); }
  });
  it('does not treat a host candidate as usable when relay is required', async () => {
    jest.useFakeTimers();
    try {
      const peer = {
        iceGatheringState: 'gathering',
        localDescription: { sdp: 'a=candidate:1 1 udp 1 192.0.2.1 3478 typ host\r\n' },
        getConfiguration: () => ({ iceTransportPolicy: 'relay' }),
        addEventListener: jest.fn(), removeEventListener: jest.fn(),
      } as unknown as RTCPeerConnection;
      const ready = gatherStudyIce(peer);
      const rejected = expect(ready).rejects.toThrow('Network setup timed out');
      jest.advanceTimersByTime(12000);
      await rejected;
    } finally { jest.useRealTimers(); }
  });
  it('parses fragmented CRLF SSE frames without putting auth tokens in URLs', async () => {
    const room = { id: 'room', ended: false }; const callback = jest.fn();
    const reader = streaming(['event: room\r', '\ndata: ' + JSON.stringify(room) + '\r\n\r', '\n']);
    await streamStudyRoom('room', 'member', new AbortController().signal, callback);
    expect(callback).toHaveBeenCalledWith(room);
    expect((global.fetch as jest.Mock).mock.calls[0][0]).not.toContain('private-token');
    expect((global.fetch as jest.Mock).mock.calls[0][1].headers.Authorization).toBe('Bearer private-token');
    expect(reader.releaseLock).toHaveBeenCalled();
  });
  it('handles multiple room snapshots and keepalive comments', async () => {
    const callback = jest.fn();
    streaming([': keepalive\n\nevent: room\ndata: {"id":"one"}\n\nevent: room\ndata: {"id":"two"}\n\n']);
    await streamStudyRoom('room', 'member', new AbortController().signal, callback);
    expect(callback.mock.calls.map(call => call[0].id)).toEqual(['one', 'two']);
  });
  it('surfaces room errors and cancels the streaming reader', async () => {
    const reader = streaming(['event: room-error\ndata: {"message":"Please rejoin"}\n\n']);
    await expect(streamStudyRoom('room', 'member', new AbortController().signal, jest.fn())).rejects.toThrow('Please rejoin');
    expect(reader.cancel).toHaveBeenCalled();
  });
  it('returns safe backend errors', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 409, text: async () => '{"message":"This room already has four students."}' })) as any;
    await expect(studyRequest('/join', { invite: 'invitation' })).rejects.toThrow('four students');
  });
  it('does not subscribe before ICE configuration or after disposal', async () => {
    const manager = new BrowserStudyMedia('room', 'self', jest.fn(), jest.fn(), jest.fn());
    const snapshot: any = { members: [{ id: 'friend', publicationId: 'publication' }] };
    global.fetch = jest.fn();
    await manager.sync(snapshot);
    expect(global.fetch).not.toHaveBeenCalled();
    manager.stop(); await manager.sync(snapshot); await manager.start({ camera: true, microphone: true });
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it('lists the open lobby with a plain GET', async () => {
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => [] })) as any;
    await listOpenRooms();
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toMatch(/\/study-rooms\/open$/);
    expect(init.method).toBe('GET');
  });
  it('quick-creates and joins open rooms by id', async () => {
    const calls: Array<[string, any]> = [];
    global.fetch = jest.fn(async (url: any, init: any) => { calls.push([url, init]); return { ok: true, json: async () => ({}) }; }) as any;
    await quickCreateRoom();
    await joinOpenRoom('room-id');
    expect(calls[0][0]).toMatch(/\/study-rooms\/quick$/);
    expect(calls[0][1].method).toBe('POST');
    expect(calls[1][0]).toMatch(/\/study-rooms\/open-join$/);
    expect(JSON.parse(calls[1][1].body)).toEqual({ roomId: 'room-id' });
  });
});

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { ReaderFrame } from '@/components/documents/reader-frame.web';
import { supabase } from '@/lib/supabase-client';

jest.mock('@/lib/api-config', () => ({ BACKEND_URL: 'https://api.example' }));
jest.mock('@/lib/supabase-client', () => ({ supabase: { auth: { getSession: jest.fn(), onAuthStateChange: jest.fn() } } }));

describe('private web reader bridge', () => {
  let tree: renderer.ReactTestRenderer;
  let listener: (event: any) => void;
  let authChanged: (event: string, session: any) => void;
  const postMessage = jest.fn();
  const contentWindow = { postMessage };
  const unsubscribe = jest.fn();
  const origin = 'https://app.example';
  const onLoad = jest.fn(); const onError = jest.fn();
  let previousWindow: any;
  beforeEach(() => {
    jest.clearAllMocks();
    previousWindow = globalThis.window;
    globalThis.window = { location: { origin }, addEventListener: jest.fn((_type, fn) => { listener = fn; }), removeEventListener: jest.fn() } as any;
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: { access_token: 'private-token', user: { id: 'owner' } } } });
    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation((fn) => { authChanged = fn; return { data: { subscription: { unsubscribe } } }; });
  });
  afterEach(() => { act(() => tree?.unmount()); globalThis.window = previousWindow; });
  async function renderFrame(fileId: string | null = 'file-1') {
    await act(async () => { tree = renderer.create(<ReaderFrame url="https://storage.example/notes.pdf?signature=secret" fileId={fileId ?? undefined} kind="pdf" onLoad={onLoad} onError={onError} />, { createNodeMock: (element) => element.type === 'iframe' ? { contentWindow, src: '' } : null }); });
    return postMessage.mock.calls.at(-1)?.[0];
  }
  function emit(data: any, source: any = contentWindow, eventOrigin = origin) { act(() => listener({ data, source, origin: eventOrigin })); }
  it('sends tokens only in message headers, never iframe URLs', async () => {
    const payload = await renderFrame();
    expect(payload.url).toBe('https://api.example/storage/preview/file-1');
    expect(payload.headers).toEqual({ Authorization: 'Bearer private-token' });
    expect(postMessage.mock.calls[0][1]).toBe(origin);
    expect(tree.root.findByType('iframe').props.src).toBe(origin + '/document-reader/index.html');
  });
  it('accepts loaded messages only from this frame, same origin and matching request', async () => {
    const payload = await renderFrame();
    const message = { type: 'semestra-reader:loaded', id: payload.id };
    emit(message, {}, origin); emit(message, contentWindow, 'https://evil.example'); emit({ ...message, id: 'old-request' });
    expect(onLoad).not.toHaveBeenCalled();
    emit(message); expect(onLoad).toHaveBeenCalledTimes(1);
  });
  it('resends initialization when the reader becomes ready', async () => {
    await renderFrame(); const count = postMessage.mock.calls.length;
    emit({ type: 'semestra-reader:ready' }); expect(postMessage).toHaveBeenCalledTimes(count + 1);
  });
  it('uses the local preview endpoint on localhost without changing the global API', async () => {
    Object.assign(window.location, { hostname: 'localhost', protocol: 'http:' });
    const payload = await renderFrame();
    expect(payload.url).toBe('http://localhost:3001/storage/preview/file-1');
    expect(payload.fallbackUrl).toContain('https://storage.example/');
  });
  it('uses a direct legacy URL without requesting a bearer token', async () => {
    const payload = await renderFrame(null);
    expect(payload.headers).toEqual({});
    expect(payload.url).toContain('https://storage.example/');
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
  });
  it('never sends a private request without a signed-in session', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: null } });
    await renderFrame(); expect(postMessage).not.toHaveBeenCalled(); expect(onError).toHaveBeenCalledTimes(1);
  });
  it('clears rendered private pages when the account changes', async () => {
    await renderFrame(); act(() => authChanged('SIGNED_OUT', null));
    expect(tree.root.findByType('iframe').props.src).toBe('about:blank');
    expect(tree.root.findAll((node) => node.props.children === 'Sign in again to read this document.').length).toBeGreaterThan(0);
  });
});

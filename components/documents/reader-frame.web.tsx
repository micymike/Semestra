import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { BACKEND_URL } from '@/lib/api-config';
import { supabase } from '@/lib/supabase-client';
import type { PdfPreviewProps } from './pdf-preview';

export function ReaderFrame({ url, fileId, kind, onLoad, onError }: PdfPreviewProps & { kind: 'pdf' | 'docx' }) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const payload = useRef<Record<string, unknown> | null>(null);
  const callbacks = useRef({ onLoad, onError });
  callbacks.current = { onLoad, onError };
  const [loading, setLoading] = useState(true);
  const [signedOut, setSignedOut] = useState(false);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const send = useCallback(() => { if (payload.current) frame.current?.contentWindow?.postMessage(payload.current, origin); }, [origin]);

  useEffect(() => {
    let active = true;
    let finished = false;
    let owner: string | undefined;
    payload.current = null; setLoading(true); setSignedOut(false);
    const timer = setTimeout(() => { if (active && !finished) { finished = true; callbacks.current.onError(); } }, 45000);
    const handle = (event: MessageEvent) => {
      if (!active || event.source !== frame.current?.contentWindow || event.origin !== origin) return;
      if (event.data?.type === 'semestra-reader:ready') { send(); return; }
      if (event.data?.id !== payload.current?.id) return;
      if (event.data.type === 'semestra-reader:password') { clearTimeout(timer); setLoading(false); }
      if (event.data.type === 'semestra-reader:loaded' && !finished) { finished = true; clearTimeout(timer); setLoading(false); callbacks.current.onLoad(); }
      if (event.data.type === 'semestra-reader:error') { finished = true; clearTimeout(timer); callbacks.current.onError(); }
    };
    window.addEventListener('message', handle);
    void (async () => {
      try {
        let source = url;
        let headers: Record<string, string> = {};
        if (fileId) {
          const { data } = await supabase.auth.getSession();
          if (!data.session?.access_token) throw new Error('Sign in required');
          owner = data.session.user.id;
          const configured = process.env.EXPO_PUBLIC_DOCUMENT_READER_BACKEND_URL?.trim();
          const override = configured?.endsWith('/') ? configured.slice(0, -1) : configured;
          const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
            ? window.location.protocol + '//' + window.location.hostname + ':3001' : undefined;
          source = (override || local || BACKEND_URL) + '/storage/preview/' + encodeURIComponent(fileId);
          headers = { Authorization: 'Bearer ' + data.session.access_token };
        }
        if (!active) return;
        payload.current = { type: 'semestra-reader:init', id: typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID() : String(Date.now()) + Math.random(), url: source, fallbackUrl: fileId ? url : undefined, headers, kind };
        send();
      } catch { if (active) { finished = true; clearTimeout(timer); callbacks.current.onError(); } }
    })();
    const auth = fileId ? supabase.auth.onAuthStateChange((_event, session) => {
      if (active && owner && session?.user.id !== owner) {
        payload.current = null; finished = true; clearTimeout(timer); setLoading(false); setSignedOut(true);
        if (frame.current) frame.current.src = 'about:blank';
      }
    }) : null;
    return () => { active = false; payload.current = null; clearTimeout(timer); window.removeEventListener('message', handle); auth?.data.subscription.unsubscribe(); };
  }, [url, fileId, kind, origin, send]);

  return <View style={styles.container}>
    <iframe ref={frame} src={signedOut ? 'about:blank' : origin + '/document-reader/index.html'} title={kind === 'docx' ? 'Word document reader' : 'PDF document reader'} onLoad={send} onError={() => callbacks.current.onError()} sandbox="allow-scripts allow-same-origin allow-downloads" allowFullScreen referrerPolicy="no-referrer" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 'none', background: '#edf1f0' }} />
    {loading && <View pointerEvents="none" style={styles.loading}><ActivityIndicator color="#0F766E" /><Text style={styles.label}>Opening document reader…</Text></View>}
    {signedOut && <View style={styles.loading}><Text style={styles.label}>Sign in again to read this document.</Text></View>}
  </View>;
}
const styles = StyleSheet.create({ container: { flex: 1, minHeight: 180, backgroundColor: '#edf1f0' }, loading: { position: 'absolute', inset: 0, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF', gap: 12 }, label: { color: '#4B5563', fontSize: 13 } });

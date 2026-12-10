import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { r2FileUploadService } from '@/lib/r2-file-upload';
import { getDocumentPreviewKind } from '@/lib/document-preview';
import type { DocumentThumbnailProps } from './document-thumbnail';
// Metro resolves the extensionless specifier to THIS file on web (the platform
// suffix wins over the base file), so the shared helper needs the explicit
// extension to reach the native module at runtime.
// @ts-expect-error - extension import requires allowImportingTsExtensions
import { buildExcerptLines } from './document-thumbnail.tsx';

const TYPE_LABELS: Record<string, string> = {
  pdf: 'PDF',
  docx: 'DOCX',
  image: 'IMAGE',
  audio: 'AUDIO',
  text: 'TEXT',
};

/** First-page JPEG dataUrls keyed by resolved PDF URL. Module-level on purpose:
 * scrolling the notes grid must not re-render thumbnails that exist already. */
const thumbnailCache = new Map<string, string>();


/** Web build, resolved by the .web.tsx platform extension. PDF cards rasterize
 * page 1 in a hidden same-origin /document-thumb iframe and swap in the JPEG;
 * DOCX/text cards show a note excerpt; the typed icon tile is only the failure
 * fallback. */
export function DocumentThumbnail({ fileId, url, title, uploadType, textPreview, height = 110 }: DocumentThumbnailProps) {
  const [resolved, setResolved] = useState<{ url: string; fileType?: string } | null>(url ? { url } : null);
  const [loading, setLoading] = useState(Boolean(fileId) && !url);
  const [failed, setFailed] = useState(false);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const frameLoaded = useRef(false);
  const request = useRef<{ id: string; url: string } | null>(null);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;

  const send = useCallback(() => {
    if (request.current) frame.current?.contentWindow?.postMessage({ type: 'semestra-thumb:init', ...request.current }, origin);
  }, [origin]);

  useEffect(() => {
    let active = true;
    if (!fileId) {
      setResolved(url ? { url } : null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    r2FileUploadService
      .getDownloadUrl(fileId)
      .then((fresh) => { if (active && fresh.downloadUrl) setResolved({ url: fresh.downloadUrl, fileType: fresh.fileType }); })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [fileId, url]);

  const kind = resolved && !failed ? getDocumentPreviewKind(resolved.fileType, title, resolved.url) : 'unsupported';
  const pdfUrl = kind === 'pdf' && resolved ? resolved.url : null;
  const cached = pdfUrl ? thumbnailCache.get(pdfUrl) : undefined;
  const lines = buildExcerptLines(textPreview);

  useEffect(() => {
    if (!pdfUrl || cached) return;
    let active = true;
    let finished = false;
    setDataUrl(null);
    request.current = {
      id: typeof globalThis.crypto?.randomUUID === 'function' ? globalThis.crypto.randomUUID() : String(Date.now()) + Math.random(),
      url: pdfUrl,
    };
    // The iframe may already be loaded (e.g. the PDF url changed after mount).
    if (frameLoaded.current) send();
    const timer = setTimeout(() => { if (active && !finished) { finished = true; setFailed(true); } }, 20000);
    const handle = (event: MessageEvent) => {
      if (!active || event.source !== frame.current?.contentWindow || event.origin !== origin) return;
      const data = event.data as { type?: string; id?: string; dataUrl?: string } | null;
      if (!data || data.id !== request.current?.id) return;
      if (data.type === 'semestra-thumb:done' && typeof data.dataUrl === 'string' && !finished) {
        finished = true;
        clearTimeout(timer);
        thumbnailCache.set(pdfUrl, data.dataUrl);
        setDataUrl(data.dataUrl);
        return;
      }
      if (data.type === 'semestra-thumb:error' && !finished) {
        finished = true;
        clearTimeout(timer);
        setFailed(true);
      }
    };
    window.addEventListener('message', handle);
    return () => { active = false; finished = true; clearTimeout(timer); window.removeEventListener('message', handle); };
  }, [pdfUrl, cached, origin, send]);

  const typeLabel = TYPE_LABELS[uploadType || ''] || title?.match(/[.]([a-z0-9]+)$/i)?.[1]?.toUpperCase() || 'DOC';
  const thumb = cached ?? dataUrl;

  return (
    <View style={[styles.container, { height }]}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color="#0F766E" />
        </View>
      ) : kind === 'image' && resolved ? (
        <Image source={{ uri: resolved.url }} style={styles.fill} resizeMode="cover" onError={() => setFailed(true)} />
      ) : kind === 'pdf' && resolved ? (
        thumb ? (
          <Image source={{ uri: thumb }} style={styles.fill} resizeMode="cover" />
        ) : (
          <View style={styles.center}>
            <iframe
              ref={frame}
              src={origin + '/document-thumb/index.html'}
              title="PDF thumbnail renderer"
              onLoad={() => { frameLoaded.current = true; send(); }}
              onError={() => setFailed(true)}
              sandbox="allow-scripts allow-same-origin"
              referrerPolicy="no-referrer"
              style={{ position: 'absolute', top: 0, left: 0, width: 1, height: 1, border: 'none', opacity: 0, pointerEvents: 'none' }}
            />
            <ActivityIndicator size="small" color="#0F766E" />
          </View>
        )
      ) : lines.length > 0 ? (
        <View style={styles.excerpt}>
          {lines.map((line, index) => (
            <Text key={index} numberOfLines={1} ellipsizeMode="tail" style={styles.excerptLine}>{line}</Text>
          ))}
        </View>
      ) : (
        <View style={styles.center}>
          <IconSymbol name="doc.text" size={26} color="#0F766E" />
          <Text style={styles.typeLabel}>{typeLabel}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', backgroundColor: '#F0FDFA', overflow: 'hidden' },
  fill: { flex: 1, width: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  typeLabel: { color: '#0F766E', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  excerpt: { flex: 1, width: '100%', padding: 10 },
  excerptLine: { color: '#6b7280', fontSize: 10 },
});
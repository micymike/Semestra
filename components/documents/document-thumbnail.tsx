import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, Text, TurboModuleRegistry, UIManager, View } from 'react-native';
import type Pdf from 'react-native-pdf';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { r2FileUploadService } from '@/lib/r2-file-upload';
import { getDocumentPreviewKind } from '@/lib/document-preview';

export interface DocumentThumbnailProps {
  fileId?: string | null;
  url?: string | null;
  title?: string;
  uploadType?: string;
  /** Note body — shown as a text excerpt on text/DOCX cards and failure fallbacks. */
  textPreview?: string;
  height?: number;
}

const TYPE_LABELS: Record<string, string> = {
  pdf: 'PDF',
  docx: 'DOCX',
  image: 'IMAGE',
  audio: 'AUDIO',
  text: 'TEXT',
};

/** Extraction artifacts leak file-metadata placeholder lines into note bodies. */
const METADATA_LINE_PATTERNS = [/^\[File:.*\]$/, /^Type:\s/, /^Size:\s/, /^Name:\s/];

/** Sanitized, bounded card-preview lines: trim, drop metadata placeholders and
 *  blank lines, then keep the first 3. Pure — the .web build imports it. */
export function buildExcerptLines(text?: string): string[] {
  if (!text?.trim()) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !METADATA_LINE_PATTERNS.some((pattern) => pattern.test(line)))
    .slice(0, 3);
}

/** Card-sized document preview for grid layouts. Shows images in full and the
 *  first page of PDFs (native only — web cards render a first-page JPEG through
 *  the .web.tsx build); text/DOCX cards show a note excerpt, everything else
 *  falls back to a typed placeholder tile. */
export function DocumentThumbnail({ fileId, url, title, uploadType, textPreview, height = 110 }: DocumentThumbnailProps) {
  const [resolved, setResolved] = useState<{ url: string; fileType?: string } | null>(url ? { url } : null);
  const [loading, setLoading] = useState(Boolean(fileId) && !url);
  const [failed, setFailed] = useState(false);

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

  // Lazy require + TurboModule guards mirror pdf-preview.tsx: Expo Go and older
  // binaries lack the native PDF modules — a static import would crash them.
  const PdfRenderer = useMemo(() => {
    if (!TurboModuleRegistry.get('ReactNativeBlobUtil') || !UIManager.getViewManagerConfig('RNPDFPdfView')) return null;
    // Must stay lazy: a static import throws in binaries without these modules.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-pdf').default as typeof Pdf;
  }, []);

  const kind = resolved && !failed ? getDocumentPreviewKind(resolved.fileType, title, resolved.url) : 'unsupported';
  const typeLabel = TYPE_LABELS[uploadType || ''] || title?.match(/[.]([a-z0-9]+)$/i)?.[1]?.toUpperCase() || 'DOC';
  const lines = buildExcerptLines(textPreview);
  const typedTile = (
    <View style={styles.center}>
      <IconSymbol name="doc.text" size={26} color="#0F766E" />
      <Text style={styles.typeLabel}>{typeLabel}</Text>
    </View>
  );

  return (
    <View style={[styles.container, { height }]}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color="#0F766E" />
        </View>
      ) : kind === 'image' && resolved ? (
        <Image source={{ uri: resolved.url }} style={styles.fill} resizeMode="cover" onError={() => setFailed(true)} />
      ) : kind === 'pdf' && resolved && Platform.OS !== 'web' ? (
        PdfRenderer ? (
          // Static page-1 tile — no toolbar, no page/zoom state. pointerEvents
          // "none" lets taps fall through to the card's own onPress.
          <View pointerEvents="none" style={styles.fill}>
            <PdfRenderer
              source={{ uri: resolved.url, cache: false }}
              page={1}
              fitPolicy={0}
              scale={1}
              spacing={0}
              style={styles.fill}
              onError={() => setFailed(true)}
            />
          </View>
        ) : (
          typedTile
        )
      ) : lines.length > 0 ? (
        <View style={styles.excerpt}>
          {lines.map((line, index) => (
            <Text key={index} numberOfLines={1} ellipsizeMode="tail" style={styles.excerptLine}>{line}</Text>
          ))}
        </View>
      ) : (
        typedTile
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
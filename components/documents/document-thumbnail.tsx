import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { r2FileUploadService } from '@/lib/r2-file-upload';
import { getDocumentPreviewKind } from '@/lib/document-preview';
import { PdfPreview } from './pdf-preview';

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

/** First ~6 non-empty lines of the note body for the snippet-style card preview. */
function excerptLines(text: string | undefined): string[] {
  if (!text?.trim()) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 6);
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

  const kind = resolved && !failed ? getDocumentPreviewKind(resolved.fileType, title, resolved.url) : 'unsupported';
  const typeLabel = TYPE_LABELS[uploadType || ''] || title?.match(/[.]([a-z0-9]+)$/i)?.[1]?.toUpperCase() || 'DOC';
  const lines = excerptLines(textPreview);

  return (
    <View style={[styles.container, { height }]}>
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color="#0F766E" />
        </View>
      ) : kind === 'image' && resolved ? (
        <Image source={{ uri: resolved.url }} style={styles.fill} resizeMode="cover" onError={() => setFailed(true)} />
      ) : kind === 'pdf' && resolved && Platform.OS !== 'web' ? (
        <PdfPreview url={resolved.url} onLoad={() => {}} onError={() => setFailed(true)} />
      ) : lines.length > 0 ? (
        <View style={styles.excerpt}>
          {lines.map((line, index) => (
            <Text key={index} numberOfLines={1} style={styles.excerptLine}>{line}</Text>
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
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from '@/components/web-view';
import { MathMarkdownText } from '@/components/math-markdown';
import { r2FileUploadService } from '@/lib/r2-file-upload';
import { getDocumentPreviewKind } from '@/lib/document-preview';
import { PdfPreview } from './pdf-preview';
import { DocxPreview } from './docx-preview';

interface DocumentPreviewProps {
  fileId?: string;
  url?: string;
  title?: string;
  fallbackContent?: string;
}

// Bound the small link-refresh request, not the large PDF download.
const LINK_TIMEOUT_MS = 15000;

/** Shared by the split-screen AI chat and standalone file preview. */
export function DocumentPreview({ fileId, url, title, fallbackContent }: DocumentPreviewProps) {
  const [resolved, setResolved] = useState<{ url: string; fileType?: string; fileName?: string } | null>(null);
  const [resolving, setResolving] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [externalFailed, setExternalFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const original = url ? { url, fileType: undefined as string | undefined, fileName: undefined as string | undefined } : null;
    setResolving(true);
    setResolved(null);
    setFailed(false);
    setExternalFailed(false);
    const finish = (next: typeof original) => {
      if (!active) return;
      active = false;
      clearTimeout(timeout);
      setResolved(next);
      setResolving(false);
      setFailed(!next && !fallbackContent);
    };
    const timeout = setTimeout(() => {
      controller.abort();
      finish(original);
    }, LINK_TIMEOUT_MS);
    const resolve = async () => {
      let next = original;
      if (fileId) {
        try {
          const fresh = await r2FileUploadService.getDownloadUrl(fileId, controller.signal);
          if (fresh.downloadUrl) next = { url: fresh.downloadUrl, fileType: fresh.contentType && fresh.contentType !== 'application/octet-stream' ? fresh.contentType : fresh.fileType, fileName: fresh.sourceFileName || fresh.fileName };
        } catch {
          // Local/legacy notes can still have a usable original link.
        }
      }
      finish(next);
    };
    void resolve();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [fileId, url, fallbackContent, attempt]);

  const kind = getDocumentPreviewKind(resolved?.fileType, resolved?.fileName || title, resolved?.url);
  // The saved-text wall is only for notes with no stored file (text-only notes
  // where the body IS the document) and for DOCX on native (no renderer).
  // File-backed documents show the file itself, or the honest retry state —
  // never the extracted text.
  const showText = !resolving && Boolean(fallbackContent)
    && (!fileId || (kind === 'docx' && Platform.OS !== 'web'))
    && (!resolved || kind === 'unsupported' || (kind === 'docx' && Platform.OS !== 'web') || failed);
  // Preserve extraction line breaks (lists, code and formulas) in the fallback.
  const fallbackParagraphs = useMemo(() => {
    const raw = (fallbackContent || '').replace(/\r/g, '');
    if (!raw.trim()) return [];
    return raw
      .split(/\n\s*\n/)
      .flatMap((block) => {
        const joined = block.trim();
        if (!joined) return [];
        return [joined];
      })
      .filter(Boolean);
  }, [fallbackContent]);
  const openExternally = async () => {
    if (!resolved) return;
    try {
      await Linking.openURL(resolved.url);
    } catch {
      setExternalFailed(true);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <Text style={styles.caption}>Document Preview</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={styles.button}>
          <Text style={styles.action}>Retry</Text>
        </TouchableOpacity>
        {resolved && (
          <TouchableOpacity accessibilityRole="button" onPress={openExternally} style={styles.button}>
            <Text style={styles.action}>Open in browser ↗</Text>
          </TouchableOpacity>
        )}
      </View>
      {externalFailed && <Text accessibilityRole="alert" style={styles.notice}>Could not open the link. Try refreshing it with Retry.</Text>}
      {resolving ? (
        <View style={styles.center}>
          <ActivityIndicator color="#0F766E" size="large" />
          <Text style={styles.label}>Preparing document…</Text>
        </View>
      ) : showText ? (
        <ScrollView style={styles.container} contentContainerStyle={styles.textContent}>
          <Text numberOfLines={1} style={styles.noteNotice}>
            {!resolved
              ? 'Original document unavailable — showing saved note text.'
              : kind === 'unsupported'
                ? 'This format can’t be previewed here — showing saved note text. Open the original in your browser.'
                : failed
                  ? 'The full document preview couldn’t load — showing saved text without the original layout or images. Retry to refresh the link, or open the original.'
                  : 'Showing saved note text — the original is available in your browser.'}
          </Text>
          {fallbackParagraphs.map((paragraph, index) => (
            <MathMarkdownText
              key={index}
              text={paragraph}
              fontSize={14}
              color="#111827"
              lineHeight={22}
              style={{ marginBottom: 10 }}
            />
          ))}
        </ScrollView>
      ) : failed || !resolved || kind === 'unsupported' ? (
        <View style={styles.center}>
          <Text style={styles.label}>{kind === 'unsupported' && !failed
            ? 'This file format cannot be previewed here. Open the original in your browser.'
            : 'Could not load this document. Retry to refresh the link, or open it in your browser.'}</Text>
          <Text style={styles.notice}>You can still use the AI chat.</Text>
        </View>
      ) : kind === 'pdf' ? (
        <PdfPreview key={`${resolved.url}:${attempt}`} url={resolved.url} fileId={fileId} onLoad={() => {}} onError={() => setFailed(true)} />
      ) : kind === 'docx' ? (
        <DocxPreview url={resolved.url} fileId={fileId} onLoad={() => {}} onError={() => setFailed(true)} />
      ) : kind === 'image' ? (
        <Image source={{ uri: resolved.url }} style={styles.container} resizeMode="contain" onError={() => setFailed(true)} />
      ) : (
        <WebView
          key={`${resolved.url}:${attempt}`}
          source={{ uri: resolved.url }}
          style={styles.container}
          onError={() => setFailed(true)}
          onHttpError={() => setFailed(true)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  toolbar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: 10, borderBottomWidth: 1, borderBottomColor: '#E5E7EB' },
  caption: { flexGrow: 1, color: '#0F766E', fontSize: 12, fontWeight: '600' },
  button: { padding: 6 },
  action: { color: '#0F766E', fontSize: 12, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  label: { color: '#4B5563', fontSize: 13, textAlign: 'center' },
  notice: { color: '#6B7280', fontSize: 12, padding: 8 },
  textContent: { padding: 16 },
  noteNotice: { color: '#6B7280', fontSize: 11, fontStyle: 'italic', marginBottom: 10 },

});

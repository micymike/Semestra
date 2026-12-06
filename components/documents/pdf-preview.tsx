import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, TurboModuleRegistry, UIManager, View } from 'react-native';
import type Pdf from 'react-native-pdf';
import type { PdfRef } from 'react-native-pdf';

export interface PdfPreviewProps {
  url: string;
  fileId?: string;
  onLoad: () => void;
  onError: () => void;
}

/** Android WebView cannot display PDFs. Download to disk, not a base64 JS string,
 * then let the native PDF view render visible pages with scrolling and zoom. */
export function PdfPreview({ url, onLoad, onError }: PdfPreviewProps) {
  const pdf = useRef<PdfRef | null>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [scale, setScale] = useState(1);
  useEffect(() => { setPage(1); setPages(0); setScale(1); }, [url]);
  // Keep the source stable when the adjacent chat rerenders. Always fetch the
  // current authorized URL instead of reusing an older downloaded document.
  const source = useMemo(() => ({ uri: url, cache: false }), [url]);
  const Renderer = useMemo(() => {
    // Existing binaries / Expo Go don't contain the new native libraries.
    // Avoid importing them at app startup and crashing all other screens.
    if (!TurboModuleRegistry.get('ReactNativeBlobUtil')
      || !UIManager.getViewManagerConfig('RNPDFPdfView')) return null;
    // Must stay lazy: a static import throws in binaries without these modules.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-pdf').default as typeof Pdf;
  }, []);

  if (!Renderer) {
    return (
      <View style={[styles.loading, { flex: 1, justifyContent: 'center', padding: 24 }]}>
        <Text style={styles.label}>Update the app to preview PDFs here. You can open the document in your browser and continue chatting.</Text>
      </View>
    );
  }

  const navigate = (next: number) => { if (next >= 1 && next <= pages) { pdf.current?.setPage(next); setPage(next); } };
  return (
    <View style={styles.container}>
      <View style={styles.toolbar}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous PDF page" disabled={page <= 1} onPress={() => navigate(page - 1)} style={styles.button}><Text style={styles.action}>←</Text></TouchableOpacity>
        <Text style={styles.page}>Page {page} / {pages || '…'}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next PDF page" disabled={!pages || page >= pages} onPress={() => navigate(page + 1)} style={styles.button}><Text style={styles.action}>→</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Zoom PDF out" onPress={() => setScale((value) => Math.max(1, value - .25))} style={styles.button}><Text style={styles.action}>−</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fit PDF to width" onPress={() => setScale(1)} style={styles.button}><Text style={styles.action}>Fit width</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Zoom PDF in" onPress={() => setScale((value) => Math.min(5, value + .25))} style={styles.button}><Text style={styles.action}>+</Text></TouchableOpacity>
      </View>
    <Renderer
      ref={pdf}
      source={source}
      style={styles.pdf}
      trustAllCerts={false}
      onLoadComplete={(count) => { setPages(count); onLoad(); }}
      onPageChanged={(next, count) => { setPage(next); setPages(count); }}
      onScaleChanged={setScale}
      scale={scale}
      minScale={1}
      maxScale={5}
      fitPolicy={0}
      spacing={12}
      enableDoubleTapZoom
      onError={onError}
      renderActivityIndicator={(progress) => (
        <View style={styles.loading}>
          <ActivityIndicator color="#0F766E" size="large" />
          <Text style={styles.label}>Loading document… {Math.round(progress * 100)}%</Text>
        </View>
      )}
    />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#edf1f0' },
  toolbar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', padding: 6, gap: 6, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#d8e2dd' },
  button: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, backgroundColor: '#e9f4ef' },
  action: { color: '#073f3a', fontSize: 13, fontWeight: '600' }, page: { color: '#073f3a', fontSize: 12 },
  pdf: { flex: 1, width: '100%', backgroundColor: '#FFFFFF' },
  loading: { alignItems: 'center', gap: 12 },
  label: { color: '#4B5563', fontSize: 13 },
});

import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, TurboModuleRegistry, UIManager, View } from 'react-native';
import type Pdf from 'react-native-pdf';

export interface PdfPreviewProps {
  url: string;
  onLoad: () => void;
  onError: () => void;
}

/** Android WebView cannot display PDFs. Download to disk, not a base64 JS string,
 * then let the native PDF view render visible pages with scrolling and zoom. */
export function PdfPreview({ url, onLoad, onError }: PdfPreviewProps) {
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

  return (
    <Renderer
      source={source}
      style={styles.pdf}
      trustAllCerts={false}
      onLoadComplete={onLoad}
      onError={onError}
      renderActivityIndicator={(progress) => (
        <View style={styles.loading}>
          <ActivityIndicator color="#0F766E" size="large" />
          <Text style={styles.label}>Loading document… {Math.round(progress * 100)}%</Text>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  pdf: { flex: 1, width: '100%', backgroundColor: '#FFFFFF' },
  loading: { alignItems: 'center', gap: 12 },
  label: { color: '#4B5563', fontSize: 13 },
});

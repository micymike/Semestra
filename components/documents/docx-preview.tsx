import { StyleSheet, Text, View } from 'react-native';
import type { PdfPreviewProps } from './pdf-preview';

export function DocxPreview(_props: PdfPreviewProps) {
  return <View style={styles.container}><Text style={styles.text}>This Word document has a full preview on Semestra web. Open the original here, or export it as PDF for native reading.</Text></View>;
}
const styles = StyleSheet.create({ container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }, text: { color: '#4B5563', textAlign: 'center', lineHeight: 22 } });

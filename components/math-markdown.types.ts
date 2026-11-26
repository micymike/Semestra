export interface CitePreviewEntry {
  title?: string;
  excerpt?: string;
}

export interface MathMarkdownTextProps {
  text: string;
  fontSize?: number;
  color?: string;
  lineHeight?: number;
  fontWeight?: 'normal' | 'bold' | '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900';
  style?: any;
  /** Custom families (e.g. Roboto). Native: exact family names.
      Web: presence switches the div to the Roboto web stack. */
  fontFamily?: string;
  boldFontFamily?: string;
  /** NotebookLM-style citation tap: fired with the 1-based source number
      when the student taps a [N] marker. Absent = markers render plain. */
  onCitePress?: (n: number) => void;
  /** Indexed by citation number - 1. Web only: hovering a [N] chip shows a
      floating card with the source title + verified excerpt. Absent = no
      hover card (tap still works via onCitePress). */
  citePreview?: CitePreviewEntry[];
  /** Native only (web ignores): while true, display math renders as cheap
      Unicode text instead of mounting a WebView per block. The tutor sets
      this on the actively-streaming bubble so WebViews mount once with the
      final text instead of reloading on every chunk. */
  deferMath?: boolean;
}

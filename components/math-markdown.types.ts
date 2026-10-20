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
}

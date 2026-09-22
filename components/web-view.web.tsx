import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

/**
 * Web implementation of the app's WebView.
 *
 * `react-native-webview` has no web build, so this renders an `<iframe>` behind
 * the same prop surface the app uses. Note two honest limitations of the
 * browser sandbox:
 *  - Cross-origin frames are opaque, so `onNavigationStateChange` / `onHttpError`
 *    can never fire for third-party URLs. Callers keep their "External ↗"
 *    escape hatch for providers that refuse to be framed.
 *  - `stopLoading` is a no-op (an iframe exposes no stop primitive).
 */
export interface WebViewNavigation {
  url: string;
  title?: string;
  loading?: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
}

export interface WebViewHandle {
  stopLoading: () => void;
  goBack: () => void;
  goForward: () => void;
  reload: () => void;
}

interface WebViewProps {
  source?: { uri?: string; html?: string } | number;
  style?: StyleProp<ViewStyle>;
  originWhitelist?: string[];
  javaScriptEnabled?: boolean;
  domStorageEnabled?: boolean;
  sharedCookiesEnabled?: boolean;
  startInLoadingState?: boolean;
  renderLoading?: () => ReactNode;
  onLoadStart?: () => void;
  onLoadEnd?: () => void;
  onError?: (syntheticEvent?: unknown) => void;
  onHttpError?: (syntheticEvent: unknown) => void;
  onNavigationStateChange?: (navigationState: WebViewNavigation) => void;
}

// A raw DOM element needs real CSS here — React DOM renders the iframe, so RN
// style keys such as `borderWidth` would be dropped.
const FRAME_STYLE: CSSProperties = {
  width: '100%',
  height: '100%',
  border: 'none',
  backgroundColor: '#ffffff',
};

export const WebView = forwardRef<WebViewHandle, WebViewProps>(function WebView(
  { source, style, startInLoadingState, renderLoading, onLoadStart, onLoadEnd, onError },
  ref,
) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [loading, setLoading] = useState(Boolean(startInLoadingState));

  const uri = source && typeof source === 'object' ? source.uri : undefined;
  const html = source && typeof source === 'object' ? source.html : undefined;

  useEffect(() => {
    if (!startInLoadingState) return;
    setLoading(true);
    onLoadStart?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, html]);

  const stopLoading = useCallback(() => setLoading(false), []);

  useImperativeHandle(
    ref,
    () => ({
      stopLoading,
      goBack: () => iframeRef.current?.contentWindow?.history.back(),
      goForward: () => iframeRef.current?.contentWindow?.history.forward(),
      reload: () => iframeRef.current?.contentWindow?.location.reload(),
    }),
    [stopLoading],
  );

  return (
    <View style={style}>
      {uri || html ? (
        <iframe
          ref={iframeRef}
          src={html ? undefined : uri}
          srcDoc={html}
          title="Semestra content viewer"
          style={FRAME_STYLE}
          allowFullScreen
          referrerPolicy="no-referrer-when-downgrade"
          onLoad={() => {
            setLoading(false);
            onLoadEnd?.();
          }}
          onError={() => {
            setLoading(false);
            onError?.();
          }}
        />
      ) : null}

      {loading && renderLoading ? <View style={styles.overlay}>{renderLoading()}</View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
});

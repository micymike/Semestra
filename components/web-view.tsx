/**
 * Cross-platform WebView.
 *
 * Native: re-exports `react-native-webview` untouched, so refs and the full
 * prop surface behave exactly as before.
 * Web: an `<iframe>` equivalent (see `web-view.web.tsx`) — `react-native-webview`
 * has no web implementation.
 */
export { WebView, WebViewNavigation } from 'react-native-webview';

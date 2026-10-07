import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { WebView, WebViewNavigation } from '@/components/web-view';

export default function CourseViewerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ url?: string; title?: string }>();
  const url = params.url ?? '';
  const title = params.title ?? 'Open course';
  const webview = useRef<WebView>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const openExternally = () => {
    Linking.openURL(url).catch(() => {});
  };

  const handleNavigationStateChange = (nav: WebViewNavigation) => {
    // Keep the session inside the course domain(s); pop external logins/signups
    // out to the system browser rather than trapping the user.
    if (!nav.url) return;
    const host = nav.url.split('/')[2] ?? '';
    const courseHost = url.split('/')[2] ?? '';
    const allowed =
      host === courseHost || host.endsWith(`.${courseHost}`) || host === courseHost.replace(/^www\./, '');
    if (!allowed && nav.url !== url) {
      webview.current?.stopLoading();
      Linking.openURL(nav.url).catch(() => {});
      webview.current?.goBack();
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)'); }} hitSlop={10}>
            <Text style={styles.backBtnText}>← BACK</Text>
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>OPEN COURSE</Text>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
          </View>
          <TouchableOpacity style={styles.externalBtn} onPress={openExternally} hitSlop={10}>
            <Text style={styles.externalBtnText}>External ↗</Text>
          </TouchableOpacity>
        </View>

        {failed ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Could not open this course in-app</Text>
            <Text style={styles.errorText}>
              Some providers restrict in-app viewing or need a login. You can still open it in your browser.
            </Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => { setFailed(false); setLoading(true); }}>
              <Text style={styles.retryBtnText}>Try again</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.externalBtn} onPress={openExternally}>
              <Text style={styles.externalBtnText}>Open in browser</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <WebView
            ref={webview}
            source={{ uri: url }}
            style={styles.webview}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            sharedCookiesEnabled
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => setLoading(false)}
            onError={() => { setLoading(false); setFailed(true); }}
            onHttpError={(syntheticEvent) => {
              const { nativeEvent } = syntheticEvent;
              if (nativeEvent.statusCode >= 400) {
                setLoading(false);
                setFailed(true);
              }
            }}
            onNavigationStateChange={handleNavigationStateChange}
            startInLoadingState
            renderLoading={() => (
              <View style={styles.loading}>
                <ActivityIndicator size="large" color="#10b981" />
                <Text style={styles.loadingText}>Loading course…</Text>
              </View>
            )}
          />
        )}
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  gradient: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#111111',
  },
  backBtn: { paddingVertical: 4, paddingRight: 4 },
  backBtnText: { color: '#10b981', fontSize: 13, fontWeight: '800' },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 8, color: '#10b981', letterSpacing: 1.6, fontWeight: '700' },
  title: { color: '#fff', fontSize: 14, fontWeight: '800', marginTop: 1 },
  externalBtn: {
    borderWidth: 1,
    borderColor: '#222222',
    backgroundColor: '#0d0d0d',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  externalBtnText: { color: '#9ca3af', fontSize: 11, fontWeight: '700' },
  webview: { flex: 1, backgroundColor: '#ffffff' },
  loading: { ...StyleSheet.absoluteFillObject, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#888', fontSize: 12, marginTop: 10 },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  errorTitle: { color: '#fff', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  errorText: { color: '#6b7280', fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 8 },
  retryBtn: {
    backgroundColor: 'rgba(16,185,129,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.4)',
    borderRadius: 10,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  retryBtnText: { color: '#10b981', fontSize: 13, fontWeight: '800' },
});

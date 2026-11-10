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
      <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={styles.gradient}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); }} hitSlop={10}>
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
                <ActivityIndicator size="large" color="#0F766E" />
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
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  gradient: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: { paddingVertical: 4, paddingRight: 4 },
  backBtnText: { color: '#0F766E', fontSize: 13, fontWeight: '800' },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 8, color: '#0F766E', letterSpacing: 1.6, fontWeight: '700' },
  title: { color: '#11181C', fontSize: 14, fontWeight: '800', marginTop: 1 },
  externalBtn: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  externalBtnText: { color: '#4B5563', fontSize: 11, fontWeight: '700' },
  webview: { flex: 1, backgroundColor: '#ffffff' },
  loading: { ...StyleSheet.absoluteFillObject, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#4B5563', fontSize: 12, marginTop: 10 },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  errorTitle: { color: '#11181C', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  errorText: { color: '#4B5563', fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 8 },
  retryBtn: {
    backgroundColor: 'rgba(20,184,166,0.14)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 10,
    paddingHorizontal: 24,
    paddingVertical: 12,
  },
  retryBtnText: { color: '#0F766E', fontSize: 13, fontWeight: '800' },
});

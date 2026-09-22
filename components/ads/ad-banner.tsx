import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { isAdSuppressed, useAds } from '@/hooks/useAds';

const EM = '#10b981';

// A single slim, dismissible banner. Rendered in normal layout flow so it never
// covers content, and hidden entirely on focused flows (AI tutor, study, etc.).
export function AdBanner() {
  const pathname = usePathname();
  const router = useRouter();
  const { campaign, target, dismiss, registerClick } = useAds('global_banner', isAdSuppressed(pathname));

  if (!campaign) return null;

  const handlePress = () => {
    registerClick();
    if (target.kind === 'internal') {
      router.push(target.path as never);
    } else if (target.kind === 'external') {
      Linking.openURL(target.url).catch(() => {});
    }
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        style={styles.card}
        onPress={handlePress}
        android_ripple={{ color: 'rgba(16,185,129,0.08)' }}
      >
        <View style={[styles.accent, { backgroundColor: campaign.accent_color || EM }]} />
        <View style={styles.content}>
          <Text style={styles.sponsored}>SPONSORED</Text>
          <Text style={styles.title} numberOfLines={1}>
            {campaign.title}
          </Text>
          {!!campaign.body && (
            <Text style={styles.body} numberOfLines={1}>
              {campaign.body}
            </Text>
          )}
        </View>
        {!!campaign.cta_label && (
          <View style={styles.cta}>
            <Text style={styles.ctaText} numberOfLines={1}>
              {campaign.cta_label}
            </Text>
          </View>
        )}
        <Pressable style={styles.close} onPress={dismiss} hitSlop={10}>
          <Ionicons name="close" size={14} color="#6b7280" />
        </Pressable>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0b0b0b',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.14)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingLeft: 0,
    paddingRight: 12,
    overflow: 'hidden',
  },
  accent: {
    width: 3,
    alignSelf: 'stretch',
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
  },
  content: {
    flex: 1,
    gap: 2,
  },
  sponsored: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: '#4b5563',
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  body: {
    fontSize: 11,
    color: '#9ca3af',
  },
  cta: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(16,185,129,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.28)',
  },
  ctaText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: EM,
  },
  close: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

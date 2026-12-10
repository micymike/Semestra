import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/contexts/auth-context';
import { deliverWrapFile, downloadWrapFile } from '@/lib/wrap-file-delivery';
import { useIsFocused } from '@react-navigation/native';
import { useWrapPlayer } from '@/lib/use-wrap-player';
import { useWrapAnthem } from '@/lib/use-wrap-anthem';
import { LinearGradient } from 'expo-linear-gradient';
import { WrapStoryCard, WRAP_COLORS } from '@/components/wrap/wrap-story-card';
import { fetchWrapImage, forgetWrap, loadWrap, pngDataUri, WRAP_2026_ENABLED, WrapSnapshot } from '@/lib/wrap-service';

function Button({ label, onPress, disabled = false, light = false }: { label: string; onPress: () => void; disabled?: boolean; light?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} onPress={onPress} disabled={disabled} style={[styles.button, light && styles.lightButton, disabled && { opacity: 0.4 }]}><Text style={[styles.buttonText, light && { color: '#073F3A' }]}>{label}</Text></Pressable>;
}

export default function Wrap2026Screen() {
  const { user } = useAuth();
  const owner = user?.id;
  const ownerRef = useRef(owner);
  ownerRef.current = owner;
  const insets = useSafeAreaInsets();
  const [result, setResult] = useState<{ owner: string; snapshot: WrapSnapshot; offline: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const focused = useIsFocused();
  const [userPaused, setUserPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const [foreground, setForeground] = useState(!['inactive', 'background'].includes(AppState.currentState ?? ''));
  const [reducedMotion, setReducedMotion] = useState(false);
  const [about, setAbout] = useState(false);
  const [preview, setPreview] = useState(false);
  const [format, setFormat] = useState<'portrait' | 'square'>('portrait');
  const [image, setImage] = useState<{ bytes: Uint8Array; uri: string; owner: string; format: 'portrait' | 'square' } | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareError, setShareError] = useState('');
  const [exportNotice, setExportNotice] = useState('');
  const [forgetBusy, setForgetBusy] = useState(false);
  const [forgotten, setForgotten] = useState(false);
  const attempt = useRef(0);
  const shareAttempt = useRef(0);
  const snapshot = result && result.owner === owner ? result.snapshot : null;
  const paused = userPaused || held || about || preview || !foreground || !focused || loading;
  const player = useWrapPlayer(snapshot?.cards.length ?? 0, (owner ?? '') + ':' + (snapshot?.id ?? ''), paused);
  const anthem = useWrapAnthem(!!snapshot && !paused);
  const { index } = player;
  const nextPage = player.next;
  const previousPage = player.previous;
  const card = snapshot?.cards[Math.min(index, snapshot.cards.length - 1)];
  const palette = WRAP_COLORS[card?.accent ?? 'teal'];

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (active) { setReducedMotion(value); if (value) setUserPaused(true); } });
    void AccessibilityInfo.isScreenReaderEnabled().then((value) => { if (active && value) setUserPaused(true); });
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => { setReducedMotion(value); if (value) setUserPaused(true); });
    const reader = AccessibilityInfo.addEventListener('screenReaderChanged', (value) => { if (value) setUserPaused(true); });
    const state = AppState.addEventListener('change', (next) => setForeground(next === 'active'));
    const visibility = () => setForeground(!document.hidden);
    if (Platform.OS === 'web') { visibility(); document.addEventListener('visibilitychange', visibility); }
    return () => { active = false; motion.remove(); reader.remove(); state.remove(); if (Platform.OS === 'web') document.removeEventListener('visibilitychange', visibility); };
  }, []);

  const refresh = useCallback(async () => {
    const run = ++attempt.current;
    if (!owner || !WRAP_2026_ENABLED) return;
    setLoading(true); setError(''); setForgotten(false);
    try {
      const data = await loadWrap(owner);
      if (attempt.current === run && ownerRef.current === owner) setResult({ ...data, owner });
    } catch (err) {
      if (attempt.current === run && ownerRef.current === owner) setError(err instanceof Error ? err.message : 'Please try again shortly.');
    } finally { if (attempt.current === run) setLoading(false); }
  }, [owner]);

  useEffect(() => {
    const loadCounter = attempt;
    const shareCounter = shareAttempt;
    setResult(null); setHeld(false); setPreview(false); setAbout(false); setImage(null); setShareError(''); setExportNotice(''); setForgotten(false); setShareBusy(false); setForgetBusy(false);
    void refresh();
    return () => { loadCounter.current++; shareCounter.current++; };
  }, [refresh]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !snapshot || about || preview) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') { event.preventDefault(); nextPage(); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); previousPage(); }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [snapshot, about, preview, nextPage, previousPage]);

  const prepareShare = async (selected: 'portrait' | 'square') => {
    if (!owner) return;
    const run = ++shareAttempt.current;
    setFormat(selected); setImage(null); setShareBusy(true); setShareError(''); setExportNotice(''); setPreview(true);
    try {
      const bytes = await fetchWrapImage(owner, selected);
      if (run === shareAttempt.current && ownerRef.current === owner) setImage({ bytes, uri: pngDataUri(bytes), owner, format: selected });
    } catch {
      if (run === shareAttempt.current && ownerRef.current === owner) setShareError('We couldn’t prepare the image. Your Wrap is still here—try again shortly.');
    } finally { if (run === shareAttempt.current) setShareBusy(false); }
  };
  const exportImage = async (download = false) => {
    if (!image || image.owner !== owner || image.format !== format) return;
    setShareBusy(true); setShareError(''); setExportNotice('');
    try {
      const file = { kind: 'bytes' as const, bytes: image.bytes, fileName: 'semestra-wrap-2026-' + format + '.png', mimeType: 'image/png', dialogTitle: 'Share your Semestra Wrap', uti: 'public.png' };
      const saved = await (download ? downloadWrapFile(file) : deliverWrapFile(file));
      if (download && saved && ownerRef.current === owner) setExportNotice(Platform.OS === 'ios' ? 'Use Save Image or Save to Files in the system sheet.' : 'Your Wrap image is ready in your downloads or chosen folder.');
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError' && ownerRef.current === owner) setShareError('This device couldn’t share the image. Try again, or download it from Semestra on the web.');
    } finally { if (ownerRef.current === owner) setShareBusy(false); }
  };
  const remove = async () => {
    if (!owner) return;
    setForgetBusy(true);
    try {
      await forgetWrap(owner);
      if (ownerRef.current === owner) { setResult(null); setAbout(false); setPreview(false); setImage(null); setForgotten(true); }
    } catch { if (ownerRef.current === owner) setError('We couldn’t clear your Wrap. Please try again.'); }
    finally { if (ownerRef.current === owner) setForgetBusy(false); }
  };
  const close = () => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); };
  const closePreview = () => { shareAttempt.current++; setPreview(false); setShareBusy(false); };
  const dateLabel = snapshot ? new Date(snapshot.period.end).toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric' }) : '';

  return <View style={[styles.page, { backgroundColor: palette.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    <Stack.Screen options={{ headerShown: false, title: 'Semestra Wrap 2026' }} />
    <LinearGradient colors={palette.gradient} style={StyleSheet.absoluteFill} />
    <View style={styles.frame}>
      <View style={styles.topbar}><Text style={[styles.brand, { color: palette.ink }]}>SEMESTRA / WRAP 2026</Text><View style={styles.topbarButtons}>{snapshot && <Pressable accessibilityRole="button" accessibilityLabel={anthem.muted ? "Play music" : "Mute music"} style={styles.close} onPress={anthem.toggle}><Text style={[styles.closeText, styles.musicText, { color: palette.ink, opacity: anthem.muted ? 0.45 : 1, textDecorationLine: anthem.muted ? 'line-through' : 'none' }]}>♪</Text></Pressable>}{snapshot && <Pressable accessibilityRole="button" accessibilityLabel={userPaused ? "Play story" : "Pause story"} style={styles.close} onPress={() => setUserPaused((value) => !value)}><Text style={[styles.closeText, { color: palette.ink }]}>{userPaused ? "▶" : "Ⅱ"}</Text></Pressable>}<Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close Wrap" style={styles.close}><Text style={[styles.closeText, { color: palette.ink }]}>×</Text></Pressable></View></View>
      {!WRAP_2026_ENABLED || !owner ? <View style={styles.empty}>
        <Text style={styles.emptyTitle}>{!WRAP_2026_ENABLED ? 'Your Wrap is coming soon.' : 'Your story is personal.'}</Text><Text style={styles.emptyBody}>{!WRAP_2026_ENABLED ? 'Keep building your next chapter.' : 'Sign in to explore your own Semestra Wrap.'}</Text>
        <Button label={!WRAP_2026_ENABLED ? 'Back to studying' : 'Sign in'} onPress={() => !WRAP_2026_ENABLED ? close() : router.push('/auth')} light />
      </View> : !snapshot ? <View style={styles.empty}>
        {loading ? <><ActivityIndicator color="#F4C76A" size="large" /><Text style={styles.emptyTitle}>Turning your pages…</Text><Text style={styles.emptyBody}>Your story will be ready in a moment.</Text></> : <>
          <Text style={styles.emptyTitle}>{forgotten ? 'Your Wrap has been cleared.' : 'A little more time.'}</Text><Text accessibilityLiveRegion="polite" style={styles.emptyBody}>{forgotten ? 'Your original study records are unchanged. You can rebuild your Wrap whenever you choose.' : error || 'Please try again shortly.'}</Text><Button label={forgotten ? 'Rebuild my Wrap' : 'Try again'} onPress={() => void refresh()} light />
        </>}
      </View> : <>
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: snapshot.cards.length, now: index + 1 }} style={styles.progress}>{snapshot.cards.map((item, i) => <View key={item.id} style={[styles.progressSegment, { backgroundColor: palette.secondary + "44", overflow: "hidden" }]}><View style={{ height: "100%", backgroundColor: palette.ink, width: ((i < index ? 100 : i === index ? player.progress * 100 : 0) + "%") as any }} /></View>)}</View>
        <View style={styles.meta}><Text style={[styles.metaText, { color: palette.secondary }]}>{snapshot.period.preview ? '2026 SO FAR' : 'YOUR RECORDED 2026'}{result?.offline ? ' · SAVED COPY' : ''}</Text><Text style={[styles.metaText, { color: palette.secondary }]}>{index + 1} / {snapshot.cards.length}</Text></View>
        <Text style={[styles.metaText, { color: palette.secondary, textAlign: 'center', marginBottom: 8 }]}>{paused ? 'PAUSED · YOUR PACE, YOUR STORY' : 'TAP TO SKIP · HOLD TO PAUSE'}</Text>
        <ScrollView key={card.id} style={styles.storyScroll} contentContainerStyle={styles.story} onScrollBeginDrag={() => setUserPaused(true)}>
          <WrapStoryCard card={card} paused={paused} reducedMotion={reducedMotion} onNext={player.next} onPrevious={player.previous} onHold={setHeld} />
          {card.id === 'next' && <View style={styles.nextActions}><Button label="Ask a question" onPress={() => router.push('/ai-tutor')} light /><Button label="Create flashcards" onPress={() => router.push('/flashcards')} light /><Button label="Replay my Wrap" onPress={() => { player.replay(); setUserPaused(false); }} light /></View>}
        </ScrollView>
        <View style={styles.navigation}><Pressable accessibilityRole="button" accessibilityLabel="Previous card" accessibilityState={{ disabled: index === 0 }} disabled={index === 0} style={[styles.navButton, { borderColor: palette.secondary, opacity: index === 0 ? 0.3 : 1 }]} onPress={player.previous}><Text style={[styles.navText, { color: palette.ink }]}>←</Text></Pressable><View style={styles.nextButton}><Button label={index === snapshot.cards.length - 1 ? 'Save this energy ↓' : 'Next page →'} onPress={() => index === snapshot.cards.length - 1 ? void prepareShare(format) : player.next()} light /></View></View>
        <Button label="Download image ↓" onPress={() => void prepareShare(format)} light />
        <View style={styles.footer}><Pressable accessibilityRole="button" style={styles.footerButton} onPress={() => setAbout(true)}><Text style={[styles.footerText, { color: palette.secondary }]}>About your Wrap</Text></Pressable><Pressable accessibilityRole="button" style={styles.footerButton} onPress={() => void prepareShare(format)}><Text style={[styles.footerText, { color: palette.secondary }]}>Share preview ↗</Text></Pressable></View>
      </>}
    </View>
    <Modal visible={about && !!snapshot} transparent animationType="none" onRequestClose={() => setAbout(false)}>
      <View style={styles.scrim}><ScrollView contentContainerStyle={styles.modalScroll}><View style={styles.modal}>
        <Text accessibilityRole="header" style={styles.modalTitle}>Your story. Your privacy.</Text>
        <Text style={styles.modalBody}>This {snapshot?.variant === 'mini' ? 'short ' : ''}Wrap uses your retained, owner-attributed records from 1 January 2026 {snapshot?.period.preview ? 'up to ' + dateLabel : 'through 31 December 2026'}, in Nairobi time. It may not cover your entire year.</Text>
        <Text style={styles.modalBody}>App time uses recorded durations and last heartbeats, clipped to the year. Overlapping tabs/devices count once and stale single sessions are capped at 12 hours. It is not verified studying; older background tracking can be imperfect. Visit days count dates when an app session started. Tutor totals count saved user messages, not questions answered. Notes count saves in your current collection; imports can be included. Episodes count ready podcasts in your library—not listening. Deleted records and device-only practice histories are not included.</Text>
        {!!snapshot?.unavailableSources.length && <Text style={styles.modalBody}>Some activity wasn’t available, so we left those stories out rather than guessing. You can try again later.</Text>}
        <Text style={styles.modalBody}>Study signatures are playful descriptions of repeated activity, not learning-style assessments. Your Wrap is private. The share preview shows exactly what leaves the app: neutral totals and an optional signature, with no name, campus, grades, note titles, or chats.</Text>
        <Text style={styles.modalBody}>Prepared {snapshot ? new Date(snapshot.generatedAt).toLocaleDateString('en-GB') : ''}. Totals refresh about hourly and can change when records are deleted or synced. A saved offline copy lasts up to seven days. Clear Wrap removes the server summary and this device’s copy—not original records, copies on other devices, or images you already shared.</Text>
        {!!error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
        <Button label="Done" onPress={() => setAbout(false)} /><Button label={forgetBusy ? 'Clearing…' : 'Clear my Wrap summary'} disabled={forgetBusy} onPress={() => void remove()} light />
      </View></ScrollView></View>
    </Modal>
    <Modal visible={preview && !!snapshot} transparent animationType="none" onRequestClose={closePreview}>
      <View style={styles.scrim}><ScrollView contentContainerStyle={styles.modalScroll}><View style={styles.modal}>
        <Text accessibilityRole="header" style={styles.modalTitle}>Only share what you see.</Text><Text style={styles.modalBody}>This is the exact image you’ll share or download. No name, private titles, grades, or chats are included.</Text>
        <View style={styles.formats}><Button label="Portrait" disabled={shareBusy} light={format !== 'portrait'} onPress={() => void prepareShare('portrait')} /><Button label="Square" disabled={shareBusy} light={format !== 'square'} onPress={() => void prepareShare('square')} /></View>
        {shareBusy && !image && <ActivityIndicator color="#073F3A" style={{ margin: 30 }} />}
        {image && image.owner === owner && image.format === format && <Image source={{ uri: image.uri }} accessibilityLabel="Semestra Wrap share image, showing only your signature and recorded totals" style={{ width: '100%', aspectRatio: format === 'square' ? 1 : 1080 / 1920, borderRadius: 12 }} resizeMode="contain" />}
        {!!shareError && <Text accessibilityLiveRegion="polite" style={styles.error}>{shareError}</Text>}
        <Button label={shareBusy ? 'Preparing…' : 'Download PNG ↓'} disabled={shareBusy || !image || image.owner !== owner} onPress={() => void exportImage(true)} />
        <Button label="Share image ↗" disabled={shareBusy || !image || image.owner !== owner} onPress={() => void exportImage(false)} light />
        {Platform.OS === 'ios' && <Text style={styles.modalBody}>On iPhone, choose Save Image or Save to Files in the system sheet.</Text>}
        {!!exportNotice && <Text accessibilityLiveRegion="polite" style={styles.modalBody}>{exportNotice}</Text>}
        {shareError && !image && <Button label="Try again" onPress={() => void prepareShare(format)} light />}<Button label="Keep it private" onPress={closePreview} light />
      </View></ScrollView></View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  page: { flex: 1 }, frame: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 24 },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 68 }, topbarButtons: { flexDirection: 'row', alignItems: 'center' }, brand: { fontSize: 11, fontWeight: '800', letterSpacing: 1.7 }, close: { padding: 10, minWidth: 44, minHeight: 44, alignItems: 'center' }, closeText: { fontSize: 30 }, musicText: { fontSize: 24 },
  progress: { flexDirection: 'row', gap: 5 }, progressSegment: { flex: 1, height: 5, borderRadius: 3 }, meta: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 16 }, metaText: { fontSize: 10, fontWeight: '700', letterSpacing: 1.5 },
  storyScroll: { flex: 1 }, story: { paddingTop: 18, paddingBottom: 26 }, eyebrow: { fontSize: 12, fontWeight: '800', letterSpacing: 2 }, paperMark: { width: 78, height: 90, borderRadius: 9, justifyContent: 'center', alignItems: 'center', marginTop: 28, marginBottom: 30, transform: [{ rotate: '-9deg' }] }, paperText: { fontSize: 48, fontWeight: '900' },
  value: { fontSize: 88, fontWeight: '900', letterSpacing: -4, marginBottom: 12 }, headline: { fontSize: 42, fontWeight: '900', letterSpacing: -1.5, lineHeight: 48 }, body: { fontSize: 18, lineHeight: 28, marginTop: 24, maxWidth: 480 }, nextActions: { gap: 4, marginTop: 20 },
  navigation: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 8 }, navButton: { borderWidth: 1, minHeight: 52, width: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }, navText: { fontSize: 24 }, nextButton: { flex: 1 },
  button: { backgroundColor: '#073F3A', paddingVertical: 16, paddingHorizontal: 18, borderRadius: 16, alignItems: 'center', justifyContent: 'center', minHeight: 52, marginVertical: 5 }, lightButton: { backgroundColor: '#F9F5E9' }, buttonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14, textAlign: 'center' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }, footerButton: { minHeight: 48, justifyContent: 'center' }, footerText: { fontSize: 12, textDecorationLine: 'underline' }, empty: { flex: 1, justifyContent: 'center', gap: 20, paddingBottom: 80 }, emptyTitle: { color: '#FFFFFF', fontSize: 38, fontWeight: '900' }, emptyBody: { color: '#D1E9DF', fontSize: 18, lineHeight: 28 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)' }, modalScroll: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingVertical: 60 }, modal: { width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: '#F9F5E9', borderRadius: 24, padding: 24, gap: 12 }, modalTitle: { fontSize: 27, fontWeight: '900', color: '#073F3A' }, modalBody: { fontSize: 15, lineHeight: 23, color: '#28493E' }, formats: { flexDirection: 'row', gap: 12 }, error: { color: '#8B2424', fontSize: 14, lineHeight: 22 },
});

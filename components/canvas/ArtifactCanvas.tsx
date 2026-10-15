/**
 * ArtifactCanvas — the unified workspace for everything the tutor makes.
 *
 * One shell, per-kind bodies:
 *   slides   → SlideDeckView (+ fullscreen SlidePresenter) + .pptx export
 *   document → essay editor (bare mode) or report reader + .pdf / .docx export
 *
 * Essay editing reuses the proven EssayCollaboration engine with its own
 * chrome hidden; the live draft flows back through a ref for exports.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  Roboto_400Regular,
  Roboto_500Medium,
  Roboto_700Bold,
  useFonts,
} from '@expo-google-fonts/roboto';
import { Alert } from '@/lib/alert';
import type { Artifact, DocumentPayload } from '@/lib/artifacts';
import { countWords, isDocumentPayload, isSlidesPayload, withoutLeadingH1 } from '@/lib/artifacts';
import { DEFAULT_THEME, type DeckTheme } from '@/lib/slide-theme';
import { exportDeckPptx, exportDocx } from '@/lib/artifact-delivery';
import { exportEssayPdf } from '@/lib/essay-export';
import { EssayCollaboration } from '@/components/essay-collaboration';
import { ArtifactCard } from './ArtifactCard';
import { SlideDeckView, type SlideFonts } from './SlideDeckView';
import { SlidePresenter } from './SlidePresenter';
import { DocView } from './DocView';

interface ArtifactCanvasProps {
  artifact: Artifact | null;
  onClose: () => void;
}

type BusyKind = 'pptx' | 'pdf' | 'docx' | null;

export function ArtifactCanvas({ artifact, onClose }: ArtifactCanvasProps) {
  const [robotoLoaded] = useFonts({ Roboto_400Regular, Roboto_500Medium, Roboto_700Bold });
  const [busy, setBusy] = useState<BusyKind>(null);
  const [presenting, setPresenting] = useState(false);
  const draftRef = useRef<{ title: string; body: string }>({ title: '', body: '' });
  // User-pickable deck theme (default white+blue). Resets per artifact;
  // export reads this same state, so PPTX matches Canvas.
  const [theme, setTheme] = useState<DeckTheme>(DEFAULT_THEME);

  useEffect(() => {
    const d =
      artifact?.kind === 'slides' && isSlidesPayload(artifact.payload) ? artifact.payload.deck : null;
    setTheme(d?.theme ?? DEFAULT_THEME);
    setPresenting(false);
  }, [artifact?.id]);

  const fonts: SlideFonts = {
    body: robotoLoaded ? 'Roboto_400Regular' : undefined,
    bold: robotoLoaded ? 'Roboto_700Bold' : undefined,
  };

  if (!artifact) return null;

  const isSlides = artifact.kind === 'slides' && isSlidesPayload(artifact.payload);
  const doc: DocumentPayload | null =
    artifact.kind === 'document' && isDocumentPayload(artifact.payload) ? artifact.payload : null;
  const isEssay = !!doc && doc.flavor === 'essay';

  const deck = isSlides && isSlidesPayload(artifact.payload) ? artifact.payload.deck : null;

  const kindLabel = isSlides ? 'SLIDES' : doc?.flavor === 'report' ? 'REPORT' : 'ESSAY';
  const meta = deck
    ? `${deck.slides.length} slides · speaker notes included`
    : doc
      ? `${countWords(`${doc.title} ${doc.body}`).toLocaleString()} words`
      : '';

  const runExport = async (kind: BusyKind, fn: () => Promise<string>, okMsg: string) => {
    if (busy) return;
    setBusy(kind);
    try {
      await fn();
    } catch (e: any) {
      Alert.alert('Export failed', e?.message || `Could not create the ${okMsg} file. Please try again.`);
    } finally {
      setBusy(null);
    }
  };

  const exportPptx = () => {
    if (!deck) return;
    void runExport('pptx', () => exportDeckPptx(deck, theme), 'PowerPoint');
  };

  const docTitle = (draftRef.current.title || doc?.title || artifact.title).trim() || artifact.title;
  const docBody = withoutLeadingH1(draftRef.current.body || doc?.body || '');

  const exportPdf = () => {
    if (!doc) return;
    const pages = doc.pages ?? 0;
    void runExport('pdf', () => exportEssayPdf(docTitle, docBody, pages).then((r) => r ?? ''), 'PDF');
  };

  const exportDocxFile = () => {
    if (!doc) return;
    void runExport('docx', () => exportDocx(docTitle, docBody), 'Word');
  };

  const actionBtn = (
    key: string,
    icon: string,
    label: string,
    onPress: () => void,
    kind: BusyKind,
    primary = false,
  ) => (
    <TouchableOpacity
      key={key}
      style={[c.actionBtn, primary && c.actionPrimary, busy !== null && busy !== kind && c.actionDim]}
      onPress={onPress}
      disabled={busy !== null}
      activeOpacity={0.8}
    >
      {busy === kind ? (
        <ActivityIndicator size="small" color={primary ? '#000' : '#10b981'} />
      ) : (
        <Ionicons name={icon as any} size={14} color={primary ? '#000' : '#10b981'} />
      )}
      <Text style={[c.actionText, primary && c.actionTextPrimary]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={c.root}>
        <View style={c.header}>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="chevron-down" size={24} color="#e5e7eb" />
          </TouchableOpacity>
          <View style={c.titleWrap}>
            <Text style={c.badge}>{kindLabel}</Text>
            <Text style={c.title} numberOfLines={1}>
              {artifact.title}
            </Text>
            {!!meta && <Text style={c.meta}>{meta}</Text>}
          </View>
        </View>

        <ScrollView style={c.body} contentContainerStyle={c.bodyContent} showsVerticalScrollIndicator={false}>
          {deck && (
            <SlideDeckView
              key={artifact.id}
              deck={deck}
              fonts={fonts}
              theme={theme}
              onThemeChange={setTheme}
              onPresent={() => setPresenting(true)}
            />
          )}
          {doc && isEssay && (
            <EssayCollaboration
              key={artifact.id}
              visible
              essayText={`${doc.title}\n\n${doc.body}`}
              essayTopic={doc.topic ?? doc.title}
              essayPages={doc.pages ?? 3}
              onClose={onClose}
              bare
              onDraftChange={(title, body) => {
                draftRef.current = { title, body };
              }}
            />
          )}
          {doc && !isEssay && (
            <DocView title={doc.title} body={doc.body} meta={meta} fonts={fonts} />
          )}
        </ScrollView>

        <View style={c.footer}>
          {deck && actionBtn('present', 'play', 'Present', () => setPresenting(true), null, true)}
          {deck && actionBtn('pptx', 'download-outline', 'PPTX', exportPptx, 'pptx')}
          {doc && actionBtn('pdf', 'download-outline', 'PDF', exportPdf, 'pdf')}
          {doc && actionBtn('docx', 'document-text-outline', 'DOCX', exportDocxFile, 'docx')}
        </View>

        {deck && presenting && (
          <SlidePresenter deck={deck} fonts={fonts} theme={theme} onClose={() => setPresenting(false)} />
        )}
      </SafeAreaView>
    </Modal>
  );
}

export { ArtifactCard };

const c = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#101010',
  },
  titleWrap: { flex: 1, minWidth: 0 },
  badge: { fontSize: 9, fontWeight: '700', color: '#10b981', letterSpacing: 1.4 },
  title: { fontSize: 16, fontWeight: '700', color: '#ffffff', marginTop: 2 },
  meta: { fontSize: 11, color: '#6b7280', marginTop: 2 },
  body: { flex: 1 },
  bodyContent: { padding: 14, paddingBottom: 24 },
  footer: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#101010',
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0d0d0d',
    borderWidth: 1,
    borderColor: '#222',
    borderRadius: 10,
    paddingVertical: 11,
  },
  actionPrimary: { backgroundColor: '#10b981', borderColor: '#10b981' },
  actionDim: { opacity: 0.5 },
  actionText: { fontSize: 12, fontWeight: '600', color: '#e5e7eb' },
  actionTextPrimary: { color: '#000', fontWeight: '700' },
});

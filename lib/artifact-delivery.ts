/**
 * artifact-delivery.ts — one-tap exports for Canvas artifacts.
 *
 * Thin composition over the byte builders (slide-pptx / docx-export) and
 * the platform delivery pipeline (share sheet on native, download on web).
 * Kept separate from the builders so the builders stay importable in plain
 * node/jest (expo-file-system can't load there).
 */

import { deliverFile } from './file-delivery';
import { artifactFileBase } from './artifacts';
import { buildDeckPptxBytes } from './slide-pptx';
import { buildDocxBytes } from './docx-export';
import type { SlideDeck } from './slide-deck';
import type { DeckTheme } from './slide-theme';

export async function exportDeckPptx(deck: SlideDeck, theme?: DeckTheme): Promise<string> {
  const bytes = await buildDeckPptxBytes(deck, theme);
  return deliverFile({
    kind: 'bytes',
    bytes,
    fileName: `${artifactFileBase(deck.title)}.pptx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    dialogTitle: 'Save presentation',
    uti: 'org.openxmlformats.presentationml.presentation',
  });
}

export async function exportDocx(title: string, markdownBody: string): Promise<string> {
  const bytes = await buildDocxBytes(title, markdownBody);
  return deliverFile({
    kind: 'bytes',
    bytes,
    fileName: `${artifactFileBase(title)}.docx`,
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    dialogTitle: 'Save document',
    uti: 'org.openxmlformats.wordprocessingml.document',
  });
}

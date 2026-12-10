
import { BACKEND_URL } from "@/lib/api-config";
import * as Clipboard from "expo-clipboard";
import { MathMarkdownText } from "@/components/math-markdown";
import { AskSemestraPopup } from "@/components/ai/ask-semestra-popup";
import { buildQuoteFollowUp, truncateQuote, MIN_SELECTION_CHARS } from "@/lib/ask-quote";
import { VoiceInputButton } from "@/components/ai/voice-input-button";
import { VoiceService, playVoiceUri, stopVoicePlayback } from "@/lib/voice-service";
import type { ReactNode } from "react";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { FlashcardViewer } from "@/components/flashcard/FlashcardViewer";
import { Flashcard, FlashcardSession } from "@/types/flashcard.types";
import { FlashcardService } from "@/services/flashcard.service";
import { buildAITutorContext } from "@/lib/ai-tutor-context";
import { enhancedAIContext } from "@/lib/enhanced-ai-context.service";
import { supabase } from "@/lib/supabase-client";
import { ImageService } from '@/lib/image-service';
import { storage } from "@/lib/storage";
import { aiTutorTools, AITool, ToolExecution } from "@/lib/ai-tutor-tools";
import { useAuth } from "@/contexts/auth-context";
import { useTheme } from "@/contexts/theme-context";
import { useTabBarVisibility } from "@/contexts/tab-bar-visibility-context";
import { useEntitlements } from "@/hooks/use-entitlements";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LegendList, type LegendListRef } from "@legendapp/list";
import { ActivityIndicator, Animated, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, Pressable } from "react-native";
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { queryAI, queryEssayStream, queryAIStream, classifyIntentWithLLM, intentToAIMode, isImageGenerationRequest, QueryIntent, getCrisisInterventionMessage , generateConversationSummary } from "../../lib/services/ai-service";
import { vaultAIContext, VaultNote } from "../../lib/vault-ai-context.service";
import { exportEssayPdf } from "../../lib/essay-export";
import { suggestVideos, YouTubeVideo } from "@/lib/youtube-search";

import { isExplicitQuizRequest , extractRequestedCount } from "@/lib/tutor-context";
import { simpleFreeAI, createStreamControl, isImageUnresolvedError, type EssayResearchSource, type StreamControl } from "@/lib/simple-free-ai";
import { classifyAIError } from "@/lib/ai-errors";
import { checkAndIncrementUsage } from "@/lib/ai-usage-guard";
import { getConversationFeedback, setMessageFeedback, type AIFeedback } from "@/lib/ai-feedback";
import { MCQBlock, QuizAnswerInput, getMCQPreamble, maybeHasQuiz, parseMCQ, parseOpenQuizQuestion, sanitizeQuizResponse, sanitizeTutorFinalResponse, countQuestionHeaders } from "@/components/ai/mcq-block";
import { ChallengeBlock } from "@/components/ai/challenge-block";
import { MarkingResult } from "@/components/ai/marking-result";
import { TutorVisualCard } from "@/components/ai/tutor-visual";
import { parseTutorOutputSegments } from "@/lib/tutor-output";
import { ThinkingStatus } from "@/components/ai/thinking-status";
import { AITutorSidebar } from "@/components/ai/ai-tutor-sidebar";
import { getMemoryContext } from "@/lib/ai-memory-import";
import { TUTOR_AI_MODELS, IMAGE_CREATOR_ID, getTutorModelLabel, loadSelectedTutorModel, saveSelectedTutorModel } from "@/lib/ai-models";
import { AIConversationService, AIConversation } from "@/lib/ai-conversation-service";
import { uploadTutorImage } from "@/lib/tutor-image-upload";
import { markPickerLaunch } from "@/lib/boot-diagnostics";
import { extractTextFromFile } from "@/lib/extract-text";
import { pickVaultFile, VAULT_IMAGE_TYPES, VAULT_DOC_TYPES } from "@/lib/vault-file-picker";
import { compressImageToDataUrl, isUsableImageDataUrl, refFromPublicUrl, withStaleEdgeBypass } from "@/lib/tutor-image";
  import { citePreviewFromSources, collectNoteSources, extractCitedNumbers, parseNoteSources, stripDeadMarkers, toExcerpt, verifyNoteSources, TUTOR_NOTE_SOURCE_LIMIT, type SourceEvidence, type TutorNoteSource } from "@/lib/tutor-note-sources";
import { AIAttachmentService, type AIAttachment } from "@/lib/ai-attachment-service";
import { casGet, casPutFromDataUrl } from "@/lib/image-cas";
import { log, error as logError } from "@/lib/logger";
import { takePhotoWithCamera } from "@/lib/take-photo";
import { TutorCameraModal } from "@/components/ai/tutor-camera-modal";
import { DocumentPreview } from "@/components/documents/document-preview";
import { buildGuestTutorResponse } from "@/lib/guest-tutor";
import { fetchNoteSourcesForQuery } from "@/lib/note-sources";
import { StudySessionPill } from "@/components/study-session-pill";
import { StudySessionSheet } from "@/components/study-session-sheet";
import { CiteSheet } from "@/components/ai/cite-sheet";
import { NotificationBell } from "@/components/notification-bell";
import { onAnnouncementTap, showSystemAnnouncementAlert, useUnreadAnnouncements } from "@/lib/notifications";
import type { HallAnnouncement } from "@/lib/notifications";
import { useStudyHall } from "@/lib/study-hall";
import { replaceMessageAt, sliceBefore } from "@/lib/chat-branch";
import { ArtifactCanvas, ArtifactCard } from "@/components/canvas/ArtifactCanvas";
import {
  makeArtifact,
  encodeReportBlock,
  extractReportTopic,
  type Artifact,
} from "@/lib/artifacts";
import { buildReportPrompt } from "@/lib/report-prompt";
import {
  useFonts,
  Roboto_400Regular,
  Roboto_400Regular_Italic,
  Roboto_500Medium,
  Roboto_700Bold,
} from "@expo-google-fonts/roboto";


// ── Types ─────────────────────────────────────────────────────────────────────
interface AITutorScreenProps {
  unitName?: string;
  unitId?: string;
}

// Native long-press wrapper for highlight-to-ask. Web uses real text
// selection (document mouseup listener below), so this passes through
// there — an extra Pressable layer could disturb selection.
function AskableText({ quote, onAsk, children }: { quote: string; onAsk: (quote: string) => void; children: ReactNode }) {
  if (Platform.OS === 'web') return <>{children}</>;
  return (
    <Pressable delayLongPress={400} onLongPress={() => onAsk(quote)}>
      {children}
    </Pressable>
  );
}

type Message = {
  role: "user" | "ai";
  content: string;
  timestamp: Date;
  /** Supabase ai_messages id — attached after save; enables feedback + pruning. */
  id?: string;
  imageUri?: string;
  /** Compressed vision payload bytes for this message's image (data URL).
   *  Stored at send time so a retry reuses the exact bytes instead of
   *  re-fetching a URI that may be dead (swapped remote URL, evicted cache) —
   *  a failed reload previously failed SILENTLY into a text-only send, so the
   *  retry answered blind ("I need a bit more to go on"). */
  imageDataUrl?: string;
  videos?: YouTubeVideo[];
  /** Notes consulted for this AI answer — rendered as "Sources" chips. */
  sources?: TutorNoteSource[];
  artifact?: Artifact;
  feedback?: AIFeedback | null;
  /** True when the student stopped generation mid-stream. */
  stopped?: boolean;
  /** True when this AI bubble is a send failure — renders a tap-to-retry CTA. */
  failed?: boolean;
  /** Quiz batch shortfall: student asked for N, model emitted fewer. */
  requestedQuizCount?: number;
};

// TEMPORARY diagnostics for the current tutor/source investigation. Kept
// development-only so user prompts and note excerpts never reach production logs.
const AI_TUTOR_DEBUG = __DEV__;

function debugAITutor(event: string, details: Record<string, unknown>) {
  if (AI_TUTOR_DEBUG) console.log(`[AITutor:debug] ${event}`, details);
}

function debugSourceRows(sources: TutorNoteSource[]) {
  return sources.map((source, index) => {
    const text = (source.content ?? source.excerpt ?? '').replace(/\s+/g, ' ').trim();
    return {
      number: index + 1,
      id: source.id,
      title: source.title,
      via: source.via,
      contentChars: source.content?.length ?? 0,
      excerpt: text.slice(0, 320),
    };
  });
}

function citationNumbersIn(text: string): number[] {
  return [...new Set(Array.from(text.matchAll(/\[(\d{1,2})\]/g), (match) => Number(match[1])))];
}

type UploadedFile = {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
};

/**
 * Batch size for quiz parse/sanitize: what the model actually emitted.
 * Single-question replies → 1 (legacy behaviour); an explicit batch
 * ("give me 5 questions") → however many Q-headers are present.
 */
const quizBatchSize = (text: string | undefined | null): number =>
  Math.max(countQuestionHeaders(text || ''), 1);

// Stable row identity for the virtualized chat list: the DB id once saved,
// else role+timestamp (unique per send; retries/edits slice rows away rather
// than reusing them). Content is deliberately NOT part of the key — it
// changes every stream chunk and must not remount the row.
function messageRowKey(msg: Message): string {
  return msg.id ?? `u:${msg.role}:${msg.timestamp.getTime()}`;
}

// ── AI Enhancement Tools ─────────────────────────────────────────────────────
const getAllTools = (): AITool[] => aiTutorTools.getAllTools();

type AIMode = 'normal' | 'thinking' | 'human' | 'essay' | 'slides' | 'report' | 'image';

const HISTORY_PAGE_SIZE = 50;

// Min gap between follow-bottom scrolls while streaming (see
// requestAutoscroll). Per-chunk scrolling used to hammer the UI thread.
const AUTOSCROLL_THROTTLE_MS = 250;

// Cap for attached-document text that rides along in the tutor prompt
// (context window + per-message cost). The full text still lives on the
// server for RAG/embeddings; only the chat reference block is capped.
const MAX_TUTOR_DOC_CHARS = 40000;

// ── Quick Prompts ─────────────────────────────────────────────────────────────
const QUICK_PROMPTS = [
  { icon: "clock.arrow.circlepath", label: "Announcements", text: "Summarize recent announcements for my units." },
  { icon: "calendar.badge.exclamationmark", label: "Deadlines", text: "Show my upcoming deadlines for my units." },
  { icon: "calendar.badge.exclamationmark", label: "Plan my week", action: "plan" },
  { icon: "doc.text.magnifyingglass", label: "Summarise", text: "Summarise lecture notes I tagged." },
  { icon: "lightbulb", label: "Exam tips", text: "Give me exam tips and encouragement for this unit." },
  { icon: "archivebox", label: "Vault Help", text: "Help me understand my vault notes and materials." },
  { icon: "star", label: "Starred Notes", text: "What are my most important starred notes?" },
  { icon: "magnifyingglass", label: "Find Notes", text: "Search my vault for information about [topic]." },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
const formatTime = (date: Date) =>
  date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

const requireAuth = (actionLabel: string, router: any, isGuest: boolean) => {
  if (!isGuest) return true;
  Alert.alert(
    "Sign in required",
    `${actionLabel} is available after you sign in. Guest mode is for browsing and previewing only.`,
    [
      { text: "Later", style: "cancel" },
      { text: "Sign in", onPress: () => router.push("/auth") },
    ]
  );
  return false;
};

// Image compression lives in lib/tutor-image (imported above): canvas on web,
// expo-image-manipulator on native. (This file previously carried a local
// copy whose native path sent RAW full-resolution base64 — multi-MB strings
// on the JS thread, freezing the app on every photo send.)

/**
 * Fetch @-mentioned files' content for the prompt and record them as answer
 * sources. Shared by the essay + normal flows so both cite identically.
 */
async function fetchMentionedFileBlocks(
  mentionedFiles: { id: string }[],
  unitId: string | undefined,
): Promise<{ blocks: string[]; sources: { id: string; title: string; excerpt?: string }[]; evidence: SourceEvidence[] }> {
  const blocks: string[] = [];
  const sources: { id: string; title: string; excerpt?: string }[] = [];
  const evidence: SourceEvidence[] = [];
  for (const file of mentionedFiles) {
    try {
      const { data: fileData } = await supabase.from("files")
        .select("title, description, file_url, file_type, category").eq("id", file.id).single();
      if (fileData) {
        const processResult = await enhancedAIContext.processFileForAI(
          file.id, fileData.title, fileData.file_url || "", unitId || "", fileData.file_type || "application/pdf",
        );
        const fileContent = processResult.success && processResult.extractedText
          ? processResult.extractedText
          : await vaultAIContext.getEmbeddedContent(file.id);
        let fc = `File: ${fileData.title}\nType: ${fileData.file_type || "Document"}\nCategory: ${fileData.category}\n`;
        if (fileContent?.length > 0) fc += `Content:\n${fileContent.substring(0, 3000)}...\n`;
        else if (fileData.description) fc += `Description: ${fileData.description}\n`;
        else fc += `Link: ${fileData.file_url || "N/A"}\n`;
        blocks.push(fc);
        sources.push({ id: file.id, title: fileData.title, excerpt: toExcerpt(fileContent || fileData.description) });
        // Evidence mirrors the injected slice exactly — the attribution gate
        // verifies against what the model saw, not the whole document.
        evidence.push({ id: file.id, text: fileContent?.length > 0 ? fileContent.substring(0, 3000) : (fileData.description || '') });
      }
    } catch (err) { console.error(`Failed to fetch file ${file.id}:`, err); }
  }
  return { blocks, sources, evidence };
}

/** "Sources" chips under an AI answer — tap a chip to see the excerpt used. */
function NoteSourcesBlock({ sources, palette, onOpen }: { sources?: TutorNoteSource[]; palette: any; onOpen?: (index: number) => void }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  if (!sources || sources.length === 0) return null;
  return (
    <View style={styles.sourceWrap}>
      <Text style={[styles.sourceLabel, { color: palette.muted }]}>📚 Sources</Text>
      <View style={styles.sourceChips}>
        {sources.map((s, si) => {
          // Stable citation number (filtering never renumbers); array index
          // is the fallback for messages saved before n existed.
          const num = s.n ?? si + 1;
          return (
            <TouchableOpacity
              key={`${s.id}-${si}`}
              style={[styles.sourceChip, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
              // Tap opens the full source sheet (same as [N] markers). Without
              // a sheet handler, fall back to the inline excerpt expand.
              onPress={() => (onOpen ? onOpen(num) : setOpenIndex(openIndex === si ? null : si))}
              accessibilityLabel={`Source ${num}: ${s.title}`}
            >
              <Text style={[styles.sourceChipText, { color: palette.primary }]} numberOfLines={1}>[{num}] {s.title}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {!onOpen && openIndex !== null && sources[openIndex] && (
        <View style={[styles.sourceCard, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
          <Text style={[styles.sourceCardTitle, { color: palette.text }]}>{sources[openIndex].title}</Text>
          <Text style={[styles.sourceCardText, { color: palette.muted }]}>
            {sources[openIndex].excerpt ? `…${sources[openIndex].excerpt}…` : 'No excerpt available.'}
          </Text>
        </View>
      )}
    </View>
  );
}

// ── Memoized message row ──────────────────────────────────────────────────────
// Extracted from the inline messages.map so typing in the composer (which
// lives in the same component) does NOT re-run parseTutorOutputSegments /
// parseMCQ / MathMarkdownText (KaTeX) for every historic message. React.memo
// skips the row when its props are unchanged (msg identity + a few flags).
type MessageRowProps = {
  msg: Message;
  index: number;
  palette: any;
  isLoading: boolean;
  isEditing: boolean;
  editDraft: string;
  isRetryMenuOpen: boolean;
  aiTextColor: string;
  aiFontFamily: string | undefined;
  userFontFamily: string | undefined;
  boldFontFamily: string | undefined;
  robotoLoaded: boolean;
  /** True for the actively-streaming AI bubble: renders math as cheap
      Unicode so no KaTeX WebView mounts/reloads mid-stream. */
  deferMath: boolean;
  onEditStart: (idx: number) => void;
  onEditChange: (t: string) => void;
  onEditCancel: () => void;
  onEditSave: (idx: number) => void;
  onCopy: (content: string) => void;
  onRetry: (idx: number, modifier?: "longer" | "shorter" | "think") => void;
  onToggleFeedback: (idx: number, value: AIFeedback) => void;
  onRetryMenuToggle: (idx: number) => void;
  onArtifactOpen: (a: Artifact) => void;
  onSendText: (text: string) => void;
  onOpenAsk: (quote: string) => void;
  onCitePress: (msg: Message, n: number) => void;
};

const MessageRow = memo(function MessageRow(p: MessageRowProps) {
  const { msg, index: i, palette, isLoading, isEditing, editDraft, isRetryMenuOpen, aiTextColor, aiFontFamily, userFontFamily, boldFontFamily, robotoLoaded, deferMath, onEditStart, onEditChange, onEditCancel, onEditSave, onCopy, onRetry, onToggleFeedback, onRetryMenuToggle, onArtifactOpen, onSendText, onOpenAsk, onCitePress } = p;
  // Skip empty streaming placeholders (rendered by the status indicators instead)
  if (msg.role === "ai" && !msg.content?.trim() && !msg.imageUri && !msg.videos?.length) return null;
  return (
    <View
      style={[
        styles.msgRow,
        msg.role === "user" ? styles.msgRowUser : styles.msgRowAI,
        msg.role === "user" && msg.imageUri && styles.msgRowWithImage,
      ]}
    >
      {msg.role === "user" && msg.imageUri && (
        <Image source={{ uri: msg.imageUri }} style={styles.msgImage} />
      )}
      <View style={msg.role === "user" ? [styles.msgCard, styles.msgCardUser] : styles.msgBubbleAI} testID={msg.role === "ai" ? "ai-msg-bubble" : undefined}>
        {msg.role === "ai" && <View style={styles.msgAccent} />}
        <View style={msg.role === "user" ? styles.msgContent : styles.msgContentAI}>
          {msg.role === "ai" && msg.content?.trim() && (
            <Text style={{ fontSize: 10, color: "#0F766E", fontWeight: "600", marginBottom: 4, marginTop: 2 }}>Semestra AI</Text>
          )}
          {isEditing && msg.role === "user" ? (
            <View style={[styles.editBox, { backgroundColor: palette.card }]}>
              <TextInput
                style={[styles.editInput, { color: palette.text }, robotoLoaded && { fontFamily: "Roboto_400Regular" }]}
                value={editDraft}
                onChangeText={onEditChange}
                multiline
                autoFocus
                placeholder="Edit your prompt…"
                placeholderTextColor={palette.muted}
              />
              <View style={styles.editBtnRow}>
                <TouchableOpacity
                  style={styles.editCancelBtn}
                  onPress={onEditCancel}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Text style={[styles.editCancelText, { color: palette.muted }, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.editSaveBtn, !editDraft.trim() && styles.editSaveBtnOff]}
                  onPress={() => onEditSave(i)}
                  disabled={!editDraft.trim()}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <Text style={[styles.editSaveText, robotoLoaded && { fontFamily: "Roboto_700Bold", fontWeight: undefined }]}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            (() => {
              if (msg.role === "ai") {
                const outputSegments = parseTutorOutputSegments(msg.content);
                const requestedQuizTotal = msg.requestedQuizCount ?? 0;
                const emittedQuizTotal = requestedQuizTotal
                  ? countQuestionHeaders(msg.content)
                  : 0;
                const quizRemainder =
                  requestedQuizTotal > 1 &&
                  emittedQuizTotal > 0 &&
                  emittedQuizTotal < requestedQuizTotal
                    ? requestedQuizTotal - emittedQuizTotal
                    : 0;
                return (
                  <View>
                    {outputSegments.map((seg, si) => {
                      if (seg.type === "document") {
                        return (
                          <ArtifactCard
                            key={si}
                            artifact={msg.artifact ?? makeArtifact("document", seg.doc.title, { flavor: seg.doc.flavor, title: seg.doc.title, body: seg.doc.body })}
                            onOpen={onArtifactOpen}
                          />
                        );
                      }
                      if (seg.type === "visual") {
                        return <TutorVisualCard key={si} visual={seg.visual} />;
                      }
                      if (seg.type === "marking") {
                        return <MarkingResult key={si} marking={seg.marking} />;
                      }
                      if (seg.type === "challenge") {
                        return (
                          <ChallengeBlock
                            key={si}
                            challenge={seg.challenge}
                            onSubmit={(answer) => onSendText(`My attempt:\n\n${answer}`)}
                          />
                        );
                      }
                      if (seg.type === "answerInput") {
                        return (
                          <View key={si}>
                            <AskableText quote={seg.question} onAsk={onOpenAsk}>
                              <MathMarkdownText
                                text={seg.question}
                                fontSize={15.5}
                                color={aiTextColor}
                                lineHeight={27}
                                fontWeight="400"
                                fontFamily={aiFontFamily}
                                boldFontFamily={boldFontFamily}
                                deferMath={deferMath}
                              />
                            </AskableText>
                            <QuizAnswerInput
                              onSubmit={(answer) => onSendText(`My answers:\nFree response: ${answer}`)}
                            />
                          </View>
                        );
                      }

                      const questions = parseMCQ(seg.text, quizBatchSize(seg.text));
                      if (questions?.length) {
                        const preText = getMCQPreamble(seg.text);
                        return (
                          <View key={si}>
                            {preText ? (
                              <AskableText quote={preText} onAsk={onOpenAsk}>
                                <MathMarkdownText
                                  text={preText}
                                  fontSize={15.5}
                                  color={aiTextColor}
                                  lineHeight={27}
                                  fontWeight="400"
                                  fontFamily={aiFontFamily}
                                  boldFontFamily={boldFontFamily}
                                  deferMath={deferMath}
                                />
                              </AskableText>
                            ) : null}
                            <MCQBlock
                              questions={questions}
                              onAllAnswered={(answers) => onSendText(`My answers:\n${answers.join("\n")}`)}
                            />
                          </View>
                        );
                      }

                      return (
                        <AskableText key={si} quote={seg.text} onAsk={onOpenAsk}>
                          <MathMarkdownText
                            text={seg.text}
                            fontSize={15.5}
                            color={aiTextColor}
                            lineHeight={27}
                            fontWeight="400"
                            fontFamily={aiFontFamily}
                            boldFontFamily={boldFontFamily}
                            onCitePress={msg.sources?.length ? (n) => onCitePress(msg, n) : undefined}
                            citePreview={msg.sources?.length ? citePreviewFromSources(msg.sources) : undefined}
                            deferMath={deferMath}
                          />
                        </AskableText>
                      );
                    })}
                    {quizRemainder > 0 && (
                      <TouchableOpacity
                        style={[styles.msgActionBtn, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginTop: 8, alignSelf: "flex-start" }]}
                        onPress={() => onSendText(`Continue the quiz: give me question${quizRemainder === 1 ? "" : "s"} ${emittedQuizTotal + 1} to ${requestedQuizTotal} in the same Q + A-D format, no answers.`)}
                        activeOpacity={0.8}
                        accessibilityLabel="Continue quiz with remaining questions"
                      >
                        <Text style={[styles.msgActionText, { color: palette.text }, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>
                          Continue — {quizRemainder} more question{quizRemainder === 1 ? "" : "s"}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              }
              return (
                <MathMarkdownText
                  text={msg.content}
                  fontSize={14.5}
                  color="#11181C"
                  lineHeight={22}
                  fontWeight="500"
                  fontFamily={userFontFamily}
                  boldFontFamily={boldFontFamily}
                />
              );
            })()
          )}
          {!isEditing && msg.videos && msg.videos.length > 0 && (
            <View style={styles.videoSuggestions}>
              <Text style={styles.videoSuggestLabel}>📺 Suggested videos</Text>
              {msg.videos.map((video, vi) => (
                <TouchableOpacity
                  key={vi}
                  style={styles.videoCard}
                  onPress={() => {
                    if (Platform.OS === "web") {
                      window.open(video.url, "_blank");
                    } else {
                      const { Linking } = require("react-native");
                      Linking.openURL(video.url);
                    }
                  }}
                >
                  {video.thumbnail ? (
                    <Image
                      source={{ uri: video.thumbnail }}
                      style={styles.videoThumb}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={[styles.videoThumb, { alignItems: "center", justifyContent: "center" }]}>
                      <IconSymbol name="play.rectangle" size={20} color="#0F766E" />
                    </View>
                  )}
                  <View style={styles.videoInfo}>
                    <Text style={styles.videoTitle} numberOfLines={2}>{video.title}</Text>
                    <Text style={[styles.videoChannel, { color: palette.muted }]}>{video.channel}{video.duration ? ` · ${video.duration}` : ""}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
          {msg.role === "ai" && !isEditing && (
            <NoteSourcesBlock sources={msg.sources} palette={palette} onOpen={(n) => onCitePress(msg, n)} />
          )}
          <Text style={[styles.msgTime, { color: palette.muted }, msg.role === "user" && styles.msgTimeUser, robotoLoaded && { fontFamily: "Roboto_400Regular", fontWeight: undefined }]}>
            {formatTime(msg.timestamp)}
          </Text>
          {msg.role === "ai" && (msg as Message).failed && !isLoading && (
            <TouchableOpacity
              style={[styles.msgActionBtn, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginTop: 6, alignSelf: "flex-start" }]}
              onPress={() => onRetry(i)}
              activeOpacity={0.8}
              accessibilityLabel="Retry failed message"
            >
              <IconSymbol name="arrow.clockwise" size={12} color={palette.primary} />
              <Text style={[styles.msgActionText, { color: palette.primary, fontWeight: "700" }]}>Message failed — tap to retry</Text>
            </TouchableOpacity>
          )}
          {msg.role === "user" && !isEditing && !isLoading && (
            <View style={[styles.msgActions, styles.msgActionsUser]}>
              <TouchableOpacity
                style={styles.msgActionBtn}
                onPress={() => onEditStart(i)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <IconSymbol name="pencil" size={11} color="#11181C" />
                <Text style={[styles.msgActionText, styles.msgActionTextUser, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Edit</Text>
              </TouchableOpacity>
            </View>
          )}
          {msg.role === "ai" && msg.content?.trim() && !isLoading && (
            <View style={styles.msgActions}>
              <TouchableOpacity
                style={styles.msgActionBtn}
                onPress={() => onRetryMenuToggle(i)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <IconSymbol name="arrow.clockwise" size={11} color={palette.muted} />
                <Text style={[styles.msgActionText, { color: palette.muted }, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Retry</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.msgActionBtn}
                onPress={() => onCopy(msg.content)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <IconSymbol name="doc.on.doc" size={11} color={palette.muted} />
                <Text style={[styles.msgActionText, { color: palette.muted }, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Copy</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.msgActionBtn}
                onPress={() => onToggleFeedback(i, "up")}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityLabel="Good answer"
              >
                <IconSymbol
                  name={msg.feedback === "up" ? "hand.thumbsup.fill" : "hand.thumbsup"}
                  size={11}
                  color={msg.feedback === "up" ? palette.primary : palette.muted}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.msgActionBtn}
                onPress={() => onToggleFeedback(i, "down")}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityLabel="Bad answer"
              >
                <IconSymbol
                  name={msg.feedback === "down" ? "hand.thumbsdown.fill" : "hand.thumbsdown"}
                  size={11}
                  color={msg.feedback === "down" ? "#f59e0b" : palette.muted}
                />
              </TouchableOpacity>
            </View>
          )}
          {isRetryMenuOpen && (
            <View style={styles.retryMenu}>
              {([
                { label: "Retry", icon: "arrow.clockwise", action: () => onRetry(i) },
                { label: "Longer", icon: "text.increase", action: () => onRetry(i, "longer") },
                { label: "Shorter", icon: "text.decrease", action: () => onRetry(i, "shorter") },
                { label: "Think more", icon: "brain.head.profile", action: () => onRetry(i, "think") },
              ] as const).map((opt) => (
                <TouchableOpacity
                  key={opt.label}
                  style={styles.retryMenuItem}
                  onPress={opt.action}
                >
                  <IconSymbol name={opt.icon as any} size={13} color="#0F766E" />
                  <Text style={[styles.retryMenuText, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>{opt.label}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={styles.retryMenuItem}
                onPress={() => onRetryMenuToggle(i)}
              >
                <IconSymbol name="xmark" size={13} color={palette.muted} />
                <Text style={[styles.retryMenuText, { color: palette.muted }, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Cancel</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    </View>
  );
});

// ── Component ─────────────────────────────────────────────────────────────────
export default function AITutorScreen(props: AITutorScreenProps) {
  const { user } = useAuth();
  const { palette, isDark } = useTheme();
  const aiTextColor = palette.text;
  const entitlements = useEntitlements(user?.id);
  const router = useRouter();
  const params = useLocalSearchParams();
  const unitName = (params.unitName as string) || props.unitName;
  const unitId = (params.unitId as string) || props.unitId;

  const [selectedCourse] = useState<any>(null);
  const [input, setInput] = useState("");
  // @-mention popup: small searchable picker over the user's own notes.
  // The main-input @query seeds the popup search on open; once the popup
  // search is focused it wins (one field focused at a time — no fighting).
  // Selecting closes the popup for the inserted tail so it doesn't spring
  // back open while the question is finished.
  const [mentionSearch, setMentionSearch] = useState('');
  const [mentionSearchFocused, setMentionSearchFocused] = useState(false);
  const [mentionOpen, setMentionOpen] = useState(false);
  const mentionOpenAtRef = useRef(-1);
  const [messages, setMessages] = useState<Message[]>([]);
  const [askPopup, setAskPopup] = useState<{ quote: string; x: number; y: number } | null>(null);
  const [askDraft, setAskDraft] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const convoGenRef = useRef(0);
  // Active SSE stream handle (Stop button / conversation switch cancels it).
  const streamControlRef = useRef<StreamControl | null>(null);
  // Latest streamed text of the in-flight send (saved if the user stops).
  const activeStreamTextRef = useRef('');
  // Synchronous send gate: setIsLoading is async state, so rapid double-taps
  // (e.g. double Retry) can pass the isLoading check twice and fire two
  // sends. This ref flips synchronously at entry and releases in finally.
  const sendLockRef = useRef(false);
  // Last successfully built vision payload, keyed by source uri: retry sends
  // reuse the exact bytes instead of re-fetching a dead URI.
  const imageDataCacheRef = useRef<{ uri: string; dataUrl: string } | null>(null);
  // Latest-value refs for memo-stable row callbacks. MessageRow is
  // React.memo'd: its props must keep identity while a reply streams, or
  // EVERY history row re-renders on EVERY chunk (each re-running the full
  // markdown/math/quiz parse — the mobile freeze). These let the row
  // callbacks read current values from empty-dep useCallbacks. Synced
  // post-commit; handlers only ever run after commit, so they see fresh data.
  const messagesRef = useRef<Message[]>([]);
  const isLoadingRef = useRef(false);
  const conversationIdRef = useRef<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // Previous-chat loading is paginated so long conversations do not block the UI.
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [loadingOlderHistory, setLoadingOlderHistory] = useState(false);
  const historyGenerationRef = useRef(0);
  const [readingAloud, setReadingAloud] = useState(false);
  const readRun = useRef(0);
  const [streamReasoning, setStreamReasoning] = useState<string | null>(null);
  const [userFiles, setUserFiles] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const suggestionsRef = useRef<string[]>([]);
  const suggestionsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pendingImage, setPendingImage] = useState<UploadedFile | null>(null);
  const [pendingFile, setPendingFile] = useState<UploadedFile | null>(null);
  // Persistent reference attachments (NotebookLM-style): indexed server-side
  // (chunks + embeddings), queried per question with hybrid + rerank RAG,
  // restored on reload/conversation switch. Local extractedPDFText remains
  // as the pre-indexing carry-along and non-persisted fallback.
  const [activeAttachments, setActiveAttachments] = useState<AIAttachment[]>([]);
  const [isIndexingAttachment, setIsIndexingAttachment] = useState(false);
  const [showPDFOptions, setShowPDFOptions] = useState(false);
  const [extractedPDFText, setExtractedPDFText] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  // In-flight extraction promise: send flows await it so a message sent while
  // extraction runs still sees the finished document text (settles once; late
  // senders see null).
  const pendingExtractionRef = useRef<Promise<void> | null>(null);
  // attachment id → capped reference text. Populated when indexing succeeds
  // (the text that used to be discarded) and after chunkContext fallback
  // fetches for attachments restored from history. Guarantees the doc always
  // reaches the model even when RAG retrieval gates everything out.
  const attachmentTextCacheRef = useRef<Map<string, string>>(new Map());
  // Capped text of the most recent finished extraction. The send flow reads
  // it right after awaiting pendingExtractionRef: its render closure was
  // captured at send-tap and can predate the finished extraction, so state
  // alone would read a stale null in that window.
  const latestExtractedDocTextRef = useRef<string | null>(null);
  // Latest-value ref for activeAttachments (same pattern as messagesRef):
  // written synchronously when indexing lands so a send that awaited
  // extraction sees the just-indexed attachment even before re-commit.
  const activeAttachmentsRef = useRef<AIAttachment[]>([]);
  const [inputFocused, setInputFocused] = useState(false);
  const [currentAIMode, setCurrentAIMode] = useState<AIMode>('normal');
  const [availableTools, setAvailableTools] = useState<AITool[]>([]);
  const [toolHistory, setToolHistory] = useState<ToolExecution[]>([]);

  // ── Roboto (ChatGPT-style chat font) ────────────────────────────────────
  // Bundled via @expo-google-fonts/roboto on native; Google Fonts <link> on
  // web (app/+html.tsx). Render never blocks — families apply once loaded.
  const [robotoLoaded] = useFonts({
    Roboto_400Regular,
    Roboto_400Regular_Italic,
    Roboto_500Medium,
    Roboto_700Bold,
  });
  const aiFontFamily = robotoLoaded ? "Roboto_400Regular" : undefined;
  const userFontFamily = robotoLoaded ? "Roboto_500Medium" : undefined;
  const boldFontFamily = robotoLoaded ? "Roboto_700Bold" : undefined;

  // ── Edit-prompt state (ChatGPT-style edit & resubmit) ───────────────────
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [retryMenuIndex, setRetryMenuIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState("");
  // Dangling user message (Nov 5): last history message is the student's own
  // with no AI reply (send died before the response). Banner offers one-tap retry.
  const [danglingRetry, setDanglingRetry] = useState(false);

  // Flashcard state
  const [flashcardSession, setFlashcardSession] = useState<FlashcardSession | null>(null);

  // Web notes panel state
  const [vaultNotesList, setVaultNotesList] = useState<VaultNote[]>([]);
  const [noteSearchQuery, setNoteSearchQuery] = useState("");
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [notePreview, setNotePreview] = useState<VaultNote | null>(null);
  const [notePanelWidth, setNotePanelWidth] = useState(340);
  const [showNotesPanel, setShowNotesPanel] = useState(false);
  const isWeb = Platform.OS === 'web';

  // Essay mode state
  const [essayPages, setEssayPages] = useState(5);
  const [showEssayModal, setShowEssayModal] = useState(false);
  const [essayPageInput, setEssayPageInput] = useState('5');
  const [essaySources, setEssaySources] = useState<EssayResearchSource[]>([]);
  const [essaySourcesLoading, setEssaySourcesLoading] = useState(false);
  const [essaySourcesSelected, setEssaySourcesSelected] = useState<string[]>([]);
  const [isEssayStreaming, setIsEssayStreaming] = useState(false);
  const [streamingEssayText, setStreamingEssayText] = useState('');
  const [completedEssayText, setCompletedEssayText] = useState('');
  const [completedEssayTopic, setCompletedEssayTopic] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  const [showModePicker, setShowModePicker] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  // Model picker state (null = Auto/default routing)
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [showModelPicker, setShowModelPicker] = useState(false);
  useEffect(() => {
    loadSelectedTutorModel().then((v) => { if (v) setSelectedModel(v); });
  }, []);

  const [showAISettings, setShowAISettings] = useState(false);
  const [isFocusedMode, setIsFocusedMode] = useState(false);
  const hall = useStudyHall({ enabled: true });
  const [showHall, setShowHall] = useState(false);
  // NotebookLM-style citation sheet: which message's sources + which one.
  const [citeSheet, setCiteSheet] = useState<{ sources: TutorNoteSource[]; initial: number } | null>(null);
  const notifs = useUnreadAnnouncements(user?.id);
  // Announcement alerts: expo-notifications on native, our in-app banner on
  // web (expo-notifications can't push there — the banner IS the fallback).
  // Pops only when the unread count INCREASES while you're here, never for
  // old unseen items on first load. Opening the sheet marks everything seen.
  const [notifBanner, setNotifBanner] = useState<HallAnnouncement | null>(null);
  const [bellOpenReq, setBellOpenReq] = useState(0);
  const prevUnreadRef = useRef(0);
  const bannerInitRef = useRef(false);
  useEffect(() => {
    if (!bannerInitRef.current) {
      bannerInitRef.current = true;
      prevUnreadRef.current = notifs.unread;
      return;
    }
    if (notifs.unread > prevUnreadRef.current && notifs.items.length > 0) {
      const latest = notifs.items[0];
      if (Platform.OS === 'web') {
        setNotifBanner(latest);
      } else {
        // Native: system notification; if it can't fire (denied/blocked),
        // fall back to the same in-app banner so it's never silent.
        showSystemAnnouncementAlert(latest).then((shown) => {
          if (!shown) setNotifBanner(latest);
        });
      }
    }
    prevUnreadRef.current = notifs.unread;
  }, [notifs.unread]);
  // Tapping the system notification opens the bell sheet.
  useEffect(() => onAnnouncementTap(() => setBellOpenReq((n) => n + 1)), []);

  // ── Canvas: the unified workspace for made artifacts (slides / documents)
  const [canvasArtifact, setCanvasArtifact] = useState<Artifact | null>(null);


  const essayConfirmedRef = useRef(false);
  const pendingEssayQueryRef = useRef<string>("");
  const selectedEssaySourcesRef = useRef<EssayResearchSource[]>([]);
  // Conversations already auto-retitled this session (avoid repeat LLM calls).
  const retitledConvosRef = useRef<Set<string>>(new Set());

  // Virtualized chat list ref (same scrollToEnd API as ScrollView).
  const scrollRef = useRef<LegendListRef>(null);
  // ── Autoscroll (throttled, respects manual scroll-up) ────────────────────
  // Streaming grows the content every chunk; scrolling on every chunk/layout
  // pins the UI thread and yanks the user while they read back. This follows
  // the bottom at most ~4x/sec and pauses while scrolled up.
  const lastAutoscrollRef = useRef(0);
  const autoscrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nearBottomRef = useRef(true);
  const requestAutoscroll = useCallback((animated = false) => {
    if (!nearBottomRef.current) return;
    const now = Date.now();
    const wait = AUTOSCROLL_THROTTLE_MS - (now - lastAutoscrollRef.current);
    if (wait <= 0) {
      lastAutoscrollRef.current = now;
      scrollRef.current?.scrollToEnd({ animated });
      return;
    }
    if (autoscrollTimerRef.current) return; // one trailing scroll pending
    autoscrollTimerRef.current = setTimeout(() => {
      autoscrollTimerRef.current = null;
      if (!nearBottomRef.current) return;
      lastAutoscrollRef.current = Date.now();
      scrollRef.current?.scrollToEnd({ animated });
    }, wait);
  }, []);
  useEffect(() => () => {
    if (autoscrollTimerRef.current) clearTimeout(autoscrollTimerRef.current);
  }, []);
  const inputRef = useRef<TextInput>(null);
  const sendMessageRef = useRef<((text?: string, opts?: any) => Promise<void>) | null>(null);
  const { setMode: setTabBarMode } = useTabBarVisibility();
  const insets = useSafeAreaInsets();
  const isGuest = !user;

  useFocusEffect(useCallback(() => {
    setTabBarMode(isFocusedMode ? 'hidden' : 'visible');
    return () => setTabBarMode('visible');
  }, [isFocusedMode, setTabBarMode]));

  const toggleFocusedMode = () => {
    const nextFocusedMode = !isFocusedMode;
    setIsFocusedMode(nextFocusedMode);
    setTabBarMode(nextFocusedMode ? 'hidden' : 'visible');
  };

  // Handle selected tool from AI tools page (Study Hub, Progress nudge…)
  useEffect(() => {
    const selectedTool = params.selectedTool as string;
    const topic = (params.topic as string)?.trim();

    // Deep links from Study Hub prefill the box so one tap starts the chat.
    // The legacy '/guided' topic link now opens the same self-determining
    // tutor instead of the removed guided phase flow.
    if (selectedTool === '/guided') {
      setCurrentAIMode('normal');
      if (topic) {
        setInput(`Let's study ${topic.slice(0, 80)}`);
        setTimeout(() => inputRef.current?.focus(), 300);
      }
    } else if (selectedTool === 'image') {
      setCurrentAIMode('image');
    } else if (selectedTool) {
      setInput(selectedTool + ' ');
      setCurrentAIMode(selectedTool as AIMode);
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, [params.selectedTool, params.topic]);

  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

  // ── Keyboard ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => {
        setIsKeyboardVisible(true);
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
      },
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => {
        setIsKeyboardVisible(false);
      },
    );
    return () => { show.remove(); hide.remove(); };
  }, []);

  // Keep the latest-value refs (see above) in sync post-commit.
  useEffect(() => {
    messagesRef.current = messages;
    isLoadingRef.current = isLoading;
    conversationIdRef.current = conversationId;
  }, [messages, isLoading, conversationId]);

  // activeAttachmentsRef mirrors activeAttachments for the send flow: a send
  // that awaited in-flight extraction must see the just-indexed attachment
  // even though its render closure predates the state update.
  useEffect(() => {
    activeAttachmentsRef.current = activeAttachments;
  }, [activeAttachments]);

  // Load messages from storage on mount or when user becomes available
  const historyLoadedRef = useRef<string | null>(null);
  // Checkpoint coverage: turns already folded into the convo summary, per convo.
  const summaryCoverageRef = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!user?.id || historyLoadedRef.current === user.id) return;
    historyLoadedRef.current = user.id;

    const loadMessages = async () => {
      const generation = ++historyGenerationRef.current;
      setLoadingHistory(true);
      setHasMoreHistory(false);
      setLoadingOlderHistory(false);
      try {
        // Paint the local cache first, then refresh from Supabase in the background.
        const cachedPayload: any = await storage.getData(`ai_tutor_cache_${user.id}`)
          ?? await storage.getData(`ai_tutor_messages_${user.id}`);
        const cachedMessages: any[] = Array.isArray(cachedPayload)
          ? cachedPayload
          : Array.isArray(cachedPayload?.messages)
            ? cachedPayload.messages
            : [];
        if (cachedMessages.length > 0) {
          const cachedTranscript = cachedMessages.slice(-HISTORY_PAGE_SIZE).map((msg: any) => ({
            ...msg,
            timestamp: new Date(msg.timestamp),
          }));
          setMessages(cachedTranscript);
          if (typeof cachedPayload?.conversationId === 'string') {
            setConversationId(cachedPayload.conversationId);
          }
          setHasMoreHistory(cachedMessages.length >= HISTORY_PAGE_SIZE);
        }

        // Load conversation list from Supabase
        const convos = await AIConversationService.listConversations();
        if (historyGenerationRef.current !== generation) return;
        setConversations(convos);

        // Restore the visible chat.
        let activeConversationId: string | null = null;
        let activeTranscript: Message[] = [];
        if (convos.length > 0) {
          const latest = convos[0];
          activeConversationId = latest.id;
          setConversationId(latest.id);
          const dbMessages = await AIConversationService.loadMessages(latest.id, {
            limit: HISTORY_PAGE_SIZE,
          });
          if (historyGenerationRef.current !== generation) return;
          setHasMoreHistory(dbMessages.length >= HISTORY_PAGE_SIZE);
          if (dbMessages.length > 0) {
            activeTranscript = dbMessages.map((msg) => ({
              id: msg.id,
              role: msg.role === 'ai' ? 'ai' : msg.role as 'user' | 'ai',
              content: msg.content,
              timestamp: new Date(msg.created_at),
              imageUri: msg.image_url ?? undefined,
              sources: parseNoteSources(msg.sources),
            }));
            setMessages(activeTranscript);
            // Dangling user message (Nov 5): history ends on the student's own
            // message with no AI reply — the send died before responding
            // (munyuiemily's "Explain qn 4" case). Offer one-tap retry.
            const lastLoaded = activeTranscript[activeTranscript.length - 1];
            const lastAt = latest.last_message_at ? new Date(latest.last_message_at).getTime() : 0;
            setDanglingRetry(!!lastLoaded && lastLoaded.role === 'user' && Date.now() - lastAt > 45000);
          }
          // Restore this conversation's persistent reference attachments.
          try {
            const attachments = await AIAttachmentService.listForConversation(latest.id);
            if (historyGenerationRef.current === generation) setActiveAttachments(attachments);
          } catch {
            if (historyGenerationRef.current === generation) setActiveAttachments([]);
          }
        } else {
          // Cache-first fallback: the cached transcript was already painted above.
          activeTranscript = messages;
          setActiveAttachments([]);
        }

        // Load available AI tools
        const tools = getAllTools();
        setAvailableTools(tools);

        // Load tool execution history
        const history = aiTutorTools.getExecutionHistory();
        setToolHistory(history);
      } catch (error) {
        if (historyGenerationRef.current === generation) {
          console.error("[AITutor] Error loading messages:", error);
        }
      } finally {
        if (historyGenerationRef.current === generation) {
          setLoadingHistory(false);
        }
      }
    };
    
    loadMessages();
  }, [user?.id]);

  // Persist a bounded cache for instant chat paint on the next launch.
  // Debounced (trailing 1.5s): while streaming, `messages` changes on every
  // chunk, and an immediate save per chunk meant a getUser() NETWORK call +
  // JSON.stringify + AsyncStorage write per chunk — a major mobile freeze
  // source. Uses the already-loaded auth user id (same key the load path
  // reads), so this never touches the network.
  useEffect(() => {
    if (messages.length === 0) return;
    const uid = user?.id;
    if (!uid) return;
    const snapshot = messages.slice(-HISTORY_PAGE_SIZE).map((message) => ({
      ...message,
      imageDataUrl: undefined,
    }));
    const cid = conversationId;
    const timer = setTimeout(() => {
      storage.saveData(`ai_tutor_cache_${uid}`, {
        conversationId: cid,
        updatedAt: new Date().toISOString(),
        messages: snapshot,
      }).catch((error) => console.error("[AITutor] Error saving messages:", error));
    }, 1500);
    return () => clearTimeout(timer);
  }, [messages, conversationId, user?.id]);

  // ── Fetch user class and files ───────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      
      await vaultAIContext.initialize(user.id);
      await enhancedAIContext.initialize(user.id);
      const { data: files } = await supabase
        .from("files").select("id, title").eq("uploader_id", user.id);
      const mine = (files || []).map((f: any) => ({ id: f.id, label: `@${f.title}`, type: "file" }));
      // Community notes are @-mentionable too (readable via the community
      // RLS policy). Own notes win on duplicates — same normalized title.
      let shared: any[] = [];
      try {
        const { data: community } = await supabase
          .from("files").select("id, title")
          .eq("ownership_scope", "community")
          .neq("category", "OTHER")
          .not("category", "is", null)
          .order("created_at", { ascending: false })
          .limit(40);
        const seen = new Set(mine.map((f: any) => String(f.label).toLowerCase().replace(/^@/, '').replace(/[^a-z0-9]+/g, ' ')));
        shared = (community || [])
          .filter((f: any) => {
            const key = String(f.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .map((f: any) => ({ id: f.id, label: `@${f.title}`, type: "file", shared: true }));
      } catch { shared = []; }
      setUserFiles([...mine, ...shared]);
      try {
      await vaultAIContext.syncWithVault(unitId);
      await enhancedAIContext.syncEnhancedContext(unitId);
      
      // Load vault notes for web sidebar
      if (isWeb) {
        const allNotes = vaultAIContext.getAllNotes();
        setVaultNotesList(allNotes);
      }
      } catch (e) {
        console.error("[AITutor] Vault sync error:", e);
      }
    })();
  }, []);

  // ── Web: intercept pasted images from clipboard ───────────────────────────
  useEffect(() => {
    if (!isWeb) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              setPendingImage({
                uri: reader.result,
                name: `pasted_image_${Date.now()}.png`,
                size: file.size || 0,
                mimeType: item.type,
              });
              setTimeout(() => inputRef.current?.focus(), 200);
            }
          };
          reader.readAsDataURL(file);
          e.preventDefault();
          break;
        }
      }
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, []);

  // ── @ Mentions ────────────────────────────────────────────────────────────
  // Debounced (120ms) so typing doesn't run filter/map on every keystroke,
  // and shallow-compared so unchanged lists don't create a new array /
  // trigger a re-render. Also early-returns when there's no "@" and the
  // list is already empty (the common case while typing normal text).
  const updateSuggestions = useCallback((text: string) => {
    if (suggestionsTimerRef.current) clearTimeout(suggestionsTimerRef.current);
    suggestionsTimerRef.current = setTimeout(() => {
      const atIndex = text.lastIndexOf("@");
      if (atIndex === -1) {
        if (suggestionsRef.current.length === 0) return;
        suggestionsRef.current = [];
        setSuggestions([]);
        return;
      }
      const next = userFiles
        .filter(opt => opt.label.toLowerCase().includes(text.slice(atIndex + 1).toLowerCase()))
        .map(opt => opt.label)
        .slice(0, 5);
      const prev = suggestionsRef.current;
      if (next.length === prev.length && next.every((v, i) => v === prev[i])) return;
      suggestionsRef.current = next;
      setSuggestions(next);
    }, 120);
  }, [userFiles]);

  // Input handler: setInput is synchronous (keeps keystrokes 1:1),
  // suggestions are debounced off the critical path.
  const handleInputChange = useCallback((text: string) => {
    setInput(text);
    updateSuggestions(text);
  }, [updateSuggestions]);

  useEffect(() => () => {
    if (suggestionsTimerRef.current) clearTimeout(suggestionsTimerRef.current);
  }, []);

  const applySuggestion = useCallback((suggestion: string) => {
    if (suggestionsTimerRef.current) clearTimeout(suggestionsTimerRef.current);
    suggestionsRef.current = [];
    setInput(prev => prev.slice(0, prev.lastIndexOf("@")) + suggestion + " ");
    setSuggestions([]);
  }, []);

  // ── @-mention popup state ──────────────────────────────────────────────────
  // Active token: an @ starting a word (no newline in the token). The popup
  // OPENS on a fresh @ (token inactive → active, or a different @ position
  // than the one already adopted) and stays shut after a select until the
  // token disappears or a new @ appears — typing the rest of the question
  // never springs it back open.
  const mentionAt = input.lastIndexOf('@');
  const mentionTail = mentionAt >= 0 ? input.slice(mentionAt + 1) : '';
  const mentionTokenActive =
    mentionAt >= 0 &&
    (mentionAt === 0 || /\s/.test(input[mentionAt - 1])) &&
    !mentionTail.includes('\n');
  const mentionQuery = mentionSearchFocused ? mentionSearch : mentionTail;
  const mentionResults = (() => {
    const q = mentionQuery.trim().toLowerCase();
    const all = (userFiles || []).filter((f: any) => {
      const title = String(f?.label || '').replace(/^@/, '').toLowerCase();
      return q ? title.includes(q) : true;
    });
    if (q) return all.slice(0, 6);
    // Bare "@": mix own + community so shared notes are visible without
    // typing (own notes used to fill all 6 slots and bury community ones).
    const mine = all.filter((f: any) => !f.shared).slice(0, 3);
    const shared = all.filter((f: any) => f.shared).slice(0, 3);
    const mixed: any[] = [];
    for (let i = 0; i < 3; i++) {
      if (mine[i]) mixed.push(mine[i]);
      if (shared[i]) mixed.push(shared[i]);
    }
    return mixed;
  })();

  // Open on a fresh @ (or a different @), close when the token is gone.
  // Seeds the popup search from the main-input @query until the user takes
  // over the popup search box (one field focused at a time — no fighting).
  useEffect(() => {
    if (!mentionTokenActive) {
      if (mentionOpen) setMentionOpen(false);
      mentionOpenAtRef.current = -1;
      return;
    }
    if (mentionAt !== mentionOpenAtRef.current) {
      mentionOpenAtRef.current = mentionAt;
      if (!mentionOpen) setMentionOpen(true);
      if (!mentionSearchFocused) setMentionSearch(mentionTail);
    }
  }, [input, mentionTokenActive, mentionAt, mentionTail, mentionOpen, mentionSearchFocused]);

  const insertMention = useCallback((file: any) => {
    const rawTitle = String(file?.label || '').replace(/^@/, '');
    setInput((prev) => {
      const at = prev.lastIndexOf('@');
      if (at < 0) return prev;
      const tailLen = prev.length - (at + 1);
      return `${prev.slice(0, at)}@${rawTitle} ${prev.slice(at + 1 + tailLen)}`;
    });
    mentionOpenAtRef.current = mentionAt;
    setMentionOpen(false);
    setSuggestions([]);
    suggestionsRef.current = [];
    setTimeout(() => inputRef.current?.focus(), 100);
  }, [mentionAt]);

  // ── Clear ─────────────────────────────────────────────────────────────────
  const clearHistory = async () => {
    streamControlRef.current?.abort();
    streamControlRef.current = null;
    convoGenRef.current++;
    try {
      if (user?.id) {
        await storage.saveData(`ai_tutor_messages_${user.id}`, null);
      }
      setConversationId(null);
      const convos = await AIConversationService.listConversations();
      setConversations(convos);
    } catch (error) {
      console.error("[AITutor] Error clearing messages from storage:", error);
    }
    
    setMessages([]);
    setPendingImage(null);
    setPendingFile(null);
    setExtractedPDFText(null);

    setIsExtracting(false);
    setShowPDFOptions(false);
    setActiveAttachments([]);
    setInput("");
    setFlashcardSession(null);
    setCompletedEssayText("");
    setCompletedEssayTopic("");
    setIsEssayStreaming(false);
    setStreamingEssayText("");
    setShowModePicker(false);
    setCurrentAIMode("normal");
    essayConfirmedRef.current = false;
  };

  // ── Ensure a conversation exists, create one if needed ───────────────────
  const ensureConversation = async (firstMessage?: string): Promise<string | null> => {
    if (conversationId) return conversationId;
    const title = firstMessage
      ? AIConversationService.generateTitle(firstMessage, currentAIMode)
      : 'New Conversation';
    const convo = await AIConversationService.createConversation(title);
    if (convo) {
      setConversationId(convo.id);
      setConversations(prev => [convo, ...prev]);
      return convo.id;
    }
    return null;
  };

  // ── Save a message to Supabase (fire-and-forget) ─────────────────────────
  const saveMessageToSupabase = async (role: 'user' | 'ai', content: string, convoId?: string | null, imageUri?: string | null, sources?: TutorNoteSource[] | null): Promise<string | null> => {
    const cid = convoId || conversationId;
    if (!cid) return null;
    try {
      return await AIConversationService.saveMessage(cid, role, content, imageUri, sources);
    } catch (e) {
      console.error('[AITutor] Failed to save message to Supabase:', e);
      return null;
    }
  };

  // ── Attach a saved row id to the newest unidentified AI message ──────────
  const attachIdToLastAi = (id: string | null, gen: number) => {
    if (!id) return;
    setMessages((prev) => {
      if (convoGenRef.current !== gen) return prev;
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].role === 'ai' && !prev[i].id) {
          const updated = [...prev];
          updated[i] = { ...updated[i], id };
          return updated;
        }
      }
      return prev;
    });
  };

  // Stable key for per-message feedback (DB id when saved, else timestamp).
  const messageKey = (m: Message): string => m.id ?? `ts:${m.timestamp.getTime()}`;

  // ── Answer feedback (thumbs up/down, tap again to clear) ────────────────
  // Reads state via latest-refs (empty-ish deps): this is a MessageRow prop,
  // so a new identity on every stream chunk would re-render ALL history rows.
  const toggleFeedback = useCallback(async (index: number, value: AIFeedback) => {
    const msg = messagesRef.current[index];
    if (!msg || msg.role !== "ai") return;
    const next = msg.feedback === value ? null : value;
    setMessages((prev) => prev.map((m, i) => (i === index ? { ...m, feedback: next } : m)));
    try {
      if (user?.id) {
        await setMessageFeedback(conversationIdRef.current, messageKey(msg), user.id, next, msg.id);
      }
    } catch (e) {
      console.error("[AITutor] Failed to save feedback:", e);
    }
  }, [user?.id]);

  // ── Stop the in-flight generation (keeps partial text) ───────────────────
  const stopGeneration = () => {
    streamControlRef.current?.abort();
  };

  // ── Maybe generate and save conversation summary ─────────────────────────
  const maybeUpdateSummary = async (allMessages: Message[], convoId?: string | null) => {
    const cid = convoId || conversationId;
    if (!cid || allMessages.length === 0) return;
    // Fire on 10+ turns not yet covered by the checkpoint — every turn gets
    // folded in exactly once, regardless of count multiples or reloads.
    const covered = summaryCoverageRef.current[cid] ?? 0;
    const fresh = allMessages.slice(covered);
    if (fresh.length < 10) return;
    try {
      const turns: { role: string; content: string }[] = fresh.map(m => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
      }));
      const prev = conversations.find(c => c.id === cid)?.summary ?? null;
      const summary = await generateConversationSummary(turns, undefined, prev);
      if (summary) {
        await AIConversationService.updateSummary(cid, summary);
        setConversations(prev => prev.map(c => c.id === cid ? { ...c, summary } : c));
        summaryCoverageRef.current[cid] = allMessages.length;
      }
    } catch (e) {
      console.error('[AITutor] Failed to update summary:', e);
    }
  };

  // ── Auto-retitle once the topic is clear (first real exchange) ──────────
  // First-message titles are a guess ("hello I have..."). After ~3 exchanges
  // the topic is obvious, so ask the cheap model for a 3-6 word title once.
  const maybeRetitleConversation = async (allMessages: Message[], convoId?: string | null) => {
    const cid = convoId || conversationId;
    if (!cid || retitledConvosRef.current.has(cid)) return;
    const userMsgs = allMessages.filter((m) => m.role === 'user');
    // 3rd user message ≈ enough context, early enough to matter.
    if (userMsgs.length !== 3) return;
    retitledConvosRef.current.add(cid);
    try {
      const excerpt = allMessages
        .slice(0, 6)
        .map((m) => `${m.role}: ${m.content.slice(0, 200)}`)
        .join('\n');
      const raw = await simpleFreeAI.chatCompletion(
        [
          {
            role: 'system',
            content:
              'Generate a short chat title, 3-6 words, Title Case, no quotes, no emoji, no punctuation at the end. Name the actual topic (e.g. "Linear Algebra Eigenvalues", "Cell Biology Mitosis"). Output ONLY the title.',
          },
          { role: 'user', content: excerpt },
        ],
        'general',
        { maxTokens: 20, temperature: 0.2 },
      );
      const title =
        typeof raw === 'string'
          ? raw
          : raw?.choices?.[0]?.message?.content || raw?.content || '';
      const clean = String(title).replace(/["'“”‘’]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (clean && clean.toLowerCase() !== 'new conversation') {
        await AIConversationService.updateTitle(cid, clean);
        setConversations((prev) => prev.map((c) => (c.id === cid ? { ...c, title: clean } : c)));
      }
    } catch (e) {
      console.error('[AITutor] Auto-retitle failed:', e);
    }
  };

  // ── Load a specific conversation ─────────────────────────────────────────
  const loadConversation = async (convoId: string) => {
    const prevMessages = messages;
    const prevConvoId = conversationId;
    const generation = ++historyGenerationRef.current;
    setLoadingHistory(true);
    setHasMoreHistory(false);
    setLoadingOlderHistory(false);
    try {
      streamControlRef.current?.abort();
      streamControlRef.current = null;
      convoGenRef.current++;
      setConversationId(convoId);
      setMessages([]);
      setCurrentAIMode('normal');
      const dbMessages = await AIConversationService.loadMessages(convoId, {
        limit: HISTORY_PAGE_SIZE,
      });
      if (historyGenerationRef.current !== generation) return;
      setHasMoreHistory(dbMessages.length >= HISTORY_PAGE_SIZE);
      if (dbMessages.length > 0) {
        const parsedMessages: Message[] = dbMessages.map((msg) => ({
          id: msg.id,
          role: msg.role === 'ai' ? 'ai' : msg.role as 'user' | 'ai',
          content: msg.content,
          timestamp: new Date(msg.created_at),
          imageUri: msg.image_url ?? undefined,
          sources: parseNoteSources(msg.sources),
        }));
        setMessages(parsedMessages);
      }
      // Restore this conversation's persistent reference attachments.
      try {
        const attachments = await AIAttachmentService.listForConversation(convoId);
        if (historyGenerationRef.current === generation) setActiveAttachments(attachments);
      } catch {
        if (historyGenerationRef.current === generation) setActiveAttachments([]);
      }
      const convos = await AIConversationService.listConversations();
      if (historyGenerationRef.current !== generation) return;
      setConversations(convos);
    } catch (e) {
      if (historyGenerationRef.current !== generation) return;
      console.error('[AITutor] Failed to load conversation:', e);
      // Don't strand the user on an empty chat — put back what was there.
      setMessages(prevMessages);
      setConversationId(prevConvoId);
      setHasMoreHistory(false);
      Alert.alert('Could not load chat', 'Check your connection and try again.');
    } finally {
      if (historyGenerationRef.current === generation) {
        setLoadingHistory(false);
      }
    }
  };

  const loadOlderHistory = async () => {
    const convoId = conversationId;
    const oldestMessage = messages[0];
    if (!convoId || !oldestMessage || loadingOlderHistory || !hasMoreHistory) return;

    const generation = historyGenerationRef.current;
    setLoadingOlderHistory(true);
    try {
      const olderMessages = await AIConversationService.loadMessages(convoId, {
        limit: HISTORY_PAGE_SIZE,
        before: oldestMessage.timestamp.toISOString(),
      });
      if (historyGenerationRef.current !== generation || conversationId !== convoId) return;

      const parsedMessages: Message[] = olderMessages.map((msg) => ({
        id: msg.id,
        role: msg.role === 'ai' ? 'ai' : msg.role as 'user' | 'ai',
        content: msg.content,
        timestamp: new Date(msg.created_at),
        imageUri: msg.image_url ?? undefined,
        sources: parseNoteSources(msg.sources),
      }));
      const existingIds = new Set(messages.filter((message) => message.id).map((message) => message.id!));
      const newMessages = parsedMessages.filter((message) => !message.id || !existingIds.has(message.id));
      if (newMessages.length > 0) setMessages((prev) => [...newMessages, ...prev]);
      setHasMoreHistory(olderMessages.length >= HISTORY_PAGE_SIZE);
    } catch (error) {
      if (historyGenerationRef.current === generation) {
        console.error('[AITutor] Failed to load older messages:', error);
        Alert.alert('Could not load older messages', 'Check your connection and try again.');
      }
    } finally {
      if (historyGenerationRef.current === generation) {
        setLoadingOlderHistory(false);
      }
    }
  };

  // ── Delete a conversation ────────────────────────────────────────────────
  const deleteConversation = async (convoId: string) => {
    try {
      await AIConversationService.deleteConversation(convoId);
      const convos = await AIConversationService.listConversations();
      setConversations(convos);
      if (conversationId === convoId) {
        if (convos.length > 0) {
          await loadConversation(convos[0].id);
        } else {
          setConversationId(null);
          setMessages([]);
        }
      }
    } catch (e) {
      console.error('[AITutor] Failed to delete conversation:', e);
    }
  };

  // ── Pick image ────────────────────────────────────────────────────────────
  // Same shared picker as the vault tab (lib/vault-file-picker) — one
  // module, one behavior. No camera path (see take-photo removal below).
  const pickImage = async () => {
    if (!requireAuth("Uploading images", router, isGuest)) return;
    void markPickerLaunch();
    try {
      const asset = await pickVaultFile(VAULT_IMAGE_TYPES);
      if (asset) {
        setPendingImage({
          uri: asset.uri,
          name: asset.name || `image_${Date.now()}.jpg`,
          size: asset.size || 0,
          mimeType: asset.mimeType || "image/jpeg",
        });
        setTimeout(() => inputRef.current?.focus(), 300);
      }
    } catch {
      Alert.alert("Error", "Failed to pick image. Please try again.");
    }
  };

  // ── Take a photo in-app ───────────────────────────────────────────────────
  // Native uses CameraView so we don't background the app into an external
  // camera activity (which could kill the process and lose the selected photo).
  // Web keeps the browser's native capture/file input path.
  const takePhoto = async () => {
    if (!requireAuth("Taking photos", router, isGuest)) return;
    if (Platform.OS !== "web") {
      setShowCameraModal(true);
      return;
    }
    void markPickerLaunch();
    try {
      const photo = await takePhotoWithCamera();
      if (photo?.uri) {
        setPendingImage({
          uri: photo.uri,
          name: photo.fileName,
          size: photo.size,
          mimeType: photo.mimeType,
        });
        setTimeout(() => inputRef.current?.focus(), 300);
      }
    } catch (e) {
      logError("[AITutor] takePhoto failed:", e);
      Alert.alert("Error", "Couldn't open the camera. Please try again.");
    }
  };

  const attachCapturedPhoto = (photo: { uri: string; mimeType: string; fileName: string; size: number }) => {
    if (!photo.uri) return;
    setPendingImage({ uri: photo.uri, name: photo.fileName, size: photo.size, mimeType: photo.mimeType });
    setTimeout(() => inputRef.current?.focus(), 300);
  };

  // ── Pick Document (PDF or DOCX) ─────────────────────────────────────────
  // Same shared picker as the vault tab (lib/vault-file-picker).
  const pickDocument = async () => {
    if (!requireAuth("Uploading documents", router, isGuest)) return;
    void markPickerLaunch();
    try {
      const asset = await pickVaultFile(VAULT_DOC_TYPES);
      if (asset) {
        const isDocx = asset.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" 
          || asset.name?.toLowerCase().endsWith('.docx');
        setPendingFile({
          uri: asset.uri,
          name: asset.name || `document_${Date.now()}.${isDocx ? 'docx' : 'pdf'}`,
          size: asset.size || 0,
          mimeType: asset.mimeType || (isDocx ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf"),
        });
        // ChatGPT-style: the chip shows immediately; the options panel stays
        // reachable by tapping the chip. Extraction runs silently.
        await extractDocumentText(asset);
      }
    } catch {
      Alert.alert("Error", "Failed to pick document. Please try again.");
    }
  };

  // ── Extract text from PDF or DOCX (using backend) ──────────────────────
  // Streams via FileSystem.uploadAsync on native (reliable for content://
  // URIs + big files), plain multipart fetch on web. See lib/extract-text.
  // Silent (ChatGPT-style): no progress text — the chip spinner tracks
  // isExtracting / isIndexingAttachment. The promise is stored in
  // pendingExtractionRef so send flows can await the finished text before
  // building prompt context.
  const extractDocumentText = async (file: any) => {
    setIsExtracting(true);
    const extraction = (async () => {
      // Server (multer + text extractor) allows 100MB — big unit PDFs are the
      // whole point of raising this from 5MB.
      if (file.size > 100 * 1024 * 1024) {
        setPendingFile(null);
        Alert.alert("File Too Large", "Please use a file under 100MB.");
        return;
      }

      const isDocx = file.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        || file.name?.toLowerCase().endsWith('.docx');
      const fileType = isDocx ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf";
      const fileName = file.name || (isDocx ? "document.docx" : "document.pdf");

      console.log("[AITutor] Sending document via file-extraction:", fileType, file.size);
      const { text: extractedText, wordCount } = await extractTextFromFile(
        file.uri,
        fileName,
        fileType,
        // Browsers require a real File/Blob; React Native uses the uri shape.
        // expo-document-picker exposes the File on web as `asset.file`.
        file?.file ? { webFile: file.file } : {},
      );

      // Cap what enters chat context: a 50MB unit PDF can extract to hundreds
      // of thousands of chars — far past what should ride along on every LLM
      // message (context window + per-message cost). The full text still lives
      // on the server for RAG/embeddings; only the chat carry-along is capped.
      const trimmed = extractedText.trim();
      const isCapped = trimmed.length > MAX_TUTOR_DOC_CHARS;
      const cappedText = isCapped ? trimmed.slice(0, MAX_TUTOR_DOC_CHARS) : trimmed;
      setExtractedPDFText(cappedText);
      latestExtractedDocTextRef.current = cappedText;
      console.log("[AITutor] Document extracted:", wordCount, "words, capped:", isCapped);

      // Index the doc server-side (chunks + embeddings) so it becomes a
      // persistent per-conversation reference queried with RAG. Until
      // indexing finishes the local carry-along text keeps working; on
      // success we swap to the durable attachment and keep the capped text
      // in the in-memory cache so it still reaches the model even when RAG
      // retrieval gates everything out. On failure (guest, offline) we
      // silently keep the local fallback.
      if (user?.id && trimmed.length >= 200) {
        setIsIndexingAttachment(true);
        try {
          const attachment = await AIAttachmentService.create({ conversationId, name: fileName, text: trimmed });
          attachmentTextCacheRef.current.set(attachment.id, cappedText);
          activeAttachmentsRef.current = [...activeAttachmentsRef.current, attachment];
          setActiveAttachments((prev) => [...prev, attachment]);
          latestExtractedDocTextRef.current = null;
          setPendingFile(null);
          setExtractedPDFText(null);
          setShowPDFOptions(false);
        } catch (e) {
          console.warn("[AITutor] Attachment indexing failed; using local carry-along:", e);
        } finally {
          setIsIndexingAttachment(false);
        }
      }
    })();
    pendingExtractionRef.current = extraction;
    try {
      await extraction;
    } catch (error: any) {
      console.error("[AITutor] Document extraction failed:", error);
      // Prefer the backend's specific, sanitized reason (e.g.
      // "This PDF is password-protected...") over a generic retry hint.
      const reason =
        typeof error?.message === "string" && error.message.trim().length > 0
          ? error.message
          : "I couldn't extract text from this file. Make sure it's a valid PDF or DOCX under 100 MB, then try again.";
      Alert.alert("Couldn't Read That Document", reason);
      setPendingFile(null);
      setShowPDFOptions(false);
      setExtractedPDFText(null);
      latestExtractedDocTextRef.current = null;
    } finally {
      // Identity-guard: a second pick may already have stored its own
      // promise — never clear that one.
      if (pendingExtractionRef.current === extraction) pendingExtractionRef.current = null;
      setIsExtracting(false);
    }
  };

  // ── Persistent attachments: guaranteed reference + RAG enrichment ─────────
  // ChatGPT reference model: the capped document text rides along with every
  // prompt while an attachment is active (in-memory cache → chunkContext
  // fallback), independent of RAG retrieval. Per-question hybrid + rerank
  // retrieval stays as enrichment only: when it returns passages, its
  // focused excerpts are appended after the reference block and back the
  // citation sources; when it gates everything out (cosine gate + empty
  // reranker) or throws, the reference block still reaches the model and one
  // source per attachment is emitted. Reads activeAttachmentsRef so a send
  // that awaited in-flight extraction sees the just-indexed attachment.
  const resolveAttachmentReferenceText = async (a: AIAttachment): Promise<string | null> => {
    const cached = attachmentTextCacheRef.current.get(a.id);
    if (cached) return cached;
    // Nothing was ever indexed server-side — no fallback to fetch.
    if (!a.chunkCount) return null;
    try {
      const chunks = await AIAttachmentService.chunkContext(a.id, 0, Math.min(a.chunkCount, 40) - 1);
      const seen = new Set<number>();
      const text = chunks
        .filter((c) => {
          if (seen.has(c.chunkIndex)) return false;
          seen.add(c.chunkIndex);
          return true;
        })
        .sort((x, y) => x.chunkIndex - y.chunkIndex)
        .map((c) => c.text)
        .join("\n\n")
        .trim();
      if (!text) return null;
      const capped = text.slice(0, MAX_TUTOR_DOC_CHARS);
      attachmentTextCacheRef.current.set(a.id, capped);
      return capped;
    } catch {
      return null;
    }
  };

  const buildAttachmentContext = async (
    query: string,
  ): Promise<{ docBlock: string | null; sources: TutorNoteSource[] }> => {
    const attachments = activeAttachmentsRef.current;
    if (attachments.length === 0) return { docBlock: null, sources: [] };

    const referenceTexts = await Promise.all(
      attachments.map((a) => resolveAttachmentReferenceText(a)),
    );
    const names = attachments.map((a) => a.name).join(", ");
    const combinedReference = referenceTexts
      .map((t) => t || "")
      .join("\n\n")
      .slice(0, MAX_TUTOR_DOC_CHARS)
      .trim();
    // Guaranteed delivery (R2): non-null reference block whenever an
    // attachment is active, regardless of retrieval outcome.
    const referenceBlock =
      `File: ${names}\n` +
      `The student attached this document as a reference. Content:\n${combinedReference}`;

    let passages: Awaited<ReturnType<typeof AIAttachmentService.retrieve>> = [];
    try {
      const lastAi = [...messages].reverse().find((m) => m.role === "ai");
      passages = await AIAttachmentService.retrieve({
        attachmentIds: attachments.map((a) => a.id),
        query,
        chatContext: lastAi?.content || null,
        topK: 5,
      });
    } catch (e) {
      console.warn("[AITutor] Attachment retrieval failed; using reference block only:", e);
      passages = [];
    }

    // Retrieval gated everything out (or threw): reference block only, one
    // citation source per attachment built from the reference text.
    if (passages.length === 0) {
      const sources: TutorNoteSource[] = attachments
        .map((a, i) => {
          const text = referenceTexts[i] || "";
          return {
            id: `attachment:${a.id}`,
            title: a.name,
            excerpt: text.slice(0, 400),
            content: text.slice(0, 8000),
            via: "attached" as const,
          };
        })
        .filter((s) => !!(s.content ?? s.excerpt ?? "").trim());
      return { docBlock: referenceBlock, sources };
    }

    const excerptBlock =
      `Most relevant excerpts from the attached document (retrieved for this question):\n` +
      passages.map((p, i) => `[Excerpt ${i + 1}]\n${p.text}`).join("\n\n");

    const sources: TutorNoteSource[] = attachments
      .map((a): TutorNoteSource | null => {
        const mine = passages.filter((p) => p.attachmentId === a.id);
        if (mine.length === 0) return null;
        const joined = mine.map((p) => p.text).join("\n\n");
        return {
          id: `attachment:${a.id}`,
          title: a.name,
          excerpt: joined.slice(0, 400),
          content: joined.slice(0, 8000),
          via: "attached" as const,
          attachmentId: a.id,
          chunkIndexes: mine.map((p) => p.chunkIndex).filter((i) => Number.isInteger(i) && i >= 0),
        };
      })
      .filter((s): s is TutorNoteSource => !!s);

    return { docBlock: `${referenceBlock}\n\n${excerptBlock}`, sources };
  };

  // ── Helper: strip non-printable characters ─────────────────────────────
  const stripNonPrintable = (text: string): string => {
    // Keep printable ASCII + tab + newline

    return text.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();
  };

  // ── Generate Flashcards ────────────────────────────────────────────────────
  const generateFlashcards = async () => {
    if (!requireAuth("Generating flashcards", router, isGuest)) return;
    if (!extractedPDFText || !pendingFile) return;

    setIsLoading(true);
    try {
      const result = await FlashcardService.generateFlashcards(
        extractedPDFText,
        pendingFile.name,
        unitName,
        unitId
      );

      if (!result.success || result.cards.length === 0) {
        Alert.alert("Could Not Generate Flashcards", result.error || "Failed to generate flashcards.");
        return;
      }

      // Create FlashcardSession object
      const session: FlashcardSession = {
        cards: result.cards,
        sourceFileName: pendingFile.name,
      };

      setFlashcardSession(session);

      setMessages((prev) => [
        ...prev,
        {
          role: "user",
          content: `Generate flashcards from ${pendingFile.name}`,
          timestamp: new Date(),
        },
        {
          role: "ai",
          content: `📚 Generated **${result.cards.length} flashcards** from "${pendingFile.name}". Tap the cards to start your session!`,
          timestamp: new Date(),
        },
      ]);

      setPendingFile(null);
      setShowPDFOptions(false);
      setExtractedPDFText(null);
    } catch (error: any) {
      console.error("[Flashcards] generateFlashcards error:", error);
      Alert.alert("Couldn't Make Flashcards", "I hit a snag building flashcards from this document. Please try again in a moment.");
    } finally {
      setIsLoading(false);
    }
  };

  // ── Generate Summary ───────────────────────────────────────────────────────
  const generateSummary = async () => {
    if (!extractedPDFText || !pendingFile) return;
    setIsLoading(true);
    try {
      const result = await FlashcardService.generateSummary(
        extractedPDFText,
        pendingFile.name,
        unitName,
        unitId
      );

      if (!result.success || !result.summary) {
        Alert.alert("Error", result.error || "Failed to generate summary.");
        return;
      }

      setMessages(prev => [
        ...prev,
        { role: "user", content: `Summarize ${pendingFile.name}`, timestamp: new Date() },
        { role: "ai", content: result.summary, timestamp: new Date() },
      ]);

      setPendingFile(null);
      setShowPDFOptions(false);
      setExtractedPDFText(null);
    } catch {
      Alert.alert("Error", "Failed to generate summary. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  // ── Send ──────────────────────────────────────────────────────────────────
  // ── Highlight-to-ask ("Ask Semestra") ──────────────────────────────────
  const openAsk = useCallback((quote: string, x = 0, y = 0) => {
    const q = truncateQuote(quote);
    if (!q) return;
    setAskDraft("");
    setAskPopup({ quote: q, x, y });
  }, []);

  // ── Citation tap → source sheet. Out-of-range numbers (model slip) are
  // ignored — no sheet, no crash. Thin sources (excerpt only, e.g. history
  // reloads) lazy-load their full text by file id on open.
  const openCite = useCallback((msg: Message, n: number) => {
    const sources = msg.sources ?? [];
    // Resolve by stable citation number (filtering never renumbers); fall
    // back to array position for messages saved before n existed.
    const idx = sources.findIndex((s, i) => (s.n ?? i + 1) === n);
    if (idx < 0) return;
    setCiteSheet({ sources, initial: idx });
  }, []);

  // Full text for a thin source (history reloads keep excerpts only).
  // Attached docs were never stored server-side — those keep excerpts.
  const hydrateSourceText = useCallback(async (s: TutorNoteSource): Promise<string | null> => {
    if (s.content?.trim()) return s.content;
    if (!s.id || s.id.startsWith('attached:')) return s.excerpt ?? null;
    try {
      const { data } = await supabase
        .from('files')
        .select('extracted_text')
        .eq('id', s.id)
        .maybeSingle();
      const t = String((data as any)?.extracted_text || '').trim();
      return t ? t.slice(0, 8000) : (s.excerpt ?? null);
    } catch {
      return s.excerpt ?? null;
    }
  }, []);

  const sendAsk = (question: string) => {
    if (!askPopup || !question.trim() || isLoading) return;
    const followUp = buildQuoteFollowUp(askPopup.quote, question);
    setAskPopup(null);
    setAskDraft("");
    // forceSend: the quote routinely mentions "this image/diagram" — that
    // refers to conversation context, not a missing attachment.
    sendMessage(followUp, { forceSend: true });
  };

  // Web: show the Ask popup beside any text selected inside an AI bubble.
  // Dismissal is owned by the popup (overlay tap, Escape, scroll, send).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onMouseUp = (e: MouseEvent) => {
      if ((e.target as Element)?.closest?.('[data-testid="ask-semestra-popup"]')) return;
      const sel = window.getSelection();
      const text = sel?.toString() ?? '';
      if (!sel || sel.isCollapsed || text.trim().length < MIN_SELECTION_CHARS) return;
      const node = sel.anchorNode as Node | null;
      const el = node?.nodeType === 3 ? (node as ChildNode).parentElement : (node as Element | null);
      if (!el?.closest?.('[data-testid="ai-msg-bubble"]')) return;
      // Defer one frame: double-click word selection finalizes after mouseup.
      requestAnimationFrame(() => {
        try {
          const rect = window.getSelection()?.getRangeAt(0).getBoundingClientRect();
          if (!rect) return;
          openAsk(text, rect.left + rect.width / 2, rect.top);
        } catch {
          // Selection vanished mid-read — ignore.
        }
      });
    };
    document.addEventListener('mouseup', onMouseUp);
    return () => document.removeEventListener('mouseup', onMouseUp);
  }, []);

  const sendMessage = async (
    overrideText?: string,
    opts?: {
      skipUserMessage?: boolean;
      retryMessageIndex?: number;
      imageUri?: string;
      imageDataUrl?: string;
      /** Pre-resolved vision bytes (CAS / fallback resend) — skips fetching. */
      imageDataOverride?: string;
      /** Server-side image refs — the gateway resolves bytes itself. */
      imageRefs?: { bucket: string; path: string }[];
      historyOverride?: Message[];
      forceSaveUser?: boolean;
      forceSend?: boolean;
      /** Fallback resend after IMAGE_UNRESOLVED: usage already counted. */
      skipUsageCheck?: boolean;
      /** Internal: prevents fallback recursion. */
      __imageFallback?: boolean;
    },
  ) => {
    const gen = convoGenRef.current;
    const textContent = (overrideText || input).trim();
    const debugTurnId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    // Follow-up reference: the most recent photo sent in this conversation
    // (bounded to the last few turns) still rides along for questions like
    // "what about part 2?" — the composer chip clears on send (ChatGPT-style),
    // so the conversation history is the image context, not the chip.
    const recentConversationImage =
      [...messages].slice(-4).reverse().find(m => m.role === 'user' && m.imageUri)?.imageUri ?? null;
    const hasImage = !!pendingImage || !!opts?.imageUri || !!recentConversationImage;
    if (!textContent && !hasImage) return;
    if (isLoading) return;
    // Synchronous gate: setIsLoading is async state, so a second tap lands
    // before the first send flips it — without this, double Retry fires two
    // full sends (two AI bubbles, quota double-counted).
    if (sendLockRef.current) return;
    sendLockRef.current = true;
    setDanglingRetry(false);

    // Attach guard (Nov 5): "analyze this image…" with nothing attached is
    // almost always a tapped suggestion or a failed attach — never burn a
    // round trip on it. Offer the attach sheet, or send as plain text.
    const hasAttachment = hasImage || !!pendingFile;
    const imageRequestPattern = /\b(analy[sz]e?|describe|explain|solve|read)\b[^.!?]{0,60}\b(image|picture|photo|diagram|worksheet|screenshot)\b|\b(this|that|the)\s+(image|picture|photo|diagram|worksheet|screenshot)\b/i;
    if (!hasAttachment && !opts?.forceSend && imageRequestPattern.test(textContent)) {
      sendLockRef.current = false;
      Alert.alert(
        'No image attached',
        'You mentioned an image, but none is attached. Attach a photo first — or send anyway to describe it in words.',
        [
          { text: 'Attach', onPress: () => setShowAttachMenu(true) },
          { text: 'Send anyway', onPress: () => sendMessage(overrideText, { ...opts, forceSend: true }) },
        ],
      );
      return;
    }

    // Daily abuse caps (signed-in only — guests never reach the API).
    // Skipped on the IMAGE_UNRESOLVED fallback resend: that retry replaces a
    // round trip the server rejected before any model ran, so counting it
    // would double-charge one logical send.
    if (!opts?.skipUsageCheck && !isGuest && user?.id) {
      const msgGuard = await checkAndIncrementUsage(user.id, 'message');
      if (!msgGuard.allowed) {
        sendLockRef.current = false;
        Alert.alert('Daily limit reached', msgGuard.reason || 'Please try again tomorrow.');
        return;
      }
      if (hasImage) {
        const imgGuard = await checkAndIncrementUsage(user.id, 'image');
        if (!imgGuard.allowed) {
          sendLockRef.current = false;
          Alert.alert('Daily limit reached', imgGuard.reason || 'Please try again tomorrow.');
          return;
        }
      }
    }

    let activeMode = currentAIMode;

    const userText = textContent || "Please analyze this image and describe what you see.";
    debugAITutor("turn:start", {
      turnId: debugTurnId,
      query: userText,
      mode: currentAIMode,
      selectedModel: selectedModel ?? "auto",
      unitId: unitId ?? null,
      attachedImage: hasImage,
      attachedFile: pendingFile?.name ?? null,
      extractedDocumentChars: extractedPDFText?.length ?? 0,
      historyTurns: messages.length,
    });
    const skipUserMessage = !!opts?.skipUserMessage;
    const userMsg: Message = {
      role: "user",
      content: userText,
      timestamp: new Date(),
      imageUri: opts?.imageUri || pendingImage?.uri,
    };
    // Retry/edit callers pass the branch explicitly because setMessages is
    // asynchronous and this handler may still hold the previous transcript.
    const historyBase = opts?.historyOverride ?? messages;
    const baseMessages = opts?.retryMessageIndex === undefined
      ? historyBase
      : historyBase.slice(0, opts.retryMessageIndex);
    const priorMessages = skipUserMessage ? baseMessages.slice(0, -1) : baseMessages;
    const chatMessagesForPrompt = skipUserMessage ? baseMessages : [...baseMessages, userMsg];

    // ── Normal mode: fire LLM classification in parallel, don't block ────────
    let classifiedIntent: QueryIntent | undefined;
    let intentPromise: Promise<QueryIntent> | null = null;
    if (currentAIMode === 'normal' && textContent && !isGuest) {
      const history = priorMessages.slice(-5).map(m => ({
        role: m.role === "user" ? "user" : "assistant",
        content: m.content,
      }));
      intentPromise = classifyIntentWithLLM(textContent, history);
    }

    // ── Show user message + typing indicator IMMEDIATELY ──────────────────────
    if (!skipUserMessage) {
      setMessages(prev => [...prev, userMsg]);
    }
    // Retry / edit-prompt resends pass the already-updated branch as
    // historyOverride so the model never sees the discarded branch (and the
    // stale render-scope `messages` closure is not used).
    // In the skip path (essay confirm) the user message is already in `messages`
    const summaryHistory = skipUserMessage ? baseMessages : [...baseMessages, userMsg];
    setInput("");
    setMentionOpen(false);
    mentionOpenAtRef.current = -1;
    if (suggestionsTimerRef.current) clearTimeout(suggestionsTimerRef.current);
    suggestionsRef.current = [];
    setSuggestions([]);

    // Thinking state goes up BEFORE the persist/upload round trips: those can
    // take seconds on mobile data, and without this the send looks dead (user
    // message shown, no indicator, send locked). Every early return below
    // resets isLoading; the try/catch/finally covers the rest.
    setIsLoading(true);
    activeStreamTextRef.current = '';
    const streamControl = createStreamControl();
    streamControlRef.current = streamControl;

    // Vision routing for this send. Declared outside try so the catch block
    // can see whether we attempted a server-side ref (for CAS fallback).
    let imageData: string | undefined;
    let imageRefsToSend: { bucket: string; path: string }[] | undefined;
    // Notes injected into this send's prompt — stamped onto the AI bubble as
    // "Sources". Outside try so the stopped-partial save in catch sees it too.
    let consultedSources: TutorNoteSource[] = [];
    // Numbered, text-verified subset of consultedSources: the single list
    // behind prompt SOURCE blocks, chips, [N] markers and the sheet.
    let numberedSources: TutorNoteSource[] = [];
    // The whole send (persist, upload, context, stream) runs inside try so a
    // failure anywhere surfaces an error bubble and releases the send lock
    // via finally — instead of stranding the chat in a stuck "sending" state
    // (or failing silent, as context-build errors used to).
    // activeConvoId lives outside try: catch references it, and a const
    // declared inside try is invisible there.
    let activeConvoId: string | null = null;
    try {
    // Auth user first: everything below (persist, upload, context, stream)
    // shares this one validated session instead of shadowing outer `user`.
    const { data: { user } } = await supabase.auth.getUser();
    // R2: if a just-picked document is still extracting/indexing, wait for
    // it so this prompt carries the finished reference. The refs read below
    // (carry-along text, active attachments) carry values this render
    // closure predates.
    if (pendingExtractionRef.current) await pendingExtractionRef.current.catch(() => {});
    // Fresh post-await values: this render closure predates extraction
    // finishing, so state alone would read a stale null. The pendingFile gate
    // keeps a removed document's text from leaking back into the carry-along
    // (removal clears pendingFile + extractedPDFText together).
    const carryAlongDocText = pendingFile
      ? (extractedPDFText ?? latestExtractedDocTextRef.current)
      : extractedPDFText;
    const hasActiveAttachments = activeAttachmentsRef.current.length > 0;
    // ── Persist user message to Supabase ──────────────────────────────────────
    activeConvoId = await ensureConversation(userText);
    // Bind reference attachments that were created before this conversation
    // existed (attached from a fresh chat) so they restore on next load.
    if (activeConvoId && activeAttachmentsRef.current.some((a) => !a.conversationId)) {
      const unbound = activeAttachmentsRef.current.filter((a) => !a.conversationId);
      setActiveAttachments((prev) =>
        prev.map((a) => (a.conversationId ? a : { ...a, conversationId: activeConvoId })),
      );
      void Promise.allSettled(
        unbound.map((a) => AIAttachmentService.bindToConversation(a.id, activeConvoId as string)),
      );
    }
    // Back up a freshly picked image to durable storage so it survives
    // reloads (local cache URIs do not). Already-remote URIs (retries)
    // need no upload. Failures keep the local URI — this-session display
    // still works, only reload durability is lost.
    let durableImageUri = userMsg.imageUri;
    const uploadCandidate =
      pendingImage?.uri && !pendingImage.uri.startsWith('http') ? pendingImage.uri : null;
    if (uploadCandidate && user?.id && activeConvoId) {
      try {
        durableImageUri = await uploadTutorImage(user.id, activeConvoId, uploadCandidate);
        const swapped = durableImageUri;
        setMessages((prev) => prev.map((m) => (m === userMsg ? { ...m, imageUri: swapped } : m)));
        // Keep the photo attached as a reference for follow-up questions —
        // swap to the durable URI so later turns don't re-upload it.
        setPendingImage((prev) => (prev && prev.uri === uploadCandidate ? { ...prev, uri: swapped } : prev));
      } catch (e) {
        console.warn('[AITutor] Image backup upload failed; image will not survive reload:', e);
      }
    }
    if (!skipUserMessage || opts?.forceSaveUser) {
      await saveMessageToSupabase('user', userText, activeConvoId, durableImageUri);
    }

    const imageSnapshot = pendingImage || (opts?.imageUri
      ? { uri: opts.imageUri, name: 'retry-image', size: 0, mimeType: 'image/jpeg' }
      : recentConversationImage
        ? { uri: recentConversationImage, name: 'conversation-image', size: 0, mimeType: 'image/jpeg' }
        : null);
    // ChatGPT-style: the composer chip clears once the message is sent —
    // the photo lives on in the conversation (user message thumbnail + the
    // recentConversationImage fallback above keeps it riding along for
    // follow-up questions). Remove via the chip × only BEFORE sending.
    setPendingImage(null);
    // (isLoading + streamControl were armed above, before the upload.)
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    // ── Image mode: generate a visual instead of streaming text ─────────────
    // Explicit mode wins; otherwise auto-detect ("generate an image/poster")
    // unless the user attached a photo (that's analysis, not creation).
    const autoImage = !hasImage && isImageGenerationRequest(userText);
    if (autoImage && currentAIMode !== 'image') setCurrentAIMode('image');
    if ((currentAIMode === 'image' || autoImage) && !hasImage) {
      if (isGuest) {
        Alert.alert('Sign in required', 'Image generation needs an account so your gallery saves across devices.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Create free account', onPress: () => router.push('/auth?mode=signup') },
        ]);
        setIsLoading(false);
        sendLockRef.current = false;
        return;
      }
      try {
        const gen = await ImageService.generate(userText.slice(0, 500), '1024x1024');
        const aiMsg: Message = {
          role: 'ai',
          content: `Here's your image for "${userText.slice(0, 80)}". Tweak the description and ask again for variations.`,
          timestamp: new Date(),
          imageUri: gen.imageUrl,
        };
        setMessages((prev) => [...prev, aiMsg]);
        await saveMessageToSupabase('ai', aiMsg.content, activeConvoId, aiMsg.imageUri);
        maybeUpdateSummary([...summaryHistory, aiMsg], activeConvoId);
      } catch (e: any) {
        const aiMsg: Message = {
          role: 'ai',
          content: `I couldn't generate that image: ${e?.message || 'please try again.'}`,
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, aiMsg]);
        setIsLoading(false);
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
        return;
      }
      setIsLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
      return;
    }

    // ── Wait for intent classification (non-blocking for most cases) ──────────
    if (intentPromise) {
      try {
        classifiedIntent = await intentPromise;
        const routedMode = intentToAIMode(classifiedIntent);
        if (routedMode === 'essay') {          // Essay mode: show modal, keep user message visible
          pendingEssayQueryRef.current = userText;
          setCurrentAIMode('essay');
          setShowEssayModal(true);
          setEssayPageInput(String(essayPages));
          setIsLoading(false);
          // Remove the empty AI placeholder that was about to be added
          return;
        } else if (routedMode === 'thinking') {
          activeMode = 'thinking';
          setCurrentAIMode('thinking');
        } else if (routedMode === 'slides' || routedMode === 'report') {
          // Canvas artifact modes: one-shot generation, then back to normal.
          activeMode = routedMode as AIMode;
          setCurrentAIMode(routedMode as AIMode);
        }
      } catch { /* fall back to normal mode */ }
    }

    const isQuizQuestionRequest = (classifiedIntent === 'quiz' || isExplicitQuizRequest(userText))
      && !userText.toLowerCase().startsWith('my answers:');
    const isQuizTurn = classifiedIntent === 'quiz'
      || isExplicitQuizRequest(userText)
      || userText.toLowerCase().startsWith('my answers:');

    // (inside the try opened above; `user` was fetched at its top)
      if (!user) {
        setMessages(prev => [...prev, { role: "ai", content: buildGuestTutorResponse(userText), timestamp: new Date() }]);
        return;
      }

      // Handle essay mode with streaming
      // ── Canvas artifact modes: build slides / report, not chat text ──────
      if (activeMode === 'slides' || activeMode === 'report') {
        if (isGuest) {
          setMessages(prev => [...prev, {
            role: "ai",
            content: `I can build that ${activeMode === 'slides' ? 'slide deck' : 'report'} once you sign in — guest mode is for browsing. Sign in, then ask again.`,
            timestamp: new Date(),
          }]);
          setIsLoading(false);
          return;
        }
        await generateArtifactMessage(userText, activeMode, activeConvoId, summaryHistory);
        return;
      }
      if (activeMode === 'essay') {
        setIsEssayStreaming(true);
        setStreamingEssayText('');

        let extraContext: Record<string, any> = {};
        const tutorContext = await buildAITutorContext(user.id, userText, unitId);

        // Handle @ mentions for document context
        const mentionedFiles = userFiles.filter(f => userText.includes(f.label));
        const hasExplicitFileContext = mentionedFiles.length > 0 || !!carryAlongDocText || hasActiveAttachments;
        let mentionedSources: { id: string; title: string; excerpt?: string }[] = [];
        let mentionedEvidence: SourceEvidence[] = [];
        if (mentionedFiles.length > 0) {
          const fetched = await fetchMentionedFileBlocks(mentionedFiles, unitId);
          if (fetched.blocks.length > 0) extraContext.retrievedContext = fetched.blocks.join("\n---\n");
          mentionedSources = fetched.sources;
          mentionedEvidence = fetched.evidence;
          debugAITutor("essay:mentioned-files", {
            turnId: debugTurnId,
            requested: mentionedFiles.map((file: any) => ({ id: file.id, title: file.label })),
            resolved: mentionedSources.map((source) => ({ id: source.id, title: source.title, excerpt: source.excerpt?.slice(0, 320) })),
            retrievedContextChars: String(extraContext.retrievedContext || "").length,
          });
        }
        // The attached note/PDF must ride along in normal & essay chat — runs
        // whether or not anything was @-mentioned. (It previously sat INSIDE
        // the mentionedFiles block, so an attached note without an @-mention
        // was silently dropped from the prompt.)
        // Persistent attachments: the capped reference text always rides
        // along (cache → chunkContext fallback); RAG retrieval only adds
        // focused excerpts. The local carry-along covers pre-indexing and
        // guest flows, and is suppressed while attachments are active so the
        // same document is never double-sent.
        const attachmentContext = await buildAttachmentContext(userText);
        if (attachmentContext.docBlock) {
          extraContext.retrievedContext = extraContext.retrievedContext
            ? `${extraContext.retrievedContext}\n---\n${attachmentContext.docBlock}`
            : attachmentContext.docBlock;
        }
        if (carryAlongDocText && !hasActiveAttachments) {
          const docBlock = `File: ${pendingFile?.name || "attached document"}\nContent:\n${carryAlongDocText}`;
          extraContext.retrievedContext = extraContext.retrievedContext
            ? `${extraContext.retrievedContext}\n---\n${docBlock}`
            : docBlock;
        }
        consultedSources = collectNoteSources({
          mentioned: mentionedSources,
          attached: carryAlongDocText && !hasActiveAttachments
            ? {
                id: `attached:${pendingFile?.name || "attached document"}`,
                title: pendingFile?.name || "attached document",
                excerpt: toExcerpt(carryAlongDocText),
              }
            : null,
          // Explicitly attached/@-mentioned files are the intended evidence;
          // don't pad their source list with automatic vault matches.
          vault: hasExplicitFileContext ? [] : tutorContext.vaultSources,
        });

        debugAITutor("essay:sources-for-prompt", {
          turnId: debugTurnId,
          sources: debugSourceRows(consultedSources),
          retrievedContextChars: String(extraContext.retrievedContext || "").length,
          researchSources: selectedEssaySourcesRef.current.map((source) => ({
            title: source.title,
            url: source.url,
          })),
        });
        // Injected texts the essay attribution gate verifies against.
        const consultedEvidence: SourceEvidence[] = [
          ...mentionedEvidence,
          ...(carryAlongDocText && !hasActiveAttachments
            ? [{ id: `attached:${pendingFile?.name || "attached document"}`, text: carryAlongDocText }]
            : []),
          ...tutorContext.vaultSources
            .filter((s) => !!s.excerpt)
            .map((s) => ({ id: s.id, text: s.excerpt as string })),
        ];

        const conversationHistory = priorMessages.slice(-30).map(m => ({ role: m.role === "user" ? "user" : "assistant", content: m.content }));
        const currentConvo = conversations.find(c => c.id === (activeConvoId || conversationId));
        const memoryContext = await getMemoryContext();
        const context = {
          currentUnit: unitId || "main_dashboard",
          unitName: unitName || selectedCourse?.name || "Main Dashboard",
          courseName: tutorContext.academicContext?.courseName || selectedCourse?.name,
          searchScope: ["notifications", "notes", "pdfs", "assignments"],
          conversationHistory,
          conversationSummary: currentConvo?.summary,
          vaultContext: hasExplicitFileContext ? undefined : tutorContext.vaultContext,
          academicContext: tutorContext.academicContext,
          units: tutorContext.units,
          announcements: tutorContext.announcements,
          notifications: tutorContext.notifications,
          query: userText,
          essayPages,
          researchSources: selectedEssaySourcesRef.current,
          persona: memoryContext.persona,
          memory: memoryContext.memory,
          customInstructions: memoryContext.customInstructions,
          ...extraContext,
        };

        debugAITutor("essay:request-context", {
          turnId: debugTurnId,
          query: userText,
          pages: essayPages,
          historyTurns: conversationHistory.length,
          tutorSources: debugSourceRows(consultedSources),
          vaultContextChars: String(context.vaultContext || "").length,
          retrievedContextChars: String(extraContext.retrievedContext || "").length,
          researchSourceCount: selectedEssaySourcesRef.current.length,
        });

        // Add a streaming message placeholder
        setMessages(prev => [...prev, { role: "ai", content: "", timestamp: new Date() }]);

        // Start video suggestion in parallel with streaming
        const videosPromise = suggestVideos(userText).catch((error) => {
          console.error("[AITutor] Essay video suggestions failed:", error);
          return [] as YouTubeVideo[];
        });

        // Stream the essay
        let fullEssayText = '';
        await queryEssayStream(userText, context, essayPages, (chunk) => {
          if (!chunk.done && chunk.data) {
            fullEssayText += chunk.data;
            setStreamingEssayText(fullEssayText);
            // Update the last message with streaming content
            setMessages(prev => { if (convoGenRef.current !== gen) return prev;               const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
                updated[lastIdx] = { ...updated[lastIdx], content: fullEssayText };
              }
              return updated;
            });
          }
        });

        setIsEssayStreaming(false);
        setStreamingEssayText('');

        const essayCitationNumbers = citationNumbersIn(fullEssayText);
        debugAITutor("essay:response-citations", {
          turnId: debugTurnId,
          citedNumbers: essayCitationNumbers,
          matchingTutorSources: essayCitationNumbers.map((number) => ({
            number,
            source: consultedSources[number - 1]
              ? { id: consultedSources[number - 1].id, title: consultedSources[number - 1].title, via: consultedSources[number - 1].via }
              : null,
          })),
          responsePreview: fullEssayText.slice(0, 700),
        });

        const videos = await videosPromise;
        // Attribution gate (strict: essays carry no [N] markers): chips keep
        // only notes the final text demonstrably draws on.
        const verifiedSources = verifyNoteSources(fullEssayText, consultedSources, consultedEvidence);
        setMessages(prev => {           const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
            updated[lastIdx] = { ...updated[lastIdx], content: fullEssayText, videos: videos.length > 0 ? videos : undefined, ...(verifiedSources.length > 0 ? { sources: verifiedSources } : {}) };
          }
          return updated;
        });

        setCompletedEssayText(fullEssayText);
        setCompletedEssayTopic(userText);
        openEssayInCanvas(fullEssayText, userText);

        await saveMessageToSupabase('ai', fullEssayText, activeConvoId, undefined, verifiedSources);
        maybeUpdateSummary([...summaryHistory, { role: 'ai', content: fullEssayText, timestamp: new Date() }], activeConvoId);
        maybeRetitleConversation([...summaryHistory, { role: 'ai', content: fullEssayText, timestamp: new Date() }], activeConvoId);
      } else {
        // Normal (non-essay) flow
        let extraContext: Record<string, any> = {};
        const tutorContext = await buildAITutorContext(user.id, userText, unitId);

        const mentionedFiles = userFiles.filter(f => userText.includes(f.label));
        const hasExplicitFileContext = mentionedFiles.length > 0 || !!carryAlongDocText || hasActiveAttachments;
        let mentionedSources: { id: string; title: string; excerpt?: string }[] = [];
        if (mentionedFiles.length > 0) {
          const fetched = await fetchMentionedFileBlocks(mentionedFiles, unitId);
          if (fetched.blocks.length > 0) extraContext.retrievedContext = fetched.blocks.join("\n---\n");
          mentionedSources = fetched.sources;
          debugAITutor("sources:mentioned-files", {
            turnId: debugTurnId,
            requested: mentionedFiles.map((file: any) => ({ id: file.id, title: file.label })),
            resolved: mentionedSources.map((source) => ({ id: source.id, title: source.title, excerpt: source.excerpt?.slice(0, 320) })),
            retrievedContextChars: String(extraContext.retrievedContext || "").length,
          });
        }
        // The attached note/PDF must ride along in normal & essay chat — runs
        // whether or not anything was @-mentioned. (It previously sat INSIDE
        // the mentionedFiles block, so an attached note without an @-mention
        // was silently dropped from the prompt.)
        // Persistent attachments: the capped reference text always rides
        // along (cache → chunkContext fallback); RAG retrieval only adds
        // focused excerpts. The local carry-along covers pre-indexing and
        // guest flows, and is suppressed while attachments are active so the
        // same document is never double-sent.
        const attachmentContext = await buildAttachmentContext(userText);
        if (attachmentContext.docBlock) {
          extraContext.retrievedContext = extraContext.retrievedContext
            ? `${extraContext.retrievedContext}\n---\n${attachmentContext.docBlock}`
            : attachmentContext.docBlock;
        }
        if (carryAlongDocText && !hasActiveAttachments) {
          const docBlock = `File: ${pendingFile?.name || "attached document"}\nContent:\n${carryAlongDocText}`;
          extraContext.retrievedContext = extraContext.retrievedContext
            ? `${extraContext.retrievedContext}\n---\n${docBlock}`
            : docBlock;
        }
        // Unified answer sources (NotebookLM-style): ONE list numbers the
        // prompt's SOURCE blocks AND backs the chips + [N] taps, so chips,
        // markers and sheet can never disagree. Attached doc first (explicit
        // intent), then @-mentioned files, then query-ranked vault notes —
        // each with FULL text, not the titles-only blob.
        consultedSources = [];
        try {
          if (attachmentContext.sources.length > 0) {
            consultedSources.push(...attachmentContext.sources);
          }
          if (carryAlongDocText && !hasActiveAttachments) {
            const attachedName = (pendingFile?.name || 'Attached document').slice(0, 120);
            consultedSources.push({
              id: `attached:${attachedName}`,
              title: attachedName,
              excerpt: toExcerpt(carryAlongDocText),
              content: carryAlongDocText.slice(0, 8000),
              via: 'attached',
            });
          }
          const pinnedIds = mentionedFiles.map((f: any) => String(f.id));
          const noteSources = extractedPDFText && pinnedIds.length === 0
            ? []
            : await fetchNoteSourcesForQuery({
                userId: user.id,
                query: userText,
                unitId: unitId || null,
                pinnedFileIds: pinnedIds,
                limit: 5,
              });
          debugAITutor("sources:retrieval-results", {
            turnId: debugTurnId,
            pinnedFileIds: pinnedIds,
            rankedResults: noteSources.map((source) => ({
              id: source.id,
              title: source.title,
              pinned: source.pinned,
              contentChars: source.content.length,
              excerpt: source.content.replace(/\s+/g, " ").slice(0, 320),
            })),
            tutorContextFallback: (tutorContext.vaultSources || []).map((source: any) => ({
              id: source.id,
              title: source.title,
              excerpt: source.excerpt?.slice(0, 320),
            })),
          });
          const normalizeTitle = (t: string) =>
            t.toLowerCase()
              .replace(/\.(pdf|docx|txt)$/, '')
              .replace(/\bnotes?\b/g, '')
              .replace(/[^a-z0-9]+/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
          const seenTitles = new Set(
            consultedSources.map((s) => normalizeTitle(s.title)),
          );
          const seenIds = new Set(consultedSources.map((s) => s.id));
          for (const ns of noteSources) {
            if (consultedSources.length >= TUTOR_NOTE_SOURCE_LIMIT) break;
            const key = normalizeTitle(ns.title);
            if (!key || seenTitles.has(key) || seenIds.has(ns.id)) continue;
            seenTitles.add(key);
            seenIds.add(ns.id);
            consultedSources.push({
              id: ns.id,
              title: ns.title,
              excerpt: toExcerpt(ns.content),
              content: ns.content,
              via: ns.pinned ? 'mention' : 'vault',
            });
          }
          // Semantic hits the ranker missed still ride along (thin excerpt;
          // the sheet lazy-loads their full text on tap by file id).
          // Title-deduped too: the same note under a slightly different
          // title ("X Notes" vs "X") must not appear twice.
          for (const vs of hasExplicitFileContext ? [] : tutorContext.vaultSources || []) {
            if (consultedSources.length >= TUTOR_NOTE_SOURCE_LIMIT) break;
            if (!vs || seenIds.has(String(vs.id))) continue;
            const vkey = normalizeTitle(String(vs.title || ''));
            if (vkey && seenTitles.has(vkey)) continue;
            seenIds.add(String(vs.id));
            if (vkey) seenTitles.add(vkey);
            consultedSources.push({
              id: String(vs.id),
              title: String(vs.title || 'Untitled note').slice(0, 120),
              excerpt: vs.excerpt,
              via: 'vault',
            });
          }
        } catch (e) {
          console.warn('[AITutor] Answer sources failed (non-fatal):', (e as Error)?.message);
          debugAITutor("sources:retrieval-error", {
            turnId: debugTurnId,
            message: (e as Error)?.message ?? String(e),
          });
          consultedSources = [];
        }

        // Single source of truth for numbering: drop anything with no
        // verifiable text so a [N] chip can never point at an empty source.
        // Prompt SOURCE blocks read this array in this order; the finalize
        // attribution gate then filters it to cited-and-verified, keeping
        // each source's original number in `n` (never renumbered).
        numberedSources = consultedSources.filter((s) =>
          (s.content ?? s.excerpt ?? '').trim(),
        );
        debugAITutor("sources:numbered-for-model", {
          turnId: debugTurnId,
          sources: debugSourceRows(numberedSources),
        });

        const conversationHistory = historyBase.slice(-30).map(m => ({
          role: m.role === "user" ? "user" : "assistant",
          content: m.role === 'ai' && (isQuizTurn || parseMCQ(m.content) !== null)
            ? sanitizeQuizResponse(m.content, false, quizBatchSize(m.content))
            : m.content,
        }));
        const safeSummaryHistory = isQuizTurn
          ? summaryHistory.map((message) => ({
            ...message,
            content: message.role === 'ai' && (isQuizTurn || parseMCQ(message.content) !== null)
              ? sanitizeQuizResponse(message.content, false, quizBatchSize(message.content))
              : message.content,
          }))
          : summaryHistory;
        const currentConvo = conversations.find(c => c.id === (activeConvoId || conversationId));
        const memoryContext = await getMemoryContext();
        const context = {
          currentUnit: unitId || "main_dashboard",
          unitName: unitName || selectedCourse?.name || "Main Dashboard",
          courseName: tutorContext.academicContext?.courseName || selectedCourse?.name,
          searchScope: ["notifications", "notes", "pdfs", "assignments"],
          conversationHistory,
          conversationSummary: (isQuizTurn || (!!currentConvo?.summary && parseMCQ(currentConvo.summary) !== null)) && currentConvo?.summary
            ? sanitizeQuizResponse(currentConvo.summary, false, quizBatchSize(currentConvo.summary))
            : currentConvo?.summary,
          vaultContext: hasExplicitFileContext ? undefined : tutorContext.vaultContext,
          citationSources: numberedSources.map((s) => ({ title: s.title, content: (s.content ?? s.excerpt ?? '').slice(0, 8000) })),
          academicContext: tutorContext.academicContext,
          units: tutorContext.units,
          announcements: tutorContext.announcements,
          notifications: tutorContext.notifications,
          query: userText,
          model: selectedModel ?? undefined,
          persona: memoryContext.persona,
          memory: memoryContext.memory,
          customInstructions: memoryContext.customInstructions,
          ...extraContext,
        };

        debugAITutor("turn:request-context", {
          turnId: debugTurnId,
          intent: classifiedIntent ?? null,
          activeMode,
          model: selectedModel ?? "auto",
          query: userText,
          unit: { id: unitId ?? null, name: unitName ?? selectedCourse?.name ?? "Main Dashboard" },
          historyTurns: conversationHistory.length,
          citationSourcesSent: debugSourceRows(numberedSources),
          legacyVaultContextChars: String(context.vaultContext || "").length,
          retrievedContextChars: String(extraContext.retrievedContext || "").length,
          imageAttached: !!imageSnapshot,
        });

        imageData = undefined;
        imageRefsToSend = undefined;
        if (imageSnapshot) {
          // A "successful" fetch can still be junk: evicted cache files and
          // error pages (e.g. R2 XML) encode to tiny-but-truthy data URLs that
          // sail through as image/jpeg while containing zero image — the
          // model then sees nothing and asks for "a bit more to go on".
          // Real compressed photos are hundreds of KB; anything under ~2KB
          // of payload is garbage. Validator lives in lib/tutor-image so the
          // CAS layer shares the exact same check.
          const cached = imageDataCacheRef.current;
          const storedRef = refFromPublicUrl(opts?.imageUri);
          if (opts?.imageDataOverride && isUsableImageDataUrl(opts.imageDataOverride)) {
            // A-fallback resend: verified local bytes, skip every fetch.
            imageData = opts.imageDataOverride;
          } else if (storedRef && !opts?.__imageFallback) {
            // B-primary: server resolves the stored bytes itself. No client
            // download, no CORS, no edge cache involved at all.
            imageRefsToSend = [storedRef];
          } else if (opts?.imageDataUrl && isUsableImageDataUrl(opts.imageDataUrl)) {
            // Legacy retry path: exact bytes from the original send — no fetch.
            imageData = opts.imageDataUrl;
            imageDataCacheRef.current = { uri: imageSnapshot.uri, dataUrl: imageData };
            void casPutFromDataUrl(imageSnapshot.uri, imageData);
          } else if (cached && cached.uri === imageSnapshot.uri && isUsableImageDataUrl(cached.dataUrl)) {
            imageData = cached.dataUrl;
            void casPutFromDataUrl(imageSnapshot.uri, imageData);
          } else {
            try {
              // lib/tutor-image: canvas-compressed on web, manipulator-sized
              // on native (previously raw full-res here — the photo freeze).
              // Explicit 1024/0.8 keeps the long-standing vision payload size.
              const built = await compressImageToDataUrl(imageSnapshot.uri, 1024, 0.8);
              if (isUsableImageDataUrl(built)) {
                imageData = built;
                imageDataCacheRef.current = { uri: imageSnapshot.uri, dataUrl: built };
                void casPutFromDataUrl(imageSnapshot.uri, built);
              } else {
                console.warn('[AITutor] Image payload unusable (empty/junk bytes) for uri:', imageSnapshot.uri);
              }
            } catch (e) { console.error("[AITutor] Image compression failed:", e); }
          }
          if (imageData) {
            // Stamp the bytes onto the user bubble so any later retry reads
            // them from state instead of re-fetching the URI. Match by
            // object (fresh send) or by uri (retry — the original bubble was
            // swapped to the remote URL after upload).
            const du = imageData;
            const targetUri = imageSnapshot.uri;
            setMessages(prev => prev.map(m => (m === userMsg || (m.role === 'user' && m.imageUri === targetUri) ? { ...m, imageDataUrl: du } : m)));
          }
        }

        // Never answer blind: an image send with neither server ref nor
        // vision bytes used to go out text-only and the model confidently
        // answered the wrong thing ("I need a bit more to go on").
        if (hasImage && !imageData && !imageRefsToSend) {
          setIsLoading(false);
          sendLockRef.current = false;
          setMessages(prev => [...prev, { role: "ai", content: "I couldn't reload your attached image for this send — please attach it again and resend.", timestamp: new Date(), failed: true }]);
          return;
        }

        // Crisis intervention check — display support resources before AI response
        const crisisMsg = getCrisisInterventionMessage(userText);
        if (crisisMsg) {
          setMessages(prev => [...prev, { role: "ai", content: crisisMsg, timestamp: new Date() }]);
        }

        // Add placeholder AI message for streaming
        setMessages(prev => [...prev, { role: "ai", content: "", timestamp: new Date() }]);

        // Start video suggestions in parallel (non-blocking)
        const videosPromise = suggestVideos(userText).catch(() => [] as YouTubeVideo[]);

        // Stream the AI response with progressive text display
        let streamedText = "";
        setStreamReasoning(null);
        const aiResponse = await queryAIStream(userText, context, (chunk) => {
          // gpt-6 tutor: reasoning summary streams BEFORE the answer — show it
          // in the thinking bubble, never append it to the reply.
          if ((chunk as any).reasoning) {
            if (chunk.data) {
              setStreamReasoning(prev => ((prev ?? "") + chunk.data).slice(-1500));
            }
            return;
          }
          if (!chunk.done && chunk.data) {
            streamedText += chunk.data;
            activeStreamTextRef.current = streamedText;
            if (!isQuizTurn) {
              // Gate the expensive quiz parse/sanitize behind one cheap test:
              // ordinary replies skip 3 full-text parses per chunk (and the
              // batch size is computed once, not twice). Never under-fires —
              // see maybeHasQuiz.
              let safeStream = streamedText;
              if (maybeHasQuiz(streamedText)) {
                const batch = quizBatchSize(streamedText);
                if (parseMCQ(streamedText, batch)) {
                  safeStream = sanitizeQuizResponse(streamedText, false, batch);
                }
              }
                setMessages(prev => { if (convoGenRef.current !== gen) return prev;               const updated = [...prev];
                const lastIdx = updated.length - 1;
                if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
                  updated[lastIdx] = { ...updated[lastIdx], content: safeStream };
                }
                return updated;
              });
              // Throttled follow-bottom (a raw scrollToEnd per chunk used to
              // hammer the UI thread dozens of times per second).
              requestAutoscroll();
            }
          }
        }, imageData, classifiedIntent, streamControl, imageRefsToSend);

        const safeAIResponse = sanitizeTutorFinalResponse(aiResponse, isQuizTurn, isQuizQuestionRequest, quizBatchSize(aiResponse));
        // Naive marker scan for diagnostics only (keeps out-of-range slips
        // visible); the attribution gate below uses extractCitedNumbers.
        const debugCitedNumbers = citationNumbersIn(safeAIResponse);
        const responseSourceMentions = numberedSources
          .filter((source) => source.title && safeAIResponse.toLowerCase().includes(source.title.toLowerCase()))
          .map((source) => ({ id: source.id, title: source.title, via: source.via }));
        debugAITutor("turn:response-sources", {
          turnId: debugTurnId,
          responsePreview: safeAIResponse.slice(0, 900),
          citedNumbers: debugCitedNumbers,
          citations: debugCitedNumbers.map((number) => ({
            number,
            source: numberedSources[number - 1]
              ? { id: numberedSources[number - 1].id, title: numberedSources[number - 1].title, via: numberedSources[number - 1].via }
              : null,
          })),
          titleMentions: responseSourceMentions,
          availableSources: debugSourceRows(numberedSources),
        });
        // Quiz shortfall detection: student asked for N, model emitted fewer.
        // Stamp the request on the bubble so it can offer a one-tap continue
        // instead of leaving the student to retype the ask.
        const requestedQuizCount = isQuizQuestionRequest
          ? extractRequestedCount(userText) ?? undefined
          : undefined;
        const emittedQuizCount = requestedQuizCount != null
          ? countQuestionHeaders(safeAIResponse)
          : 0;
        const quizShortfall =
          requestedQuizCount != null &&
          requestedQuizCount > 1 &&
          emittedQuizCount > 0 &&
          emittedQuizCount < requestedQuizCount
            ? requestedQuizCount
            : undefined;
        // Attribution gate: chips keep only cited [N] backed by a quotable
        // phrase; dead markers are stripped so every marker opens a real
        // chip. Numbers stay stable via source.n (no renumbering).
        const citedNumbers = extractCitedNumbers(safeAIResponse, numberedSources.length);
        const verifiedSources = verifyNoteSources(safeAIResponse, numberedSources, undefined, new Set(citedNumbers));
        const validN = new Set(verifiedSources.flatMap((s) => (typeof s.n === 'number' ? [s.n] : [])));
        const citedText = stripDeadMarkers(safeAIResponse, validN, numberedSources.length);
        if (citedNumbers.length !== validN.size) {
          console.warn(`[AITutor] Citations filtered: cited [${citedNumbers.join(',')}] → verified [${[...validN].sort((a, b) => a - b).join(',')}]`);
        }
        // Add videos to the final message
        const videos = await videosPromise;
        setMessages(prev => {           const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
            updated[lastIdx] = {
              ...updated[lastIdx],
              content: citedText,
              videos: videos.length > 0 ? videos : undefined,
              ...(quizShortfall ? { requestedQuizCount: quizShortfall } : {}),
              ...(verifiedSources.length ? { sources: verifiedSources } : {}),
            };
          }
          return updated;
        });

        await saveMessageToSupabase('ai', citedText, activeConvoId, undefined, verifiedSources).then((rowId) => attachIdToLastAi(rowId, gen));
        maybeUpdateSummary([...safeSummaryHistory, { role: 'ai', content: citedText, timestamp: new Date() }], activeConvoId);
        maybeRetitleConversation([...safeSummaryHistory, { role: 'ai', content: citedText, timestamp: new Date() }], activeConvoId);
      }
    } catch (error: any) {
      // Stopping is intentional: keep the partial reply, flag it, and save
      // it so reloads show what actually streamed.
      if (streamControl.aborted) {
        const partial = activeStreamTextRef.current?.trim();
        if (partial && convoGenRef.current === gen) {
          const stoppedContent = `${partial}\n\n⏹ Stopped.`;
          const citedNumbers = extractCitedNumbers(stoppedContent, numberedSources.length);
          const verifiedSources = verifyNoteSources(stoppedContent, numberedSources, undefined, new Set(citedNumbers));
          const validN = new Set(verifiedSources.flatMap((s) => (typeof s.n === 'number' ? [s.n] : [])));
          const citedText = stripDeadMarkers(stoppedContent, validN, numberedSources.length);
          setMessages(prev => {
            const updated = [...prev];
            const lastIdx = updated.length - 1;
            if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
              updated[lastIdx] = { ...updated[lastIdx], content: citedText, stopped: true, ...(verifiedSources.length ? { sources: verifiedSources } : {}) };
            }
            return updated;
          });
          const partialId = await saveMessageToSupabase('ai', citedText, activeConvoId, undefined, verifiedSources);
          attachIdToLastAi(partialId, gen);
        }
      } else if (
        !opts?.__imageFallback &&
        imageRefsToSend?.length &&
        (isImageUnresolvedError(error) || classifyAIError(error) === 'network' || classifyAIError(error) === 'timeout')
      ) {
        // Server-side ref resolution failed (deleted/moved object) or the
        // request never left the device (offline) — fall back to verified
        // local bytes once. Usage already counted; skip the guards on resend.
        const cached = await casGet(imageRefsToSend[0].bucket, imageRefsToSend[0].path);
        if (cached && isUsableImageDataUrl(cached)) {
          console.log('[AITutor] Image ref unresolvable, retrying with local bytes');
          sendLockRef.current = false;
          setIsLoading(false);
          return sendMessage(overrideText, {
            ...opts,
            skipUsageCheck: true,
            __imageFallback: true,
            imageDataOverride: cached,
          });
        }
        console.error("[AITutor] AI request failed:", error);
        const errorText = "Sorry, I encountered an error. Please try again.";
        setMessages(prev => {         const updated = [...prev];
          const lastIdx = updated.length - 1;
          // Replace the empty typing placeholder if it's still the last bubble
          // (otherwise the user sees an empty bubble followed by the error).
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai' && !updated[lastIdx].content) {
            updated[lastIdx] = { ...updated[lastIdx], content: errorText, failed: true };
            return updated;
          }
          return [...updated, { role: "ai", content: errorText, timestamp: new Date(), failed: true }];
        });
      } else {
        // Persist/upload/context/stream failure that isn't a stop or an image
        // fallback: surface a retryable bubble instead of failing silent
        // (context-build errors used to vanish here, leaving a stuck spinner).
        console.error("[AITutor] AI request failed:", error);
        const errorText = "Sorry, I encountered an error. Please try again.";
        setMessages(prev => {
          if (convoGenRef.current !== gen) return prev;
          const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai' && !updated[lastIdx].content) {
            updated[lastIdx] = { ...updated[lastIdx], content: errorText, failed: true };
            return updated;
          }
          return [...updated, { role: "ai", content: errorText, timestamp: new Date(), failed: true }];
        });
      }
    } finally {
      streamControlRef.current = null;
      setIsLoading(false);
      sendLockRef.current = false;
      setIsEssayStreaming(false);
      setStreamReasoning(null);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    }
  };
  // Keep ref in sync so memo rows can call the latest sendMessage without
  // capturing input in their deps (stable callbacks during typing).
  sendMessageRef.current = sendMessage;

  // ── Canvas generation: slides / report → artifact + Canvas auto-open ────
  // One-shot modes: the user bubble is already appended; this appends a
  // placeholder AI message, replaces it with intro + fenced payload (which
  // persists via Supabase and re-renders as a card on reload), then opens
  // Canvas. Mode resets to normal so follow-ups chat normally.
  const generateArtifactMessage = async (
    userText: string,
    mode: 'slides' | 'report',
    activeConvoId: string | null,
    summaryHistory: Message[],
  ) => {
    try {
      setMessages(prev => [...prev, { role: "ai", content: "", timestamp: new Date() }]);

      const finishWith = async (content: string, artifact: Artifact) => {
        setMessages(prev => {           const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai' && !updated[lastIdx].content) {
            updated[lastIdx] = { ...updated[lastIdx], content, artifact };
          } else {
            updated.push({ role: 'ai', content, timestamp: new Date(), artifact });
          }
          return updated;
        });
        setCanvasArtifact(artifact);
        await saveMessageToSupabase('ai', content, activeConvoId);
        maybeUpdateSummary([...summaryHistory, { role: 'ai', content, timestamp: new Date() }], activeConvoId);
        maybeRetitleConversation([...summaryHistory, { role: 'ai', content, timestamp: new Date() }], activeConvoId);
      };

        const topic = extractReportTopic(userText);
        const res = await simpleFreeAI.chatCompletion(
          [
            { role: 'system', content: 'You output only the requested Markdown report, nothing else.' },
            { role: 'user', content: buildReportPrompt(topic, unitName ? `Course/unit: ${unitName}` : undefined) },
          ],
          'report',
          { temperature: 0.5, maxTokens: 7000 },
        );
        let body = typeof res === 'string' ? res : (res as any)?.choices?.[0]?.message?.content || (res as any)?.content || '';
        body = body.replace(/^```(?:markdown|md)?\s*\n/i, '').replace(/\n```\s*$/, '').trim();
        if (!body) throw new Error('empty report');
        const titleLine = body.split('\n').find((l) => l.trim().startsWith('#'));
        const title = (titleLine ? titleLine.replace(/^#+\s*/, '').trim() : topic).slice(0, 120) || topic;
        const artifact = makeArtifact('document', title, { flavor: 'report', title, body, topic });
        const content = `Your report on **${topic}** is ready — open it in Canvas to read or export as PDF / Word.\n${encodeReportBlock(body)}`;
        await finishWith(content, artifact);

    } catch (e) {
      console.error('[AITutor] artifact generation failed:', e);
      const errorText = "I couldn't build that report just now — please try again or rephrase the topic.";
      setMessages(prev => {         const updated = [...prev];
        const lastIdx = updated.length - 1;
        if (lastIdx >= 0 && updated[lastIdx].role === 'ai' && !updated[lastIdx].content) {
          updated[lastIdx] = { ...updated[lastIdx], content: errorText };
          return updated;
        }
        return [...updated, { role: "ai", content: errorText, timestamp: new Date() }];
      });
    } finally {
      setCurrentAIMode('normal');
      setIsLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    }
  };

  // MessageRow prop — latest-refs keep its identity stable across stream
  // chunks so memoized history rows skip re-rendering (see refs above).
  const retryAIMessage = useCallback((aiMessageIndex: number, modifier?: "longer" | "shorter" | "think") => {
    if (isLoadingRef.current) return;
    const current = messagesRef.current;
    setRetryMenuIndex(null);
    let userText = "";
    let imageUri: string | undefined;
    let imageDataUrl: string | undefined;
    for (let j = aiMessageIndex - 1; j >= 0; j--) {
      if (current[j].role === "user") {
        userText = current[j].content;
        imageUri = current[j].imageUri;
        imageDataUrl = current[j].imageDataUrl;
        break;
      }
    }
    if (!userText) return;
    const suffix =
      modifier === "longer" ? "\n\n[Give a more detailed, in-depth response.]" :
      modifier === "shorter" ? "\n\n[Give a shorter, more concise response.]" :
      modifier === "think" ? "\n\n[Think step by step and give a thorough, well-reasoned response.]" :
      "";
    const base = sliceBefore(current, aiMessageIndex);
    setMessages(base);
    sendMessageRef.current?.(userText + suffix, {
      skipUserMessage: true,
      retryMessageIndex: aiMessageIndex,
      imageUri,
      imageDataUrl,
      historyOverride: base,
    });
  }, []);

  // ── Dangling-message retry: history ends on the student's own message
  // (no AI bubble after it). Resends without duplicating the user bubble —
  // it's already in state and already saved to Supabase.
  const retryDanglingMessage = () => {
    if (isLoading) return;
    for (let j = messages.length - 1; j >= 0; j--) {
      if (messages[j].role === 'user' && messages[j].content?.trim()) {
        const text = messages[j].content;
        const imageUri = (messages[j] as Message).imageUri;
        const imageDataUrl = (messages[j] as Message).imageDataUrl;
        setDanglingRetry(false);
        sendMessage(text, {
          skipUserMessage: true,
          historyOverride: messages,
          ...(imageUri ? { imageUri } : {}),
          ...(imageDataUrl ? { imageDataUrl } : {}),
        });
        return;
      }
    }
    setDanglingRetry(false);
  };

  // ── Edit prompt (ChatGPT-style): rewrite + resubmit as a new branch ──────
  // MessageRow props — latest-refs keep identity stable across stream chunks
  // (editDraft only changes while the edit box is open, never mid-stream).
  const startEditPrompt = useCallback((idx: number) => {
    if (isLoadingRef.current) return;
    setEditingIndex(idx);
    setEditDraft(messagesRef.current[idx]?.content ?? "");
  }, []);

  const saveEditedPrompt = useCallback((idx: number) => {
    const newText = editDraft.trim();
    if (!newText || isLoadingRef.current) return;
    // Replace the prompt, drop everything after it, and resend without
    // appending a second user bubble. forceSaveUser persists the edited
    // prompt (append-only store) since the skip path doesn't save.
    const current = messagesRef.current;
    const base = replaceMessageAt(current, idx, newText);
    if (base === current) return;
    setEditingIndex(null);
    setEditDraft("");
    setMessages(base);
    sendMessageRef.current?.(newText, { skipUserMessage: true, historyOverride: base, forceSaveUser: true });
  }, [editDraft]);

  const handleEditCancel = useCallback(() => {
    setEditingIndex(null);
    setEditDraft("");
  }, []);

  const handleRetryMenuToggle = useCallback((idx: number) => {
    setRetryMenuIndex(prev => (prev === idx ? null : idx));
  }, []);

  // Stable wrapper for message-row answer submissions (MCQ/challenge) —
  // delegates to latest sendMessage via ref, so typing doesn't invalidate it.
  const stableSendText = useCallback((text: string) => {
    sendMessageRef.current?.(text);
  }, []);


  // ── Open a finished essay in Canvas (replaces the old essay modal) ──────
  const openEssayInCanvas = (text: string, topic: string) => {
    if (!text) return;
    const firstLine = text.split('\n').find((l) => l.trim()) ?? topic;
    const title = (firstLine.replace(/^#+\s*/, '').trim().slice(0, 120) || topic || 'Essay').slice(0, 120);
    setCanvasArtifact(
      makeArtifact('document', title, { flavor: 'essay', title, body: text, topic, pages: essayPages }),
    );
  };

  const copyAIMessage = useCallback(async (content: string) => {
    try {
      await Clipboard.setStringAsync(content);
      Alert.alert("Copied", "Response copied to clipboard.");
    } catch {
      Alert.alert("Copy Failed", "Could not copy to clipboard.");
    }
  }, []);

  const hasMessages = messages.length > 0;
  const canSend = (input.trim().length > 0 || !!pendingImage) && !isLoading;

  // Stop playback when leaving the tutor tab.
  useEffect(() => () => {
    readRun.current += 1;
    stopVoicePlayback().catch(() => {});
  }, []);

  const readLastReply = async () => {
    readRun.current += 1;
    if (readingAloud) {
      await stopVoicePlayback();
      setReadingAloud(false);
      return;
    }
    const last = [...messages].reverse().find((m) => m.role === "ai" && m.content.trim());
    if (!last) {
      Alert.alert("Nothing to read", "Ask the tutor something first.");
      return;
    }
    const run = readRun.current;
    try {
      setReadingAloud(true);
      const uri = await VoiceService.speakToUri(last.content.slice(0, 2000));
      // The user may have hit stop (or left the tab) while fetching audio.
      if (readRun.current !== run) return;
      await playVoiceUri(uri, () => setReadingAloud(false));
    } catch (e: any) {
      if (readRun.current !== run) return;
      setReadingAloud(false);
      Alert.alert("Read-aloud failed", e?.message || "Please try again.");
    }
  };
  const activeConversationTitle = conversations.find((conversation) => conversation.id === conversationId)?.title;

  // ── Confirm Essay Page Count ───────────────────────────────────────────────
  // Sources are pre-fetched when the modal opens (see effect below) so the
  // student can toggle them. Confirm just uses the selection — no second fetch.
  const confirmEssay = async () => {
    const parsed = parseInt(essayPageInput, 10);
    if (isNaN(parsed) || parsed < 1 || parsed > 12) {
      Alert.alert('Invalid Pages', 'Please enter a number between 1 and 12.');
      return;
    }
    setEssayPages(parsed);
    setShowEssayModal(false);

    const savedQuery = pendingEssayQueryRef.current;
    // Prefer the modal selection; fall back to a live fetch for old flows
    // where the modal opened without a query (shouldn't happen, but safe).
    if (essaySources.length > 0) {
      const byId = new Map(essaySources.map((s) => [s.id, s]));
      selectedEssaySourcesRef.current = essaySourcesSelected
        .map((id) => byId.get(id))
        .filter((s): s is EssayResearchSource => !!s)
        .slice(0, 4);
    } else {
      try {
        const sources = await simpleFreeAI.researchEssaySources(savedQuery, 6);
        selectedEssaySourcesRef.current = sources
          .filter((source) => source.quality !== 'general')
          .slice(0, 4);
      } catch (error) {
        console.error('[AITutor] Essay source research failed:', error);
        selectedEssaySourcesRef.current = [];
      }
    }

    essayConfirmedRef.current = true;

    setTimeout(() => sendMessage(savedQuery || undefined, { skipUserMessage: true }), 100);
  };

  // Pre-fetch research sources when the essay modal opens so the student sees
  // real options instead of a blind "Generate" button (Deep Research feel).
  useEffect(() => {
    if (!showEssayModal) return;
    const query = pendingEssayQueryRef.current?.trim();
    if (!query) {
      setEssaySources([]);
      setEssaySourcesSelected([]);
      return;
    }
    let cancelled = false;
    setEssaySourcesLoading(true);
    simpleFreeAI
      .researchEssaySources(query, 6)
      .then((sources) => {
        if (cancelled) return;
        setEssaySources(sources.slice(0, 6));
        // Default-select the good stuff (non-general), max 4 — student can toggle.
        setEssaySourcesSelected(
          sources
            .filter((s) => s.quality !== 'general')
            .slice(0, 4)
            .map((s) => s.id),
        );
      })
      .catch((e) => {
        if (!cancelled) {
          console.error('[AITutor] Essay source pre-fetch failed:', e);
          setEssaySources([]);
          setEssaySourcesSelected([]);
        }
      })
      .finally(() => {
        if (!cancelled) setEssaySourcesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showEssayModal]);


  // ── Export Essay ──────────────────────────────────────────────────────────
  const handleExportEssay = async () => {
    if (!completedEssayText) return;
    setIsExporting(true);
    try {
      const title = completedEssayTopic || 'Semestra Essay';
      await exportEssayPdf(title, completedEssayText, essayPages);
    } catch (error) {
      console.error('[AITutor] Export failed:', error);
      Alert.alert('Export Failed', 'Could not export the essay. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────

  // Streaming answer already flowing into the last AI bubble → hide the
  // "thinking" row once real content replaces it.
  const lastRenderMessage = messages[messages.length - 1];
  const answerStreaming = isLoading && lastRenderMessage?.role === "ai" && !!lastRenderMessage?.content;

  // Non-data inputs to row rendering, as one memoized object for the
  // virtualized list's extraData: stable across stream chunks (only the
  // streaming row's msg identity changes), so off-screen AND unchanged
  // visible rows skip re-rendering entirely. Individual rows are also
  // React.memo'd, so typing skips KaTeX for everything already on screen.
  const rowChrome = useMemo(
    () => ({
      isLoading,
      editingIndex,
      editDraft,
      retryMenuIndex,
      total: messages.length,
    }),
    [isLoading, editingIndex, editDraft, retryMenuIndex, messages.length],
  );

  const renderMessageRow = useCallback(
    ({ item: msg, index: i }: { item: Message; index: number }) => (
      <MessageRow
        msg={msg}
        index={i}
        palette={palette}
        isLoading={rowChrome.isLoading}
        isEditing={rowChrome.editingIndex === i}
        editDraft={rowChrome.editDraft}
        isRetryMenuOpen={rowChrome.retryMenuIndex === i}
        aiTextColor={aiTextColor}
        aiFontFamily={aiFontFamily}
        userFontFamily={userFontFamily}
        boldFontFamily={boldFontFamily}
        robotoLoaded={robotoLoaded}
        deferMath={rowChrome.isLoading && msg.role === "ai" && i === rowChrome.total - 1 && !!msg.content}
        onEditStart={startEditPrompt}
        onEditChange={setEditDraft}
        onEditCancel={handleEditCancel}
        onEditSave={saveEditedPrompt}
        onCopy={copyAIMessage}
        onRetry={retryAIMessage}
        onToggleFeedback={toggleFeedback}
        onRetryMenuToggle={handleRetryMenuToggle}
        onArtifactOpen={setCanvasArtifact}
        onSendText={stableSendText}
        onOpenAsk={openAsk}
        onCitePress={openCite}
      />
    ),
    [
      rowChrome,
      palette,
      aiTextColor,
      aiFontFamily,
      userFontFamily,
      boldFontFamily,
      robotoLoaded,
      startEditPrompt,
      saveEditedPrompt,
      handleEditCancel,
      copyAIMessage,
      retryAIMessage,
      toggleFeedback,
      handleRetryMenuToggle,
      stableSendText,
      openAsk,
      openCite,
    ],
  );

  // Chat list header: empty state, "load earlier", and the history-loading
  // skeleton. Plain consts (fresh closures, cheap elements) — React
  // reconciles them in place without remounting, same as ScrollView children.
  const chatHeader = (
    <>
      {/* Empty state */}
      {!hasMessages && !loadingHistory && (
        <View style={styles.emptyState}>
          <View style={styles.emptyGlow}>
            <View style={styles.emptyIconBox}>
              <IconSymbol name="sparkles" size={28} color="#0F766E" />
            </View>
          </View>
          <Text style={[styles.emptyTitle, { color: palette.text }]}>Your AI study partner</Text>
          <Text style={[styles.emptySub, { color: palette.muted }]}>
            Ask about your courses, deadlines, or notes.{"\n"}Use @ to reference files.
          </Text>

        </View>
      )}

      {hasMoreHistory ? (
        <TouchableOpacity
          style={[styles.loadOlderBtn, { borderColor: palette.border, backgroundColor: palette.card }]}
          onPress={() => void loadOlderHistory()}
          disabled={loadingOlderHistory}
          activeOpacity={0.8}
        >
          <Text style={[styles.loadOlderText, { color: palette.primary }]}>
            {loadingOlderHistory ? 'Loading…' : 'Load earlier messages'}
          </Text>
        </TouchableOpacity>
      ) : null}

      {/* Previous-chat loading skeleton — proves the app is working,
          not hung, while history fetches on slow networks. */}
      {loadingHistory && !hasMessages ? (
        <View style={{ paddingTop: 24, gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={[styles.msgAvatar, { opacity: 0.5 }]} />
            <View style={[styles.msgBubbleAI, { opacity: 0.7 }]}>
              <View style={[styles.msgContentAI, { gap: 8 }]}>
                <View style={{ height: 12, borderRadius: 6, backgroundColor: palette.border, width: '85%' }} />
                <View style={{ height: 12, borderRadius: 6, backgroundColor: palette.border, width: '60%' }} />
                <View style={{ height: 12, borderRadius: 6, backgroundColor: palette.border, width: '72%' }} />
              </View>
            </View>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
            <View style={[styles.msgCard, styles.msgCardUser, { opacity: 0.5, width: '55%', height: 40 }]} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingTop: 4 }}>
            <ActivityIndicator size="small" color="#0F766E" />
            <Text style={{ fontSize: 12.5, color: palette.muted }}>Loading conversation…</Text>
          </View>
        </View>
      ) : null}
    </>
  );

  // Chat list footer: thinking row, essay progress, and the essay download bar.
  const chatFooter = (
    <>
      {isLoading && !isEssayStreaming && !answerStreaming && (
        <View style={[styles.msgRow, styles.msgRowAI]}>
          <View style={styles.msgAvatar}>
            <IconSymbol name="sparkles" size={10} color="#0F766E" />
          </View>
          <View style={styles.msgBubbleAI}>
            <View style={styles.msgContentAI}>
              {streamReasoning ? (
                <>
                  <ThinkingStatus color="#64748b" />
                  <Text style={styles.reasoningStreamText} numberOfLines={5}>
                    {streamReasoning
                      .replace(/\*\*/g, "")
                      .replace(/\\(\(|\))/g, "")
                      .replace(/^[\s-*]+/, "")}
                  </Text>
                </>
              ) : (
                <ThinkingStatus />
              )}
            </View>
          </View>
        </View>
      )}

      {/* Essay streaming progress */}
      {isEssayStreaming && (
        <View style={[styles.msgRow, styles.msgRowAI]}>
          <View style={styles.msgAvatar}>
            <IconSymbol name="sparkles" size={10} color="#0F766E" />
          </View>
          <View style={styles.msgBubbleAI}>
            <View style={styles.msgContentAI}>
              <View style={essayStreamStyles.progressRow}>
                <View style={essayStreamStyles.progressDot} />
                <Text style={essayStreamStyles.progressText}>
                  Writing essay ({essayPages} pages)...
                </Text>
              </View>
              <Text style={essayStreamStyles.wordCount}>
                {streamingEssayText ? `~${Math.round(streamingEssayText.split(/\s+/).length)} words` : 'Starting...'}
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* Download bar after essay completes */}
      {!isLoading && !isEssayStreaming && completedEssayText && (
        <View style={essayStreamStyles.downloadBar}>
          <Text style={essayStreamStyles.downloadLabel}>Essay ready</Text>
          <View style={essayStreamStyles.downloadBtns}>
            <TouchableOpacity
              style={[essayStreamStyles.downloadBtn, essayStreamStyles.downloadBtnOutline]}
              onPress={() => openEssayInCanvas(completedEssayText, completedEssayTopic)}
              activeOpacity={0.8}
            >
              <Text style={essayStreamStyles.downloadBtnText}>
                EDIT
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[essayStreamStyles.downloadBtn, isExporting && essayStreamStyles.downloadBtnDisabled]}
              onPress={() => handleExportEssay()}
              disabled={isExporting}
              activeOpacity={0.8}
            >
              <Text style={essayStreamStyles.downloadBtnText}>
                {isExporting ? '...' : 'PDF'}
              </Text>
            </TouchableOpacity>
          </View>

        </View>
      )}
    </>
  );

  return (
      <View style={[styles.root, { backgroundColor: palette.bg }]}>
      {/* Flashcard Modal */}
      {flashcardSession && (
        <Modal transparent animationType="slide" visible statusBarTranslucent>
          <FlashcardViewer
            session={flashcardSession}
            onClose={() => setFlashcardSession(null)}
            onComplete={() => setFlashcardSession(null)}
          />
        </Modal>
      )}

      <AITutorSidebar
        isVisible={showAISettings}
        onClose={() => setShowAISettings(false)}
        conversations={conversations}
        activeConversationId={conversationId}
        onNewChat={clearHistory}
        onSelectConversation={loadConversation}
        onDeleteConversation={deleteConversation}
      />

      {/* Model picker */}
      <Modal
        visible={showModelPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowModelPicker(false)}
      >
        <View style={sheetModalStyles.backdropWrap}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setShowModelPicker(false)}
          />
          <View style={[modePickerStyles.picker, { backgroundColor: palette.card, borderColor: palette.border }, { paddingBottom: insets.bottom > 0 ? insets.bottom + 12 : 28 }]}>
            <Text style={[attachSheetStyles.title, { color: palette.muted }]}>AI MODEL</Text>
            <ScrollView style={{ maxHeight: 430 }} showsVerticalScrollIndicator={false}>
              {[{ key: null as string | null, label: 'Auto', desc: 'Recommended — best model per task' },
                ...TUTOR_AI_MODELS.map((m) => ({
                  key: m.id as string | null,
                  label: m.label,
                  desc: m.id === IMAGE_CREATOR_ID ? 'Draws diagrams, posters & art' : m.blurb + (m.multimodal ? ' · sees images' : ' · text only'),
                })),
              ].map((opt) => (
                <TouchableOpacity
                  key={opt.key ?? 'auto'}
                  style={[
                    modePickerStyles.option,
                    (selectedModel === opt.key || (opt.key === IMAGE_CREATOR_ID && currentAIMode === 'image')) && modePickerStyles.optionActive,
                  ]}
                  onPress={() => {
                    if (opt.key === IMAGE_CREATOR_ID) {
                      setSelectedModel(null);
                      saveSelectedTutorModel(null);
                      setCurrentAIMode('image');
                    } else {
                      setSelectedModel(opt.key);
                      saveSelectedTutorModel(opt.key);
                      if (currentAIMode === 'image') setCurrentAIMode('normal');
                    }
                    setShowModelPicker(false);
                  }}
                  activeOpacity={0.7}
                >
                  <View style={[
                    modePickerStyles.optionRadio,
                    { borderColor: palette.border },
                    selectedModel === opt.key && modePickerStyles.optionRadioActive,
                  ]}>
                    {selectedModel === opt.key && <View style={modePickerStyles.optionRadioDot} />}
                  </View>
                  <View style={modePickerStyles.optionTextWrap}>
                    <Text style={[
                      modePickerStyles.optionLabel,
                      { color: palette.text },
                      selectedModel === opt.key && { color: palette.primary },
                    ]}>{opt.label}</Text>
                    <Text style={[modePickerStyles.optionDesc, { color: palette.muted }]}>{opt.desc}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <Text style={[modePickerStyles.optionDesc, { color: palette.muted }]}>Text-only models: attached images are processed by the vision model.</Text>
          </View>
        </View>
      </Modal>

      {/* Essay Page Count Modal */}
      <Modal
        transparent
        animationType="fade"
        visible={showEssayModal}
        onRequestClose={() => setShowEssayModal(false)}
      >
        <View style={essayModalStyles.overlay}>
          <View style={essayModalStyles.modal}>
            <View style={essayModalStyles.header}>
              <Text style={essayModalStyles.title}>Essay Length</Text>
              <Text style={essayModalStyles.subtitle}>How many pages do you need?</Text>
            </View>

            <View style={essayModalStyles.inputRow}>
              <TouchableOpacity
                style={[essayModalStyles.pageBtn, parseInt(essayPageInput) <= 1 && essayModalStyles.pageBtnDisabled]}
                onPress={() => {
                  const v = Math.max(1, parseInt(essayPageInput || '5', 10) - 1);
                  setEssayPageInput(String(v));
                }}
              >
                <Text style={essayModalStyles.pageBtnText}>-</Text>
              </TouchableOpacity>
              <TextInput
                style={essayModalStyles.input}
                value={essayPageInput}
                onChangeText={setEssayPageInput}
                keyboardType="numeric"
                maxLength={2}
                selectTextOnFocus
              />
              <TouchableOpacity
                style={[essayModalStyles.pageBtn, parseInt(essayPageInput) >= 12 && essayModalStyles.pageBtnDisabled]}
                onPress={() => {
                  const v = Math.min(12, parseInt(essayPageInput || '5', 10) + 1);
                  setEssayPageInput(String(v));
                }}
              >
                <Text style={essayModalStyles.pageBtnText}>+</Text>
              </TouchableOpacity>
            </View>

            <Text style={essayModalStyles.hint}>
              ~{parseInt(essayPageInput || '5', 10) * 400} words estimated
            </Text>

            <View style={essayModalStyles.presets}>
              {[1, 2, 3, 5, 8, 10, 12].map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[
                    essayModalStyles.presetBtn,
                    parseInt(essayPageInput) === p && essayModalStyles.presetBtnActive,
                  ]}
                  onPress={() => setEssayPageInput(String(p))}
                >
                  <Text
                    style={[
                      essayModalStyles.presetText,
                      parseInt(essayPageInput) === p && essayModalStyles.presetTextActive,
                    ]}
                  >
                    {p}p
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Research sources — Deep Research feel, tap to toggle (max 4 used) */}
            <View style={essayModalStyles.sourcesWrap}>
              <Text style={essayModalStyles.sourcesTitle}>
                Sources {essaySourcesLoading ? '· finding…' : `· ${essaySourcesSelected.length} selected`}
              </Text>
              {essaySourcesLoading ? (
                <Text style={essayModalStyles.sourcesEmpty}>Finding research sources…</Text>
              ) : essaySources.length === 0 ? (
                <Text style={essayModalStyles.sourcesEmpty}>
                  No web sources found — essay will use your notes + knowledge. You can still generate.
                </Text>
              ) : (
                essaySources.map((s) => {
                  const active = essaySourcesSelected.includes(s.id);
                  return (
                    <TouchableOpacity
                      key={s.id}
                      style={[essayModalStyles.sourceRow, active && essayModalStyles.sourceRowActive]}
                      onPress={() =>
                        setEssaySourcesSelected((prev) =>
                          prev.includes(s.id)
                            ? prev.filter((id) => id !== s.id)
                            : [...prev, s.id].slice(0, 4),
                        )
                      }
                    >
                      <Text style={essayModalStyles.sourceCheck}>{active ? '☑' : '☐'}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={essayModalStyles.sourceTitle} numberOfLines={1}>
                          [{s.id}] {s.title}
                        </Text>
                        <Text style={essayModalStyles.sourceDomain} numberOfLines={1}>
                          {s.domain} · {s.quality}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>

            <View style={essayModalStyles.actions}>
              <TouchableOpacity
                style={essayModalStyles.cancelBtn}
                onPress={() => setShowEssayModal(false)}
              >
                <Text style={essayModalStyles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={essayModalStyles.confirmBtn}
                onPress={confirmEssay}
              >
                <Text style={essayModalStyles.confirmText}>Generate Essay</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Note document preview — real doc instead of extracted text ──── */}
      <Modal
        visible={!!notePreview}
        transparent={false}
        animationType="slide"
        onRequestClose={() => setNotePreview(null)}
      >
        <View style={[styles.noteDocModalContainer, { paddingTop: insets.top, backgroundColor: palette.card }]}>
          <View style={[styles.noteDocModalHeader, { backgroundColor: palette.card, borderBottomColor: palette.border }]}>
            <Text style={[styles.noteDocModalTitle, { color: palette.text }]} numberOfLines={1}>{notePreview?.title}</Text>
            <TouchableOpacity onPress={() => setNotePreview(null)} hitSlop={10}>
              <IconSymbol name="xmark" size={20} color={palette.text} />
            </TouchableOpacity>
          </View>
          {notePreview && (
            <DocumentPreview
              fileId={notePreview.id}
              url={notePreview.file_url || undefined}
              title={notePreview.title}
              fallbackContent={notePreview.content}
            />
          )}
        </View>
      </Modal>

      <LinearGradient colors={isDark ? ["#060D0C", "#0B1A17"] : ["#FFFFFF", "#F0FDFA"]} style={styles.gradient}>
        {/* ── Web split: Notes + AI side-by-side ────────────────────────── */}
        <View style={isWeb && showNotesPanel ? styles.webSplitContainer : {flex: 1}}>
          {isWeb && showNotesPanel && (
            <>
            {/* ── Notes Panel (Left) ──────────────────────────────────────── */}
            <View style={styles.notesPanel}>
              <View style={styles.notesPanelHeader}>
                <View style={styles.notesPanelTitleRow}>
                  <IconSymbol name="doc.text" size={14} color="#0F766E" />
                  <Text style={styles.notesPanelTitle}>My Notes</Text>
                  <Text style={styles.notesPanelCount}>{vaultNotesList.length}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setShowNotesPanel(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <IconSymbol name="xmark" size={14} color={palette.muted} />
                </TouchableOpacity>
              </View>

              {/* Search */}
              <View style={styles.notesSearchRow}>
                <IconSymbol name="magnifyingglass" size={13} color={palette.muted} />
                <TextInput
                  style={styles.notesSearchInput}
                  placeholder="Search notes..."
                  placeholderTextColor={palette.muted}
                  value={noteSearchQuery}
                  onChangeText={setNoteSearchQuery}
                />
                {noteSearchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setNoteSearchQuery('')}>
                    <IconSymbol name="xmark.circle" size={13} color={palette.muted} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Notes list */}
              <ScrollView
                style={styles.notesList}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.notesListContent}
              >
                {vaultNotesList
                  .filter(n => {
                    if (!noteSearchQuery.trim()) return true;
                    const q = noteSearchQuery.toLowerCase();
                    return (
                      n.title.toLowerCase().includes(q) ||
                      n.description?.toLowerCase().includes(q) ||
                      n.category.toLowerCase().includes(q) ||
                      n.tags?.some(t => t.toLowerCase().includes(q))
                    );
                  })
                  .map((note) => (
                    <TouchableOpacity
                      key={note.id}
                      style={[
                        styles.noteItem,
                        selectedNoteId === note.id && styles.noteItemActive,
                      ]}
                      onPress={() => { setSelectedNoteId(note.id); setNotePreview(note); }}
                      activeOpacity={0.7}
                    >
                      <View style={styles.noteItemTop}>
                        <View style={styles.noteItemCatBadge}>
                          <Text style={styles.noteItemCatText}>{note.category}</Text>
                        </View>
                        {note.starred && (
                          <IconSymbol name="star.fill" size={10} color="#f59e0b" />
                        )}
                        {note.pinned && (
                          <IconSymbol name="pin.fill" size={10} color={palette.muted} />
                        )}
                      </View>
                      <Text style={styles.noteItemTitle} numberOfLines={1}>{note.title}</Text>
                      {note.description ? (
                        <Text style={[styles.noteItemDesc, { color: palette.muted }]} numberOfLines={2}>{note.description}</Text>
                      ) : null}

                      <View style={styles.noteItemFooter}>
                        <Text style={[styles.noteItemDate, { color: palette.muted }]}>• {new Date(note.uploadDate).toLocaleDateString()}</Text>
                        {note.tags && note.tags.length > 0 && (
                          <View style={styles.noteItemTags}>
                            {note.tags.slice(0, 2).map(tag => (
                              <Text key={tag} style={styles.noteItemTag}>{tag}</Text>
                            ))}
                          </View>
                        )}
                      </View>
                    </TouchableOpacity>
                  ))}
                {vaultNotesList.length === 0 && (
                  <View style={styles.notesEmpty}>
                    <IconSymbol name="doc.text" size={28} color={palette.muted} />
                    <Text style={[styles.notesEmptyTitle, { color: palette.text }]}>No vault notes yet</Text>
                    <Text style={[styles.notesEmptySub, { color: palette.muted }]}>Upload files to your vault to see them here</Text>
                  </View>
                )}
              </ScrollView>
            </View>

            {/* ── Divider ──────────────────────────────────────────────────── */}
            <View style={styles.webSplitDivider} />
            </>
          )}

          {/* ── AI Chat ─────────────────────────────────────────────────── */}
        <View style={isWeb && showNotesPanel ? styles.chatPanel : {flex: 1}}>
        {!isFocusedMode && (
          <>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <TouchableOpacity
            style={[styles.backBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
            onPress={() => {
              if (isFocusedMode) {
                setIsFocusedMode(false);
                setTabBarMode('visible');
                return;
              }
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)/ai-tools');
            }}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <IconSymbol name="chevron.left" size={16} color={palette.primary} />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <View style={styles.brandRow}>
              <View style={styles.brandDot} />
              <Text style={[styles.brandLabel, { color: palette.primary }]}>AI CHAT</Text>
            </View>
            {activeConversationTitle ? (
              <Text style={[styles.headerContext, { color: palette.muted }]} numberOfLines={1}>
                Chat: {activeConversationTitle}
              </Text>
            ) : null}
            {unitName ? (
              <Text style={[styles.headerContext, { color: palette.muted }]}>{unitName}</Text>
            ) : !activeConversationTitle ? (
              <Text style={[styles.headerTitle, { color: palette.text }]}>How can I help?</Text>
            ) : null}
          </View>

          <View style={styles.headerActions}>
            {/* Photo / File / Notes moved into the input-bar 📎 menu — the
                unlabeled header icons confused users (where am I supposed to
                click to attach?). */}
            <TouchableOpacity
              style={[styles.attachBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
              onPress={() => setShowAISettings(true)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Open AI settings menu"
            >
              <IconSymbol name="line.3.horizontal" size={16} color={palette.muted} />
              {isWeb && <Text style={[styles.iconTooltip, { color: palette.muted }]}>AI</Text>}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.attachBtn, { backgroundColor: palette.card, borderColor: palette.border }, isFocusedMode && styles.focusModeBtnActive]}
              onPress={toggleFocusedMode}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={isFocusedMode ? 'Exit focused study mode' : 'Enter focused study mode'}
              accessibilityHint={isFocusedMode ? 'Restores the study controls and navigation tabs' : 'Expands the tutor chat to fill the screen'}
            >
              <IconSymbol
                name={isFocusedMode ? 'close_fullscreen' : 'open_in_full'}
                size={15}
                color={isFocusedMode ? palette.primary : palette.muted}
              />
              {isWeb && <Text style={[styles.iconTooltip, { color: palette.muted }]}>{isFocusedMode ? 'Exit focus' : 'Focus'}</Text>}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.clearBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
              onPress={() =>
                Alert.alert(
                  "Clear this chat?",
                  "The messages on screen will be removed. Your other saved conversations are unaffected.",
                  [
                    { text: "Cancel", style: "cancel" },
                    { text: "Clear", style: "destructive", onPress: clearHistory },
                  ],
                )
              }
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Clear chat history"
            >
              <IconSymbol name="trash" size={13} color={palette.muted} />
              {isWeb && <Text style={[styles.iconTooltip, { color: palette.muted }]}>Clear</Text>}
            </TouchableOpacity>
          </View>
        </View>

        <View style={[styles.headerDivider, { backgroundColor: palette.border }]} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8 }}>
          <StudySessionPill count={hall.peerCount + 1} onPress={() => setShowHall(true)} dark={isDark} />
          {!isGuest ? (
            <NotificationBell unread={notifs.unread} items={notifs.items} onOpen={notifs.markSeen} dark={isDark} openRequest={bellOpenReq} />
          ) : null}
        </View>
        {notifBanner ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
            <TouchableOpacity
              onPress={() => { setBellOpenReq((n) => n + 1); setNotifBanner(null); }}
              activeOpacity={0.85}
              accessibilityLabel={`New announcement: ${notifBanner.title}. Tap to view.`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }}
            >
              <Text style={{ fontSize: 16 }}>📢</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: palette.text }} numberOfLines={1}>
                  {notifBanner.unitName} · {notifBanner.title}
                </Text>
                <Text style={{ fontSize: 11.5, color: palette.muted }} numberOfLines={1}>
                  Tap to view
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setNotifBanner(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityLabel="Dismiss announcement alert"
              >
                <Text style={{ fontSize: 14, color: palette.muted }}>✕</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </View>
        ) : null}
        <StudySessionSheet
          visible={showHall}
          onClose={() => setShowHall(false)}
          nickname={hall.nickname}
          peers={hall.peers}
          dms={hall.dms}
          sendDM={hall.sendDM}
          mySentTo={hall.mySentTo}
          dark={isDark}
        />
        <CiteSheet
          visible={citeSheet !== null}
          sources={citeSheet?.sources ?? []}
          initial={citeSheet?.initial ?? 0}
          onClose={() => setCiteSheet(null)}
          onNeedFullText={hydrateSourceText}
          dark={isDark}
        />
          </>
        )}

        {/* ── Body ────────────────────────────────────────────────────────── */}
        {/* Android resizes the window itself (adjustResize), so KAV padding
            would double-offset and float the input bar above the keyboard —
            iOS only. */}
        <KeyboardAvoidingView
          style={styles.kav}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
        >
          {/* Chat list — virtualized: off-screen rows (and their KaTeX
              WebViews) unmount instead of piling up, so long math-heavy
              chats stop exhausting the phone. Follow-bottom behavior is
              unchanged (throttled autoscroll above). */}
          <LegendList
            ref={scrollRef}
            data={messages}
            keyExtractor={messageRowKey}
            renderItem={renderMessageRow}
            extraData={rowChrome}
            estimatedItemSize={160}
            maintainVisibleContentPosition
            ListHeaderComponent={chatHeader}
            ListFooterComponent={chatFooter}
            style={styles.chatScroll}
            contentContainerStyle={[
              styles.chatContent,
              { paddingTop: isFocusedMode ? 56 : 8, paddingBottom: hasMessages ? 24 : 8 },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={100}
            onScroll={(e) => {
              const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
              nearBottomRef.current =
                layoutMeasurement.height + contentOffset.y >= contentSize.height - 120;
            }}
            onContentSizeChange={() => requestAutoscroll(false)}
          />

          {/* Quick prompts */}
          {!hasMessages && (
            <View style={styles.quickSection}>
              {QUICK_PROMPTS.slice(0, 5).map((q, i) => (
                <TouchableOpacity
                  key={i}
                  style={[styles.quickBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
                  onPress={() =>
                    (q as any).action === 'plan'
                      ? router.push({ pathname: '/planner', params: { autogenerate: '1' } })
                      : sendMessage(q.text)
                  }
                  activeOpacity={0.7}
                >
                  <IconSymbol name={q.icon as any} size={13} color={palette.primary} />
                  <Text style={[styles.quickBtnLabel, { color: palette.muted }]}>{q.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* @ Suggestions */}
          {suggestions.length > 0 && (
            <View style={styles.suggestSection}>
              {suggestions.map((s, i) => (
                <TouchableOpacity key={i} style={[styles.suggestChip, { borderColor: palette.tintBorder }]} onPress={() => applySuggestion(s)}>
                  <Text style={[styles.suggestIcon, { color: palette.primary }]}>@</Text>
                  <Text style={[styles.suggestText, { color: palette.primary }]}>{s.replace("@", "")}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* ── Attachment chips — compact rectangles, never full width.
                Each chip carries its own × to drop the reference; tapping the
                file chip opens its action panel. Chips STAY visible across
                turns — references ride along with every message. ─────── */}
          {(pendingImage || (pendingFile && !showPDFOptions) || activeAttachments.length > 0) && (
            <View style={styles.attachChipRow}>
              {pendingImage && (
                <View style={styles.attachChip}>
                  <Image source={{ uri: pendingImage.uri }} style={styles.attachChipThumb} />
                  <Text style={[styles.attachChipName, { color: palette.muted }]} numberOfLines={1}>{pendingImage.name}</Text>
                  <TouchableOpacity
                    onPress={() => setPendingImage(null)}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityLabel={`Remove ${pendingImage.name}`}
                  >
                    <IconSymbol name="xmark" size={12} color="#f87171" />
                  </TouchableOpacity>
                </View>
              )}
              {pendingFile && !showPDFOptions && (
                <View style={styles.attachChip}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setShowPDFOptions(true)}
                    accessibilityLabel={`Show actions for ${pendingFile.name}`}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}
                  >
                    {isExtracting || isIndexingAttachment ? (
                      <ActivityIndicator size="small" color="#60a5fa" />
                    ) : (
                      <IconSymbol name="doc" size={13} color="#60a5fa" />
                    )}
                    <Text style={[styles.attachChipName, { color: palette.muted }]} numberOfLines={1}>{pendingFile.name}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => { setPendingFile(null); setExtractedPDFText(null); setShowPDFOptions(false); }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityLabel={`Remove ${pendingFile.name}`}
                  >
                    <IconSymbol name="xmark" size={12} color="#f87171" />
                  </TouchableOpacity>
                </View>
              )}
              {activeAttachments.map((attachment) => (
                <View key={attachment.id} style={styles.attachChip}>
                  {isExtracting || isIndexingAttachment ? (
                    <ActivityIndicator size="small" color="#14B8A6" />
                  ) : (
                    <IconSymbol name="doc.fill" size={13} color="#14B8A6" />
                  )}
                  <Text style={[styles.attachChipName, { color: palette.muted }]} numberOfLines={1}>
                    {attachment.name}
                  </Text>
                  <TouchableOpacity
                    onPress={() => {
                      setActiveAttachments((prev) => prev.filter((a) => a.id !== attachment.id));
                      void AIAttachmentService.delete(attachment.id).catch(() => {});
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityLabel={`Remove reference ${attachment.name}`}
                  >
                    <IconSymbol name="xmark" size={12} color="#f87171" />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          {/* ── PDF Options ────────────────────────────────────────────────── */}
          {showPDFOptions && pendingFile && (
            <View style={styles.pdfPanel}>
              <View style={styles.pdfPanelHeader}>
                <View style={styles.pdfPanelTitleRow}>
                  <View style={styles.pdfPanelIcon}>
                    <IconSymbol name="doc.fill" size={12} color="#3b82f6" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pdfPanelTitle}>Document ready</Text>
                    <Text style={[styles.pdfPanelSub, { color: palette.muted }]} numberOfLines={1}>{pendingFile.name}</Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => { setShowPDFOptions(false); setPendingFile(null); setExtractedPDFText(null); }}>
                  <IconSymbol name="xmark.circle.fill" size={18} color={palette.muted} />
                </TouchableOpacity>
              </View>


              <View style={styles.pdfPanelActions}>
                  <TouchableOpacity
                    style={[styles.pdfPanelAction, (!extractedPDFText || isExtracting) && styles.pdfActionDisabled]}
                      onPress={() => {
                        // Start a chat about the attached doc — its text now
                        // rides along with every message in this conversation.
                        setShowPDFOptions(false);
                        setInput("Give me a quick overview of this document");
                        setTimeout(() => inputRef.current?.focus(), 200);
                      }}
                      disabled={!extractedPDFText || isExtracting}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.pdfActionEmoji}>💬</Text>
                      <Text style={[styles.pdfActionLabel, (!extractedPDFText || isExtracting) && { color: palette.muted }]}>Ask AI</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.pdfPanelAction, (!extractedPDFText || isExtracting) && styles.pdfActionDisabled]}
                      onPress={generateFlashcards}
                      disabled={!extractedPDFText || isExtracting}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.pdfActionEmoji}>🃏</Text>
                      <Text style={[styles.pdfActionLabel, (!extractedPDFText || isExtracting) && { color: palette.muted }]}>Flashcards</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.pdfPanelAction, (!extractedPDFText || isExtracting) && styles.pdfActionDisabled]}
                      onPress={generateSummary}
                      disabled={!extractedPDFText || isExtracting}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.pdfActionEmoji}>📝</Text>
                      <Text style={[styles.pdfActionLabel, (!extractedPDFText || isExtracting) && { color: palette.muted }]}>Summary</Text>
                    </TouchableOpacity>
              </View>
            </View>
          )}

          {/* ── Dangling-message banner: last history message is the student's
              own with no AI reply (send died before responding) ─────────── */}
          {danglingRetry && !isLoading && (
            <TouchableOpacity
              onPress={retryDanglingMessage}
              activeOpacity={0.85}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }}
              accessibilityLabel="Retry unsent message"
            >
              <IconSymbol name="arrow.clockwise" size={14} color={palette.primary} />
              <Text style={{ flex: 1, fontSize: 12.5, fontWeight: '600', color: palette.text }} numberOfLines={2}>
                Your last message got no reply. Tap to retry.
              </Text>
            </TouchableOpacity>
          )}

          {/* ── @-mention popup: small searchable picker over your own notes.
              Opens on a fresh @, filters as you type in either box, tap to
              insert. Typing the rest of the question never reopens it. */}
          {mentionOpen ? (
            <View style={{ marginHorizontal: 16, marginBottom: 8, borderRadius: 12, borderWidth: 1, borderColor: palette.tintBorder, backgroundColor: palette.card, overflow: 'hidden' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 }}>
                <IconSymbol name="magnifyingglass" size={13} color={palette.muted} />
                <TextInput
                  style={{ flex: 1, fontSize: 13.5, color: palette.text, paddingVertical: 4 }}
                  placeholder="Search your notes & community…"
                  placeholderTextColor={palette.muted}
                  value={mentionSearch}
                  onChangeText={setMentionSearch}
                  onFocus={() => setMentionSearchFocused(true)}
                  onBlur={() => setMentionSearchFocused(false)}
                  returnKeyType="search"
                />
                <TouchableOpacity
                  onPress={() => { setMentionOpen(false); mentionOpenAtRef.current = mentionAt; }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Close mentions"
                >
                  <IconSymbol name="xmark.circle.fill" size={16} color={palette.muted} />
                </TouchableOpacity>
              </View>
              {mentionResults.length === 0 ? (
                <Text style={{ fontSize: 12.5, color: palette.muted, paddingHorizontal: 12, paddingBottom: 10 }}>
                  {userFiles.length === 0 ? 'No notes yet — upload from Study Hub first.' : 'No notes match that search.'}
                </Text>
              ) : (
                mentionResults.map((f: any) => {
                  const title = String(f?.label || '').replace(/^@/, '');
                  return (
                    <TouchableOpacity
                      key={String(f?.id || title)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, borderTopWidth: 1, borderTopColor: palette.border }}
                      onPress={() => insertMention(f)}
                      activeOpacity={0.7}
                    >
                      <IconSymbol name={f?.shared ? "globe" : "doc.text.fill"} size={15} color={palette.primary} />
                      <Text style={{ flex: 1, fontSize: 13.5, fontWeight: '600', color: palette.text }} numberOfLines={1}>{title}</Text>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>
          ) : null}

          {/* ── Input bar ─────────────────────────────────────────────────── */}
          <View
            style={[
              styles.inputBar,
              { backgroundColor: palette.bg, borderTopColor: palette.border },
              {
                paddingBottom: isKeyboardVisible
                  ? 8
                  : isFocusedMode
                    ? Math.max(insets.bottom, 8)
                    : 6,
              },
            ]}
          >
            <TouchableOpacity
              style={[modelPickerStyles.composerBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
              onPress={() => setShowModelPicker(true)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityLabel="Choose AI model"
            >
              <Text style={[modelPickerStyles.composerText, { color: palette.muted }]} numberOfLines={1}>
                {getTutorModelLabel(selectedModel)} ▾
              </Text>
            </TouchableOpacity>
            <View style={[styles.inputShell, { backgroundColor: palette.card, borderColor: palette.border }, inputFocused && { borderColor: palette.tintBorder, backgroundColor: palette.tintCard }]}>
              {/* Paperclip attach button — always opens the menu. Removal
                  lives on the attachment chips' own × (this used to morph
                  into a destructive ×, so tapping + to add another note
                  silently wiped the current reference mid-conversation). */}
              <TouchableOpacity
                style={styles.attachPlusBtn}
                onPress={() => setShowAttachMenu(!showAttachMenu)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityLabel="Add attachment"
                accessibilityHint="Take a photo, attach a picture, upload a file, or open your notes"
              >
                <IconSymbol
                  name="plus"
                  size={16}
                  color="#9ca3af"
                />
              </TouchableOpacity>
              <TextInput
                ref={inputRef}
                style={[styles.textInput, { color: palette.text }, robotoLoaded && { fontFamily: "Roboto_400Regular", fontWeight: undefined }]}
                placeholder={
                  pendingImage ? "Ask about this image…"
                  : extractedPDFText
                    ? "Ask about this note, or just ask a question…"
                  : unitName ? `Ask about ${unitName}…`
                  : "Ask anything…"
                }
                placeholderTextColor={palette.muted}
                value={input}
                onChangeText={handleInputChange}
                onFocus={() => {
                  setInputFocused(true);
                  setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
                }}
                onBlur={() => setInputFocused(false)}
                multiline
                maxLength={1000}
                returnKeyType="default"
                blurOnSubmit={false}
                onKeyPress={Platform.OS === 'web' ? (e: any) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.shiftKey) {
                    e.preventDefault?.();
                    if (canSend && !isLoading) sendMessage();
                  }
                } : undefined}
                {...(isWeb ? { onPaste: (e: any) => {
                  const items = e.clipboardData?.items || e.nativeEvent?.clipboardData?.items;
                  if (!items) return;
                  for (let i = 0; i < items.length; i++) {
                    const item = items[i];
                    if (item.type && item.type.startsWith('image/')) {
                      const file = item.getAsFile();
                      if (!file) continue;
                      const reader = new FileReader();
                      reader.onloadend = () => {
                        if (typeof reader.result === 'string') {
                          setPendingImage({
                            uri: reader.result,
                            name: `pasted_image_${Date.now()}.png`,
                            size: file.size || 0,
                            mimeType: item.type,
                          });
                        }
                      };
                      reader.readAsDataURL(file);
                      e.preventDefault?.();
                      break;
                    }
                  }
                }} : {})}
              />
              {input.length > 0 && (
                <TouchableOpacity
                  onPress={() => {
                    if (suggestionsTimerRef.current) clearTimeout(suggestionsTimerRef.current);
                    suggestionsRef.current = [];
                    setInput("");
                    setSuggestions([]);
                  }}
                  style={styles.inputClear}
                >
                  <IconSymbol name="xmark.circle" size={16} color={palette.muted} />
                </TouchableOpacity>
              )}
              <VoiceInputButton onTranscript={(t) => sendMessage(t)} disabled={isLoading} />
              <TouchableOpacity
                onPress={readLastReply}
                disabled={isLoading}
                activeOpacity={0.85}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityLabel={readingAloud ? "Stop reading aloud" : "Read last reply aloud"}
                style={{ padding: 8, opacity: isLoading ? 0.4 : 1 }}
              >
                <IconSymbol
                  name={readingAloud ? "stop.fill" : "play.fill"}
                  size={17}
                  color={readingAloud ? "#ef4444" : palette.primary}
                />
              </TouchableOpacity>
              {isLoading ? (
                <TouchableOpacity
                  style={[styles.sendBtn, styles.stopBtn]}
                  onPress={stopGeneration}
                  activeOpacity={0.85}
                  accessibilityLabel="Stop generating"
                  accessibilityHint="Stops the AI response and keeps what has streamed so far"
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <IconSymbol name="stop.fill" size={13} color="#11181C" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.sendBtn, !canSend && styles.sendBtnOff, !canSend && { backgroundColor: palette.card }]}
                  onPress={() => sendMessage()}
                  disabled={!canSend}
                  activeOpacity={0.85}
                >
                  <IconSymbol
                    name="arrow.up"
                    size={15}
                    color={canSend ? "#FFFFFF" : palette.muted}
                  />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.inputFooter}>
              <Text style={[styles.inputHint, { color: palette.muted }]}>@ to mention · 📎 to attach</Text>
              {!isFocusedMode && (
                <TouchableOpacity
                  onPress={() => setShowModePicker(!showModePicker)}
                  style={[styles.modeBtn, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <IconSymbol
                    name={
                      currentAIMode === 'thinking' ? 'brain.head.profile' :
                      currentAIMode === 'human' ? 'person.fill' :
                      currentAIMode === 'essay' ? 'doc.text.fill' :
                      currentAIMode === 'image' ? 'photo.fill' :
                      'sparkles'
                    }
                    size={12}
                    color={currentAIMode !== 'normal' ? palette.text : palette.primary}
                  />
                  <Text style={[
                    styles.modeBtnText,
                    { color: currentAIMode !== 'normal' ? palette.text : palette.primary },
                    currentAIMode !== 'normal' && styles.modeBtnTextActive
                  ]}>
                    {currentAIMode === 'normal' ? 'Mode' :
                     currentAIMode === 'thinking' ? 'Deep' :
                     currentAIMode === 'essay' ? 'Essay' :
                     currentAIMode === 'image' ? 'Image' : 'Human'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Mode picker — RN Modal (the old absolute overlay lived inside
                inputBar: its backdrop collapsed to ~0 height, so taps outside
                the sheet never closed it) */}
            <Modal
              visible={showModePicker}
              transparent
              animationType="fade"
              onRequestClose={() => setShowModePicker(false)}
            >
              <View style={sheetModalStyles.backdropWrap}>
                <TouchableOpacity
                  style={StyleSheet.absoluteFill}
                  activeOpacity={1}
                  onPress={() => setShowModePicker(false)}
                />
                <View style={[modePickerStyles.picker, { backgroundColor: palette.card, borderColor: palette.border }, { paddingBottom: insets.bottom > 0 ? insets.bottom + 12 : 28 }]}>
                  {([
                    { key: 'normal' as AIMode, label: 'Normal', desc: 'Standard AI tutor' },
                    { key: 'image' as AIMode, label: 'Image', desc: 'Generate diagrams & visuals' },
                    { key: 'thinking' as AIMode, label: 'Deep Thinking', desc: 'Step-by-step analysis' + (entitlements.isFree ? ' (3/day preview)' : '') },
                    { key: 'human' as AIMode, label: 'Human-like', desc: 'Natural conversation' + (entitlements.isFree ? ' (Pro)' : '') },
                    { key: 'essay' as AIMode, label: 'Essay Writer', desc: 'Up to 12 pages' + (!entitlements.isPremium ? ' (Premium)' : '') },
                  ]).map((mode) => {
                    const needsPro = mode.key === 'human';
                    const needsPremium = mode.key === 'essay';
                    const isLocked = (needsPro && entitlements.isFree) || (needsPremium && !entitlements.isPremium);
                    return (
                    <TouchableOpacity
                      key={mode.key}
                      style={[
                        modePickerStyles.option,
                        currentAIMode === mode.key && { backgroundColor: palette.primarySoft },
                      ]}
                      onPress={() => {
                        if (isLocked) {
                          setShowModePicker(false);
                          entitlements.showPaywall(needsPremium ? 'semestra_premium' : 'semestra_pro');
                          return;
                        }
                        setCurrentAIMode(mode.key);
                        setShowModePicker(false);
                        setTimeout(() => inputRef.current?.focus(), 200);
                      }}
                      activeOpacity={0.7}
                    >
                      <View style={[
                        modePickerStyles.optionRadio,
                        { borderColor: palette.border },
                        currentAIMode === mode.key && { borderColor: palette.primary },
                      ]}>
                        {currentAIMode === mode.key && <View style={[modePickerStyles.optionRadioDot, { backgroundColor: palette.primary }]} />}
                      </View>
                      <View style={modePickerStyles.optionTextWrap}>
                        <Text style={[
                          modePickerStyles.optionLabel,
                          { color: palette.text },
                          currentAIMode === mode.key && { color: palette.primary },
                          isLocked && { color: palette.muted },
                        ]}>{mode.label}{isLocked ? ' 🔒' : ''}</Text>
                        <Text style={[modePickerStyles.optionDesc, { color: palette.muted }]}>{mode.desc}</Text>
                      </View>
                    </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </Modal>

            {/* Attach menu — RN Modal: full-screen backdrop that really closes
                on tap / Android back, plus an explicit × in the header */}
            <Modal
              visible={showAttachMenu}
              transparent
              animationType="fade"
              onRequestClose={() => setShowAttachMenu(false)}
            >
              <View style={sheetModalStyles.backdropWrap}>
                <TouchableOpacity
                  style={StyleSheet.absoluteFill}
                  activeOpacity={1}
                  onPress={() => setShowAttachMenu(false)}
                />
                <View style={[modePickerStyles.picker, { backgroundColor: palette.card, borderColor: palette.border }, { paddingBottom: insets.bottom > 0 ? insets.bottom + 12 : 28 }]}>
                  <View style={sheetModalStyles.headerRow}>
                    <Text style={[attachSheetStyles.title, { color: palette.muted, paddingHorizontal: 0, paddingTop: 0 }]}>ADD TO YOUR MESSAGE</Text>
                    <TouchableOpacity
                      style={[sheetModalStyles.closeBtn, { backgroundColor: palette.card, borderColor: palette.border }]}
                      onPress={() => setShowAttachMenu(false)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Close attach menu"
                    >
                      <IconSymbol name="xmark" size={13} color={palette.muted} />
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
                    style={modePickerStyles.option}
                    activeOpacity={0.7}
                    onPress={() => { setShowAttachMenu(false); void takePhoto(); }}
                  >
                    <View style={[attachSheetStyles.rowIcon, { backgroundColor: palette.card, borderColor: palette.border }]}>
                      <IconSymbol name="camera" size={15} color={palette.muted} />
                    </View>
                    <View style={modePickerStyles.optionTextWrap}>
                      <Text style={[modePickerStyles.optionLabel, { color: palette.text }]}>Take Photo</Text>
                      <Text style={[modePickerStyles.optionDesc, { color: palette.muted }]}>Use the camera without leaving Semestra</Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={modePickerStyles.option}
                    activeOpacity={0.7}
                    onPress={() => { setShowAttachMenu(false); pickImage(); }}
                  >
                    <View style={[attachSheetStyles.rowIcon, { backgroundColor: palette.card, borderColor: palette.border }]}>
                      <IconSymbol name="photo" size={15} color={palette.muted} />
                    </View>
                    <View style={modePickerStyles.optionTextWrap}>
                      <Text style={[modePickerStyles.optionLabel, { color: palette.text }]}>Photos</Text>
                      <Text style={[modePickerStyles.optionDesc, { color: palette.muted }]}>
                        Pick a picture from your gallery
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={modePickerStyles.option}
                    activeOpacity={0.7}
                    onPress={() => { setShowAttachMenu(false); pickDocument(); }}
                  >
                    <View style={[attachSheetStyles.rowIcon, { backgroundColor: palette.card, borderColor: palette.border }]}>
                      <IconSymbol name="doc" size={15} color={palette.muted} />
                    </View>
                    <View style={modePickerStyles.optionTextWrap}>
                      <Text style={[modePickerStyles.optionLabel, { color: palette.text }]}>File</Text>
                      <Text style={[modePickerStyles.optionDesc, { color: palette.muted }]}>
                        Upload a PDF or DOCX note
                      </Text>
                    </View>
                  </TouchableOpacity>
                  {isWeb && (
                    <TouchableOpacity
                      style={[modePickerStyles.option, showNotesPanel && { backgroundColor: palette.primarySoft }]}
                      activeOpacity={0.7}
                      onPress={() => { setShowAttachMenu(false); setShowNotesPanel(!showNotesPanel); }}
                    >
                      <View style={[attachSheetStyles.rowIcon, { backgroundColor: palette.card, borderColor: palette.border }]}>
                        <IconSymbol name="doc.text" size={15} color={showNotesPanel ? palette.primary : palette.muted} />
                      </View>
                      <View style={modePickerStyles.optionTextWrap}>
                        <Text style={[
                          modePickerStyles.optionLabel,
                          { color: palette.text },
                          showNotesPanel && { color: palette.primary },
                        ]}>Notes</Text>
                        <Text style={[modePickerStyles.optionDesc, { color: palette.muted }]}>
                          {showNotesPanel ? "Close the saved-notes panel" : "Open your saved notes beside the chat"}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </Modal>

            <View style={styles.disclaimerWrap}>
              <Text style={[styles.disclaimerText, { color: palette.muted }]}>
                AI-generated content may be inaccurate
              </Text>
            </View>
          </View>
        </KeyboardAvoidingView>
          </View>
        </View>
      </LinearGradient>

      <TutorCameraModal
        visible={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        onCapture={attachCapturedPhoto}
      />

      {isFocusedMode && (
        <TouchableOpacity
          style={styles.focusExitFloating}
          onPress={toggleFocusedMode}
          accessibilityRole="button"
          accessibilityLabel="Exit focused study mode"
          accessibilityHint="Restores the tutor toolbar and app navigation"
          hitSlop={10}
        >
          <IconSymbol name="close_fullscreen" size={16} color="#99F6E4" />
        </TouchableOpacity>
      )}

      <ArtifactCanvas artifact={canvasArtifact} onClose={() => setCanvasArtifact(null)} />
      {askPopup && (
        <AskSemestraPopup
          quote={askPopup.quote}
          anchor={isWeb ? { x: askPopup.x, y: askPopup.y } : null}
          draft={askDraft}
          onDraftChange={setAskDraft}
          onSend={sendAsk}
          onClose={() => setAskPopup(null)}
          sendDisabled={isLoading}
        />
      )}
    </View>
  );
}
// ── Typing dots styles ────────────────────────────────────────────────────────

// ── Main styles ───────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF", position: 'relative' },
  gradient: { flex: 1 },

  // ── Header ────────────────────────────────────────────────────────────────
  header: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 8, gap: 6, rowGap: 12,
  },
  backBtn: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB",
    alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  headerCenter: { flexGrow: 1, flexBasis: 150, minWidth: 150, gap: 2 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  brandDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#14B8A6" },
  brandLabel: { fontSize: 10, color: "#0F766E", fontWeight: "700", letterSpacing: 3 },
  headerTitle: { fontSize: 22, fontWeight: "800", color: "#11181C", letterSpacing: -0.5 },
  headerContext: { fontSize: 11, color: "#4B5563", fontWeight: "500", letterSpacing: 0.2 },
  headerActions: {
    flexDirection: "row", alignItems: "center", gap: 6,
    flexGrow: 1, flexShrink: 1, justifyContent: "flex-end",
  },
  attachBtn: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB",
    alignItems: "center", justifyContent: "center",
  },
  attachBtnActive: {
    backgroundColor: "rgba(20,184,166,0.12)",
    borderColor: "#99F6E4",
  },
  focusModeBtnActive: {
    backgroundColor: "rgba(20,184,166,0.12)",
    borderColor: "#99F6E4",
  },
  focusExitFloating: {
    position: 'absolute',
    top: 10,
    right: 14,
    zIndex: 30,
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(9,13,11,0.92)',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  clearBtn: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB",
    alignItems: "center", justifyContent: "center",
  },
  iconTooltip: {
    position: "absolute",
    bottom: -14,
    fontSize: 8,
    color: "#4B5563",
    fontWeight: "500",
    letterSpacing: 0.3,
  },
  headerDivider: { height: 1, backgroundColor: "#FFFFFF", marginHorizontal: 16 },
  disclaimerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 16,
    paddingTop: 1,
    opacity: 0.48,
  },
  disclaimerText: { color: '#4B5563', fontSize: 9, fontStyle: 'italic' },

  // ── Layout ────────────────────────────────────────────────────────────────
  kav: { flex: 1 },
  chatScroll: { flex: 1 },
  chatContent: { paddingHorizontal: 14, paddingTop: 8, gap: 14, width: "100%", maxWidth: 768, alignSelf: "center" },
  loadOlderBtn: {
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  loadOlderText: { fontSize: 12.5, fontWeight: '700' },

  // ── Web Split Layout ──────────────────────────────────────────────────────
  webSplitContainer: { flex: 1, flexDirection: "row" },
  webSplitDivider: { width: 1, backgroundColor: "#FFFFFF" },
  chatPanel: { flex: 1 },

  // ── Notes Panel ───────────────────────────────────────────────────────────
  notesPanel: {
    width: 340, backgroundColor: "#FFFFFF",
    borderRightWidth: 1, borderRightColor: "#E5E7EB",
    flexDirection: "column",
  },
  notesPanelHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: "#E5E7EB",
  },
  notesPanelTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  notesPanelTitle: { fontSize: 13, fontWeight: "700", color: "#11181C" },
  notesPanelCount: {
    fontSize: 10, fontWeight: "700", color: "#0F766E",
    backgroundColor: "rgba(20,184,166,0.1)",
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8,
  },
  notesSearchRow: {
    flexDirection: "row", alignItems: "center",
    marginHorizontal: 12, marginTop: 10, marginBottom: 6,
    backgroundColor: "#FFFFFF", borderRadius: 10,
    borderWidth: 1, borderColor: "#E5E7EB",
    paddingHorizontal: 10, gap: 6,
  },
  notesSearchInput: { flex: 1, paddingVertical: 8, color: "#11181C", fontSize: 12 },
  notesList: { flex: 1 },
  notesListContent: { padding: 12, gap: 8 },
  noteItem: {
    backgroundColor: "#FFFFFF", borderRadius: 10,
    borderWidth: 1, borderColor: "#E5E7EB",
    padding: 12, gap: 6,
  },
  noteItemActive: { borderColor: "#99F6E4", backgroundColor: "rgba(20,184,166,0.04)" },
  noteItemTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  noteItemCatBadge: {
    backgroundColor: "rgba(20,184,166,0.1)",
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4,
  },
  noteItemCatText: { fontSize: 9, fontWeight: "700", color: "#0F766E", letterSpacing: 0.5 },
  noteItemTitle: { fontSize: 13, fontWeight: "700", color: "#11181C" },
  noteItemDesc: { fontSize: 11, color: "#4B5563", lineHeight: 16 },
  noteItemExpanded: {
    marginTop: 4, paddingTop: 8,
    borderTopWidth: 1, borderTopColor: "#E5E7EB",
  },
  noteItemContent: { fontSize: 11, color: "#4B5563", lineHeight: 17 },
  noteItemFooter: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  noteItemDate: { fontSize: 9, color: "#4B5563" },
  noteItemTags: { flexDirection: "row", gap: 4 },
  noteItemTag: {
    fontSize: 9, color: "#0F766E", fontWeight: "600",
    backgroundColor: "rgba(20,184,166,0.08)",
    paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4,
  },
  notesEmpty: { alignItems: "center", paddingVertical: 40, gap: 8 },
  notesEmptyTitle: { fontSize: 13, fontWeight: "700", color: "#4B5563" },
  notesEmptySub: { fontSize: 11, color: "#4B5563", textAlign: "center" },
  noteDocModalContainer: { flex: 1 },
  noteDocModalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, minHeight: 60 },
  noteDocModalTitle: { fontSize: 16, fontWeight: "700", flex: 1, marginRight: 16 },

  // ── Empty state ───────────────────────────────────────────────────────────
  emptyState: { alignItems: "center", paddingTop: 48, paddingBottom: 24, gap: 12 },
  emptyGlow: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: "rgba(20,184,166,0.06)",
    alignItems: "center", justifyContent: "center",
    marginBottom: 4,
  },
  emptyIconBox: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: "rgba(20,184,166,0.12)",
    alignItems: "center", justifyContent: "center",
  },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: "#4B5563", letterSpacing: -0.2 },
  emptySub: { fontSize: 12, color: "#4B5563", lineHeight: 18, textAlign: "center" },

  // ── Messages ──────────────────────────────────────────────────────────────
  msgRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  reasoningStreamText: {
    fontSize: 11.5,
    color: "#4B5563",
    fontStyle: "italic",
    lineHeight: 16,
    marginTop: 6,
  },
  msgRowUser: { justifyContent: "flex-end" },
  msgRowAI: { justifyContent: "flex-start" },
  msgRowWithImage: { flexDirection: "column", alignItems: "flex-end" },
  msgAvatar: {
    width: 26, height: 26, borderRadius: 8,
    backgroundColor: "rgba(20,184,166,0.08)", borderWidth: 1,
    borderColor: "#99F6E4", alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  msgCard: {
    maxWidth: "80%", borderRadius: 14,
    flexDirection: "row", overflow: "hidden",
  },
  msgCardUser: {
    backgroundColor: "#14B8A6",
    borderTopRightRadius: 4, borderBottomRightRadius: 14,
  },
  // AI replies: full-width plain text in the centered column, no bubble
  // (ChatGPT-style). The column already provides horizontal padding.
  // minWidth: 0 is load-bearing: inside a row-direction flex parent, Yoga
  // won't shrink a child below its intrinsic content width without it, so
  // long words/tables/math get clipped by overflow:hidden instead of
  // wrapping. Both levels need it (bubble AND content).
  msgBubbleAI: { flex: 1, minWidth: 0, maxWidth: "100%", flexDirection: "row", overflow: "hidden" },
  msgAccent: { width: 3, backgroundColor: "#14B8A6" },
  msgContent: { flex: 1, paddingHorizontal: 14, paddingVertical: 11 },
  // AI content sits directly in the centered column (which already pads
  // horizontally), so only vertical breathing room here. minWidth: 0 pairs
  // with the bubble above — without it nested Text blocks refuse to wrap
  // and get truncated width-wise on narrow screens.
  msgContentAI: { flex: 1, minWidth: 0, paddingVertical: 14, paddingRight: 8 },
  msgText: { fontSize: 15.5, color: "#11181C", lineHeight: 27, fontWeight: "400" },
  msgTextUser: { color: "#11181C", fontWeight: "500" },
  msgTime: { fontSize: 9, color: "#4B5563", marginTop: 5, fontWeight: "500", letterSpacing: 0.3 },
  msgTimeUser: { color: "#11181C" },
  msgActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
    paddingLeft: 2,
  },
  msgActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  msgActionText: {
    fontSize: 10,
    color: '#4B5563',
    fontWeight: '600',
  },
  retryMenu: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(20,184,166,0.06)',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  retryMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F9FAFB',
  },
  retryMenuText: {
    fontSize: 11,
    color: '#0F766E',
    fontWeight: '600',
  },
  // User-bubble actions sit on green — dark-on-green, right aligned.
  msgActionsUser: { justifyContent: "flex-end", paddingLeft: 0, paddingRight: 2 },
  msgActionTextUser: { color: "#FFFFFF" },
  // ── Inline prompt editor (ChatGPT-style edit & resubmit) ───────────────
  editBox: { backgroundColor: "#ffffff", borderRadius: 10, padding: 10, marginBottom: 6, minHeight: 90 },
  editInput: { color: "#11181C", fontSize: 13.5, lineHeight: 20, minHeight: 60, textAlignVertical: "top" },
  editBtnRow: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 8 },
  editCancelBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: "#f3f4f6" },
  editCancelText: { fontSize: 12, color: "#4B5563", fontWeight: "600" },
  editSaveBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: "#14B8A6" },
  editSaveBtnOff: { opacity: 0.5 },
  editSaveText: { fontSize: 12, color: "#FFFFFF", fontWeight: "700" },
  msgImage: { width: 220, height: 160, borderRadius: 10, marginBottom: 10, backgroundColor: "#FFFFFF" },
  videoSuggestions: { marginTop: 12, gap: 8 },
  videoSuggestLabel: { color: "#0F766E", fontSize: 12, fontWeight: "600", marginBottom: 2 },
  videoCard: {
    flexDirection: "row", gap: 10, padding: 8, borderRadius: 8,
    backgroundColor: "#F9FAFB", borderWidth: 1, borderColor: "#E5E7EB",
  },
  videoThumb: { width: 80, height: 50, borderRadius: 4, backgroundColor: "#FFFFFF" },
  videoInfo: { flex: 1, justifyContent: "center" },
  videoTitle: { color: "#11181C", fontSize: 12, fontWeight: "500", marginBottom: 2 },
  videoChannel: { color: "#4B5563", fontSize: 10 },

  // ── Answer sources ────────────────────────────────────────────────────────
  sourceWrap: { marginTop: 10, gap: 8 },
  sourceLabel: { fontSize: 12, fontWeight: "600", marginBottom: 2 },
  sourceChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  sourceChip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5, maxWidth: "100%" },
  sourceChipText: { fontSize: 12, fontWeight: "700" },
  sourceCard: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 4 },
  sourceCardTitle: { fontSize: 12, fontWeight: "800" },
  sourceCardText: { fontSize: 12, lineHeight: 17, fontStyle: "italic" },

  // ── Quick prompts ─────────────────────────────────────────────────────────
  quickSection: {
    flexShrink: 0, flexDirection: "row", flexWrap: "wrap",
    paddingHorizontal: 14, gap: 6, paddingBottom: 12,
  },
  quickBtn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB",
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20,
  },
  quickBtnLabel: { fontSize: 12, color: "#4B5563", fontWeight: "600", letterSpacing: 0.1 },

  // ── @ Suggestions ─────────────────────────────────────────────────────────
  suggestSection: {
    flexShrink: 0, flexDirection: "row", flexWrap: "wrap",
    paddingHorizontal: 14, gap: 6, paddingBottom: 8,
  },
  suggestChip: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(20,184,166,0.06)", borderWidth: 1,
    borderColor: "#99F6E4", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16,
  },
  suggestIcon: { fontSize: 12, color: "#0F766E", fontWeight: "700" },
  suggestText: { fontSize: 11, color: "#0F766E", fontWeight: "600" },

  // ── Image preview ─────────────────────────────────────────────────────────
  previewBar: {
    flexDirection: "row", alignItems: "center",
    marginHorizontal: 14, marginBottom: 8,
    backgroundColor: "#FFFFFF", borderRadius: 12,
    borderWidth: 1, borderColor: "#99F6E4",
    padding: 10, gap: 10,
  },
  previewThumb: { width: 48, height: 48, borderRadius: 8, backgroundColor: "#FFFFFF" },
  previewInfo: { flex: 1, gap: 2 },
  previewLabelRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  previewLabel: { fontSize: 10, color: "#0F766E", fontWeight: "700", letterSpacing: 0.3 },
  previewName: { fontSize: 11, color: "#4B5563", fontWeight: "600" },
  previewClose: { flexShrink: 0 },

  // ── PDF Panel ────────────────────────────────────────────────────────────
  pdfPanel: {
    marginHorizontal: 14, marginBottom: 8,
    backgroundColor: "#FFFFFF", borderRadius: 12,
    borderWidth: 1, borderColor: "rgba(59,130,246,0.2)",
    overflow: "hidden",
  },
  pdfPanelHeader: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "center", paddingHorizontal: 12, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: "#E5E7EB",
  },
  pdfPanelTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  pdfPanelIcon: {
    width: 28, height: 28, borderRadius: 7,
    backgroundColor: "rgba(59,130,246,0.1)", borderWidth: 1,
    borderColor: "rgba(59,130,246,0.2)", alignItems: "center", justifyContent: "center",
  },
  pdfPanelTitle: { fontSize: 12, color: "#93c5fd", fontWeight: "700" },
  pdfPanelSub: { fontSize: 10, color: "#4B5563", fontWeight: "500", marginTop: 1 },

  pdfPanelActions: { flexDirection: "row", gap: 6, padding: 10 },
  pdfPanelAction: {
    flex: 1, borderRadius: 8,
    backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB",
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 5, paddingVertical: 10,
  },
  pdfActionDisabled: { opacity: 0.4 },
  pdfActionEmoji: { fontSize: 14 },
  pdfActionLabel: { fontSize: 11, color: "#4B5563", fontWeight: "600" },

  // ── Input bar ─────────────────────────────────────────────────────────────
  inputBar: {
    flexShrink: 0, backgroundColor: "#FFFFFF",
    borderTopWidth: 1, borderTopColor: "#E5E7EB",
    paddingHorizontal: 14, paddingTop: 4, gap: 6,
  },
  inputShell: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#FFFFFF", borderRadius: 22,
    borderWidth: 1, borderColor: "#E5E7EB",
    paddingLeft: 8, paddingRight: 4, minHeight: 48,
  },
  inputShellFocused: { borderColor: "#99F6E4", backgroundColor: "#F0FDFA" },
  textInput: {
    flex: 1, color: "#11181C", fontSize: 14, lineHeight: 20,
    paddingVertical: 12, maxHeight: 120, textAlignVertical: "top", fontWeight: "400",
  },
  inputClear: { paddingRight: 6, paddingLeft: 2 },
  hintBtn: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: "center", justifyContent: "center", flexShrink: 0,
    marginRight: 2,
  },
  attachPlusBtn: {
    width: 32, height: 32, borderRadius: 16,
    alignItems: "center", justifyContent: "center", flexShrink: 0,
    backgroundColor: "#F0FDFA", borderWidth: 1, borderColor: "#99F6E4",
    marginRight: 4,
  },
  attachPlusBtnActive: {
    backgroundColor: "#FFFFFF", borderColor: "#E5E7EB",
  },
  // ── Attachment chips: content-width rectangles (never full width) ──────
  attachChipRow: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 14,
    flexWrap: "nowrap",
  },
  attachChip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#FFFFFF",
    borderWidth: 1, borderColor: "#99F6E4",
    borderRadius: 10,
    paddingVertical: 6, paddingHorizontal: 10,
    maxWidth: "70%",
    flexShrink: 1,
  },
  attachChipThumb: { width: 18, height: 18, borderRadius: 4, backgroundColor: "#FFFFFF" },
  attachChipName: { fontSize: 11, color: "#4B5563", fontWeight: "600", flexShrink: 1 },
  sendBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: "#14B8A6",
    alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  sendBtnOff: { backgroundColor: "#FFFFFF", opacity: 0.5 },
  stopBtn: { backgroundColor: "#f59e0b" },

  inputFooter: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 4, paddingBottom: 2,
  },
  inputHint: { fontSize: 10, color: "#4B5563", fontWeight: "500" },
  modeBtn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "rgba(20,184,166,0.06)", borderWidth: 1,
    borderColor: "#99F6E4", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14,
  },
  modeBtnText: { fontSize: 11, color: "#0F766E", fontWeight: "600" },
  modeBtnTextActive: { color: "#11181C" },
});


// ── Conversation modal styles ──────────────────────────────────────────────
// ── Essay modal styles ──────────────────────────────────────────────────────
const essayModalStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  modal: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 24,
    gap: 16,
  },
  header: {
    gap: 4,
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#11181C',
  },
  subtitle: {
    fontSize: 13,
    color: '#4B5563',
    fontWeight: '500',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  pageBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBtnDisabled: {
    opacity: 0.3,
  },
  pageBtnText: {
    fontSize: 20,
    color: '#0F766E',
    fontWeight: '700',
  },
  input: {
    width: 64,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#14B8A6',
    textAlign: 'center',
    fontSize: 28,
    fontWeight: '700',
    color: '#0F766E',
  },
  hint: {
    textAlign: 'center',
    fontSize: 12,
    color: '#4B5563',
    fontWeight: '500',
  },
  presets: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  presetBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  presetBtnActive: {
    backgroundColor: 'rgba(20,184,166,0.15)',
    borderColor: '#99F6E4',
  },
  presetText: {
    fontSize: 12,
    color: '#4B5563',
    fontWeight: '600',
  },
  presetTextActive: {
    color: '#0F766E',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 13,
    color: '#4B5563',
    fontWeight: '600',
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#14B8A6',
    alignItems: 'center',
  },
  confirmText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sourcesWrap: {
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 12,
  },
  sourcesTitle: {
    fontSize: 12,
    color: '#4B5563',
    fontWeight: '700',
  },
  sourcesEmpty: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 16,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  sourceRowActive: {
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.08)',
  },
  sourceCheck: {
    fontSize: 14,
    color: '#0F766E',
  },
  sourceTitle: {
    fontSize: 12,
    color: '#11181C',
    fontWeight: '600',
  },
  sourceDomain: {
    fontSize: 11,
    color: '#4B5563',
  },
});


// ── Essay streaming + download bar styles ──────────────────────────────────
const essayStreamStyles = StyleSheet.create({
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#14B8A6',
  },
  progressText: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '600',
  },
  wordCount: {
    fontSize: 10,
    color: '#4B5563',
    fontWeight: '500',
    marginTop: 4,
  },
  downloadBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 14,
    marginBottom: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  downloadLabel: {
    fontSize: 12,
    color: '#0F766E',
    fontWeight: '600',
  },
  downloadBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  downloadBtn: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: 'rgba(20,184,166,0.12)',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  downloadBtnDisabled: {
    opacity: 0.4,
  },
  downloadBtnOutline: {
    backgroundColor: 'transparent',
    borderColor: '#E5E7EB',
  },
  downloadBtnText: {
    fontSize: 11,
    color: '#0F766E',
    fontWeight: '700',
  },
});


// ── Mode picker styles ─────────────────────────────────────────────────────
const modelPickerStyles = StyleSheet.create({
  composerBtn: {
    alignSelf: 'flex-start',
    marginLeft: 12,
    marginBottom: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#101010',
    borderWidth: 1,
    borderColor: '#242424',
  },
  composerText: { fontSize: 11, color: '#9ca3af', fontWeight: '700', letterSpacing: 0.2 },
});

const sheetModalStyles = StyleSheet.create({
  backdropWrap: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 2,
  },
  closeBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
});

const attachSheetStyles = StyleSheet.create({
  title: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
    letterSpacing: 0.8,
    paddingHorizontal: 12,
    paddingTop: 2,
    paddingBottom: 4,
  },
  rowIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

const modePickerStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    top: 0,
    justifyContent: 'flex-end',
    zIndex: 100,
  },
  backdrop: {
    flex: 1,
  },
  picker: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 4,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  optionActive: {
    backgroundColor: 'rgba(20,184,166,0.1)',
  },
  optionRadio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionRadioActive: {
    borderColor: '#14B8A6',
  },
  optionRadioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#14B8A6',
  },
  optionTextWrap: {
    flex: 1,
  },
  optionLabel: {
    fontSize: 14,
    color: '#4B5563',
    fontWeight: '600',
  },
  optionLabelActive: {
    color: '#0F766E',
  },
  optionDesc: {
    fontSize: 11,
    color: '#4B5563',
    fontWeight: '400',
    marginTop: 1,
  },
});

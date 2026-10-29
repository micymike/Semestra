
import { BACKEND_URL } from "@/lib/api-config";
import * as Clipboard from "expo-clipboard";
import { MathMarkdownText } from "@/components/math-markdown";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { FlashcardViewer } from "@/components/flashcard/FlashcardViewer";
import { FlashcardSession } from "@/types/flashcard.types";
import { FlashcardService } from "@/services/flashcard.service";
import { buildAITutorContext } from "@/lib/ai-tutor-context";
import { enhancedAIContext } from "@/lib/enhanced-ai-context.service";
import { supabase } from "@/lib/supabase-client";
import { storage } from "@/lib/storage";
import { useAuth } from "@/contexts/auth-context";
import { buildGuestTutorResponse } from "@/lib/guest-tutor";
import { isNewTopicRequest, isExitGuidedRequest } from "@/lib/guided-utils";
import { compressImageToDataUrl } from "@/lib/tutor-image";
import { fetchMentionedFileContext } from "@/lib/file-context";
import { encodeMessageExtras, decodeMessageExtras, withAttachedImageNote, stripAttachedImageNote } from "@/lib/chat-persistence";
import { checkAndIncrementUsage } from "@/lib/ai-usage-guard";
import { getConversationFeedback, setMessageFeedback, type AIFeedback } from "@/lib/ai-feedback";
import { classifyAIError, friendlyAIErrorMessage } from "@/lib/ai-errors";
import { useEntitlements } from "@/hooks/use-entitlements";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, useLocalSearchParams } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { Image, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { queryEssayStream, queryAIStream, classifyIntentWithLLM, intentToAIMode, QueryIntent, getCrisisInterventionMessage, generateConversationSummary } from "../../lib/services/ai-service";
import { vaultAIContext, VaultNote } from "../../lib/vault-ai-context.service";
import { exportEssayPdf } from "../../lib/essay-export";
import { suggestVideos, YouTubeVideo } from "@/lib/youtube-search";

import { StudyTopic, StudySession, StudyMessage, SessionPhase, createSession, deriveStudyTopic, getTopicMastery, updateTopicMastery, saveSession, getNextPhase, getSessionHistory } from "@/lib/study-session";
import { buildGuidedLearningPrompt, parseTutorResponse } from "@/lib/guided-learning-prompt";
import { simpleFreeAI, createStreamControl, type EssayResearchSource, type StreamControl } from "@/lib/simple-free-ai";
import { MCQBlock, parseMCQ } from "@/components/ai/mcq-block";
import { ChallengeBlock } from "@/components/ai/challenge-block";
import { parseChallengeSegments } from "@/lib/challenge-protocol";
import { parseMarkingSegments } from "@/lib/marking-protocol";
import { MarkingResult } from "@/components/ai/marking-result";
import { ThinkingStatus } from "@/components/ai/thinking-status";
import { AISettingsModal } from "@/components/ai/ai-settings-modal";
import { getMemoryContext } from "@/lib/ai-memory-import";
import { AIConversationService, AIConversation } from "@/lib/ai-conversation-service";
import { replaceMessageAt, sliceBefore } from "@/lib/chat-branch";
import { ArtifactCanvas, ArtifactCard } from "@/components/canvas/ArtifactCanvas";
import {
  makeArtifact,
  parseArtifactSegments,
  encodeReportBlock,
  encodeEssayBlock,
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

type Message = {
  role: "user" | "ai";
  content: string;
  timestamp: Date;
  /** Supabase ai_messages id — attached after save; enables branch pruning. */
  id?: string;
  imageUri?: string;
  imageName?: string;
  videos?: YouTubeVideo[];
  artifact?: Artifact;
  feedback?: AIFeedback | null;
  /** True when the student stopped generation mid-stream. */
  stopped?: boolean;
};

type UploadedFile = {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
};

type AIMode = 'normal' | 'thinking' | 'human' | 'essay' | 'slides' | 'report' | 'guided';

// ── Quick Prompts ─────────────────────────────────────────────────────────────
const QUICK_PROMPTS = [
  { icon: "clock.arrow.circlepath", label: "Missed this week?", text: "What did I miss this week? Please summarize my recent notifications." },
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

// ── Component ─────────────────────────────────────────────────────────────────
export default function AITutorScreen(props: AITutorScreenProps) {
  const { user } = useAuth();
  const entitlements = useEntitlements(user?.id);
  const router = useRouter();
  const params = useLocalSearchParams();
  const unitName = (params.unitName as string) || props.unitName;
  const unitId = (params.unitId as string) || props.unitId;

  const [selectedCourse] = useState<any>(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const convoGenRef = useRef(0);
  // Active SSE stream handle (Stop button / conversation switch cancels it).
  const streamControlRef = useRef<StreamControl | null>(null);
  // Latest streamed text of the in-flight send (saved if the user stops).
  const activeStreamTextRef = useRef('');
  const [showConversations, setShowConversations] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [userFiles, setUserFiles] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [pendingImage, setPendingImage] = useState<UploadedFile | null>(null);
  const [pendingFile, setPendingFile] = useState<UploadedFile | null>(null);
  const [showPDFOptions, setShowPDFOptions] = useState(false);
  const [extractedPDFText, setExtractedPDFText] = useState<string | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionProgress, setExtractionProgress] = useState<string>("");
  const [inputFocused, setInputFocused] = useState(false);
  const [currentAIMode, setCurrentAIMode] = useState<AIMode>('normal');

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

  // Flashcard state
  const [flashcardSession, setFlashcardSession] = useState<FlashcardSession | null>(null);

  // Web notes panel state
  const [vaultNotesList, setVaultNotesList] = useState<VaultNote[]>([]);
  const [noteSearchQuery, setNoteSearchQuery] = useState("");
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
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
  const [showAISettings, setShowAISettings] = useState(false);

  // ── Canvas: the unified workspace for made artifacts (slides / documents)
  const [canvasArtifact, setCanvasArtifact] = useState<Artifact | null>(null);


  // ── Inline Guided Learning state ──────────────────────────────────────────
  const [guidedSession, setGuidedSession] = useState<StudySession | null>(null);
  const [guidedReferenceMaterial, setGuidedReferenceMaterial] = useState<string | null>(null);
  const [guidedHintLevel, setGuidedHintLevel] = useState(0);

  const pendingEssayQueryRef = useRef<string>("");
  const selectedEssaySourcesRef = useRef<EssayResearchSource[]>([]);
  // Conversations already auto-retitled this session (avoid repeat LLM calls).
  const retitledConvosRef = useRef<Set<string>>(new Set());
  // Message count at the last summary write per conversation — summaries
  // refresh every 15 NEW messages even when edits shift the total length.
  const lastSummaryCountRef = useRef<Map<string, number>>(new Map());

  const scrollRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);
  const insets = useSafeAreaInsets();
  const isGuest = !user;

  // Handle selected tool from AI tools page (Study Hub, Progress nudge…)
  useEffect(() => {
    const selectedTool = params.selectedTool as string;
    const topic = (params.topic as string)?.trim();

    if (selectedTool === '/guided') {
      setCurrentAIMode('guided');
      // Progress "Practice →" deep-link carries the topic: prefill the box so
      // one tap starts the session (topic-switch logic handles the rest).
      if (topic) {
        setInput(`Let's study ${topic.slice(0, 80)}`);
        setTimeout(() => inputRef.current?.focus(), 300);
      }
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

  // Load messages from storage on mount or when user becomes available
  const historyLoadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!user?.id || historyLoadedRef.current === user.id) return;
    historyLoadedRef.current = user.id;

    const loadMessages = async () => {
      try {
        // Load conversation list from Supabase
        const convos = await AIConversationService.listConversations();
        setConversations(convos);

        // Load most recent conversation's messages from Supabase
        if (convos.length > 0) {
          const latest = convos[0];
          setConversationId(latest.id);
          const dbMessages = await AIConversationService.loadMessages(latest.id);
          if (dbMessages.length > 0) {
            const feedback = await getConversationFeedback(latest.id);
            setMessages(toUiMessages(dbMessages, feedback));
          } else {
            // Conversation exists but messages empty — fall back to AsyncStorage
            const cachedMessages = await storage.getData(`ai_tutor_messages_${user.id}`);
            if (cachedMessages && Array.isArray(cachedMessages) && cachedMessages.length > 0) {
              const parsedMessages = cachedMessages.map((msg: any) => ({
                ...msg,
                timestamp: new Date(msg.timestamp)
              }));
              setMessages(parsedMessages);
            }
          }
        } else {
          // Fallback to AsyncStorage for migration
          const cachedMessages = await storage.getData(`ai_tutor_messages_${user.id}`);
          if (cachedMessages && Array.isArray(cachedMessages)) {
            const parsedMessages = cachedMessages.map((msg: any) => ({
              ...msg,
              timestamp: new Date(msg.timestamp)
            }));
            setMessages(parsedMessages);
          }
        }

        // Restore in-progress guided learning session
        const sessions = await getSessionHistory(user.id);
        const inProgress = sessions.find(
          (s) => !s.completed && s.messages.length > 0,
        );
        if (inProgress) {
          setGuidedSession(inProgress);
          setCurrentAIMode('guided');
        }
      } catch (error) {
        console.error("[AITutor] Error loading messages:", error);
      }
    };
    
    loadMessages();
  }, [user?.id]);

  // Save messages to storage whenever they change
  useEffect(() => {
    const saveMessages = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || messages.length === 0) return;
        
        // Save to AsyncStorage as backup
        await storage.saveData(`ai_tutor_messages_${user.id}`, messages);
      } catch (error) {
        console.error("[AITutor] Error saving messages:", error);
      }
    };
    
    if (messages.length > 0) {
      saveMessages();
    }
  }, [messages]);

  // ── Fetch user class and files ───────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      
      await vaultAIContext.initialize(user.id);
      await enhancedAIContext.initialize(user.id);
      const { data: files } = await supabase
        .from("files").select("id, title").eq("uploader_id", user.id);
      if (files)
        setUserFiles(files.map((f: any) => ({ id: f.id, label: `@${f.title}`, type: "file" })));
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
  const updateSuggestions = (text: string) => {
    const atIndex = text.lastIndexOf("@");
    setSuggestions(
      atIndex !== -1
        ? userFiles
            .filter(opt => opt.label.toLowerCase().includes(text.slice(atIndex + 1).toLowerCase()))
            .map(opt => opt.label)
            .slice(0, 5)
        : [],
    );
  };

  const applySuggestion = (suggestion: string) => {
    setInput(input.slice(0, input.lastIndexOf("@")) + suggestion + " ");
    setSuggestions([]);
  };

  // ── Clear ─────────────────────────────────────────────────────────────────
  const clearHistory = async () => {
    streamControlRef.current?.abort();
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
    setInput("");
    setFlashcardSession(null);
    // Guided Learning reset — previously sticky: clearing chat left the old
    // guidedSession alive so the next message resumed the old topic.
    setGuidedSession(null);
    setGuidedReferenceMaterial(null);
    setGuidedHintLevel(0);
    setCompletedEssayText("");
    setCompletedEssayTopic("");
    setIsEssayStreaming(false);
    setStreamingEssayText("");
    setShowModePicker(false);
    setCurrentAIMode("normal");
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

  // ── Save a message to Supabase (returns the row id for branch pruning) ──
  const saveMessageToSupabase = async (
    role: 'user' | 'ai',
    content: string,
    convoId?: string | null,
    extras?: { videos?: YouTubeVideo[]; imageName?: string },
  ): Promise<string | null> => {
    const cid = convoId || conversationId;
    if (!cid) return null;
    try {
      let stored = content;
      if (role === 'user' && extras?.imageName) {
        stored = withAttachedImageNote(stored, extras.imageName);
      }
      if (role === 'ai' && extras?.videos && extras.videos.length > 0) {
        stored = encodeMessageExtras(stored, { videos: extras.videos });
      }
      return await AIConversationService.saveMessage(cid, role, stored);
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

  // ── Prune a discarded retry/edit branch from Supabase ────────────────────
  // Keeps the database transcript identical to the visible branch: without
  // this, reloads resurrect messages the student edited away.
  const pruneBranchFromSupabase = async (
    convoId: string | null,
    dropped: Message[],
  ): Promise<void> => {
    if (!convoId || dropped.length === 0) return;
    try {
      const ids = dropped.map((m) => m.id).filter((id): id is string => !!id);
      if (ids.length === dropped.length) {
        await AIConversationService.deleteMessages(ids);
        return;
      }
      const first = dropped[0];
      if (first?.timestamp) {
        await AIConversationService.deleteMessagesAfter(convoId, first.timestamp);
      }
    } catch (e) {
      console.error('[AITutor] Failed to prune branch:', e);
    }
  };

  // Stable key for per-message feedback (DB id when saved, else timestamp).
  const messageKey = (m: Message): string => m.id ?? `ts:${m.timestamp.getTime()}`;

  // Display/persistence content → model-safe history text (no video fences,
  // no attachment markers whose bytes don't travel with the follow-up).
  const toHistoryContent = (content: string): string =>
    stripAttachedImageNote(decodeMessageExtras(content).content);

  // ── Map Supabase rows to UI messages (decode persisted extras) ──────────
  const toUiMessages = (
    dbMessages: { id: string; role: string; content: string; created_at: string }[],
    feedbackByKey: Record<string, AIFeedback> = {},
  ): Message[] =>
    dbMessages.map((msg) => {
      const { content, videos } = decodeMessageExtras(msg.content);
      const timestamp = new Date(msg.created_at);
      const key = msg.id ?? `ts:${timestamp.getTime()}`;
      return {
        id: msg.id,
        role: msg.role === 'ai' ? 'ai' : (msg.role as 'user' | 'ai'),
        content,
        timestamp,
        videos,
        feedback: feedbackByKey[key] ?? null,
      };
    });

  // ── Maybe generate and save conversation summary ─────────────────────────
  const maybeUpdateSummary = async (allMessages: Message[], convoId?: string | null) => {
    const cid = convoId || conversationId;
    if (!cid || allMessages.length === 0) return;
    const lastCount = lastSummaryCountRef.current.get(cid) ?? 0;
    if (allMessages.length - lastCount < 15) return;
    try {
      const turns: { role: string; content: string }[] = allMessages.map(m => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: toHistoryContent(m.content),
      }));
      const summary = await generateConversationSummary(turns);
      if (summary) {
        await AIConversationService.updateSummary(cid, summary);
        setConversations(prev => prev.map(c => c.id === cid ? { ...c, summary } : c));
      }
      lastSummaryCountRef.current.set(cid, allMessages.length);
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
    // 3rd user message ≈ enough context, early enough to matter. Edits can
    // shift the count, so trigger on "at least 3" (the ref keeps it once).
    if (userMsgs.length < 3) return;
    retitledConvosRef.current.add(cid);
    try {
      const excerpt = allMessages
        .slice(0, 6)
        .map((m) => `${m.role}: ${toHistoryContent(m.content).slice(0, 200)}`)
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
    try {
      streamControlRef.current?.abort();
      convoGenRef.current++;
      setShowConversations(false);
      setConversationId(convoId);
      setMessages([]);
      // Switching conversations must not carry the old guided topic over —
      // otherwise the balloon session haunts the new chat too.
      setGuidedSession(null);
      setGuidedReferenceMaterial(null);
      setGuidedHintLevel(0);
      setCurrentAIMode('normal');
      const dbMessages = await AIConversationService.loadMessages(convoId);
      if (dbMessages.length > 0) {
        const feedback = await getConversationFeedback(convoId);
        setMessages(toUiMessages(dbMessages, feedback));
      }
      const convos = await AIConversationService.listConversations();
      setConversations(convos);
    } catch (e) {
      console.error('[AITutor] Failed to load conversation:', e);
    }
  };

  // ── Delete a conversation ────────────────────────────────────────────────
  const deleteConversation = async (convoId: string) => {
    try {
      await AIConversationService.deleteConversation(convoId);
      const convos = await AIConversationService.listConversations();
      setConversations(convos);
      if (conversationId === convoId) {
        streamControlRef.current?.abort();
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
  const pickImage = async () => {
    if (!requireAuth("Uploading images", router, isGuest)) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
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

  // ── Take a photo on the spot (camera) ─────────────────────────────────────
  const takePhoto = async () => {
    if (!requireAuth("Taking photos", router, isGuest)) return;

    // Web has no native camera module — drive the device camera through a
    // hidden <input capture>. Browsers that ignore `capture` (desktop) simply
    // fall back to the regular file picker.
    if (Platform.OS === "web") {
      try {
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = "image/*";
        fileInput.capture = "environment";
        fileInput.style.display = "none";
        const handleFile = () => {
          const file = fileInput.files?.[0];
          fileInput.remove();
          if (!file) return;
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === "string") {
              setPendingImage({
                uri: reader.result,
                name: file.name || `photo_${Date.now()}.jpg`,
                size: file.size || 0,
                mimeType: file.type || "image/jpeg",
              });
              setTimeout(() => inputRef.current?.focus(), 300);
            }
          };
          reader.readAsDataURL(file);
        };
        fileInput.addEventListener("change", handleFile);
        fileInput.addEventListener("cancel", handleFile);
        document.body.appendChild(fileInput);
        fileInput.click();
      } catch {
        Alert.alert("Error", "Couldn't open the camera. Try attaching a photo instead.");
      }
      return;
    }

    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Camera Access Needed",
          "Allow camera access so you can snap a photo for your tutor.",
        );
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.8,
      });
      if (!result.canceled && result.assets?.[0]) {
        const asset = result.assets[0];
        setPendingImage({
          uri: asset.uri,
          name: `photo_${Date.now()}.jpg`,
          size: asset.fileSize || 0,
          mimeType: asset.mimeType || "image/jpeg",
        });
        setTimeout(() => inputRef.current?.focus(), 300);
      }
    } catch {
      Alert.alert("Error", "Couldn't open the camera. Please try again.");
    }
  };

  // ── Pick Document (PDF or DOCX) ─────────────────────────────────────────
  const pickDocument = async () => {
    if (!requireAuth("Uploading documents", router, isGuest)) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const isDocx = asset.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" 
          || asset.name?.toLowerCase().endsWith('.docx');
        setPendingFile({
          uri: asset.uri,
          name: asset.name || `document_${Date.now()}.${isDocx ? 'docx' : 'pdf'}`,
          size: asset.size || 0,
          mimeType: asset.mimeType || (isDocx ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf"),
        });
        setShowPDFOptions(true);
        await extractDocumentText(asset);
      }
    } catch {
      Alert.alert("Error", "Failed to pick document. Please try again.");
    }
  };

  // ── Extract text from PDF or DOCX (using backend) ──────────────────────
  const extractDocumentText = async (file: any) => {
    setIsExtracting(true);
    try {
      // Server (multer + text extractor) allows 50MB — big unit PDFs are the
      // whole point of raising this from 5MB.
      if (file.size > 50 * 1024 * 1024) {
        Alert.alert("File Too Large", "Please use a file under 50MB.");
        return;
      }

      setExtractionProgress("standby as we process the document...");

      const backendUrl = BACKEND_URL;
      const extractUrl = `${backendUrl}/file-extraction/extract-text`;

      const isDocx = file.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" 
        || file.name?.toLowerCase().endsWith('.docx');
      const fileType = isDocx ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf";

      console.log("[AITutor] Sending document to:", extractUrl, "type:", fileType);
      console.log("[AITutor] File size:", file.size);

      // Create FormData for multipart upload (handles larger files better than JSON)
      const formData = new FormData();
      const fileName = file.name || (isDocx ? "document.docx" : "document.pdf");
      // Browsers require a real File/Blob; React Native uses the {uri,name,type}
      // shape. expo-document-picker exposes the File on web as `asset.file`.
      if (file?.file) {
        formData.append("file", file.file, fileName);
      } else {
        formData.append("file", {
          uri: file.uri,
          name: fileName,
          type: fileType,
        } as any);
      }

      const response = await fetch(extractUrl, {
        method: "POST",
        body: formData,
        // Don't set Content-Type header - fetch sets it automatically with boundary for FormData
      });

      console.log("[AITutor] Response status:", response.status);

      let result;
      try {
        result = await response.json();
      } catch (parseError) {
        console.error("[AITutor] Failed to parse response:", parseError);
        const text = await response.text();
        console.log("[AITutor] Raw response:", text.substring(0, 500));
        throw new Error("Invalid response from server");
      }

      console.log("[AITutor] Response result:", result);

      if (!response.ok || !result.success) {
        throw new Error(result.error || result.message || `Failed to extract text from document (HTTP ${response.status})`);
      }

      const extractedText = result.data?.extractedText;

      if (!extractedText || extractedText.trim().length === 0) {
        throw new Error("No text could be extracted from this document.");
      }

      // Cap what enters chat context: a 50MB unit PDF can extract to hundreds
      // of thousands of chars — far past what should ride along on every LLM
      // message (context window + per-message cost). The full text still lives
      // on the server for RAG/embeddings; only the chat carry-along is capped.
      const MAX_TUTOR_DOC_CHARS = 40000;
      const trimmed = extractedText.trim();
      const isCapped = trimmed.length > MAX_TUTOR_DOC_CHARS;
      setExtractedPDFText(isCapped ? trimmed.slice(0, MAX_TUTOR_DOC_CHARS) : trimmed);
      setExtractionProgress(`Done! (${result.data?.wordCount || 0} words) — ready to chat, make cards, or summarize.`);
      console.log("[AITutor] Document extracted:", result.data?.wordCount, "words, capped:", isCapped);

      setTimeout(() => setExtractionProgress(""), 2000);
    } catch (error: any) {
      console.error("[AITutor] Document extraction failed:", error);
      // Prefer the backend's specific, sanitized reason (e.g.
      // "This PDF is password-protected...") over a generic retry hint.
      const reason =
        typeof error?.message === "string" && error.message.trim().length > 0
          ? error.message
          : "I couldn't extract text from this file. Make sure it's a valid PDF or DOCX under 50 MB, then try again.";
      Alert.alert("Couldn't Read That Document", reason);
      setPendingFile(null);
      setShowPDFOptions(false);
      setExtractionProgress("");
    } finally {
      setIsExtracting(false);
    }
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

  // ── Shared chat context (essay + normal flows) ─────────────────────────────
  // One builder so @-mention handling, attached docs, history shaping, and
  // memory can't drift between modes. `intent` lets the context assembly
  // skip fetches pure-generation intents never need (announcements, roster).
  const buildChatContext = async (
    userId: string,
    userText: string,
    historyBase: Message[],
    activeConvoId: string | null,
    intent?: QueryIntent,
    extra?: Record<string, unknown>,
  ) => {
    const tutorContext = await buildAITutorContext(
      userId,
      userText,
      unitId,
      intent ? { intent } : undefined,
    );
    const mentionedFiles = userFiles.filter((f: { label: string }) =>
      userText.includes(f.label),
    );
    const mentionedContext = await fetchMentionedFileContext(mentionedFiles, unitId);
    let retrievedContext: string | undefined = mentionedContext || undefined;
    // The attached note/PDF always rides along, whether or not anything
    // was @-mentioned.
    if (extractedPDFText) {
      const docBlock = `File: ${pendingFile?.name || "attached document"}\nContent:\n${extractedPDFText}`;
      retrievedContext = retrievedContext
        ? `${retrievedContext}\n---\n${docBlock}`
        : docBlock;
    }
    const conversationHistory = historyBase.slice(-30).map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: toHistoryContent(m.content),
    }));
    const currentConvo = conversations.find((c) => c.id === (activeConvoId || conversationId));
    const memoryContext = await getMemoryContext();
    return {
      currentUnit: unitId || "main_dashboard",
      unitName: unitName || selectedCourse?.name || "Main Dashboard",
      courseName: tutorContext.academicContext?.courseName || selectedCourse?.name,
      searchScope: ["notifications", "notes", "pdfs", "assignments"],
      conversationHistory,
      conversationSummary: currentConvo?.summary,
      vaultContext: tutorContext.vaultContext,
      academicContext: tutorContext.academicContext,
      units: tutorContext.units,
      announcements: tutorContext.announcements,
      notifications: tutorContext.notifications,
      query: userText,
      persona: memoryContext.persona,
      memory: memoryContext.memory,
      ...(retrievedContext ? { retrievedContext } : {}),
      ...extra,
    };
  };

  // Intents where a YouTube suggestion is worth its (LLM-judged) cost.
  // Skipped for math/essay/deadline/vault/vision/support turns.
  const shouldSuggestVideos = (intent?: QueryIntent | null): boolean => {
    if (!intent) return true;
    return (
      intent === 'explain' ||
      intent === 'guided_learning' ||
      intent === 'quiz' ||
      intent === 'general' ||
      intent === 'study_plan' ||
      intent === 'exam_tips' ||
      intent === 'summarise' ||
      intent === 'missed_content'
    );
  };

  // ── Send ──────────────────────────────────────────────────────────────────
  const sendMessage = async (overrideText?: string, opts?: { skipUserMessage?: boolean; historyOverride?: Message[] }) => {
    const gen = convoGenRef.current;
    const textContent = (overrideText || input).trim();
    const hasImage = !!pendingImage;
    if (!textContent && !hasImage) return;
    if (isLoading) return;

    // Daily abuse caps (signed-in only — guests never reach the API).
    if (!isGuest && user?.id) {
      const msgGuard = await checkAndIncrementUsage(user.id, 'message');
      if (!msgGuard.allowed) {
        Alert.alert('Daily limit reached', msgGuard.reason || 'Please try again tomorrow.');
        return;
      }
      if (hasImage) {
        const imgGuard = await checkAndIncrementUsage(user.id, 'image');
        if (!imgGuard.allowed) {
          Alert.alert('Daily limit reached', imgGuard.reason || 'Please try again tomorrow.');
          return;
        }
      }
    }

    let activeMode = currentAIMode;

    // ── Guided escape hatch: "exit guided" drops back to normal chat ────────
    if (currentAIMode === 'guided' && isExitGuidedRequest(textContent)) {
      try {
        const { data: { user: exitUser } } = await supabase.auth.getUser();
        if (exitUser?.id && guidedSession) {
          await saveSession(exitUser.id, { ...guidedSession, completed: true, endTime: new Date() });
        }
      } catch {}
      setGuidedSession(null);
      setGuidedReferenceMaterial(null);
      setGuidedHintLevel(0);
      setCurrentAIMode('normal');
      activeMode = 'normal';
    }

    // ── Normal mode: fire LLM classification in parallel, don't block ────────
    // historyBase: retry / edit-prompt pass the already-updated branch so
    // the model never sees the discarded branch (avoids the stale closure).
    const historyBase = opts?.historyOverride ?? messages;
    let classifiedIntent: QueryIntent | undefined;
    let intentPromise: Promise<QueryIntent> | null = null;
    if (currentAIMode === 'normal' && textContent && !isGuest) {
      const history = historyBase.slice(-5).map(m => ({
        role: m.role === "user" ? "user" : "assistant",
        content: toHistoryContent(m.content),
      }));
      intentPromise = classifyIntentWithLLM(textContent, history);
    }

    // ── Show user message + typing indicator IMMEDIATELY ──────────────────────
    const userText = textContent || "Please analyze this image and describe what you see.";
    const skipUserMessage = !!opts?.skipUserMessage;
    const userMsg: Message = { role: "user", content: userText, timestamp: new Date(), imageUri: pendingImage?.uri, imageName: pendingImage?.name };
    if (!skipUserMessage) {
      setMessages(prev => [...prev, userMsg]);
    }
    // Retry / edit-prompt resends pass the already-updated branch as
    // historyOverride so the model never sees the discarded branch (and the
    // stale render-scope `messages` closure is not used).
    // In the skip path (essay confirm) the user message is already in `messages`
    const summaryHistory = skipUserMessage ? historyBase : [...historyBase, userMsg];
    setInput("");
    setSuggestions([]);

    // ── Persist user message to Supabase ──────────────────────────────────────
    const activeConvoId = await ensureConversation(userText);
    if (!skipUserMessage) {
      const userRowId = await saveMessageToSupabase('user', userText, activeConvoId, {
        imageName: pendingImage?.name,
      });
      if (userRowId) {
        setMessages((prev) => prev.map((m) => (m === userMsg ? { ...m, id: userRowId } : m)));
      }
    }

    const imageSnapshot = pendingImage;
    setPendingImage(null);
    setIsLoading(true);
    activeStreamTextRef.current = '';
    const streamControl = createStreamControl();
    streamControlRef.current = streamControl;
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    // ── Wait for intent classification (non-blocking for most cases) ──────────
    if (intentPromise) {
      try {
        classifiedIntent = await intentPromise;
        const routedMode = intentToAIMode(classifiedIntent);
        if (routedMode === 'guided') {
          activeMode = 'guided';
          setCurrentAIMode('guided');
        } else if (routedMode === 'essay') {          // Essay mode: show modal, keep user message visible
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

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setMessages(prev => [...prev, { role: "ai", content: buildGuestTutorResponse(userText), timestamp: new Date() }]);
        return;
      }

      // Crisis routing (all modes): support resources REPLACE the AI turn —
      // no model call follows, so tone can never contradict the resources.
      const crisisReply = getCrisisInterventionMessage(userText);
      if (crisisReply) {
        const crisisMessage: Message = { role: "ai", content: crisisReply, timestamp: new Date() };
        setMessages((prev) => [...prev, crisisMessage]);
        const crisisId = await saveMessageToSupabase('ai', crisisReply, activeConvoId);
        attachIdToLastAi(crisisId, gen);
        maybeUpdateSummary([...summaryHistory, crisisMessage], activeConvoId);
        maybeRetitleConversation([...summaryHistory, crisisMessage], activeConvoId);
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

        const context = await buildChatContext(user.id, userText, historyBase, activeConvoId, 'essay', {
          essayPages,
          researchSources: selectedEssaySourcesRef.current,
        });

        // Add a streaming message placeholder
        setMessages(prev => [...prev, { role: "ai", content: "", timestamp: new Date() }]);

        // No video suggestions for essays — long-form writing rarely benefits,
        // and each suggestion costs an LLM judgement call.
        // Stream the essay
        let fullEssayText = '';
        await queryEssayStream(userText, context, essayPages, (chunk) => {
          if (!chunk.done && chunk.data) {
            fullEssayText += chunk.data;
            activeStreamTextRef.current = fullEssayText;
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
        }, streamControl);

        setIsEssayStreaming(false);
        setStreamingEssayText('');

        setCompletedEssayText(fullEssayText);
        setCompletedEssayTopic(userText);
        openEssayInCanvas(fullEssayText, userText);

        // Persist as an essay artifact block so reloads render a Canvas card
        // instead of a wall of text (the live bubble keeps the full text).
        const essayStored = `Your essay on **${userText.slice(0, 120)}** is ready — open it in Canvas to read or export as PDF / Word.\n${encodeEssayBlock(fullEssayText)}`;
        const essayRowId = await saveMessageToSupabase('ai', essayStored, activeConvoId);
        attachIdToLastAi(essayRowId, gen);
        maybeUpdateSummary([...summaryHistory, { role: 'ai', content: fullEssayText, timestamp: new Date() }], activeConvoId);
        maybeRetitleConversation([...summaryHistory, { role: 'ai', content: fullEssayText, timestamp: new Date() }], activeConvoId);
      } else if (activeMode === 'guided') {
        // ── Inline Guided Learning flow ────────────────────────────────────
        let session = guidedSession;

        // Topic-switch fix: "lets study linear algebra 2" while a balloon
        // session is open must archive the old session and start fresh —
        // otherwise the old topicName + phase stick forever.
        if (session && isNewTopicRequest(userText, session)) {
          try {
            if (user?.id) {
              await saveSession(user.id, { ...session, completed: true, endTime: new Date() });
            }
          } catch {}
          session = null;
          setGuidedSession(null);
          setGuidedHintLevel(0);
          setGuidedReferenceMaterial(null);
        }

        if (!session) {
          // First message in guided mode — derive a stable topic identity
          // (scaffolding-free name + punctuation-free mastery key).
          const { id: topicId, name: topicName } = deriveStudyTopic(userText);
          const studyTopicObj: StudyTopic = {
            id: topicId,
            name: topicName,
            unitCode: unitName || undefined,
            unitName: unitName || undefined,
          };

          const existingMastery = user?.id ? await getTopicMastery(user.id, topicId) : null;
          session = createSession(studyTopicObj, existingMastery);
          setGuidedSession(session);

          // Capture uploaded note as reference material
          if (extractedPDFText) {
            setGuidedReferenceMaterial(extractedPDFText);
            setExtractedPDFText(null);
            setPendingFile(null);
            setShowPDFOptions(false);
          }
        }

        // Add student message to the session
        const studentMsg: StudyMessage = {
          id: `msg_${Date.now()}`,
          role: 'student',
          content: userText,
          phase: session.phase,
          timestamp: new Date(),
        };

        const updatedSession: StudySession = {
          ...session,
          messages: [...session.messages, studentMsg],
          questionsAsked: session.questionsAsked + 1,
        };
        setGuidedSession(updatedSession);

        // Build the guided learning system prompt
        const guidedSystemPrompt = buildGuidedLearningPrompt(updatedSession, {
          unitContext: unitName,
          vaultContext: undefined,
          referenceMaterial: guidedReferenceMaterial || extractedPDFText || undefined,
          requestedHintLevel: guidedHintLevel > 0 ? guidedHintLevel : undefined,
          studentName: user?.user_metadata?.full_name,
        });

        const allGuidedMsgs = updatedSession.messages.map((m) => ({
          role: m.role === 'tutor' ? 'assistant' : 'user',
          content: m.content,
        }));
        const MAX_GUIDED_TOKENS = 8000;
        const selectedGuidedMsgs: typeof allGuidedMsgs = [];
        let guidedTokenEst = 0;
        for (let i = allGuidedMsgs.length - 1; i >= 0; i--) {
          const msgT = Math.ceil(allGuidedMsgs[i].content.length / 4) + 4;
          if (guidedTokenEst + msgT > MAX_GUIDED_TOKENS && selectedGuidedMsgs.length > 0) break;
          selectedGuidedMsgs.unshift(allGuidedMsgs[i]);
          guidedTokenEst += msgT;
        }

        const guidedMessages: { role: string; content: any }[] = [
          { role: 'system', content: guidedSystemPrompt },
          ...selectedGuidedMsgs,
        ];

        // Thread image through guided mode if present
        let guidedIntent: 'general' | 'vision' = 'general';
        if (imageSnapshot) {
          try {
            const guidedImageData = await compressImageToDataUrl(imageSnapshot.uri);
            const lastUserMsg = [...guidedMessages].reverse().find(m => m.role === 'user');
            if (lastUserMsg) {
              lastUserMsg.content = [
                { type: 'text', text: lastUserMsg.content },
                { type: 'image_url', image_url: { url: guidedImageData } },
              ];
            }
            guidedIntent = 'vision';
          } catch (e) {
            if (e instanceof Error && e.message === 'IMAGE_TOO_LARGE') {
              Alert.alert('Photo too large', 'That photo is too large to send. Try a smaller photo or a screenshot instead.');
            } else {
              console.error('[AITutor] Guided image compression failed:', e);
            }
          }
        }

        // Add placeholder AI message for streaming
        setMessages(prev => [...prev, { role: "ai", content: "", timestamp: new Date() }]);

        // Stream the guided learning response with progressive text display
        let guidedText = "";
        try {
          await simpleFreeAI.chatStream(guidedMessages, guidedIntent, {
            temperature: 0.7,
            maxTokens: 4000,
          }, (chunk) => {
            if (!chunk.done && chunk.data) {
              guidedText += chunk.data;
              activeStreamTextRef.current = guidedText;
              const cleanStream = guidedText
                .replace(/\[ACTION:[^\]]*\]/gi, '')
                .replace(/\[CONCEPT:[^\]]*\]/gi, '')
                .trim();
              setMessages(prev => { if (convoGenRef.current !== gen) return prev;                 const updated = [...prev];
                const lastIdx = updated.length - 1;
                if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
                  updated[lastIdx] = { ...updated[lastIdx], content: cleanStream };
                }
                return updated;
              });
              setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
            }
          }, streamControl);
        } catch (streamErr) {
          // A user stop must not trigger the fallback completion.
          if (classifyAIError(streamErr) === 'aborted') throw streamErr;
          console.error("[AITutor] Guided stream failed, falling back to non-streaming:", streamErr);
          const fallbackResp = await simpleFreeAI.chatCompletion(guidedMessages, 'general', {
            temperature: 0.7,
            maxTokens: 4000,
          });
          guidedText = typeof fallbackResp === 'string'
            ? fallbackResp
            : fallbackResp?.choices?.[0]?.message?.content || fallbackResp?.content || String(fallbackResp);
        }

        // Strip action markers and concept tags for display
        const cleanGuidedText = (guidedText || '')
          .replace(/\[ACTION:[^\]]*\]/gi, '')
          .replace(/\[CONCEPT:[^\]]*\]/gi, '')
          .trim();

        // An empty response means BOTH the streaming call and the non-stream
        // fallback produced nothing — that's a failure, not a greeting. Throw
        // so the user sees an honest error instead of a fake friendly reply.
        if (!cleanGuidedText) {
          throw new Error("Guided tutor returned an empty response");
        }

        // Add tutor message to session
        const tutorMsg: StudyMessage = {
          id: `msg_${Date.now()}`,
          role: 'tutor',
          content: cleanGuidedText || "I'm here — what would you like to explore?",
          phase: updatedSession.phase,
          timestamp: new Date(),
        };

        const sessionWithReply: StudySession = {
          ...updatedSession,
          messages: [...updatedSession.messages, tutorMsg],
        };

        // Parse the raw AI response for phase transitions, evaluations, and concepts
        const parsed = parseTutorResponse(guidedText || '', {
          phase: updatedSession.phase,
          authorizedHintLevel: guidedHintLevel,
        });

        // Advance phase if the model signaled completion
        let finalSession = sessionWithReply;
        if (parsed.phaseDone && updatedSession.phase !== 'summary') {
          const nextPhase = getNextPhase(sessionWithReply);
          if (nextPhase !== updatedSession.phase) {
            finalSession = { ...sessionWithReply, phase: nextPhase };
          }
        }

        // Update mastery on every scored evaluation — the concept tag only
        // names the skill, its absence must not swallow the learning signal.
        if (parsed.correct !== undefined && user?.id) {
          try {
            const updatedMastery = await updateTopicMastery(
              user.id,
              finalSession.topicId,
              finalSession.topicName,
              parsed.correct,
              guidedHintLevel,
            );
            finalSession = { ...finalSession, mastery: updatedMastery };
          } catch { /* mastery update is non-critical */ }
        }

        setGuidedSession(finalSession);

        // Reset hint level after each turn
        setGuidedHintLevel(0);

        // Update the final message content
        setMessages(prev => {           const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
            updated[lastIdx] = { ...updated[lastIdx], content: cleanGuidedText || "I'm here — what would you like to explore?" };
          }
          return updated;
        });

        // Save session periodically
        if (user?.id) {
          try { await saveSession(user.id, finalSession); } catch { }
        }

        const guidedResponseText = cleanGuidedText || "I'm here — what would you like to explore?";
        const guidedRowId = await saveMessageToSupabase('ai', guidedResponseText, activeConvoId);
        attachIdToLastAi(guidedRowId, gen);
        maybeUpdateSummary([...summaryHistory, { role: 'ai', content: guidedResponseText, timestamp: new Date() }], activeConvoId);
        maybeRetitleConversation([...summaryHistory, { role: 'ai', content: guidedResponseText, timestamp: new Date() }], activeConvoId);
      } else {
        // Normal (non-essay) flow
        const context = await buildChatContext(user.id, userText, historyBase, activeConvoId, classifiedIntent);

        let imageData: string | undefined;
        if (imageSnapshot) {
          try {
            imageData = await compressImageToDataUrl(imageSnapshot.uri);
          } catch (e) {
            if (e instanceof Error && e.message === 'IMAGE_TOO_LARGE') {
              Alert.alert('Photo too large', 'That photo is too large to send. Try a smaller photo or a screenshot instead.');
              setMessages((prev) => {
                const updated = [...prev];
                const lastIdx = updated.length - 1;
                if (lastIdx >= 0 && updated[lastIdx].role === 'user') {
                  updated[lastIdx] = { ...updated[lastIdx], imageUri: undefined, imageName: undefined };
                }
                return updated;
              });
            } else {
              console.error('[AITutor] Image compression failed:', e);
            }
          }
        }

        // Add placeholder AI message for streaming
        setMessages(prev => [...prev, { role: "ai", content: "", timestamp: new Date() }]);

        // Video suggestions (non-blocking) — only for intents where video
        // helps; each suggestion costs an LLM judgement + search call.
        const videosPromise = shouldSuggestVideos(classifiedIntent)
          ? suggestVideos(userText).catch(() => [] as YouTubeVideo[])
          : Promise.resolve([] as YouTubeVideo[]);

        // Stream the AI response with progressive text display
        let streamedText = "";
        const aiResponse = await queryAIStream(userText, context, (chunk) => {
          if (!chunk.done && chunk.data) {
            streamedText += chunk.data;
            activeStreamTextRef.current = streamedText;
            setMessages(prev => { if (convoGenRef.current !== gen) return prev;               const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
                updated[lastIdx] = { ...updated[lastIdx], content: streamedText };
              }
              return updated;
            });
            setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
          }
        }, imageData, classifiedIntent as any, streamControl);

        // Add videos to the final message
        const videos = await videosPromise;
        setMessages(prev => {           const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
            updated[lastIdx] = { ...updated[lastIdx], content: aiResponse, videos: videos.length > 0 ? videos : undefined };
          }
          return updated;
        });

        const aiRowId = await saveMessageToSupabase('ai', aiResponse, activeConvoId, { videos });
        attachIdToLastAi(aiRowId, gen);
        maybeUpdateSummary([...summaryHistory, { role: 'ai', content: aiResponse, timestamp: new Date() }], activeConvoId);
        maybeRetitleConversation([...summaryHistory, { role: 'ai', content: aiResponse, timestamp: new Date() }], activeConvoId);
      }
    } catch (error) {
      // Stopping is intentional: keep the partial reply, flag it, and save
      // what streamed so the transcript stays complete.
      if (classifyAIError(error) === 'aborted') {
        const partial = activeStreamTextRef.current;
        setMessages((prev) => {
          const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
            updated[lastIdx] = {
              ...updated[lastIdx],
              content: partial || updated[lastIdx].content || '(stopped)',
              stopped: true,
            };
          }
          return updated;
        });
        if (partial && activeConvoId) {
          const partialId = await saveMessageToSupabase('ai', partial, activeConvoId);
          attachIdToLastAi(partialId, gen);
        }
        return;
      }
      console.error("[AITutor] AI request failed:", error);
      const errorText = friendlyAIErrorMessage(classifyAIError(error)) ?? "Something went wrong on my end. Please try again.";
      setMessages(prev => {         const updated = [...prev];
        const lastIdx = updated.length - 1;
        // Replace the empty typing placeholder if it's still the last bubble
        // (otherwise the user sees an empty bubble followed by the error).
        if (lastIdx >= 0 && updated[lastIdx].role === 'ai' && !updated[lastIdx].content) {
          updated[lastIdx] = { ...updated[lastIdx], content: errorText };
          return updated;
        }
        return [...updated, { role: "ai", content: errorText, timestamp: new Date() }];
      });
    } finally {
      streamControlRef.current = null;
      setIsLoading(false);
      setIsEssayStreaming(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    }
  };

  // ── Stop the in-flight generation (keeps partial text) ───────────────────
  const stopGeneration = () => {
    streamControlRef.current?.abort();
  };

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
    const gen = convoGenRef.current;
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
        const rowId = await saveMessageToSupabase('ai', content, activeConvoId);
        attachIdToLastAi(rowId, gen);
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

  const retryAIMessage = async (aiMessageIndex: number, modifier?: 'longer' | 'shorter' | 'think') => {
    if (isLoading) return;
    setRetryMenuIndex(null);
    let userText = '';
    for (let j = aiMessageIndex - 1; j >= 0; j--) {
      if (messages[j].role === 'user') {
        userText = toHistoryContent(messages[j].content);
        break;
      }
    }
    if (!userText) return;
    const suffix =
      modifier === 'longer' ? '\n\n[Give a more detailed, in-depth response.]' :
      modifier === 'shorter' ? '\n\n[Give a shorter, more concise response.]' :
      modifier === 'think' ? '\n\n[Think step by step and give a thorough, well-reasoned response.]' :
      '';
    const base = sliceBefore(messages, aiMessageIndex);
    await pruneBranchFromSupabase(conversationId, messages.slice(aiMessageIndex));
    setMessages(base);
    sendMessage(userText + suffix, { skipUserMessage: true, historyOverride: base });
  };

  // ── Edit prompt (ChatGPT-style): rewrite + resubmit as a new branch ──────
  const startEditPrompt = (idx: number) => {
    if (isLoading) return;
    setEditingIndex(idx);
    setEditDraft(stripAttachedImageNote(messages[idx]?.content ?? ''));
  };

  const saveEditedPrompt = async (idx: number) => {
    const newText = editDraft.trim();
    if (!newText || isLoading) return;
    // Replace the prompt, drop everything after it, and resend without
    // appending a second user bubble. The discarded branch is pruned from
    // Supabase and the edited prompt saved fresh, so the stored transcript
    // matches the visible branch instead of accumulating duplicates.
    const base = replaceMessageAt(messages, idx, newText);
    if (base === messages) return;
    await pruneBranchFromSupabase(conversationId, messages.slice(idx));
    const newId = await saveMessageToSupabase('user', newText, conversationId, {
      imageName: base[idx]?.imageName,
    });
    if (newId && base[idx]) base[idx].id = newId;
    setEditingIndex(null);
    setEditDraft('');
    setMessages(base);
    sendMessage(newText, { skipUserMessage: true, historyOverride: base });
  };

  // ── Open a finished essay in Canvas (replaces the old essay modal) ──────
  const openEssayInCanvas = (text: string, topic: string) => {
    if (!text) return;
    const firstLine = text.split('\n').find((l) => l.trim()) ?? topic;
    const title = (firstLine.replace(/^#+\s*/, '').trim().slice(0, 120) || topic || 'Essay').slice(0, 120);
    setCanvasArtifact(
      makeArtifact('document', title, { flavor: 'essay', title, body: text, topic, pages: essayPages }),
    );
  };

  const copyAIMessage = async (content: string) => {
    try {
      await Clipboard.setStringAsync(content);
      Alert.alert('Copied', 'Response copied to clipboard.');
    } catch {
      Alert.alert('Copy Failed', 'Could not copy to clipboard.');
    }
  };

  // ── Answer feedback (thumbs up/down, tap again to clear) ────────────────
  const toggleFeedback = async (index: number, value: AIFeedback) => {
    const msg = messages[index];
    if (!msg || msg.role !== 'ai' || !conversationId || !user?.id) return;
    const next = msg.feedback === value ? null : value;
    setMessages((prev) => prev.map((m, i) => (i === index ? { ...m, feedback: next } : m)));
    try {
      await setMessageFeedback(conversationId, messageKey(msg), user.id, next, msg.id);
    } catch (e) {
      console.error('[AITutor] Feedback save failed:', e);
    }
  };

  const hasMessages = messages.length > 0;
  const canSend = (input.trim().length > 0 || !!pendingImage) && !isLoading;

  // ── Confirm Essay Page Count ───────────────────────────────────────────────
  // Sources are pre-fetched when the modal opens (see effect below) so the
  // student can toggle them. Confirm just uses the selection — no second fetch.
  const confirmEssay = async () => {
    const parsed = parseInt(essayPageInput, 10);
    if (isNaN(parsed) || parsed < 1 || parsed > 12) {
      Alert.alert('Invalid Pages', 'Please enter a number between 1 and 12.');
      return;
    }
    if (user?.id) {
      const essayGuard = await checkAndIncrementUsage(user.id, 'essay', parsed);
      if (!essayGuard.allowed) {
        Alert.alert('Daily limit reached', essayGuard.reason || 'Please try again tomorrow.');
        return;
      }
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
  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <View style={styles.root}>
      {/* Guided Learning Phase Indicator */}
      {currentAIMode === 'guided' && guidedSession && (
        <View style={guidedPhaseStyles.banner}>
          <View style={{ flex: 1 }}>
            <Text style={guidedPhaseStyles.phaseLabel}>
              {guidedSession.phase.toUpperCase()}
            </Text>
            <Text style={guidedPhaseStyles.topicLabel} numberOfLines={1}>
              {guidedSession.topicName}
            </Text>
          </View>
          <View style={guidedPhaseStyles.progressDots}>
            {(['plan', 'diagnose', 'teach', 'practice', 'assess', 'summary'] as SessionPhase[])
              .map((p) => (
                <View
                  key={p}
                  style={[
                    guidedPhaseStyles.dot,
                    guidedSession.phase === p && guidedPhaseStyles.dotActive,
                    (['plan', 'diagnose', 'teach', 'practice', 'assess', 'summary'] as SessionPhase[])
                      .indexOf(guidedSession.phase) >
                      (['plan', 'diagnose', 'teach', 'practice', 'assess', 'summary'] as SessionPhase[])
                      .indexOf(p) && guidedPhaseStyles.dotDone,
                  ]}
                />
              ))}
          </View>
          {guidedReferenceMaterial && (
            <Text style={guidedPhaseStyles.refLabel}>📎 Reference note attached</Text>
          )}
          <TouchableOpacity
            style={guidedPhaseStyles.newTopicBtn}
            onPress={async () => {
              try {
                if (user?.id && guidedSession) {
                  await saveSession(user.id, { ...guidedSession, completed: true, endTime: new Date() });
                }
              } catch {}
              setGuidedSession(null);
              setGuidedReferenceMaterial(null);
              setGuidedHintLevel(0);
              setInput("");
              setTimeout(() => inputRef.current?.focus(), 200);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Start new guided topic"
          >
            <Text style={guidedPhaseStyles.newTopicText}>New Topic</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={guidedPhaseStyles.exitBtn}
            onPress={async () => {
              try {
                if (user?.id && guidedSession) {
                  await saveSession(user.id, { ...guidedSession, completed: true, endTime: new Date() });
                }
              } catch {}
              setGuidedSession(null);
              setGuidedReferenceMaterial(null);
              setGuidedHintLevel(0);
              setCurrentAIMode('normal');
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityLabel="Exit guided learning"
          >
            <Text style={guidedPhaseStyles.exitText}>Exit</Text>
          </TouchableOpacity>
        </View>
      )}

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

      {/* AI Settings Modal */}
      <AISettingsModal isVisible={showAISettings} onClose={() => setShowAISettings(false)} />

      {/* Conversation List Modal */}
      <Modal
        transparent
        animationType="fade"
        visible={showConversations}
        onRequestClose={() => setShowConversations(false)}
      >
        <View style={convoModalStyles.overlay}>
          <View style={convoModalStyles.modal}>
            <View style={convoModalStyles.header}>
              <Text style={convoModalStyles.title}>💬 Conversations</Text>
              <TouchableOpacity onPress={() => setShowConversations(false)} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                <IconSymbol name="xmark" size={18} color="#6b7280" />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={convoModalStyles.newBtn}
              onPress={async () => {
                setShowConversations(false);
                await clearHistory();
              }}
            >
              <IconSymbol name="plus" size={16} color="#10b981" />
              <Text style={convoModalStyles.newBtnText}>New Conversation</Text>
            </TouchableOpacity>

            <ScrollView style={convoModalStyles.list} contentContainerStyle={{ paddingBottom: 16 }}>
              {conversations.length === 0 ? (
                <Text style={convoModalStyles.emptyText}>No conversations yet. Start chatting! 🚀</Text>
              ) : (
                conversations.map((convo) => (
                  <View key={convo.id} style={convoModalStyles.convoItem}>
                    <TouchableOpacity
                      style={convoModalStyles.convoContent}
                      onPress={() => loadConversation(convo.id)}
                    >
                      <Text style={convoModalStyles.convoTitle} numberOfLines={1}>
                        {convo.title}
                      </Text>
                      {convo.summary ? (
                        <Text style={convoModalStyles.convoSummary} numberOfLines={1}>
                          {convo.summary}
                        </Text>
                      ) : null}
                      <Text style={convoModalStyles.convoDate}>
                        {new Date(convo.last_message_at).toLocaleDateString()} · {new Date(convo.last_message_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={convoModalStyles.deleteBtn}
                      onPress={() => {
                        Alert.alert(
                          'Delete Conversation',
                          `Delete "${convo.title}"? This cannot be undone.`,
                          [
                            { text: 'Cancel', style: 'cancel' },
                            { text: 'Delete', style: 'destructive', onPress: () => deleteConversation(convo.id) },
                          ]
                        );
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <IconSymbol name="trash" size={13} color="#6b7280" />
                    </TouchableOpacity>
                  </View>
                ))
              )}
            </ScrollView>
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

      <LinearGradient colors={["#000000", "#030a05"]} style={styles.gradient}>
        {/* ── Web split: Notes + AI side-by-side ────────────────────────── */}
        <View style={isWeb && showNotesPanel ? styles.webSplitContainer : {flex: 1}}>
          {isWeb && showNotesPanel && (
            <>
            {/* ── Notes Panel (Left) ──────────────────────────────────────── */}
            <View style={styles.notesPanel}>
              <View style={styles.notesPanelHeader}>
                <View style={styles.notesPanelTitleRow}>
                  <IconSymbol name="doc.text" size={14} color="#10b981" />
                  <Text style={styles.notesPanelTitle}>My Notes</Text>
                  <Text style={styles.notesPanelCount}>{vaultNotesList.length}</Text>
                </View>
                <TouchableOpacity
                  onPress={() => setShowNotesPanel(false)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <IconSymbol name="xmark" size={14} color="#6b7280" />
                </TouchableOpacity>
              </View>

              {/* Search */}
              <View style={styles.notesSearchRow}>
                <IconSymbol name="magnifyingglass" size={13} color="#374151" />
                <TextInput
                  style={styles.notesSearchInput}
                  placeholder="Search notes..."
                  placeholderTextColor="#6b7280"
                  value={noteSearchQuery}
                  onChangeText={setNoteSearchQuery}
                />
                {noteSearchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setNoteSearchQuery('')}>
                    <IconSymbol name="xmark.circle" size={13} color="#374151" />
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
                      onPress={() => setSelectedNoteId(selectedNoteId === note.id ? null : note.id)}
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
                          <IconSymbol name="pin.fill" size={10} color="#6b7280" />
                        )}
                      </View>
                      <Text style={styles.noteItemTitle} numberOfLines={1}>{note.title}</Text>
                      {note.description ? (
                        <Text style={styles.noteItemDesc} numberOfLines={2}>{note.description}</Text>
                      ) : null}
                      {selectedNoteId === note.id && note.content ? (
                        <View style={styles.noteItemExpanded}>
                          <Text style={styles.noteItemContent} numberOfLines={8}>{note.content}</Text>
                        </View>
                      ) : null}
                      <View style={styles.noteItemFooter}>
                        <Text style={styles.noteItemDate}>• {new Date(note.uploadDate).toLocaleDateString()}</Text>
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
                    <IconSymbol name="doc.text" size={28} color="#1a1a1a" />
                    <Text style={styles.notesEmptyTitle}>No vault notes yet</Text>
                    <Text style={styles.notesEmptySub}>Upload files to your vault to see them here</Text>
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
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <IconSymbol name="chevron.left" size={16} color="#10b981" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <View style={styles.brandRow}>
              <View style={styles.brandDot} />
              <Text style={styles.brandLabel}>AI TUTOR</Text>
            </View>
            {unitName ? (
              <Text style={styles.headerContext}>{unitName}</Text>
            ) : (
              <Text style={styles.headerTitle}>How can I help?</Text>
            )}
          </View>

          <View style={styles.headerActions}>
            {/* Photo / File / Notes moved into the input-bar 📎 menu — the
                unlabeled header icons confused users (where am I supposed to
                click to attach?). */}
            <TouchableOpacity
              style={styles.attachBtn}
              onPress={() => setShowConversations(true)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Conversation history"
            >
              <IconSymbol name="clock.arrow.circlepath" size={14} color="#6b7280" />
              {isWeb && <Text style={styles.iconTooltip}>Chats</Text>}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.attachBtn}
              onPress={() => setShowAISettings(true)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="AI settings"
            >
              <IconSymbol name="gearshape" size={14} color="#6b7280" />
              {isWeb && <Text style={styles.iconTooltip}>AI</Text>}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.clearBtn}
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
              <IconSymbol name="trash" size={13} color="#6b7280" />
              {isWeb && <Text style={styles.iconTooltip}>Clear</Text>}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.headerDivider} />

        {/* ── Body ────────────────────────────────────────────────────────── */}
        <KeyboardAvoidingView
          style={styles.kav}
          behavior="padding"
          keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
        >
          {/* Chat scroll */}
          <ScrollView
            ref={scrollRef}
            style={styles.chatScroll}
            contentContainerStyle={[styles.chatContent, { paddingBottom: hasMessages ? 24 : 8 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          >
            {/* Empty state */}
            {!hasMessages && (
              <View style={styles.emptyState}>
                <View style={styles.emptyGlow}>
                  <View style={styles.emptyIconBox}>
                    <IconSymbol name="sparkles" size={28} color="#10b981" />
                  </View>
                </View>
                <Text style={styles.emptyTitle}>Your AI study partner</Text>
                <Text style={styles.emptySub}>
                  Ask about your courses, deadlines, or notes.{"\n"}Use @ to reference files.
                </Text>

              </View>
            )}

            {/* Messages */}
            {messages.map((msg, i) => {
              // Skip empty streaming placeholders (rendered by the status indicators below instead)
              if (msg.role === "ai" && !msg.content?.trim() && !msg.imageUri && !msg.videos?.length) return null;
              return (
              <View
                key={i}
                style={[styles.msgRow, msg.role === "user" ? styles.msgRowUser : styles.msgRowAI]}
              >
                <View style={msg.role === "user" ? [styles.msgCard, styles.msgCardUser] : styles.msgBubbleAI}>
                  <View style={msg.role === "user" ? styles.msgContent : styles.msgContentAI}>
                    {msg.imageUri && (
                      <Image source={{ uri: msg.imageUri }} style={styles.msgImage} />
                    )}
                    {editingIndex === i && msg.role === "user" ? (
                      <View style={styles.editBox}>
                        <TextInput
                          style={[styles.editInput, robotoLoaded && { fontFamily: "Roboto_400Regular" }]}
                          value={editDraft}
                          onChangeText={setEditDraft}
                          multiline
                          autoFocus
                          placeholder="Edit your prompt…"
                          placeholderTextColor="#9ca3af"
                        />
                        <View style={styles.editBtnRow}>
                          <TouchableOpacity
                            style={styles.editCancelBtn}
                            onPress={() => { setEditingIndex(null); setEditDraft(""); }}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <Text style={[styles.editCancelText, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Cancel</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.editSaveBtn, !editDraft.trim() && styles.editSaveBtnOff]}
                            onPress={() => saveEditedPrompt(i)}
                            disabled={!editDraft.trim()}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <Text style={[styles.editSaveText, robotoLoaded && { fontFamily: "Roboto_700Bold", fontWeight: undefined }]}>Save</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                    (() => {
                      // Canvas artifacts persist as fenced blocks — render intro
                      // text plus an artifact card, never the raw payload.
                      const artSegs = msg.role === "ai" ? parseArtifactSegments(msg.content) : null;
                      if (artSegs) {
                        return (
                          <View>
                            {artSegs.map((seg, i) =>
                              seg.type === "text" ? (
                                <MathMarkdownText
                                  key={i}
                                  text={seg.text}
                                  fontSize={13.5}
                                  color="#d1fae5"
                                  lineHeight={21}
                                  fontWeight="400"
                                  fontFamily={aiFontFamily}
                                  boldFontFamily={boldFontFamily}
                                />






                              ) : (
                                <ArtifactCard
                                  key={i}
                                  artifact={msg.artifact ?? makeArtifact('document', seg.doc.title, { flavor: seg.doc.flavor, title: seg.doc.title, body: seg.doc.body })}
                                  onOpen={setCanvasArtifact}
                                />
                              ),
                            )}
                          </View>
                        );
                      }
                      const markingSegments = msg.role === "ai" ? parseMarkingSegments(msg.content) : null;
                      if (markingSegments) {
                        return (
                          <View>
                            {markingSegments.map((seg, i) =>
                              seg.type === "text" ? (
                                (() => {
                                  const subSegs = parseChallengeSegments(seg.text);
                                  if (subSegs) {
                                    return subSegs.map((sub, j) =>
                                      sub.type === "text" ? (
                                        <MathMarkdownText
                                          key={`${i}-${j}`}
                                          text={sub.text}
                                          fontSize={13.5}
                                          color="#d1fae5"
                                          lineHeight={21}
                                          fontWeight="400"
                                          fontFamily={aiFontFamily}
                                          boldFontFamily={boldFontFamily}
                                        />
                                      ) : (
                                        <ChallengeBlock
                                          key={`${i}-${j}`}
                                          challenge={sub.challenge}
                                          onSubmit={(answer) => sendMessage(`My attempt:\n\n${answer}`)}
                                        />
                                      ),
                                    );
                                  }
                                  return (
                                        <MathMarkdownText
                                          key={i}
                                          text={seg.text}
                                          fontSize={13.5}
                                          color="#d1fae5"
                                          lineHeight={21}
                                          fontWeight="400"
                                          fontFamily={aiFontFamily}
                                          boldFontFamily={boldFontFamily}
                                        />
                                  );
                                })()
                              ) : (
                                <MarkingResult key={i} marking={seg.marking} />
                              ),
                            )}
                          </View>
                        );
                      }
                      const segments = msg.role === "ai" ? parseChallengeSegments(msg.content) : null;
                      if (segments) {
                        return (
                          <View>
                            {segments.map((seg, i) =>
                              seg.type === "text" ? (
                                <MathMarkdownText
                                  key={i}
                                  text={seg.text}
                                  fontSize={13.5}
                                  color="#d1fae5"
                                  lineHeight={21}
                                  fontWeight="400"
                                />
                              ) : (
                                <ChallengeBlock
                                  key={i}
                                  challenge={seg.challenge}
                                  onSubmit={(answer) => sendMessage(`My attempt:\n\n${answer}`)}
                                />
                              ),
                            )}
                          </View>
                        );
                      }
                      const mcqQuestions = msg.role === "ai" ? parseMCQ(msg.content) : null;
                      if (mcqQuestions && mcqQuestions.length > 0) {
                        const firstMatch = msg.content.match(/Q\d+:/i);
                        const splitIdx = firstMatch ? firstMatch.index : 0;
                        const preText = splitIdx && splitIdx > 0 ? msg.content.slice(0, splitIdx).trim() : '';
                        return (
                          <View>
                            {preText && (
                              <MathMarkdownText
                                text={preText}
                                fontSize={13.5}
                                color="#d1fae5"
                                lineHeight={21}
                                fontWeight="400"
                                fontFamily={aiFontFamily}
                                boldFontFamily={boldFontFamily}
                              />
                            )}
                            <MCQBlock
                              questions={mcqQuestions}
                              onAllAnswered={(answers) => {
                                const answerText = `My answers:\n${answers.join('\n')}`;
                                sendMessage(answerText);
                              }}
                            />
                          </View>
                        );
                      }
                      return (
                        <MathMarkdownText
                          text={msg.content}
                          fontSize={13.5}
                          color={msg.role === "user" ? "#000000" : "#d1fae5"}
                          lineHeight={21}
                          fontWeight={msg.role === "user" ? "500" : "400"}
                          fontFamily={msg.role === "user" ? userFontFamily : aiFontFamily}
                          boldFontFamily={boldFontFamily}
                        />
                      );
                    })()
                    )}
                    {editingIndex !== i && msg.videos && msg.videos.length > 0 && (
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
                                <IconSymbol name="play.rectangle" size={20} color="#10b981" />
                              </View>
                            )}
                            <View style={styles.videoInfo}>
                              <Text style={styles.videoTitle} numberOfLines={2}>{video.title}</Text>
                              <Text style={styles.videoChannel}>{video.channel}{video.duration ? ` · ${video.duration}` : ""}</Text>
                            </View>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}
                    <Text style={[styles.msgTime, msg.role === "user" && styles.msgTimeUser, robotoLoaded && { fontFamily: "Roboto_400Regular", fontWeight: undefined }]}>
                      {formatTime(msg.timestamp)}{msg.role === "ai" ? " · AI-generated" : ""}{msg.stopped ? " · stopped" : ""}
                    </Text>
                    {msg.role === "user" && editingIndex !== i && !isLoading && (
                      <View style={[styles.msgActions, styles.msgActionsUser]}>
                        <TouchableOpacity
                          style={styles.msgActionBtn}
                          onPress={() => startEditPrompt(i)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <IconSymbol name="pencil" size={11} color="rgba(0,0,0,0.55)" />
                          <Text style={[styles.msgActionText, styles.msgActionTextUser, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Edit</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                    {msg.role === "ai" && msg.content?.trim() && !isLoading && (
                      <View style={styles.msgActions}>
                        <TouchableOpacity
                          style={styles.msgActionBtn}
                          onPress={() => setRetryMenuIndex(retryMenuIndex === i ? null : i)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <IconSymbol name="arrow.clockwise" size={11} color="#6b7280" />
                          <Text style={[styles.msgActionText, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Retry</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.msgActionBtn}
                          onPress={() => copyAIMessage(msg.content)}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <IconSymbol name="doc.on.doc" size={11} color="#6b7280" />
                          <Text style={[styles.msgActionText, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Copy</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.msgActionBtn}
                          onPress={() => toggleFeedback(i, 'up')}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          accessibilityLabel="Good answer"
                        >
                          <IconSymbol
                            name={msg.feedback === 'up' ? "hand.thumbsup.fill" : "hand.thumbsup"}
                            size={11}
                            color={msg.feedback === 'up' ? "#10b981" : "#6b7280"}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.msgActionBtn}
                          onPress={() => toggleFeedback(i, 'down')}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          accessibilityLabel="Bad answer"
                        >
                          <IconSymbol
                            name={msg.feedback === 'down' ? "hand.thumbsdown.fill" : "hand.thumbsdown"}
                            size={11}
                            color={msg.feedback === 'down' ? "#f59e0b" : "#6b7280"}
                          />
                        </TouchableOpacity>
                      </View>
                    )}
                    {retryMenuIndex === i && (
                      <View style={styles.retryMenu}>
                        {([
                          { label: 'Retry', icon: 'arrow.clockwise', action: () => retryAIMessage(i) },
                          { label: 'Longer', icon: 'text.increase', action: () => retryAIMessage(i, 'longer') },
                          { label: 'Shorter', icon: 'text.decrease', action: () => retryAIMessage(i, 'shorter') },
                          { label: 'Think more', icon: 'brain.head.profile', action: () => retryAIMessage(i, 'think') },
                        ] as const).map((opt) => (
                          <TouchableOpacity
                            key={opt.label}
                            style={styles.retryMenuItem}
                            onPress={opt.action}
                          >
                            <IconSymbol name={opt.icon as any} size={13} color="#10b981" />
                            <Text style={[styles.retryMenuText, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>{opt.label}</Text>
                          </TouchableOpacity>
                        ))}
                        <TouchableOpacity
                          style={styles.retryMenuItem}
                          onPress={() => setRetryMenuIndex(null)}
                        >
                          <IconSymbol name="xmark" size={13} color="#6b7280" />
                          <Text style={[styles.retryMenuText, { color: '#6b7280' }, robotoLoaded && { fontFamily: "Roboto_500Medium", fontWeight: undefined }]}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                </View>
              </View>
              );
            })}

            {isLoading && !isEssayStreaming && (
              <View style={[styles.msgRow, styles.msgRowAI]}>
                <View style={styles.msgAvatar}>
                  <IconSymbol name="sparkles" size={10} color="#10b981" />
                </View>
                <View style={styles.msgBubbleAI}>
                  <View style={styles.msgContentAI}>
                    <ThinkingStatus />
                  </View>
                </View>
              </View>
            )}

            {/* Essay streaming progress */}
            {isEssayStreaming && (
              <View style={[styles.msgRow, styles.msgRowAI]}>
                <View style={styles.msgAvatar}>
                  <IconSymbol name="sparkles" size={10} color="#10b981" />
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

          </ScrollView>

          {/* Quick prompts */}
          {!hasMessages && (
            <View style={styles.quickSection}>
              {QUICK_PROMPTS.slice(0, 5).map((q, i) => (
                <TouchableOpacity
                  key={i}
                  style={styles.quickBtn}
                  onPress={() =>
                    (q as any).action === 'plan'
                      ? router.push({ pathname: '/planner', params: { autogenerate: '1' } })
                      : sendMessage(q.text)
                  }
                  activeOpacity={0.7}
                >
                  <IconSymbol name={q.icon as any} size={13} color="#10b981" />
                  <Text style={styles.quickBtnLabel}>{q.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* @ Suggestions */}
          {suggestions.length > 0 && (
            <View style={styles.suggestSection}>
              {suggestions.map((s, i) => (
                <TouchableOpacity key={i} style={styles.suggestChip} onPress={() => applySuggestion(s)}>
                  <Text style={styles.suggestIcon}>@</Text>
                  <Text style={styles.suggestText}>{s.replace("@", "")}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* ── Attachment chips — compact rectangles, never full width.
                Removal lives on the input 📎 which turns into "×". ─────── */}
          {(pendingImage || (pendingFile && !showPDFOptions)) && (
            <View style={styles.attachChipRow}>
              {pendingImage && (
                <View style={styles.attachChip}>
                  <Image source={{ uri: pendingImage.uri }} style={styles.attachChipThumb} />
                  <Text style={styles.attachChipName} numberOfLines={1}>{pendingImage.name}</Text>
                </View>
              )}
              {pendingFile && !showPDFOptions && (
                <TouchableOpacity
                  style={styles.attachChip}
                  activeOpacity={0.8}
                  onPress={() => setShowPDFOptions(true)}
                  accessibilityLabel={`Show actions for ${pendingFile.name}`}
                >
                  <IconSymbol name="doc" size={13} color="#60a5fa" />
                  <Text style={styles.attachChipName} numberOfLines={1}>{pendingFile.name}</Text>
                </TouchableOpacity>
              )}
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
                    <Text style={styles.pdfPanelSub} numberOfLines={1}>{pendingFile.name}</Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => { setShowPDFOptions(false); setPendingFile(null); setExtractedPDFText(null); }}>
                  <IconSymbol name="xmark.circle.fill" size={18} color="#374151" />
                </TouchableOpacity>
              </View>

              <View style={styles.pdfPanelStatus}>
                {isExtracting ? (
                  <View style={styles.pdfStatusDot}><View style={[styles.pdfStatusDotInner, { backgroundColor: "#3b82f6" }]} /></View>
                ) : extractedPDFText ? (
                  <View style={styles.pdfStatusDot}><View style={[styles.pdfStatusDotInner, { backgroundColor: "#10b981" }]} /></View>
                ) : (
                  <View style={styles.pdfStatusDot}><View style={[styles.pdfStatusDotInner, { backgroundColor: "#ef4444" }]} /></View>
                )}
                <Text style={[styles.pdfStatusTxt, {
                  color: isExtracting ? "#3b82f6" : extractedPDFText ? "#10b981" : "#ef4444"
                }]}>
                  {isExtracting ? extractionProgress || "Processing..." :
                   extractedPDFText ? "Ready — ask, make cards, or summarize" :
                   "Couldn't read this file"}
                </Text>
              </View>

              <View style={styles.pdfPanelActions}>
                {currentAIMode === 'guided' ? (
                  <TouchableOpacity
                    style={[styles.pdfPanelAction, (!extractedPDFText || isExtracting) && styles.pdfActionDisabled]}
                    onPress={() => {
                      setGuidedReferenceMaterial(extractedPDFText);
                      setShowPDFOptions(false);
                      setTimeout(() => inputRef.current?.focus(), 200);
                    }}
                    disabled={!extractedPDFText || isExtracting}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.pdfActionEmoji}>📎</Text>
                    <Text style={[styles.pdfActionLabel, (!extractedPDFText || isExtracting) && { color: "#6b7280" }]}>Use as Reference</Text>
                  </TouchableOpacity>
                ) : (
                  <>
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
                      <Text style={[styles.pdfActionLabel, (!extractedPDFText || isExtracting) && { color: "#6b7280" }]}>Ask AI</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.pdfPanelAction, (!extractedPDFText || isExtracting) && styles.pdfActionDisabled]}
                      onPress={generateFlashcards}
                      disabled={!extractedPDFText || isExtracting}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.pdfActionEmoji}>🃏</Text>
                      <Text style={[styles.pdfActionLabel, (!extractedPDFText || isExtracting) && { color: "#6b7280" }]}>Flashcards</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.pdfPanelAction, (!extractedPDFText || isExtracting) && styles.pdfActionDisabled]}
                      onPress={generateSummary}
                      disabled={!extractedPDFText || isExtracting}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.pdfActionEmoji}>📝</Text>
                      <Text style={[styles.pdfActionLabel, (!extractedPDFText || isExtracting) && { color: "#6b7280" }]}>Summary</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          )}

          {/* ── Input bar ─────────────────────────────────────────────────── */}
          <View
            style={[
              styles.inputBar,
              {
                paddingBottom: isKeyboardVisible
                  ? 8
                  : insets.bottom > 0
                  ? insets.bottom
                  : 14,
              },
            ]}
          >
            <View style={[styles.inputShell, inputFocused && styles.inputShellFocused]}>
              {/* Paperclip attach button — opens the menu; when an
                  attachment is pending it becomes "×" to remove it fast. */}
              <TouchableOpacity
                style={[styles.attachPlusBtn, (pendingFile || pendingImage) && styles.attachPlusBtnActive]}
                onPress={() => {
                  if (pendingFile || pendingImage) {
                    setPendingImage(null);
                    setPendingFile(null);
                    setExtractedPDFText(null);
                    setExtractionProgress("");
                    setIsExtracting(false);
                    setShowPDFOptions(false);
                  } else {
                    setShowAttachMenu(!showAttachMenu);
                  }
                }}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityLabel={pendingFile || pendingImage ? "Remove attachment" : "Add attachment"}
                accessibilityHint={pendingFile || pendingImage ? "Clears the attached photo or file" : "Take a photo, attach a picture, upload a file, or open your notes"}
              >
                <IconSymbol
                  name={pendingFile || pendingImage ? "xmark" : "plus"}
                  size={16}
                  color={pendingFile || pendingImage ? "#f87171" : "#9ca3af"}
                />
              </TouchableOpacity>
              {currentAIMode === 'guided' && guidedSession && (
                <TouchableOpacity
                  style={styles.hintBtn}
                  onPress={() => {
                    setGuidedHintLevel((prev) => Math.min(prev + 1, 5));
                    setInput("Can you give me a hint? I'm stuck.");
                    setTimeout(() => sendMessage("Can you give me a hint? I'm stuck."), 50);
                  }}
                  disabled={isLoading}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <IconSymbol name="lightbulb" size={16} color={guidedHintLevel > 0 ? "#f59e0b" : "#6b7280"} />
                </TouchableOpacity>
              )}
              <TextInput
                ref={inputRef}
                style={[styles.textInput, robotoLoaded && { fontFamily: "Roboto_400Regular", fontWeight: undefined }]}
                placeholder={
                  pendingImage ? "Ask about this image…"
                  : currentAIMode === 'guided' && !guidedSession
                    ? (guidedReferenceMaterial || extractedPDFText
                      ? "Tell me what you want to learn from this note, or just ask a question…"
                      : "Tell me what you want to learn — a topic, a question, or attach a note…")
                  : currentAIMode === 'guided' && guidedSession
                    ? "Your response…"
                  : unitName ? `Ask about ${unitName}…`
                  : "Ask anything…"
                }
                placeholderTextColor="#6b7280"
                value={input}
                onChangeText={text => { setInput(text); updateSuggestions(text); }}
                onFocus={() => {
                  setInputFocused(true);
                  setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
                }}
                onBlur={() => setInputFocused(false)}
                multiline
                maxLength={4000}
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
                <TouchableOpacity onPress={() => setInput("")} style={styles.inputClear}>
                  <IconSymbol name="xmark.circle" size={16} color="#374151" />
                </TouchableOpacity>
              )}
              {isLoading ? (
                <TouchableOpacity
                  style={[styles.sendBtn, styles.stopBtn]}
                  onPress={stopGeneration}
                  activeOpacity={0.85}
                  accessibilityLabel="Stop generating"
                  accessibilityHint="Stops the AI response and keeps what has streamed so far"
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                >
                  <IconSymbol name="stop.fill" size={13} color="#000000" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.sendBtn, !canSend && styles.sendBtnOff]}
                  onPress={() => sendMessage()}
                  disabled={!canSend}
                  activeOpacity={0.85}
                >
                  <IconSymbol
                    name="arrow.up"
                    size={15}
                    color={canSend ? "#000000" : "#2d3748"}
                  />
                </TouchableOpacity>
              )}
            </View>

            <View style={styles.inputFooter}>
              <Text style={styles.inputHint}>@ to mention · 📎 to attach</Text>
              <TouchableOpacity
                onPress={() => setShowModePicker(!showModePicker)}
                style={styles.modeBtn}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <IconSymbol
                  name={
                    currentAIMode === 'thinking' ? 'brain.head.profile' :
                    currentAIMode === 'guided' ? 'book.fill' :

                    currentAIMode === 'human' ? 'person.fill' :
                    currentAIMode === 'essay' ? 'doc.text.fill' :
                    'sparkles'
                  }
                  size={12}
                  color={currentAIMode !== 'normal' ? '#ffffff' : '#10b981'}
                />
                <Text style={[
                  styles.modeBtnText,
                  currentAIMode !== 'normal' && styles.modeBtnTextActive
                ]}>
                  {currentAIMode === 'normal' ? 'Mode' : 
                   currentAIMode === 'thinking' ? 'Deep' :
                   currentAIMode === 'guided' ? 'Study' :

                   currentAIMode === 'essay' ? 'Essay' : 'Human'}
                </Text>
              </TouchableOpacity>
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
                <View style={[modePickerStyles.picker, { paddingBottom: insets.bottom > 0 ? insets.bottom + 12 : 28 }]}>
                  {([
                    { key: 'normal' as AIMode, label: 'Normal', desc: 'Standard AI tutor' },
                    { key: 'thinking' as AIMode, label: 'Deep Thinking', desc: 'Step-by-step analysis' + (entitlements.isFree ? ' (3/day preview)' : '') },
                    { key: 'guided' as AIMode, label: 'Guided Learning', desc: 'Teach me — type a topic or attach a note' + (entitlements.isFree ? ' (3/day preview)' : '') },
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
                        currentAIMode === mode.key && modePickerStyles.optionActive,
                      ]}
                      onPress={() => {
                        if (isLocked) {
                          setShowModePicker(false);
                          entitlements.showPaywall(needsPremium ? 'semestra_premium' : 'semestra_pro');
                          return;
                        }
                        if (mode.key === 'guided') {
                          setCurrentAIMode('guided');
                          setShowModePicker(false);
                          setGuidedSession(null);
                          setGuidedReferenceMaterial(null);
                          setGuidedHintLevel(0);
                          setTimeout(() => inputRef.current?.focus(), 200);
                        } else {
                          setCurrentAIMode(mode.key);
                          setShowModePicker(false);
                          setGuidedSession(null);
                        }
                      }}
                      activeOpacity={0.7}
                    >
                      <View style={[
                        modePickerStyles.optionRadio,
                        currentAIMode === mode.key && modePickerStyles.optionRadioActive,
                      ]}>
                        {currentAIMode === mode.key && <View style={modePickerStyles.optionRadioDot} />}
                      </View>
                      <View style={modePickerStyles.optionTextWrap}>
                        <Text style={[
                          modePickerStyles.optionLabel,
                          currentAIMode === mode.key && modePickerStyles.optionLabelActive,
                          isLocked && { color: '#6b7280' },
                        ]}>{mode.label}{isLocked ? ' 🔒' : ''}</Text>
                        <Text style={modePickerStyles.optionDesc}>{mode.desc}</Text>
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
                <View style={[modePickerStyles.picker, { paddingBottom: insets.bottom > 0 ? insets.bottom + 12 : 28 }]}>
                  <View style={sheetModalStyles.headerRow}>
                    <Text style={[attachSheetStyles.title, { paddingHorizontal: 0, paddingTop: 0 }]}>ADD TO YOUR MESSAGE</Text>
                    <TouchableOpacity
                      style={sheetModalStyles.closeBtn}
                      onPress={() => setShowAttachMenu(false)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Close attach menu"
                    >
                      <IconSymbol name="xmark" size={13} color="#9ca3af" />
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
                    style={modePickerStyles.option}
                    activeOpacity={0.7}
                    onPress={() => { setShowAttachMenu(false); takePhoto(); }}
                  >
                    <View style={attachSheetStyles.rowIcon}>
                      <IconSymbol name="camera" size={15} color="#9ca3af" />
                    </View>
                    <View style={modePickerStyles.optionTextWrap}>
                      <Text style={modePickerStyles.optionLabel}>Take Photo</Text>
                      <Text style={modePickerStyles.optionDesc}>
                        Snap a picture right now with your camera
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={modePickerStyles.option}
                    activeOpacity={0.7}
                    onPress={() => { setShowAttachMenu(false); pickImage(); }}
                  >
                    <View style={attachSheetStyles.rowIcon}>
                      <IconSymbol name="photo" size={15} color="#9ca3af" />
                    </View>
                    <View style={modePickerStyles.optionTextWrap}>
                      <Text style={modePickerStyles.optionLabel}>Photo</Text>
                      <Text style={modePickerStyles.optionDesc}>
                        Attach an image or screenshot
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={modePickerStyles.option}
                    activeOpacity={0.7}
                    onPress={() => { setShowAttachMenu(false); pickDocument(); }}
                  >
                    <View style={attachSheetStyles.rowIcon}>
                      <IconSymbol name="doc" size={15} color="#9ca3af" />
                    </View>
                    <View style={modePickerStyles.optionTextWrap}>
                      <Text style={modePickerStyles.optionLabel}>File</Text>
                      <Text style={modePickerStyles.optionDesc}>
                        Upload a PDF or DOCX note
                      </Text>
                    </View>
                  </TouchableOpacity>
                  {isWeb && (
                    <TouchableOpacity
                      style={[modePickerStyles.option, showNotesPanel && modePickerStyles.optionActive]}
                      activeOpacity={0.7}
                      onPress={() => { setShowAttachMenu(false); setShowNotesPanel(!showNotesPanel); }}
                    >
                      <View style={attachSheetStyles.rowIcon}>
                        <IconSymbol name="doc.text" size={15} color={showNotesPanel ? "#10b981" : "#9ca3af"} />
                      </View>
                      <View style={modePickerStyles.optionTextWrap}>
                        <Text style={[
                          modePickerStyles.optionLabel,
                          showNotesPanel && { color: '#10b981' },
                        ]}>Notes</Text>
                        <Text style={modePickerStyles.optionDesc}>
                          {showNotesPanel ? "Close the saved-notes panel" : "Open your saved notes beside the chat"}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            </Modal>

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3, paddingTop: 4, opacity: 0.35 }}>
              <Text style={{ color: "#9ca3af", fontSize: 9, fontStyle: "italic" }}>
                AI-generated content — it may be inaccurate
              </Text>
            </View>
          </View>
        </KeyboardAvoidingView>
          </View>
        </View>
      </LinearGradient>


      <ArtifactCanvas artifact={canvasArtifact} onClose={() => setCanvasArtifact(null)} />
    </View>
  );
}

// ── Typing dots styles ────────────────────────────────────────────────────────

// ── Main styles ───────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  gradient: { flex: 1 },

  // ── Header ────────────────────────────────────────────────────────────────
  header: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 14, gap: 10, rowGap: 18,
  },
  backBtn: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: "#0a0a0a", borderWidth: 1, borderColor: "#1a1a1a",
    alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  headerCenter: { flexGrow: 1, flexBasis: 150, minWidth: 150, gap: 2 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  brandDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#10b981" },
  brandLabel: { fontSize: 10, color: "#10b981", fontWeight: "700", letterSpacing: 3 },
  headerTitle: { fontSize: 22, fontWeight: "800", color: "#f9fafb", letterSpacing: -0.5 },
  headerContext: { fontSize: 11, color: "#4b5563", fontWeight: "500", letterSpacing: 0.2 },
  headerActions: {
    flexDirection: "row", alignItems: "center", gap: 6,
    flexGrow: 1, flexShrink: 1, justifyContent: "flex-end",
  },
  attachBtn: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: "#0a0a0a", borderWidth: 1, borderColor: "#1a1a1a",
    alignItems: "center", justifyContent: "center",
  },
  attachBtnActive: {
    backgroundColor: "rgba(16,185,129,0.12)",
    borderColor: "rgba(16,185,129,0.3)",
  },
  clearBtn: {
    width: 34, height: 34, borderRadius: 10,
    backgroundColor: "#0a0a0a", borderWidth: 1, borderColor: "#1a1a1a",
    alignItems: "center", justifyContent: "center",
  },
  iconTooltip: {
    position: "absolute",
    bottom: -14,
    fontSize: 8,
    color: "#4b5563",
    fontWeight: "500",
    letterSpacing: 0.3,
  },
  headerDivider: { height: 1, backgroundColor: "#0e0e0e", marginHorizontal: 16 },

  // ── Layout ────────────────────────────────────────────────────────────────
  kav: { flex: 1 },
  chatScroll: { flex: 1 },
  chatContent: { paddingHorizontal: 14, paddingTop: 20, gap: 14, width: "100%", maxWidth: 768, alignSelf: "center" },

  // ── Web Split Layout ──────────────────────────────────────────────────────
  webSplitContainer: { flex: 1, flexDirection: "row" },
  webSplitDivider: { width: 1, backgroundColor: "#161616" },
  chatPanel: { flex: 1 },

  // ── Notes Panel ───────────────────────────────────────────────────────────
  notesPanel: {
    width: 340, backgroundColor: "#050505",
    borderRightWidth: 1, borderRightColor: "#161616",
    flexDirection: "column",
  },
  notesPanelHeader: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: "#111111",
  },
  notesPanelTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  notesPanelTitle: { fontSize: 13, fontWeight: "700", color: "#f9fafb" },
  notesPanelCount: {
    fontSize: 10, fontWeight: "700", color: "#10b981",
    backgroundColor: "rgba(16,185,129,0.1)",
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8,
  },
  notesSearchRow: {
    flexDirection: "row", alignItems: "center",
    marginHorizontal: 12, marginTop: 10, marginBottom: 6,
    backgroundColor: "#0a0a0a", borderRadius: 10,
    borderWidth: 1, borderColor: "#1a1a1a",
    paddingHorizontal: 10, gap: 6,
  },
  notesSearchInput: { flex: 1, paddingVertical: 8, color: "#f3f4f6", fontSize: 12 },
  notesList: { flex: 1 },
  notesListContent: { padding: 12, gap: 8 },
  noteItem: {
    backgroundColor: "#0a0a0a", borderRadius: 10,
    borderWidth: 1, borderColor: "#161616",
    padding: 12, gap: 6,
  },
  noteItemActive: { borderColor: "rgba(16,185,129,0.35)", backgroundColor: "rgba(16,185,129,0.04)" },
  noteItemTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  noteItemCatBadge: {
    backgroundColor: "rgba(16,185,129,0.1)",
    paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4,
  },
  noteItemCatText: { fontSize: 9, fontWeight: "700", color: "#10b981", letterSpacing: 0.5 },
  noteItemTitle: { fontSize: 13, fontWeight: "700", color: "#f9fafb" },
  noteItemDesc: { fontSize: 11, color: "#6b7280", lineHeight: 16 },
  noteItemExpanded: {
    marginTop: 4, paddingTop: 8,
    borderTopWidth: 1, borderTopColor: "#1a1a1a",
  },
  noteItemContent: { fontSize: 11, color: "#9ca3af", lineHeight: 17 },
  noteItemFooter: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  noteItemDate: { fontSize: 9, color: "#6b7280" },
  noteItemTags: { flexDirection: "row", gap: 4 },
  noteItemTag: {
    fontSize: 9, color: "#10b981", fontWeight: "600",
    backgroundColor: "rgba(16,185,129,0.08)",
    paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4,
  },
  notesEmpty: { alignItems: "center", paddingVertical: 40, gap: 8 },
  notesEmptyTitle: { fontSize: 13, fontWeight: "700", color: "#4b5563" },
  notesEmptySub: { fontSize: 11, color: "#6b7280", textAlign: "center" },

  // ── Empty state ───────────────────────────────────────────────────────────
  emptyState: { alignItems: "center", paddingTop: 48, paddingBottom: 24, gap: 12 },
  emptyGlow: {
    width: 80, height: 80, borderRadius: 40,
    backgroundColor: "rgba(16,185,129,0.06)",
    alignItems: "center", justifyContent: "center",
    marginBottom: 4,
  },
  emptyIconBox: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: "rgba(16,185,129,0.12)",
    alignItems: "center", justifyContent: "center",
  },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: "#d1d5db", letterSpacing: -0.2 },
  emptySub: { fontSize: 12, color: "#9ca3af", lineHeight: 18, textAlign: "center" },

  // ── Messages ──────────────────────────────────────────────────────────────
  msgRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  msgRowUser: { justifyContent: "flex-end" },
  msgRowAI: { justifyContent: "flex-start" },
  msgAvatar: {
    width: 26, height: 26, borderRadius: 8,
    backgroundColor: "rgba(16,185,129,0.08)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)", alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  msgCard: {
    maxWidth: "80%", borderRadius: 14,
    flexDirection: "row", overflow: "hidden",
  },
  msgCardUser: {
    backgroundColor: "#10b981",
    borderTopRightRadius: 4, borderBottomRightRadius: 14,
  },
  // AI replies: full-width plain text in the centered column, no bubble
  // (ChatGPT-style). The column already provides horizontal padding.
  msgBubbleAI: {
    flex: 1, maxWidth: "100%",
  },
  msgContent: { flex: 1, paddingHorizontal: 14, paddingVertical: 11 },
  // AI content sits directly in the centered column (which already pads
  // horizontally), so only vertical breathing room here.
  msgContentAI: { flex: 1, paddingVertical: 11 },
  msgText: { fontSize: 13.5, color: "#d1fae5", lineHeight: 21, fontWeight: "400" },
  msgTextUser: { color: "#000000", fontWeight: "500" },
  msgTime: { fontSize: 9, color: "#6b7280", marginTop: 5, fontWeight: "500", letterSpacing: 0.3 },
  msgTimeUser: { color: "rgba(0,0,0,0.3)" },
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
    color: '#6b7280',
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
    backgroundColor: 'rgba(16,185,129,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.12)',
  },
  retryMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  retryMenuText: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
  },
  // User-bubble actions sit on green — dark-on-green, right aligned.
  msgActionsUser: { justifyContent: "flex-end", paddingLeft: 0, paddingRight: 2 },
  msgActionTextUser: { color: "rgba(0,0,0,0.55)" },
  // ── Inline prompt editor (ChatGPT-style edit & resubmit) ───────────────
  editBox: { backgroundColor: "#ffffff", borderRadius: 10, padding: 10, marginBottom: 6, minHeight: 90 },
  editInput: { color: "#111111", fontSize: 13.5, lineHeight: 20, minHeight: 60, textAlignVertical: "top" },
  editBtnRow: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 8 },
  editCancelBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: "#f3f4f6" },
  editCancelText: { fontSize: 12, color: "#374151", fontWeight: "600" },
  editSaveBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: "#10b981" },
  editSaveBtnOff: { opacity: 0.5 },
  editSaveText: { fontSize: 12, color: "#000000", fontWeight: "700" },
  msgImage: { width: 220, height: 160, borderRadius: 10, marginBottom: 10, backgroundColor: "#111111" },
  videoSuggestions: { marginTop: 12, gap: 8 },
  videoSuggestLabel: { color: "#10b981", fontSize: 12, fontWeight: "600", marginBottom: 2 },
  videoCard: {
    flexDirection: "row", gap: 10, padding: 8, borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)",
  },
  videoThumb: { width: 80, height: 50, borderRadius: 4, backgroundColor: "#111" },
  videoInfo: { flex: 1, justifyContent: "center" },
  videoTitle: { color: "#e5e5e5", fontSize: 12, fontWeight: "500", marginBottom: 2 },
  videoChannel: { color: "#777", fontSize: 10 },

  // ── Quick prompts ─────────────────────────────────────────────────────────
  quickSection: {
    flexShrink: 0, flexDirection: "row", flexWrap: "wrap",
    paddingHorizontal: 14, gap: 6, paddingBottom: 12,
  },
  quickBtn: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "#080808", borderWidth: 1, borderColor: "#161616",
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 20,
  },
  quickBtnLabel: { fontSize: 12, color: "#4b5563", fontWeight: "600", letterSpacing: 0.1 },

  // ── @ Suggestions ─────────────────────────────────────────────────────────
  suggestSection: {
    flexShrink: 0, flexDirection: "row", flexWrap: "wrap",
    paddingHorizontal: 14, gap: 6, paddingBottom: 8,
  },
  suggestChip: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(16,185,129,0.06)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.22)", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16,
  },
  suggestIcon: { fontSize: 12, color: "#10b981", fontWeight: "700" },
  suggestText: { fontSize: 11, color: "#10b981", fontWeight: "600" },

  // ── Image preview ─────────────────────────────────────────────────────────
  previewBar: {
    flexDirection: "row", alignItems: "center",
    marginHorizontal: 14, marginBottom: 8,
    backgroundColor: "#080808", borderRadius: 12,
    borderWidth: 1, borderColor: "rgba(16,185,129,0.2)",
    padding: 10, gap: 10,
  },
  previewThumb: { width: 48, height: 48, borderRadius: 8, backgroundColor: "#1a1a1a" },
  previewInfo: { flex: 1, gap: 2 },
  previewLabelRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  previewLabel: { fontSize: 10, color: "#10b981", fontWeight: "700", letterSpacing: 0.3 },
  previewName: { fontSize: 11, color: "#d1d5db", fontWeight: "600" },
  previewClose: { flexShrink: 0 },

  // ── PDF Panel ────────────────────────────────────────────────────────────
  pdfPanel: {
    marginHorizontal: 14, marginBottom: 8,
    backgroundColor: "#080808", borderRadius: 12,
    borderWidth: 1, borderColor: "rgba(59,130,246,0.2)",
    overflow: "hidden",
  },
  pdfPanelHeader: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "center", paddingHorizontal: 12, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: "#0f0f0f",
  },
  pdfPanelTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  pdfPanelIcon: {
    width: 28, height: 28, borderRadius: 7,
    backgroundColor: "rgba(59,130,246,0.1)", borderWidth: 1,
    borderColor: "rgba(59,130,246,0.2)", alignItems: "center", justifyContent: "center",
  },
  pdfPanelTitle: { fontSize: 12, color: "#93c5fd", fontWeight: "700" },
  pdfPanelSub: { fontSize: 10, color: "#9ca3af", fontWeight: "500", marginTop: 1 },
  pdfPanelStatus: {
    flexDirection: "row", alignItems: "center", gap: 7,
    paddingHorizontal: 12, paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: "#0a0a0a",
  },
  pdfStatusDot: { width: 6, height: 6, borderRadius: 3, alignItems: "center", justifyContent: "center" },
  pdfStatusDotInner: { width: 6, height: 6, borderRadius: 3 },
  pdfStatusTxt: { fontSize: 10, fontWeight: "600" },
  pdfPanelActions: { flexDirection: "row", gap: 6, padding: 10 },
  pdfPanelAction: {
    flex: 1, borderRadius: 8,
    backgroundColor: "#0f0f0f", borderWidth: 1, borderColor: "#1a1a1a",
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 5, paddingVertical: 10,
  },
  pdfActionDisabled: { opacity: 0.4 },
  pdfActionEmoji: { fontSize: 14 },
  pdfActionLabel: { fontSize: 11, color: "#d1d5db", fontWeight: "600" },

  // ── Input bar ─────────────────────────────────────────────────────────────
  inputBar: {
    flexShrink: 0, backgroundColor: "#000000",
    borderTopWidth: 1, borderTopColor: "#0e0e0e",
    paddingHorizontal: 14, paddingTop: 8, gap: 6,
  },
  inputShell: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#080808", borderRadius: 22,
    borderWidth: 1, borderColor: "#181818",
    paddingLeft: 8, paddingRight: 4, minHeight: 48,
  },
  inputShellFocused: { borderColor: "rgba(16,185,129,0.35)", backgroundColor: "#090d0a" },
  textInput: {
    flex: 1, color: "#f3f4f6", fontSize: 14, lineHeight: 20,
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
    backgroundColor: "#10160f", borderWidth: 1, borderColor: "#1d2a1f",
    marginRight: 4,
  },
  attachPlusBtnActive: {
    backgroundColor: "#1a1010", borderColor: "#33201d",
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
    backgroundColor: "#0b100d",
    borderWidth: 1, borderColor: "rgba(16,185,129,0.25)",
    borderRadius: 10,
    paddingVertical: 6, paddingHorizontal: 10,
    maxWidth: "70%",
    flexShrink: 1,
  },
  attachChipThumb: { width: 18, height: 18, borderRadius: 4, backgroundColor: "#1a1a1a" },
  attachChipName: { fontSize: 11, color: "#d1d5db", fontWeight: "600", flexShrink: 1 },
  sendBtn: {
    width: 38, height: 38, borderRadius: 19,
    backgroundColor: "#10b981",
    alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  sendBtnOff: { backgroundColor: "#181818", opacity: 0.5 },
  stopBtn: { backgroundColor: "#f59e0b" },

  inputFooter: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 4, paddingBottom: 2,
  },
  inputHint: { fontSize: 10, color: "#9ca3af", fontWeight: "500" },
  modeBtn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "rgba(16,185,129,0.06)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 14,
  },
  modeBtnText: { fontSize: 11, color: "#10b981", fontWeight: "600" },
  modeBtnTextActive: { color: "#ffffff" },
});


// ── Conversation modal styles ──────────────────────────────────────────────
const convoModalStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 20,
  },
  modal: {
    backgroundColor: '#0a0a0a',
    borderRadius: 16,
    width: '100%',
    maxWidth: 460,
    maxHeight: '80%',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#f9fafb',
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1a',
  },
  newBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#10b981',
  },
  list: {
    flex: 1,
  },
  emptyText: {
    textAlign: 'center',
    color: '#6b7280',
    fontSize: 14,
    paddingVertical: 40,
  },
  convoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1a1a1a',
  },
  convoContent: {
    flex: 1,
    gap: 2,
  },
  convoTitle: {
    fontSize: 15,
    fontWeight: '500',
    color: '#e5e7eb',
  },
  convoSummary: {
    fontSize: 12,
    color: '#9ca3af',
  },
  convoDate: {
    fontSize: 12,
    color: '#6b7280',
  },
  deleteBtn: {
    padding: 8,
  },
});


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
    backgroundColor: '#0a0a0a',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1a1a1a',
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
    color: '#f9fafb',
  },
  subtitle: {
    fontSize: 13,
    color: '#6b7280',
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
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBtnDisabled: {
    opacity: 0.3,
  },
  pageBtnText: {
    fontSize: 20,
    color: '#10b981',
    fontWeight: '700',
  },
  input: {
    width: 64,
    height: 56,
    borderRadius: 12,
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#10b981',
    textAlign: 'center',
    fontSize: 28,
    fontWeight: '700',
    color: '#10b981',
  },
  hint: {
    textAlign: 'center',
    fontSize: 12,
    color: '#4b5563',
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
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#1a1a1a',
  },
  presetBtnActive: {
    backgroundColor: 'rgba(16,185,129,0.15)',
    borderColor: 'rgba(16,185,129,0.4)',
  },
  presetText: {
    fontSize: 12,
    color: '#6b7280',
    fontWeight: '600',
  },
  presetTextActive: {
    color: '#10b981',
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
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#1a1a1a',
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 13,
    color: '#6b7280',
    fontWeight: '600',
  },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#10b981',
    alignItems: 'center',
  },
  confirmText: {
    fontSize: 13,
    color: '#000000',
    fontWeight: '700',
  },
  sourcesWrap: {
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: '#1a1a1a',
    paddingTop: 12,
  },
  sourcesTitle: {
    fontSize: 12,
    color: '#9ca3af',
    fontWeight: '700',
  },
  sourcesEmpty: {
    fontSize: 12,
    color: '#6b7280',
    lineHeight: 16,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#111111',
    borderWidth: 1,
    borderColor: '#1a1a1a',
  },
  sourceRowActive: {
    borderColor: 'rgba(16,185,129,0.4)',
    backgroundColor: 'rgba(16,185,129,0.08)',
  },
  sourceCheck: {
    fontSize: 14,
    color: '#10b981',
  },
  sourceTitle: {
    fontSize: 12,
    color: '#f9fafb',
    fontWeight: '600',
  },
  sourceDomain: {
    fontSize: 11,
    color: '#6b7280',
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
    backgroundColor: '#10b981',
  },
  progressText: {
    fontSize: 12,
    color: '#10b981',
    fontWeight: '600',
  },
  wordCount: {
    fontSize: 10,
    color: '#4b5563',
    fontWeight: '500',
    marginTop: 4,
  },
  downloadBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 14,
    marginBottom: 8,
    backgroundColor: '#080808',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.2)',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  downloadLabel: {
    fontSize: 12,
    color: '#10b981',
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
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
  },
  downloadBtnDisabled: {
    opacity: 0.4,
  },
  downloadBtnOutline: {
    backgroundColor: 'transparent',
    borderColor: 'rgba(255,255,255,0.15)',
  },
  downloadBtnText: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '700',
  },
});


// ── Mode picker styles ─────────────────────────────────────────────────────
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
    backgroundColor: '#151515',
    borderWidth: 1,
    borderColor: '#242424',
  },
});

const attachSheetStyles = StyleSheet.create({
  title: {
    fontSize: 11,
    fontWeight: '700',
    color: '#6b7280',
    letterSpacing: 0.8,
    paddingHorizontal: 12,
    paddingTop: 2,
    paddingBottom: 4,
  },
  rowIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#121212',
    borderWidth: 1,
    borderColor: '#1f1f1f',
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
    backgroundColor: '#0a0a0a',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: '#1a1a1a',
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
    backgroundColor: 'rgba(16,185,129,0.1)',
  },
  optionRadio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#374151',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionRadioActive: {
    borderColor: '#10b981',
  },
  optionRadioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981',
  },
  optionTextWrap: {
    flex: 1,
  },
  optionLabel: {
    fontSize: 14,
    color: '#d1d5db',
    fontWeight: '600',
  },
  optionLabelActive: {
    color: '#10b981',
  },
  optionDesc: {
    fontSize: 11,
    color: '#4b5563',
    fontWeight: '400',
    marginTop: 1,
  },
});

// ── Guided phase indicator styles ─────────────────────────────────────────────
const guidedPhaseStyles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(16,185,129,0.15)',
  },
  phaseLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 1.5,
  },
  topicLabel: {
    fontSize: 10,
    fontWeight: '500',
    color: '#9ca3af',
    marginTop: 2,
    maxWidth: 120,
  },
  progressDots: {
    flexDirection: 'row',
    gap: 4,
    flex: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#1a1a1a',
  },
  dotActive: {
    backgroundColor: '#10b981',
    width: 16,
    borderRadius: 3,
  },
  dotDone: {
    backgroundColor: 'rgba(16,185,129,0.4)',
  },
  refLabel: {
    fontSize: 10,
    color: '#6b7280',
    fontWeight: '500',
  },
  newTopicBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(16,185,129,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
  },
  newTopicText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
  },
  exitBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  exitText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#9ca3af',
  },
});








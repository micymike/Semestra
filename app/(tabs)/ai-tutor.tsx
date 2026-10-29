
import { BACKEND_URL } from "@/lib/api-config";
import * as Clipboard from "expo-clipboard";
import { MathMarkdownText } from "@/components/math-markdown";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { FlashcardViewer } from "@/components/flashcard/FlashcardViewer";
import { Flashcard, FlashcardSession } from "@/types/flashcard.types";
import { FlashcardService } from "@/services/flashcard.service";
import { buildAITutorContext } from "@/lib/ai-tutor-context";
import { enhancedAIContext } from "@/lib/enhanced-ai-context.service";
import { supabase } from "@/lib/supabase-client";
import { storage } from "@/lib/storage";
import { aiTutorTools, AITool, ToolExecution } from "@/lib/ai-tutor-tools";
import { useAuth } from "@/contexts/auth-context";
import { useTabBarVisibility } from "@/contexts/tab-bar-visibility-context";
import { useEntitlements } from "@/hooks/use-entitlements";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Alert } from '@/lib/alert';
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { queryAI, queryEssayStream, queryAIStream, classifyIntentWithLLM, intentToAIMode, QueryIntent, getCrisisInterventionMessage } from "../../lib/services/ai-service";
import { vaultAIContext, VaultNote } from "../../lib/vault-ai-context.service";
import { exportEssayPdf } from "../../lib/essay-export";
import { suggestVideos, YouTubeVideo } from "@/lib/youtube-search";

import { StudyTopic, StudySession, StudyMessage, SessionPhase, createSession, getTopicMastery, updateTopicMastery, saveSession, getNextPhase, getSessionHistory } from "@/lib/study-session";
import { findGuidedSessionForConversation, getGuidedTopicName, isNewTopicRequest } from "@/lib/guided-learning-session";
import { buildGuidedLearningPrompt, MAX_HINT_LEVEL, parseTutorResponse } from "@/lib/guided-learning-prompt";
import { isExplicitQuizRequest } from "@/lib/tutor-context";
import { stripTutorVisualBlocks } from "@/lib/tutor-visual-protocol";
import { simpleFreeAI, createStreamControl, type EssayResearchSource, type StreamControl } from "@/lib/simple-free-ai";
import { checkAndIncrementUsage } from "@/lib/ai-usage-guard";
import { getConversationFeedback, setMessageFeedback, type AIFeedback } from "@/lib/ai-feedback";
import { MCQBlock, QuizAnswerInput, getMCQPreamble, parseMCQ, parseOpenQuizQuestion, sanitizeQuizResponse, sanitizeTutorFinalResponse } from "@/components/ai/mcq-block";
import { ChallengeBlock } from "@/components/ai/challenge-block";
import { MarkingResult } from "@/components/ai/marking-result";
import { TutorVisualCard } from "@/components/ai/tutor-visual";
import { parseTutorOutputSegments } from "@/lib/tutor-output";
import { ThinkingStatus } from "@/components/ai/thinking-status";
import { AITutorSidebar } from "@/components/ai/ai-tutor-sidebar";
import { getMemoryContext } from "@/lib/ai-memory-import";
import { AIConversationService, AIConversation } from "@/lib/ai-conversation-service";
import { generateConversationSummary } from "@/lib/services/ai-service";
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

type Message = {
  role: "user" | "ai";
  content: string;
  timestamp: Date;
  /** Supabase ai_messages id — attached after save; enables feedback + pruning. */
  id?: string;
  imageUri?: string;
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

function buildGuestTutorResponse(content: string) {
  const question = content.toLowerCase();

  if (/\b(price|plan|premium|pro|go|pay|subscription|cost)\b/.test(question)) {
    return "Semestra has Free, Pro, and Premium plans. Free gives local study tools and limited AI. Pro adds cloud sync, sharing, unlimited quizzes/flashcards, transcription, Pomodoro, card view, bookmark tags, and Google Meet sessions. Premium adds mock exams, AI marking, weak-topic analysis, revision plans, blackboard tools, live study support, and priority AI.";
  }

  if (/\b(class|code|representative|rep|join|create)\b/.test(question)) {
    return "You can use Semestra without a class. Class Management is optional: after signing in, use it only when you want to join a class with a code or create/manage a class.";
  }

  if (/\b(note|pdf|docx|upload|organize)\b/.test(question)) {
    return "Semestra notes are file-first. You upload PDFs or DOCX from your device. Free users organize locally on-device; Pro and Premium users can sync and share through the cloud.";
  }

  if (/\b(quiz|flashcard|exam|revise|study)\b/.test(question)) {
    return "A strong revision flow is: identify examinable concepts, create flashcards, answer exam-style questions, mark weak areas, then revise those weak topics. Focus on definitions, formulas, comparisons, applications, and scenario questions.";
  }

  return "I can help with Semestra questions and general study guidance in guest mode. Sign in to use the full AI Tutor with your notes, files, class context, and saved chat history.";
}


// ── AI Enhancement Tools ─────────────────────────────────────────────────────
const getAllTools = (): AITool[] => aiTutorTools.getAllTools();

type AIMode = 'normal' | 'thinking' | 'human' | 'essay' | 'slides' | 'report' | 'guided';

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

function isExitGuidedRequest(text: string): boolean {
  const t = text.toLowerCase().trim();
  return /^(exit|quit|stop|leave)(\s+(guided|tutor(ing)?|session|this(\s+topic)?))?$/.test(t)
    || t.includes("exit guided")
    || t.includes("stop tutoring")
    || t.includes("normal chat")
    || t.includes("normal mode");
}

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

async function uriToBase64DataUrl(uri: string, mimeType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.responseType = "blob";
    xhr.onload = () => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === "string") resolve(reader.result);
        else reject(new Error("FileReader did not return a string"));
      };
      reader.onerror = () => reject(new Error("FileReader error"));
      reader.readAsDataURL(xhr.response);
    };
    xhr.onerror = () => reject(new Error("XHR error loading file URI"));
    xhr.open("GET", uri);
    xhr.send();
  });
}

/**
 * Compress and resize an image before sending to the AI vision endpoint.
 * On web: uses canvas to cap at 1024px and JPEG quality 0.8 (50-100x smaller).
 * On native: falls back to raw base64 (install expo-image-manipulator for native compression).
 */
async function compressImageToDataUrl(uri: string, maxDimension = 1024, quality = 0.8): Promise<string> {
  if (Platform.OS === 'web') {
    return new Promise((resolve, reject) => {
      const img: any = document.createElement('img');
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        let width: number = img.naturalWidth || img.width;
        let height: number = img.naturalHeight || img.height;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas: any = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('Canvas context not available')); return; }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => reject(new Error('Failed to load image for compression'));
      img.src = uri;
    });
  }
  return uriToBase64DataUrl(uri, 'image/jpeg');
}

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
  const [isLoading, setIsLoading] = useState(false);
  const [streamReasoning, setStreamReasoning] = useState<string | null>(null);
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

  // Flashcard state
  const [flashcardSession, setFlashcardSession] = useState<FlashcardSession | null>(null);

  // Web notes panel state
  const [vaultNotesList, setVaultNotesList] = useState<VaultNote[]>([]);
  const [noteSearchQuery, setNoteSearchQuery] = useState("");
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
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
  const [showAISettings, setShowAISettings] = useState(false);
  const [isFocusedMode, setIsFocusedMode] = useState(false);

  // ── Canvas: the unified workspace for made artifacts (slides / documents)
  const [canvasArtifact, setCanvasArtifact] = useState<Artifact | null>(null);


  // ── Inline Guided Learning state ──────────────────────────────────────────
  const [guidedSession, setGuidedSession] = useState<StudySession | null>(null);
  const [guidedReferenceMaterial, setGuidedReferenceMaterial] = useState<string | null>(null);
  const [guidedHintLevel, setGuidedHintLevel] = useState(0);

  const essayConfirmedRef = useRef(false);
  const pendingEssayQueryRef = useRef<string>("");
  const selectedEssaySourcesRef = useRef<EssayResearchSource[]>([]);
  // Conversations already auto-retitled this session (avoid repeat LLM calls).
  const retitledConvosRef = useRef<Set<string>>(new Set());

  const scrollRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);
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

        // Restore the visible chat and its guided-learning state together.
        let activeConversationId: string | null = null;
        let activeTranscript: Message[] = [];
        if (convos.length > 0) {
          const latest = convos[0];
          activeConversationId = latest.id;
          setConversationId(latest.id);
          const dbMessages = await AIConversationService.loadMessages(latest.id);
          if (dbMessages.length > 0) {
            activeTranscript = dbMessages.map((msg) => ({
              role: msg.role === 'ai' ? 'ai' : msg.role as 'user' | 'ai',
              content: msg.content,
              timestamp: new Date(msg.created_at),
            }));
            setMessages(activeTranscript);
          }
        } else {
          // Fallback to AsyncStorage for migration
          const cachedMessages = await storage.getData(`ai_tutor_messages_${user.id}`);
          if (cachedMessages && Array.isArray(cachedMessages)) {
            activeTranscript = cachedMessages.map((msg: any) => ({
              ...msg,
              timestamp: new Date(msg.timestamp)
            }));
            setMessages(activeTranscript);
          }
        }

        // Load available AI tools
        const tools = getAllTools();
        setAvailableTools(tools);

        // Load tool execution history
        const history = aiTutorTools.getExecutionHistory();
        setToolHistory(history);

        // Never restore an unrelated unfinished study session into this chat.
        const cloudSession = activeConversationId
          ? await AIConversationService.loadGuidedSession(activeConversationId)
          : null;
        let matchingSession = cloudSession?.completed ? null : cloudSession;
        let matchingSessionFromLocal = false;
        if (!cloudSession && activeConversationId) {
          matchingSession = findGuidedSessionForConversation(
            await getSessionHistory(user.id),
            activeConversationId,
            activeTranscript,
          );
          matchingSessionFromLocal = !!matchingSession;
        }
        if (matchingSession && activeConversationId) {
          const associatedSession = { ...matchingSession, conversationId: activeConversationId };
          setGuidedSession(associatedSession);
          setCurrentAIMode('guided');
          if (matchingSessionFromLocal) {
            await saveSession(user.id, associatedSession);
            await AIConversationService.saveGuidedSession(activeConversationId, associatedSession);
          }
        } else {
          setGuidedSession(null);
          setCurrentAIMode('normal');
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
  const saveMessageToSupabase = async (role: 'user' | 'ai', content: string, convoId?: string | null): Promise<string | null> => {
    const cid = convoId || conversationId;
    if (!cid) return null;
    try {
      return await AIConversationService.saveMessage(cid, role, content);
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
  const toggleFeedback = async (index: number, value: AIFeedback) => {
    const msg = messages[index];
    if (!msg || msg.role !== 'ai') return;
    const next = msg.feedback === value ? null : value;
    setMessages((prev) => prev.map((m, i) => (i === index ? { ...m, feedback: next } : m)));
    try {
      if (user?.id) {
        await setMessageFeedback(conversationId, messageKey(msg), user.id, next, msg.id);
      }
    } catch (e) {
      console.error('[AITutor] Failed to save feedback:', e);
    }
  };

  // ── Stop the in-flight generation (keeps partial text) ───────────────────
  const stopGeneration = () => {
    streamControlRef.current?.abort();
  };

  const persistGuidedSession = async (
    session: StudySession,
    convoId: string | null = conversationId,
  ) => {
    if (!user?.id) return;
    const associatedSession = {
      ...session,
      conversationId: convoId || session.conversationId,
    };
    try {
      await saveSession(user.id, associatedSession);
    } catch (error) {
      console.error('[AITutor] Failed to save guided session locally:', error);
    }
    if (associatedSession.conversationId) {
      await AIConversationService.saveGuidedSession(associatedSession.conversationId, associatedSession);
    }
  };

  // ── Maybe generate and save conversation summary ─────────────────────────
  const maybeUpdateSummary = async (allMessages: Message[], convoId?: string | null) => {
    const cid = convoId || conversationId;
    if (!cid || allMessages.length === 0 || allMessages.length % 15 !== 0) return;
    try {
      const turns: { role: string; content: string }[] = allMessages.map(m => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content,
      }));
      const summary = await generateConversationSummary(turns);
      if (summary) {
        await AIConversationService.updateSummary(cid, summary);
        setConversations(prev => prev.map(c => c.id === cid ? { ...c, summary } : c));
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
    try {
      streamControlRef.current?.abort();
      streamControlRef.current = null;
      convoGenRef.current++;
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
        const parsedMessages: Message[] = dbMessages.map((msg) => ({
          role: msg.role === 'ai' ? 'ai' : msg.role as 'user' | 'ai',
          content: msg.content,
          timestamp: new Date(msg.created_at),
        }));
        setMessages(parsedMessages);
        if (user?.id) {
          const cloudSession = await AIConversationService.loadGuidedSession(convoId);
          let matchingSession = cloudSession?.completed ? null : cloudSession;
          let matchingSessionFromLocal = false;
          if (!cloudSession) {
            matchingSession = findGuidedSessionForConversation(
              await getSessionHistory(user.id),
              convoId,
              parsedMessages,
            );
            matchingSessionFromLocal = !!matchingSession;
          }
          if (matchingSession) {
            const associatedSession = { ...matchingSession, conversationId: convoId };
            setGuidedSession(associatedSession);
            setCurrentAIMode('guided');
            if (matchingSessionFromLocal) {
              await saveSession(user.id, associatedSession);
              await AIConversationService.saveGuidedSession(convoId, associatedSession);
            }
          } else {
            setGuidedSession(null);
            setGuidedReferenceMaterial(null);
            setCurrentAIMode('normal');
          }
        }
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

  // ── Helper: strip non-printable characters ─────────────────────────────
  const stripNonPrintable = (text: string): string => {
    // Keep printable ASCII + tab + newline
    // eslint-disable-next-line no-control-regex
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
  const sendMessage = async (
    overrideText?: string,
    opts?: {
      skipUserMessage?: boolean;
      retryMessageIndex?: number;
      hintLevel?: number;
      imageUri?: string;
      historyOverride?: Message[];
      forceSaveUser?: boolean;
    },
  ) => {
    const gen = convoGenRef.current;
    const textContent = (overrideText || input).trim();
    const hasImage = !!pendingImage || !!opts?.imageUri;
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
      if (guidedSession) {
        await persistGuidedSession({
          ...guidedSession,
          completed: true,
          endTime: new Date(),
        });
      }
      setGuidedSession(null);
      setGuidedReferenceMaterial(null);
      setGuidedHintLevel(0);
      setCurrentAIMode('normal');
      activeMode = 'normal';
    }

    const userText = textContent || "Please analyze this image and describe what you see.";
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
    setSuggestions([]);

    // ── Persist user message to Supabase ──────────────────────────────────────
    const activeConvoId = await ensureConversation(userText);
    if (!skipUserMessage || opts?.forceSaveUser) {
      await saveMessageToSupabase('user', userText, activeConvoId);
    }

    const imageSnapshot = pendingImage || (opts?.imageUri
      ? { uri: opts.imageUri, name: 'retry-image', size: 0, mimeType: 'image/jpeg' }
      : null);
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

    const isQuizQuestionRequest = (classifiedIntent === 'quiz' || isExplicitQuizRequest(userText))
      && !userText.toLowerCase().startsWith('my answers:');
    const isQuizTurn = classifiedIntent === 'quiz'
      || isExplicitQuizRequest(userText)
      || userText.toLowerCase().startsWith('my answers:');

    try {
      const { data: { user } } = await supabase.auth.getUser();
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
        if (mentionedFiles.length > 0) {
          const fileContents: string[] = [];
          for (const file of mentionedFiles) {
            try {
              const { data: fileData } = await supabase.from("files")
                .select("title, description, file_url, file_type, category").eq("id", file.id).single();
              if (fileData) {
                const processResult = await enhancedAIContext.processFileForAI(
                  file.id, fileData.title, fileData.file_url || "", unitId || "", fileData.file_type || "application/pdf",
                );
                let fileContent = processResult.success && processResult.extractedText
                  ? processResult.extractedText
                  : await vaultAIContext.getEmbeddedContent(file.id);
                let fc = `File: ${fileData.title}\nType: ${fileData.file_type || "Document"}\nCategory: ${fileData.category}\n`;
                if (fileContent?.length > 0) fc += `Content:\n${fileContent.substring(0, 3000)}...\n`;
                else if (fileData.description) fc += `Description: ${fileData.description}\n`;
                else fc += `Link: ${fileData.file_url || "N/A"}\n`;
                fileContents.push(fc);
              }
            } catch (err) { console.error(`Failed to fetch file ${file.id}:`, err); }
          }
          if (fileContents.length > 0) extraContext.retrievedContext = fileContents.join("\n---\n");
        }
        // The attached note/PDF must ride along in normal & essay chat — runs
        // whether or not anything was @-mentioned. (It previously sat INSIDE
        // the mentionedFiles block, so an attached note without an @-mention
        // was silently dropped from the prompt.)
        if (extractedPDFText) {
          const docBlock = `File: ${pendingFile?.name || "attached document"}\nContent:\n${extractedPDFText}`;
          extraContext.retrievedContext = extraContext.retrievedContext
            ? `${extraContext.retrievedContext}\n---\n${docBlock}`
            : docBlock;
        }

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
          vaultContext: tutorContext.vaultContext,
          academicContext: tutorContext.academicContext,
          units: tutorContext.units,
          announcements: tutorContext.announcements,
          notifications: tutorContext.notifications,
          query: userText,
          essayPages,
          researchSources: selectedEssaySourcesRef.current,
          persona: memoryContext.persona,
          memory: memoryContext.memory,
          ...extraContext,
        };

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

        const videos = await videosPromise;
        setMessages(prev => {           const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
            updated[lastIdx] = { ...updated[lastIdx], content: fullEssayText, videos: videos.length > 0 ? videos : undefined };
          }
          return updated;
        });

        setCompletedEssayText(fullEssayText);
        setCompletedEssayTopic(userText);
        openEssayInCanvas(fullEssayText, userText);

        await saveMessageToSupabase('ai', fullEssayText, activeConvoId);
        maybeUpdateSummary([...summaryHistory, { role: 'ai', content: fullEssayText, timestamp: new Date() }], activeConvoId);
        maybeRetitleConversation([...summaryHistory, { role: 'ai', content: fullEssayText, timestamp: new Date() }], activeConvoId);
      } else if (activeMode === 'guided') {
        // ── Inline Guided Learning flow ────────────────────────────────────
        let session = guidedSession;
        let activeGuidedReference = guidedReferenceMaterial;

        // Topic-switch fix: "lets study linear algebra 2" while a balloon
        // session is open must archive the old session and start fresh —
        // otherwise the old topicName + phase stick forever.
        if (session && isNewTopicRequest(userText, session)) {
          await persistGuidedSession({
            ...session,
            completed: true,
            endTime: new Date(),
          });
          session = null;
          setGuidedSession(null);
          setGuidedHintLevel(0);
          setGuidedReferenceMaterial(null);
          activeGuidedReference = null;
        }

        if (!session) {
          // First message in guided mode — create the session from the user's message
          const topicName = getGuidedTopicName(userText);
          const topicId = topicName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 60);
          const studyTopicObj: StudyTopic = {
            id: topicId,
            name: topicName,
            unitCode: unitName || undefined,
            unitName: unitName || undefined,
          };

          const existingMastery = user?.id ? await getTopicMastery(user.id, topicId) : null;
          session = {
            ...createSession(studyTopicObj, existingMastery),
            conversationId: activeConvoId || undefined,
          };
          setGuidedSession(session);

          // Capture uploaded note as reference material
          if (extractedPDFText) {
            activeGuidedReference = extractedPDFText;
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
        await persistGuidedSession(updatedSession, activeConvoId);

        const requestedHintLevel = opts?.hintLevel ?? guidedHintLevel;
        const authorizedHintLevel = Number.isFinite(requestedHintLevel)
          ? Math.min(Math.max(Math.trunc(requestedHintLevel), 0), MAX_HINT_LEVEL)
          : 0;
        const memoryContext = await getMemoryContext();

        // Build the guided learning system prompt
        const guidedSystemPrompt = buildGuidedLearningPrompt(updatedSession, {
          unitContext: unitName,
          vaultContext: undefined,
          referenceMaterial: activeGuidedReference || extractedPDFText || undefined,
          requestedHintLevel: authorizedHintLevel > 0 ? authorizedHintLevel : undefined,
          studentName: user?.user_metadata?.full_name,
          persona: memoryContext.persona,
          memory: memoryContext.memory,
        });

        const allGuidedMsgs = chatMessagesForPrompt.map((message) => ({
          role: message.role === 'ai' ? 'assistant' : 'user',
          content: message.role === 'ai' && (isQuizTurn || parseMCQ(message.content) !== null)
            ? sanitizeQuizResponse(message.content)
            : message.content,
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
            console.error('[AITutor] Guided image compression failed:', e);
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
            // Reasoning summaries (gpt-6 tutor) are not part of the guided reply.
            if ((chunk as any).reasoning) return;
            if (!chunk.done && chunk.data) {
              guidedText += chunk.data;
              activeStreamTextRef.current = guidedText;
              const cleanStream = stripTutorVisualBlocks(guidedText
                .replace(/\[ACTION:[^\]]*\]/gi, '')
                .replace(/\[CONCEPT:[^\]]*\]/gi, ''));
              if (!isQuizTurn) {
                  const safeStream = parseMCQ(cleanStream)
                    ? sanitizeQuizResponse(cleanStream)
                    : cleanStream;
                  setMessages(prev => { if (convoGenRef.current !== gen) return prev;                 const updated = [...prev];
                  const lastIdx = updated.length - 1;
                  if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
                    updated[lastIdx] = { ...updated[lastIdx], content: safeStream };
                  }
                  return updated;
                });
                setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
              }
            }
          }, streamControl);
        } catch (streamErr: any) {
          if (streamControl.aborted) throw streamErr;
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
        const cleanGuidedTextBase = (guidedText || '')
          .replace(/\[ACTION:[^\]]*\]/gi, '')
          .replace(/\[CONCEPT:[^\]]*\]/gi, '')
          .trim();
        // Quiz turns must not run the quiz sanitizer over a well-formed
        // [ANSWER_INPUT] question: "My answers:" turns happen right after a
        // submitted free-response answer, and the tutor's PRACTICE reply is
        // precisely the next answerable question. MCQs still win.
        const cleanGuidedText = sanitizeTutorFinalResponse(cleanGuidedTextBase, isQuizTurn, isQuizQuestionRequest);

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
          authorizedHintLevel,
        });

        // Advance phase if the model signaled completion
        let finalSession = sessionWithReply;
        if (parsed.phaseDone && updatedSession.phase !== 'summary') {
          const nextPhase = getNextPhase(sessionWithReply);
          if (nextPhase !== updatedSession.phase) {
            finalSession = { ...sessionWithReply, phase: nextPhase };
          }
        }

        // Update mastery if evaluation result is available

        if (parsed.correct !== undefined && parsed.concept && user?.id) {
          try {
            const updatedMastery = await updateTopicMastery(
              user.id,
              finalSession.topicId,
              finalSession.topicName,
              parsed.correct,
              authorizedHintLevel,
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
        await persistGuidedSession(finalSession, activeConvoId);

        const guidedResponseText = cleanGuidedText || "I'm here — what would you like to explore?";
        await saveMessageToSupabase('ai', guidedResponseText, activeConvoId);
        const safeGuidedSummaryHistory = isQuizTurn
          ? summaryHistory.map((message) => ({
            ...message,
            content: message.role === 'ai' && (isQuizTurn || parseMCQ(message.content) !== null)
              ? sanitizeQuizResponse(message.content)
              : message.content,
          }))
          : summaryHistory;
        maybeUpdateSummary([...safeGuidedSummaryHistory, { role: 'ai', content: guidedResponseText, timestamp: new Date() }], activeConvoId);
        maybeRetitleConversation([...safeGuidedSummaryHistory, { role: 'ai', content: guidedResponseText, timestamp: new Date() }], activeConvoId);
      } else {
        // Normal (non-essay) flow
        let extraContext: Record<string, any> = {};
        const tutorContext = await buildAITutorContext(user.id, userText, unitId);

        const mentionedFiles = userFiles.filter(f => userText.includes(f.label));
        if (mentionedFiles.length > 0) {
          const fileContents: string[] = [];
          for (const file of mentionedFiles) {
            try {
              const { data: fileData } = await supabase.from("files")
                .select("title, description, file_url, file_type, category").eq("id", file.id).single();
              if (fileData) {
                const processResult = await enhancedAIContext.processFileForAI(
                  file.id, fileData.title, fileData.file_url || "", unitId || "", fileData.file_type || "application/pdf",
                );
                let fileContent = processResult.success && processResult.extractedText
                  ? processResult.extractedText
                  : await vaultAIContext.getEmbeddedContent(file.id);
                let fc = `File: ${fileData.title}\nType: ${fileData.file_type || "Document"}\nCategory: ${fileData.category}\n`;
                if (fileContent?.length > 0) fc += `Content:\n${fileContent.substring(0, 3000)}...\n`;
                else if (fileData.description) fc += `Description: ${fileData.description}\n`;
                else fc += `Link: ${fileData.file_url || "N/A"}\n`;
                fileContents.push(fc);
              }
            } catch (err) { console.error(`Failed to fetch file ${file.id}:`, err); }
          }
          if (fileContents.length > 0) extraContext.retrievedContext = fileContents.join("\n---\n");
        }
        // The attached note/PDF must ride along in normal & essay chat — runs
        // whether or not anything was @-mentioned. (It previously sat INSIDE
        // the mentionedFiles block, so an attached note without an @-mention
        // was silently dropped from the prompt.)
        if (extractedPDFText) {
          const docBlock = `File: ${pendingFile?.name || "attached document"}\nContent:\n${extractedPDFText}`;
          extraContext.retrievedContext = extraContext.retrievedContext
            ? `${extraContext.retrievedContext}\n---\n${docBlock}`
            : docBlock;
        }

        const conversationHistory = historyBase.slice(-30).map(m => ({
          role: m.role === "user" ? "user" : "assistant",
          content: m.role === 'ai' && (isQuizTurn || parseMCQ(m.content) !== null)
            ? sanitizeQuizResponse(m.content)
            : m.content,
        }));
        const safeSummaryHistory = isQuizTurn
          ? summaryHistory.map((message) => ({
            ...message,
            content: message.role === 'ai' && (isQuizTurn || parseMCQ(message.content) !== null)
              ? sanitizeQuizResponse(message.content)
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
            ? sanitizeQuizResponse(currentConvo.summary)
            : currentConvo?.summary,
          vaultContext: tutorContext.vaultContext,
          academicContext: tutorContext.academicContext,
          units: tutorContext.units,
          announcements: tutorContext.announcements,
          notifications: tutorContext.notifications,
          query: userText,
          persona: memoryContext.persona,
          memory: memoryContext.memory,
          ...extraContext,
        };

        let imageData: string | undefined;
        if (imageSnapshot) {
          try { imageData = await compressImageToDataUrl(imageSnapshot.uri); }
          catch (e) { console.error("[AITutor] Image compression failed:", e); }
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
                const safeStream = parseMCQ(streamedText)
                  ? sanitizeQuizResponse(streamedText)
                  : streamedText;
                setMessages(prev => { if (convoGenRef.current !== gen) return prev;               const updated = [...prev];
                const lastIdx = updated.length - 1;
                if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
                  updated[lastIdx] = { ...updated[lastIdx], content: safeStream };
                }
                return updated;
              });
              setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
            }
          }
        }, imageData, classifiedIntent, streamControl);

        const safeAIResponse = sanitizeTutorFinalResponse(aiResponse, isQuizTurn, isQuizQuestionRequest);
        // Add videos to the final message
        const videos = await videosPromise;
        setMessages(prev => {           const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
            updated[lastIdx] = {
              ...updated[lastIdx],
              content: safeAIResponse,
              videos: videos.length > 0 ? videos : undefined,
            };
          }
          return updated;
        });

        await saveMessageToSupabase('ai', safeAIResponse, activeConvoId).then((rowId) => attachIdToLastAi(rowId, gen));
        maybeUpdateSummary([...safeSummaryHistory, { role: 'ai', content: safeAIResponse, timestamp: new Date() }], activeConvoId);
        maybeRetitleConversation([...safeSummaryHistory, { role: 'ai', content: safeAIResponse, timestamp: new Date() }], activeConvoId);
      }
    } catch (error: any) {
      // Stopping is intentional: keep the partial reply, flag it, and save
      // it so reloads show what actually streamed.
      if (streamControl.aborted) {
        const partial = activeStreamTextRef.current?.trim();
        if (partial && convoGenRef.current === gen) {
          const stoppedContent = `${partial}\n\n⏹ Stopped.`;
          setMessages(prev => {
            const updated = [...prev];
            const lastIdx = updated.length - 1;
            if (lastIdx >= 0 && updated[lastIdx].role === 'ai') {
              updated[lastIdx] = { ...updated[lastIdx], content: stoppedContent, stopped: true };
            }
            return updated;
          });
          const partialId = await saveMessageToSupabase('ai', stoppedContent, activeConvoId);
          attachIdToLastAi(partialId, gen);
        }
      } else {
        console.error("[AITutor] AI request failed:", error);
        const errorText = "Sorry, I encountered an error. Please try again.";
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
      }
    } finally {
      streamControlRef.current = null;
      setIsLoading(false);
      setIsEssayStreaming(false);
      setStreamReasoning(null);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    }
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

  const retryAIMessage = (aiMessageIndex: number, modifier?: 'longer' | 'shorter' | 'think') => {
    if (isLoading) return;
    setRetryMenuIndex(null);
    let userText = '';
    let imageUri: string | undefined;
    for (let j = aiMessageIndex - 1; j >= 0; j--) {
      if (messages[j].role === 'user') {
        userText = messages[j].content;
        imageUri = messages[j].imageUri;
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
    setMessages(base);
    sendMessage(userText + suffix, {
      skipUserMessage: true,
      retryMessageIndex: aiMessageIndex,
      imageUri,
      historyOverride: base,
    });
  };

  // ── Edit prompt (ChatGPT-style): rewrite + resubmit as a new branch ──────
  const startEditPrompt = (idx: number) => {
    if (isLoading) return;
    setEditingIndex(idx);
    setEditDraft(messages[idx]?.content ?? '');
  };

  const saveEditedPrompt = (idx: number) => {
    const newText = editDraft.trim();
    if (!newText || isLoading) return;
    // Replace the prompt, drop everything after it, and resend without
    // appending a second user bubble. forceSaveUser persists the edited
    // prompt (append-only store) since the skip path doesn't save.
    const base = replaceMessageAt(messages, idx, newText);
    if (base === messages) return;
    setEditingIndex(null);
    setEditDraft('');
    setMessages(base);
    sendMessage(newText, { skipUserMessage: true, historyOverride: base, forceSaveUser: true });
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

  const hasMessages = messages.length > 0;
  const canSend = (input.trim().length > 0 || !!pendingImage) && !isLoading;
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

  return (
      <View style={styles.root}>
      {/* Guided Learning Phase Indicator */}
      {!isFocusedMode && currentAIMode === 'guided' && guidedSession && (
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
              if (guidedSession) {
                await persistGuidedSession({
                  ...guidedSession,
                  completed: true,
                  endTime: new Date(),
                });
              }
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
              if (guidedSession) {
                await persistGuidedSession({
                  ...guidedSession,
                  completed: true,
                  endTime: new Date(),
                });
              }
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

      <AITutorSidebar
        isVisible={showAISettings}
        onClose={() => setShowAISettings(false)}
        conversations={conversations}
        activeConversationId={conversationId}
        onNewChat={clearHistory}
        onSelectConversation={loadConversation}
        onDeleteConversation={deleteConversation}
      />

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
        {!isFocusedMode && (
          <>
        <View style={[styles.header, { paddingTop: 12 }]}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => {
              if (isFocusedMode) {
                setIsFocusedMode(false);
                setTabBarMode('visible');
                return;
              }
              router.back();
            }}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <IconSymbol name="chevron.left" size={16} color="#10b981" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <View style={styles.brandRow}>
              <View style={styles.brandDot} />
              <Text style={styles.brandLabel}>AI TUTOR</Text>
            </View>
            {activeConversationTitle ? (
              <Text style={styles.headerContext} numberOfLines={1}>
                Chat: {activeConversationTitle}
              </Text>
            ) : null}
            {unitName ? (
              <Text style={styles.headerContext}>{unitName}</Text>
            ) : !activeConversationTitle ? (
              <Text style={styles.headerTitle}>How can I help?</Text>
            ) : null}
          </View>

          <View style={styles.headerActions}>
            {/* Photo / File / Notes moved into the input-bar 📎 menu — the
                unlabeled header icons confused users (where am I supposed to
                click to attach?). */}
            <TouchableOpacity
              style={styles.attachBtn}
              onPress={() => setShowAISettings(true)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Open AI settings menu"
            >
              <IconSymbol name="line.3.horizontal" size={16} color="#9ca3af" />
              {isWeb && <Text style={styles.iconTooltip}>AI</Text>}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.attachBtn, isFocusedMode && styles.focusModeBtnActive]}
              onPress={toggleFocusedMode}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={isFocusedMode ? 'Exit focused study mode' : 'Enter focused study mode'}
              accessibilityHint={isFocusedMode ? 'Restores the study controls and navigation tabs' : 'Expands the tutor chat to fill the screen'}
            >
              <IconSymbol
                name={isFocusedMode ? 'close_fullscreen' : 'open_in_full'}
                size={15}
                color={isFocusedMode ? '#10b981' : '#9ca3af'}
              />
              {isWeb && <Text style={styles.iconTooltip}>{isFocusedMode ? 'Exit focus' : 'Focus'}</Text>}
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
          </>
        )}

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
            contentContainerStyle={[
              styles.chatContent,
              { paddingTop: isFocusedMode ? 56 : 8, paddingBottom: hasMessages ? 24 : 8 },
            ]}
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
                style={[
                  styles.msgRow,
                  msg.role === "user" ? styles.msgRowUser : styles.msgRowAI,
                  msg.role === "user" && msg.imageUri && styles.msgRowWithImage,
                ]}
              >
                {msg.role === "user" && msg.imageUri && (
                  <Image source={{ uri: msg.imageUri }} style={styles.msgImage} />
                )}
                <View style={msg.role === "user" ? [styles.msgCard, styles.msgCardUser] : styles.msgBubbleAI}>
                  {msg.role === "ai" && <View style={styles.msgAccent} />}
                  <View style={msg.role === "user" ? styles.msgContent : styles.msgContentAI}>
                    {msg.role === "ai" && msg.content?.trim() && (
                      <Text style={{ fontSize: 10, color: '#10b981', fontWeight: '600', marginBottom: 4, marginTop: 2 }}>Semestra AI</Text>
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
                      if (msg.role === "ai") {
                        const outputSegments = parseTutorOutputSegments(msg.content);
                        return (
                          <View>
                            {outputSegments.map((seg, i) => {
                              if (seg.type === "document") {
                                return (
                                  <ArtifactCard
                                    key={i}
                                    artifact={msg.artifact ?? makeArtifact('document', seg.doc.title, { flavor: seg.doc.flavor, title: seg.doc.title, body: seg.doc.body })}
                                    onOpen={setCanvasArtifact}
                                  />
                                );
                              }
                              if (seg.type === "visual") {
                                return <TutorVisualCard key={i} visual={seg.visual} />;
                              }
                              if (seg.type === "marking") {
                                return <MarkingResult key={i} marking={seg.marking} />;
                              }
                              if (seg.type === "challenge") {
                                return (
                                  <ChallengeBlock
                                    key={i}
                                    challenge={seg.challenge}
                                    onSubmit={(answer) => sendMessage(`My attempt:\n\n${answer}`)}
                                  />
                                );
                              }
                              if (seg.type === "answerInput") {
                                return (
                                  <View key={i}>
                                    <MathMarkdownText
                                      text={seg.question}
                                      fontSize={14.5}
                                      color="#d1fae5"
                                      lineHeight={22}
                                      fontWeight="400"
                                      fontFamily={aiFontFamily}
                                      boldFontFamily={boldFontFamily}
                                    />
                                    <QuizAnswerInput
                                      onSubmit={(answer) => sendMessage(`My answers:\nFree response: ${answer}`)}
                                    />
                                  </View>
                                );
                              }

                              const questions = parseMCQ(seg.text);
                              if (questions?.length) {
                                const preText = getMCQPreamble(seg.text);
                                return (
                                  <View key={i}>
                                    {preText ? (
                                      <MathMarkdownText
                                        text={preText}
                                        fontSize={14.5}
                                        color="#d1fae5"
                                        lineHeight={22}
                                        fontWeight="400"
                                        fontFamily={aiFontFamily}
                                        boldFontFamily={boldFontFamily}
                                      />
                                    ) : null}
                                    <MCQBlock
                                      questions={questions}
                                      onAllAnswered={(answers) => sendMessage(`My answers:\n${answers.join('\n')}`)}
                                    />
                                  </View>
                                );
                              }

                              return (
                                <MathMarkdownText
                                  key={i}
                                  text={seg.text}
                                  fontSize={14.5}
                                  color="#d1fae5"
                                  lineHeight={22}
                                  fontWeight="400"
                                  fontFamily={aiFontFamily}
                                  boldFontFamily={boldFontFamily}
                                />
                              );
                            })}
                          </View>
                        );
                      }
                      return (
                        <MathMarkdownText
                          text={msg.content}
                          fontSize={14.5}
                          color="#000000"
                          lineHeight={22}
                          fontWeight="500"
                          fontFamily={userFontFamily}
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
                      {formatTime(msg.timestamp)}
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

            {isLoading && !isEssayStreaming && !answerStreaming && (
              <View style={[styles.msgRow, styles.msgRowAI]}>
                <View style={styles.msgAvatar}>
                  <IconSymbol name="sparkles" size={10} color="#10b981" />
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
                  : isFocusedMode
                    ? Math.max(insets.bottom, 8)
                    : 6,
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
                    setGuidedReferenceMaterial(null);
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
                    const nextHintLevel = Math.min(guidedHintLevel + 1, 5);
                    const hintRequest = "Can you give me a hint? I'm stuck.";
                    setGuidedHintLevel(nextHintLevel);
                    setInput(hintRequest);
                    setTimeout(() => sendMessage(hintRequest, { hintLevel: nextHintLevel }), 50);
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
                maxLength={currentAIMode === 'guided' ? 4000 : 1000}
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
              {!isFocusedMode && (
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

            <View style={styles.disclaimerWrap}>
              <Text style={styles.disclaimerText}>
                AI-generated content may be inaccurate
              </Text>
            </View>
          </View>
        </KeyboardAvoidingView>
          </View>
        </View>
      </LinearGradient>

      {isFocusedMode && (
        <TouchableOpacity
          style={styles.focusExitFloating}
          onPress={toggleFocusedMode}
          accessibilityRole="button"
          accessibilityLabel="Exit focused study mode"
          accessibilityHint="Restores the tutor toolbar, guided phase controls, and app navigation"
          hitSlop={10}
        >
          <IconSymbol name="close_fullscreen" size={16} color="#d1fae5" />
        </TouchableOpacity>
      )}

      <ArtifactCanvas artifact={canvasArtifact} onClose={() => setCanvasArtifact(null)} />
    </View>
  );
}
// ── Typing dots styles ────────────────────────────────────────────────────────

// ── Main styles ───────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000", position: 'relative' },
  gradient: { flex: 1 },

  // ── Header ────────────────────────────────────────────────────────────────
  header: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center",
    paddingHorizontal: 16, paddingBottom: 8, gap: 6, rowGap: 12,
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
  focusModeBtnActive: {
    backgroundColor: "rgba(16,185,129,0.12)",
    borderColor: "rgba(16,185,129,0.32)",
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
    borderColor: 'rgba(16,185,129,0.35)',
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
  disclaimerWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 16,
    paddingTop: 1,
    opacity: 0.48,
  },
  disclaimerText: { color: '#9ca3af', fontSize: 9, fontStyle: 'italic' },

  // ── Layout ────────────────────────────────────────────────────────────────
  kav: { flex: 1 },
  chatScroll: { flex: 1 },
  chatContent: { paddingHorizontal: 14, paddingTop: 8, gap: 14, width: "100%", maxWidth: 768, alignSelf: "center" },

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
  reasoningStreamText: {
    fontSize: 11.5,
    color: "#8b93a3",
    fontStyle: "italic",
    lineHeight: 16,
    marginTop: 6,
  },
  msgRowUser: { justifyContent: "flex-end" },
  msgRowAI: { justifyContent: "flex-start" },
  msgRowWithImage: { flexDirection: "column", alignItems: "flex-end" },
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
  msgBubbleAI: { flex: 1, maxWidth: "100%", flexDirection: "row", overflow: "hidden" },
  msgAccent: { width: 3, backgroundColor: "#10b981" },
  msgContent: { flex: 1, paddingHorizontal: 14, paddingVertical: 11 },
  // AI content sits directly in the centered column (which already pads
  // horizontally), so only vertical breathing room here.
  msgContentAI: { flex: 1, paddingVertical: 11 },
  msgText: { fontSize: 14.5, color: "#d1fae5", lineHeight: 22, fontWeight: "400" },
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
    paddingHorizontal: 14, paddingTop: 4, gap: 6,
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
    flexWrap: 'wrap',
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

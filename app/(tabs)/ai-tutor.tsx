
import { IconSymbol } from "@/components/ui/icon-symbol";
import { enhancedAIContext } from "@/lib/enhanced-ai-context.service";
import { supabase } from "@/lib/supabase-client";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { queryAI } from "../../lib/services/ai-service";
import { vaultAIContext } from "../../lib/vault-ai-context.service";

// ── Types ─────────────────────────────────────────────────────────────────────
interface AITutorScreenProps {
  unitName?: string;
  unitId?: string;
}

type Message = {
  role: "user" | "ai";
  content: string;
  timestamp: Date;
  imageUri?: string;
};

type UploadedFile = {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
};

type Flashcard = {
  question: string;
  answer: string;
};

// ── Typing Indicator ──────────────────────────────────────────────────────────
function TypingDots() {
  const dot1 = useRef(new Animated.Value(0.2)).current;
  const dot2 = useRef(new Animated.Value(0.2)).current;
  const dot3 = useRef(new Animated.Value(0.2)).current;

  useEffect(() => {
    const pulse = (dot: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(dot, { toValue: 1, duration: 420, delay, useNativeDriver: true }),
          Animated.timing(dot, { toValue: 0.2, duration: 420, useNativeDriver: true }),
          Animated.delay(350),
        ]),
      );
    const a1 = pulse(dot1, 0);
    const a2 = pulse(dot2, 160);
    const a3 = pulse(dot3, 320);
    a1.start(); a2.start(); a3.start();
    return () => { a1.stop(); a2.stop(); a3.stop(); };
  }, []);

  return (
    <View style={typingStyles.wrap}>
      <Text style={typingStyles.label}>Thinking</Text>
      <View style={typingStyles.dots}>
        {[dot1, dot2, dot3].map((dot, i) => (
          <Animated.View key={i} style={[typingStyles.dot, { opacity: dot }]} />
        ))}
      </View>
    </View>
  );
}

// ── Flashcard Viewer ──────────────────────────────────────────────────────────
interface FlashcardViewerProps {
  cards: Flashcard[];
  sourceFileName: string;
  onClose: () => void;
  onComplete: () => void;
}

function FlashcardViewer({ cards, sourceFileName, onClose, onComplete }: FlashcardViewerProps) {
  const [step, setStep] = useState<"picker" | "session" | "complete">("picker");
  const [selectedCount, setSelectedCount] = useState<number>(Math.min(5, cards.length));
  const [sessionCards, setSessionCards] = useState<Flashcard[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const insets = useSafeAreaInsets();

  // animations
  const revealAnim = useRef(new Animated.Value(0)).current;
  const cardSlide = useRef(new Animated.Value(0)).current;
  const celebAnim = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;

  const countOptions = [
    ...([5, 10, 15].filter(n => n <= cards.length)),
    cards.length,
  ].filter((v, i, a) => a.indexOf(v) === i); // dedupe

  const startSession = () => {
    const shuffled = [...cards].sort(() => Math.random() - 0.5).slice(0, selectedCount);
    setSessionCards(shuffled);
    setCurrentIndex(0);
    setRevealed(false);
    setCorrectCount(0);
    revealAnim.setValue(0);
    cardSlide.setValue(0);
    Animated.spring(progressAnim, { toValue: 1 / selectedCount, useNativeDriver: false }).start();
    setStep("session");
  };

  const handleReveal = () => {
    setRevealed(true);
    Animated.spring(revealAnim, { toValue: 1, useNativeDriver: true, friction: 8 }).start();
  };

  const handleNext = (gotIt: boolean) => {
    if (gotIt) setCorrectCount(c => c + 1);
    const nextIndex = currentIndex + 1;

    // slide card out
    Animated.timing(cardSlide, { toValue: -400, duration: 240, useNativeDriver: true }).start(() => {
      if (nextIndex >= sessionCards.length) {
        // celebrate
        setStep("complete");
        Animated.spring(celebAnim, { toValue: 1, friction: 5, useNativeDriver: true }).start();
      } else {
        setCurrentIndex(nextIndex);
        setRevealed(false);
        revealAnim.setValue(0);
        cardSlide.setValue(400);
        Animated.spring(cardSlide, { toValue: 0, friction: 8, useNativeDriver: true }).start();
        Animated.spring(progressAnim, {
          toValue: (nextIndex + 1) / sessionCards.length,
          useNativeDriver: false,
        }).start();
      }
    });
  };

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  // ── Picker Screen ────────────────────────────────────────────────────────
  if (step === "picker") {
    return (
      <View style={fcStyles.overlay}>
        <View style={[fcStyles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          {/* Handle */}
          <View style={fcStyles.handle} />

          {/* Header */}
          <View style={fcStyles.pickerHeader}>
            <View style={fcStyles.pickerIconWrap}>
              <IconSymbol name="rectangle.stack.fill" size={18} color="#10b981" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={fcStyles.pickerTitle}>Flashcard Session</Text>
              <Text style={fcStyles.pickerSub} numberOfLines={1}>{sourceFileName}</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <IconSymbol name="xmark.circle.fill" size={22} color="#374151" />
            </TouchableOpacity>
          </View>

          {/* Card count total */}
          <View style={fcStyles.totalBadge}>
            <IconSymbol name="doc.text.fill" size={12} color="#10b981" />
            <Text style={fcStyles.totalBadgeText}>{cards.length} flashcards generated</Text>
          </View>

          {/* How many? */}
          <Text style={fcStyles.pickLabel}>How many cards to study?</Text>
          <View style={fcStyles.countGrid}>
            {countOptions.map(n => (
              <TouchableOpacity
                key={n}
                style={[fcStyles.countBtn, selectedCount === n && fcStyles.countBtnActive]}
                onPress={() => setSelectedCount(n)}
                activeOpacity={0.75}
              >
                <Text style={[fcStyles.countBtnNum, selectedCount === n && fcStyles.countBtnNumActive]}>
                  {n === cards.length && n !== 5 && n !== 10 && n !== 15 ? "All" : n}
                </Text>
                <Text style={[fcStyles.countBtnLabel, selectedCount === n && fcStyles.countBtnLabelActive]}>
                  {n === 1 ? "card" : "cards"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={fcStyles.pickerHint}>
            Cards will be shuffled for every session
          </Text>

          {/* Start button */}
          <TouchableOpacity style={fcStyles.startBtn} onPress={startSession} activeOpacity={0.85}>
            <LinearGradient colors={["#10b981", "#059669"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={fcStyles.startBtnGrad}>
              <IconSymbol name="play.fill" size={14} color="#000000" />
              <Text style={fcStyles.startBtnText}>Start Session</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // ── Complete Screen ──────────────────────────────────────────────────────
  if (step === "complete") {
    const pct = Math.round((correctCount / sessionCards.length) * 100);
    const isGreat = pct >= 80;
    const isGood = pct >= 50;
    const emoji = isGreat ? "🔥" : isGood ? "💪" : "📚";
    const headline = isGreat
      ? "You absolutely crushed it!"
      : isGood
      ? "Solid work, keep it up!"
      : "Keep grinding — you've got this!";
    const subline = isGreat
      ? "Your brain is basically a library at this point."
      : isGood
      ? "More reps and you'll be unstoppable."
      : "Every study session gets you closer to the top.";

    return (
      <View style={fcStyles.overlay}>
        <Animated.View
          style={[
            fcStyles.sheet,
            { paddingBottom: insets.bottom + 24 },
            { transform: [{ scale: celebAnim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] },
            { opacity: celebAnim },
          ]}
        >
          <View style={fcStyles.handle} />
          <View style={fcStyles.completeContent}>
            {/* Big emoji */}
            <View style={fcStyles.completeEmojiWrap}>
              <Text style={fcStyles.completeEmoji}>{emoji}</Text>
            </View>

            <Text style={fcStyles.completeHeadline}>{headline}</Text>
            <Text style={fcStyles.completeSubline}>{subline}</Text>

            {/* Score ring */}
            <View style={fcStyles.scoreRow}>
              <View style={[fcStyles.scoreCard, { borderColor: "rgba(16,185,129,0.3)" }]}>
                <Text style={fcStyles.scoreNum}>{correctCount}</Text>
                <Text style={fcStyles.scoreLabel}>Got it</Text>
              </View>
              <View style={[fcStyles.scoreDivider]} />
              <View style={fcStyles.scoreCard}>
                <Text style={[fcStyles.scoreNum, { color: "#f87171" }]}>
                  {sessionCards.length - correctCount}
                </Text>
                <Text style={fcStyles.scoreLabel}>Review</Text>
              </View>
              <View style={fcStyles.scoreDivider} />
              <View style={[fcStyles.scoreCard, { borderColor: "rgba(251,191,36,0.3)" }]}>
                <Text style={[fcStyles.scoreNum, { color: "#fbbf24" }]}>{pct}%</Text>
                <Text style={fcStyles.scoreLabel}>Score</Text>
              </View>
            </View>

            {/* Buttons */}
            <TouchableOpacity style={fcStyles.startBtn} onPress={() => {
              setStep("picker");
              celebAnim.setValue(0);
            }} activeOpacity={0.85}>
              <LinearGradient colors={["#10b981", "#059669"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={fcStyles.startBtnGrad}>
                <IconSymbol name="arrow.clockwise" size={14} color="#000000" />
                <Text style={fcStyles.startBtnText}>Study Again</Text>
              </LinearGradient>
            </TouchableOpacity>

            <TouchableOpacity style={fcStyles.doneBtn} onPress={onComplete} activeOpacity={0.8}>
              <Text style={fcStyles.doneBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    );
  }

  // ── Session Screen ────────────────────────────────────────────────────────
  const current = sessionCards[currentIndex];
  const totalCards = sessionCards.length;

  return (
    <View style={fcStyles.overlay}>
      <View style={[fcStyles.sessionSheet, { paddingBottom: insets.bottom + 16 }]}>
        {/* Handle */}
        <View style={fcStyles.handle} />

        {/* Top bar */}
        <View style={fcStyles.sessionTopBar}>
          <TouchableOpacity
            onPress={onClose}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={fcStyles.sessionCloseBtn}
          >
            <IconSymbol name="xmark" size={12} color="#6b7280" />
          </TouchableOpacity>

          <Text style={fcStyles.sessionCounter}>
            {currentIndex + 1} <Text style={{ color: "#374151" }}>/ {totalCards}</Text>
          </Text>

          <View style={fcStyles.sessionScorePill}>
            <View style={fcStyles.sessionScoreDot} />
            <Text style={fcStyles.sessionScoreText}>{correctCount} correct</Text>
          </View>
        </View>

        {/* Progress bar */}
        <View style={fcStyles.progressTrack}>
          <Animated.View style={[fcStyles.progressFill, { width: progressWidth }]} />
        </View>

        {/* Card */}
        <Animated.View
          style={[
            fcStyles.card,
            { transform: [{ translateX: cardSlide }] },
          ]}
        >
          {/* Question side */}
          <View style={fcStyles.cardQuestion}>
            <View style={fcStyles.cardBadge}>
              <Text style={fcStyles.cardBadgeText}>QUESTION</Text>
            </View>
            <Text style={fcStyles.cardQuestionText}>{current.question}</Text>
          </View>

          {/* Answer side (revealed) */}
          {revealed && (
            <Animated.View
              style={[
                fcStyles.cardAnswer,
                {
                  opacity: revealAnim,
                  transform: [{ translateY: revealAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
                },
              ]}
            >
              <View style={fcStyles.cardAnswerDivider} />
              <View style={fcStyles.cardAnswerBadge}>
                <IconSymbol name="checkmark.circle.fill" size={11} color="#10b981" />
                <Text style={fcStyles.cardAnswerBadgeText}>ANSWER</Text>
              </View>
              <Text style={fcStyles.cardAnswerText}>{current.answer}</Text>
            </Animated.View>
          )}
        </Animated.View>

        {/* Actions */}
        {!revealed ? (
          <TouchableOpacity style={fcStyles.revealBtn} onPress={handleReveal} activeOpacity={0.85}>
            <LinearGradient
              colors={["#10b981", "#059669"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={fcStyles.revealBtnGrad}
            >
              <IconSymbol name="eye.fill" size={15} color="#000000" />
              <Text style={fcStyles.revealBtnText}>Reveal Answer</Text>
            </LinearGradient>
          </TouchableOpacity>
        ) : (
          <View style={fcStyles.judgementRow}>
            <TouchableOpacity
              style={fcStyles.missedBtn}
              onPress={() => handleNext(false)}
              activeOpacity={0.8}
            >
              <IconSymbol name="xmark" size={16} color="#f87171" />
              <Text style={fcStyles.missedBtnText}>Review</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={fcStyles.gotItBtn}
              onPress={() => handleNext(true)}
              activeOpacity={0.8}
            >
              <LinearGradient
                colors={["#10b981", "#059669"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={fcStyles.gotItBtnGrad}
              >
                <IconSymbol name="checkmark" size={16} color="#000000" />
                <Text style={fcStyles.gotItBtnText}>Got it!</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
}

// ── Quick Prompts ─────────────────────────────────────────────────────────────
const QUICK_PROMPTS = [
  { icon: "clock.arrow.circlepath", label: "Missed this week?", text: "What did I miss this week? Please summarize my recent notifications." },
  { icon: "calendar.badge.exclamationmark", label: "Deadlines", text: "Show my upcoming deadlines for my units." },
  { icon: "doc.text.magnifyingglass", label: "Summarise", text: "Summarise lecture notes I tagged." },
  { icon: "lightbulb", label: "Exam tips", text: "Give me exam tips and encouragement for this unit." },
  { icon: "archivebox", label: "Vault Help", text: "Help me understand my vault notes and materials." },
  { icon: "star", label: "Starred Notes", text: "What are my most important starred notes?" },
  { icon: "magnifyingglass", label: "Find Notes", text: "Search my vault for information about [topic]." },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
const formatTime = (date: Date) =>
  date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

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

// ── Component ─────────────────────────────────────────────────────────────────
export default function AITutorScreen({ unitName, unitId }: AITutorScreenProps) {
  const [selectedCourse] = useState<any>(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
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

  // Flashcard state
  const [flashcardSession, setFlashcardSession] = useState<Flashcard[] | null>(null);
  const [flashcardFileName, setFlashcardFileName] = useState("");

  const scrollRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // ── Keyboard ──────────────────────────────────────────────────────────────
  useEffect(() => {
    const show = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      () => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100),
    );
    const hide = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => {},
    );
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => { setMessages([]); }, []);

  // ── Fetch files ───────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      await vaultAIContext.initialize(user.id);
      const { data: files } = await supabase
        .from("files").select("id, title").eq("uploader_id", user.id);
      if (files)
        setUserFiles(files.map((f: any) => ({ id: f.id, label: `@${f.title}`, type: "file" })));
      try {
        await vaultAIContext.syncWithVault(unitId);
        await enhancedAIContext.syncEnhancedContext(unitId);
      } catch (e) {
        console.error("[AITutor] Vault sync error:", e);
      }
    })();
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
  const clearHistory = () => {
    setMessages([]);
    setPendingImage(null);
    setPendingFile(null);
    setInput("");
    setFlashcardSession(null);
  };

  // ── Pick image ────────────────────────────────────────────────────────────
  const pickImage = async () => {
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

  // ── Pick Document (PDF or DOCX) ─────────────────────────────────────────
  const pickDocument = async () => {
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
      if (file.size > 5 * 1024 * 1024) {
        Alert.alert("File Too Large", "Please use a file under 5MB for best performance.");
        return;
      }

      setExtractionProgress("Reading file...");
      const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: "base64" });

      setExtractionProgress("Sending to backend for extraction...");

      const backendUrl = process.env.EXPO_PUBLIC_BACKEND_URL || "http://localhost:3001";
      const extractUrl = `${backendUrl}/file-extraction/extract-text`;

      const isDocx = file.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" 
        || file.name?.toLowerCase().endsWith('.docx');
      const fileType = isDocx ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf";

      console.log("[AITutor] Sending document to:", extractUrl, "type:", fileType);
      console.log("[AITutor] File size:", file.size);

      // Create FormData for multipart upload (handles larger files better than JSON)
      const formData = new FormData();
      formData.append("file", {
        uri: file.uri,
        name: file.name || (isDocx ? "document.docx" : "document.pdf"),
        type: fileType,
      } as any);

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

      setExtractedPDFText(extractedText.trim());
      setExtractionProgress(`Done! (${result.data?.wordCount || 0} words, ${extractedText.length} chars)`);
      console.log("[AITutor] Document extracted:", result.data?.wordCount, "words");

      setTimeout(() => setExtractionProgress(""), 2000);
    } catch (error: any) {
      console.error("[AITutor] Document extraction failed:", error);
      Alert.alert("Document Processing Failed", error.message || "Unable to extract text. Please try again.");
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
    // ── Sanitise before sending to AI ────────────────────────────────────────
    const safeText = stripNonPrintable(extractedPDFText ?? "").slice(0, 4000);

    if (safeText.length < 100) {
      Alert.alert(
        "Not Enough Text",
        "The document doesn't contain enough readable text to generate flashcards. Try a different file.",
      );
      return;
    }

  setIsLoading(true);
  try {
    const prompt =
      `You are a flashcard generator. Output ONLY a raw JSON array — no markdown, ` +
      `no code fences, no explanation, no preamble. The array must follow this exact schema:\n` +
      `[{"question":"string","answer":"string"}]\n\n` +
      `Rules:\n` +
      `- Generate exactly 10 flashcards.\n` +
      `- Each question must be concise (≤ 20 words).\n` +
      `- Each answer must be concise (≤ 40 words).\n` +
      `- Focus on key concepts, definitions, and important facts.\n` +
      `- Do NOT include any text before or after the JSON array.\n\n` +
      `PDF TEXT:\n${safeText}`;

    const response = await queryAI(prompt, {
      unitName,
      unitId,
      conversationHistory: [],
      vaultContext: "",
      searchScope: ["pdfs"],
      query: prompt,
    });

    // ── Sanitise AI response too ────────────────────────────────────────
    const safeResponse = stripNonPrintable(response ?? "").trim();
    console.log("[Flashcards] Sanitised response (first 300):", safeResponse.slice(0, 300));

    let cards: { question: string; answer: string }[] = [];

    // Stage 1: extract from ```json ... ``` fence
    const fenceMatch = safeResponse.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      try {
        cards = JSON.parse(fenceMatch[1].trim());
      } catch {
        /* fall through */
      }
    }

    // Stage 2: find first [ ... ] in the raw response
    if (!Array.isArray(cards) || cards.length === 0) {
      const arrayMatch = safeResponse.match(/(\[[\s\S]*\])/);
      if (arrayMatch) {
        try {
          cards = JSON.parse(arrayMatch[1]);
        } catch {
          /* fall through */
        }
      }
    }

    // Stage 3: text Q&A pattern fallback
    if (!Array.isArray(cards) || cards.length === 0) {
      cards = extractFlashcardsFromText(safeResponse);
    }

    // Validate card shape
    cards = (cards ?? []).filter(
      (c) =>
        c &&
        typeof c.question === "string" &&
        c.question.trim().length > 0 &&
        typeof c.answer === "string" &&
        c.answer.trim().length > 0,
    );

    if (cards.length === 0) {
      Alert.alert(
        "Could Not Generate Flashcards",
        "The AI couldn't produce flashcards for this content. " +
          "Try a different PDF, or paste the text directly into the chat.",
      );
      return;
    }

    setFlashcardFileName(pendingFile!.name);
    setFlashcardSession(cards);

    setMessages((prev) => [
      ...prev,
      {
        role: "user",
        content: `Generate flashcards from ${pendingFile!.name}`,
        timestamp: new Date(),
      },
      {
        role: "ai",
        content: `📚 Generated **${cards.length} flashcards** from "${pendingFile!.name}". Tap the cards to start your session!`,
        timestamp: new Date(),
      },
    ]);

    setPendingFile(null);
    setShowPDFOptions(false);
    setExtractedPDFText(null);
  } catch (error: any) {
    console.error("[Flashcards] generateFlashcards error:", error);
    Alert.alert("Error", error?.message ?? "Failed to generate flashcards. Please try again.");
  } finally {
    setIsLoading(false);
  }
};

  // ── Generate Summary ───────────────────────────────────────────────────────
  const generateSummary = async () => {
    if (!extractedPDFText || !pendingFile) return;
    setIsLoading(true);
    try {
      const prompt = `Create a comprehensive summary of the following PDF content. Include:
1. Main topics and key points
2. Important concepts and definitions
3. Key takeaways
Structure with clear headings and bullet points.

PDF Content: ${extractedPDFText.substring(0, 8000)}`;

      const response = await queryAI(prompt, {
        unitName, unitId, conversationHistory: [], vaultContext: "", searchScope: ["pdfs"], query: prompt,
      });

      setMessages(prev => [
        ...prev,
        { role: "user", content: `Summarize ${pendingFile.name}`, timestamp: new Date() },
        { role: "ai", content: response, timestamp: new Date() },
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

  // ── Helper: extract flashcards from plain text ─────────────────────────────
  const extractFlashcardsFromText = (text: string): Flashcard[] => {
    const cards: Flashcard[] = [];
    const qaPattern = /(?:Q|Question):?\s*(.+?)(?:\n|\r)?\s*(?:A|Answer):?\s*(.+?)(?=\n\s*(?:Q|Question):|$)/gi;
    let match;
    while ((match = qaPattern.exec(text)) !== null)
      cards.push({ question: match[1].trim(), answer: match[2].trim() });
    return cards.slice(0, 15);
  };

  // ── Send ──────────────────────────────────────────────────────────────────
  const sendMessage = async (overrideText?: string) => {
    const textContent = (overrideText || input).trim();
    const hasImage = !!pendingImage;
    if (!textContent && !hasImage) return;
    if (isLoading) return;

    const userText = textContent || "Please analyze this image and describe what you see.";
    const userMsg: Message = { role: "user", content: userText, timestamp: new Date(), imageUri: pendingImage?.uri };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setSuggestions([]);

    const imageSnapshot = pendingImage;
    setPendingImage(null);
    setIsLoading(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("User not authenticated");

      let enhancedContext = "";
      let extraContext: Record<string, any> = {};

      try {
        enhancedContext = await enhancedAIContext.getContextForAI(userText, unitId, { useSemanticSearch: true, maxResults: 5 });
      } catch {
        enhancedContext = await vaultAIContext.getContextForAI();
      }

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

      if (userText.toLowerCase().includes("deadline") || userText.toLowerCase().includes("when is")) {
        const { data } = await supabase.from("announcements").select("*").order("created_at", { ascending: false }).limit(10);
        extraContext.announcements = data;
      }
      if (userText.toLowerCase().includes("missed") || userText.toLowerCase().includes("notification") || userText.toLowerCase().includes("announcement")) {
        const { data } = await supabase.from("announcements").select("*").order("created_at", { ascending: false }).limit(15);
        extraContext.notifications = data;
      }

      const conversationHistory = messages.slice(-10).map(m => ({ role: m.role === "user" ? "user" : "assistant", content: m.content }));
      const context = {
        currentUnit: unitId || "main_dashboard",
        unitName: selectedCourse?.name || "Main Dashboard",
        courseName: selectedCourse?.name,
        searchScope: ["notifications", "notes", "pdfs", "assignments"],
        conversationHistory,
        vaultContext: enhancedContext || vaultAIContext.getContextForAI(),
        query: userText,
        ...extraContext,
      };

      let imageData: string | undefined;
      if (imageSnapshot) {
        try { imageData = await uriToBase64DataUrl(imageSnapshot.uri, imageSnapshot.mimeType); }
        catch (e) { console.error("[AITutor] Base64 conversion failed:", e); }
      }

      const aiResponse = await queryAI(userText, context, imageData);
      setMessages(prev => [...prev, { role: "ai", content: aiResponse, timestamp: new Date() }]);
    } catch (error) {
      console.error("[AITutor] AI request failed:", error);
      setMessages(prev => [...prev, { role: "ai", content: "Sorry, I encountered an error. Please try again.", timestamp: new Date() }]);
    } finally {
      setIsLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    }
  };

  const hasMessages = messages.length > 0;
  const canSend = (input.trim().length > 0 || !!pendingImage) && !isLoading;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <View style={styles.root}>
      {/* Flashcard Modal */}
      {flashcardSession && (
        <Modal transparent animationType="slide" visible statusBarTranslucent>
          <FlashcardViewer
            cards={flashcardSession}
            sourceFileName={flashcardFileName}
            onClose={() => setFlashcardSession(null)}
            onComplete={() => setFlashcardSession(null)}
          />
        </Modal>
      )}

      <LinearGradient colors={["#010904", "#000000"]} style={styles.gradient}>

        {/* ── Header ──────────────────────────────────────────────────────── */}
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => router.back()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <IconSymbol name="chevron.left" size={15} color="#10b981" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <View style={styles.statusRow}>
              <View style={styles.statusDot} />
              <Text style={styles.statusText}>SEMESTRA AI</Text>
            </View>
            <Text style={styles.headerTitle}>AI Tutor</Text>
            {selectedCourse?.name && (
              <View style={styles.contextPill}>
                <IconSymbol name="arrow.turn.down.right" size={9} color="#10b981" />
                <Text style={styles.contextPillText}>{selectedCourse.name}</Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            style={styles.iconBtn}
            onPress={clearHistory}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <IconSymbol name="trash" size={14} color="#4b5563" />
          </TouchableOpacity>
        </View>

        <View style={styles.headerDivider} />

        {/* ── Body ────────────────────────────────────────────────────────── */}
        <KeyboardAvoidingView
          style={styles.kav}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={0}
        >
          {/* Chat scroll */}
          <ScrollView
            ref={scrollRef}
            style={styles.chatScroll}
            contentContainerStyle={[styles.chatContent, { paddingBottom: hasMessages ? 20 : 8 }]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          >
            {/* Empty state */}
            {!hasMessages && (
              <View style={styles.emptyState}>
                <View style={styles.emptyOuter}>
                  <View style={styles.emptyInner}>
                    <IconSymbol name="sparkles" size={26} color="#10b981" />
                  </View>
                </View>
                <Text style={styles.emptyTitle}>Ask me anything</Text>
                <Text style={styles.emptySubtitle}>
                  Type a message, attach an image, or pick a quick prompt.{"\n"}
                  Use @ to mention units or files.
                </Text>
              </View>
            )}

            {/* Messages */}
            {messages.map((msg, i) => (
              <View
                key={i}
                style={[styles.messageRow, msg.role === "user" ? styles.rowUser : styles.rowAI]}
              >
                {msg.role === "ai" && (
                  <View style={styles.aiAvatar}>
                    <IconSymbol name="sparkles" size={11} color="#10b981" />
                  </View>
                )}
                <View style={[styles.bubble, msg.role === "user" ? styles.bubbleUser : styles.bubbleAI]}>
                  {msg.imageUri && (
                    <Image source={{ uri: msg.imageUri }} style={styles.messageImage} />
                  )}
                  <Text style={[styles.bubbleText, msg.role === "user" && styles.bubbleTextUser]}>
                    {msg.content}
                  </Text>
                  <Text style={[styles.bubbleTime, msg.role === "user" && styles.bubbleTimeUser]}>
                    {formatTime(msg.timestamp)}
                  </Text>
                </View>
              </View>
            ))}

            {isLoading && (
              <View style={[styles.messageRow, styles.rowAI]}>
                <View style={styles.aiAvatar}>
                  <IconSymbol name="sparkles" size={11} color="#10b981" />
                </View>
                <View style={[styles.bubble, styles.bubbleAI]}>
                  <TypingDots />
                </View>
              </View>
            )}
          </ScrollView>

          {/* Quick prompts */}
          {!hasMessages && (
            <View style={styles.quickSection}>
              <Text style={styles.quickHeading}>Quick prompts</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.quickContent}
                keyboardShouldPersistTaps="handled"
              >
                {QUICK_PROMPTS.map((q, i) => (
                  <TouchableOpacity
                    key={i}
                    style={styles.quickChip}
                    onPress={() => sendMessage(q.text)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.quickChipIcon}>
                      <IconSymbol name={q.icon as any} size={12} color="#10b981" />
                    </View>
                    <Text style={styles.quickLabel}>{q.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* @ Suggestions */}
          {suggestions.length > 0 && (
            <View style={styles.suggestContainer}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestContent} keyboardShouldPersistTaps="handled">
                {suggestions.map((s, i) => (
                  <TouchableOpacity key={i} style={styles.suggestChip} onPress={() => applySuggestion(s)}>
                    <IconSymbol name="at" size={10} color="#10b981" />
                    <Text style={styles.suggestText}>{s.replace("@", "")}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* ── Pending image preview ──────────────────────────────────────── */}
          {pendingImage && (
            <View style={styles.attachmentPreview}>
              <View style={styles.attachPreviewThumbWrap}>
                <Image source={{ uri: pendingImage.uri }} style={styles.attachPreviewThumb} />
                <View style={styles.attachPreviewBadge}>
                  <IconSymbol name="eye.fill" size={9} color="#000000" />
                </View>
              </View>
              <View style={styles.attachPreviewInfo}>
                <View style={styles.attachPreviewLabelRow}>
                  <IconSymbol name="sparkles" size={10} color="#10b981" />
                  <Text style={styles.attachPreviewLabel}>Vision AI ready</Text>
                </View>
                <Text style={styles.attachPreviewName} numberOfLines={1}>{pendingImage.name}</Text>
                <Text style={styles.attachPreviewHint}>Add a question or tap Send to analyze</Text>
              </View>
              <TouchableOpacity style={styles.attachPreviewRemove} onPress={() => setPendingImage(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <IconSymbol name="xmark.circle.fill" size={20} color="#374151" />
              </TouchableOpacity>
            </View>
          )}

          {/* ── PDF Options ────────────────────────────────────────────────── */}
          {showPDFOptions && pendingFile && (
            <View style={styles.pdfOptionsModal}>
              <View style={styles.pdfOptionsHeader}>
                <View style={styles.pdfOptionsTitleRow}>
                  <View style={styles.pdfOptionsIconWrap}>
                    <IconSymbol name="doc.fill" size={13} color="#3b82f6" />
                  </View>
                  <View>
                    <Text style={styles.pdfOptionsTitle}>PDF Ready</Text>
                    <Text style={styles.pdfOptionsSubtitle} numberOfLines={1}>{pendingFile.name}</Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => { setShowPDFOptions(false); setPendingFile(null); setExtractedPDFText(null); }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <IconSymbol name="xmark.circle.fill" size={20} color="#374151" />
                </TouchableOpacity>
              </View>

              {/* Status row */}
              <View style={styles.pdfStatusRow}>
                {isExtracting ? (
                  <>
                    <View style={[styles.pdfStatusDot, { backgroundColor: "#3b82f6" }]} />
                    <Text style={[styles.pdfStatusText, { color: "#3b82f6" }]}>
                      {extractionProgress || "Processing document..."}
                    </Text>
                  </>
                ) : extractedPDFText ? (
                  <>
                    <View style={[styles.pdfStatusDot, { backgroundColor: "#10b981" }]} />
                    <Text style={[styles.pdfStatusText, { color: "#10b981" }]}>
                      {extractedPDFText.length.toLocaleString()} characters extracted
                    </Text>
                  </>
                ) : (
                  <>
                    <View style={[styles.pdfStatusDot, { backgroundColor: "#ef4444" }]} />
                    <Text style={[styles.pdfStatusText, { color: "#ef4444" }]}>Extraction failed</Text>
                  </>
                )}
              </View>

              {/* Action buttons */}
              <View style={styles.pdfActionRow}>
                <TouchableOpacity
                  style={[styles.pdfActionBtn, (!extractedPDFText || isExtracting) && styles.pdfActionBtnDisabled]}
                  onPress={generateFlashcards}
                  disabled={!extractedPDFText || isExtracting}
                  activeOpacity={0.8}
                >
                  <LinearGradient
                    colors={(!extractedPDFText || isExtracting) ? ["#1c1c1c", "#1c1c1c"] : ["#f59e0b", "#d97706"]}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                    style={styles.pdfActionGrad}
                  >
                    <IconSymbol name="rectangle.stack.fill" size={13} color={(!extractedPDFText || isExtracting) ? "#4b5563" : "#000"} />
                    <Text style={[styles.pdfActionText, (!extractedPDFText || isExtracting) && { color: "#4b5563" }]}>
                      Flashcards
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.pdfActionBtn, (!extractedPDFText || isExtracting) && styles.pdfActionBtnDisabled]}
                  onPress={generateSummary}
                  disabled={!extractedPDFText || isExtracting}
                  activeOpacity={0.8}
                >
                  <LinearGradient
                    colors={(!extractedPDFText || isExtracting) ? ["#1c1c1c", "#1c1c1c"] : ["#3b82f6", "#2563eb"]}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                    style={styles.pdfActionGrad}
                  >
                    <IconSymbol name="doc.text.fill" size={13} color={(!extractedPDFText || isExtracting) ? "#4b5563" : "#fff"} />
                    <Text style={[styles.pdfActionText, (!extractedPDFText || isExtracting) && { color: "#4b5563" }]}>
                      Summary
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* ── Input bar ─────────────────────────────────────────────────── */}
          <View style={[styles.inputBar, { paddingBottom: insets.bottom > 0 ? insets.bottom : 14 }]}>
            <View style={styles.inputRow}>
              {/* ── Text input with integrated icons ─────────────────────────── */}
              <View style={[
                styles.inputWrapper,
                inputFocused && styles.inputWrapperFocused,
                pendingImage && styles.inputWrapperWithImage,
              ]}>
                {/* Attachment Icons inside input */}
                {!pendingImage && !pendingFile && (
                  <View style={styles.attachmentIcons}>
                    <TouchableOpacity
                      onPress={pickImage}
                      style={styles.attachIconBtn}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Attach image"
                    >
                      <Text style={{ fontSize: 20 }}>📷</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={pickDocument}
                      style={styles.attachIconBtn}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Attach PDF or DOCX document"
                    >
                      <Text style={{ fontSize: 20 }}>📎</Text>
                    </TouchableOpacity>
                  </View>
                )}

                <TextInput
                  ref={inputRef}
                  style={styles.textInput}
                  placeholder={
                    pendingImage ? "Ask about this image… (optional)"
                    : unitName ? `Ask about ${unitName}…`
                    : "Ask anything…"
                  }
                  placeholderTextColor="#2a3744"
                  value={input}
                  onChangeText={text => { setInput(text); updateSuggestions(text); }}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  multiline
                  maxLength={1000}
                  returnKeyType="default"
                  blurOnSubmit={false}
                />
                {input.length > 0 && (
                  <TouchableOpacity onPress={() => setInput("")} style={styles.clearInputBtn} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                    <IconSymbol name="xmark.circle" size={15} color="#374151" />
                  </TouchableOpacity>
                )}
              </View>

              {/* ── Send button ─────────────────────────────────────────────── */}
              <TouchableOpacity
                style={[styles.sendBtn, !canSend && styles.sendBtnOff]}
                onPress={() => sendMessage()}
                disabled={!canSend}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={canSend ? ["#10b981", "#059669"] : ["#0e0e0e", "#0e0e0e"]}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                  style={styles.sendBtnGrad}
                >
                  <IconSymbol
                    name={isLoading ? "clock" : "arrow.up"}
                    size={16}
                    color={canSend ? "#000000" : "#2d3748"}
                  />
                </LinearGradient>
              </TouchableOpacity>
            </View>

            <View style={styles.inputFooter}>
              <Text style={styles.inputHint}>@ to mention a unit or file</Text>
              {isLoading && (
                <View style={styles.loadingPill}>
                  <View style={styles.loadingPillDot} />
                  <Text style={styles.loadingPillText}>
                    {pendingImage ? "Analyzing image…" : "Generating…"}
                  </Text>
                </View>
              )}
            </View>
          </View>
        </KeyboardAvoidingView>
      </LinearGradient>
    </View>
  );
}

// ── Typing dots styles ────────────────────────────────────────────────────────
const typingStyles = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 2 },
  label: { fontSize: 10, color: "#4b5563", fontWeight: "600", letterSpacing: 0.5 },
  dots: { flexDirection: "row", gap: 4, alignItems: "center" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#10b981" },
});

// ── Flashcard styles ──────────────────────────────────────────────────────────
const fcStyles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.85)",
    justifyContent: "flex-end",
  },
  handle: {
    width: 36, height: 4, borderRadius: 2,
    backgroundColor: "#1f2937",
    alignSelf: "center", marginBottom: 18,
  },

  // ── Picker ───────────────────────────────────────────────────────────────
  sheet: {
    backgroundColor: "#060606",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 14,
    borderWidth: 1,
    borderColor: "#141414",
    borderBottomWidth: 0,
  },
  pickerHeader: {
    flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16,
  },
  pickerIconWrap: {
    width: 40, height: 40, borderRadius: 13,
    backgroundColor: "rgba(16,185,129,0.1)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)", alignItems: "center", justifyContent: "center",
  },
  pickerTitle: { fontSize: 17, fontWeight: "700", color: "#f9fafb", letterSpacing: -0.3 },
  pickerSub: { fontSize: 11, color: "#4b5563", fontWeight: "500", marginTop: 1 },
  totalBadge: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: "rgba(16,185,129,0.06)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 12,
    paddingVertical: 7, borderRadius: 10, alignSelf: "flex-start", marginBottom: 20,
  },
  totalBadgeText: { fontSize: 12, color: "#10b981", fontWeight: "600" },
  pickLabel: { fontSize: 11, color: "#4b5563", fontWeight: "700", letterSpacing: 1.2, marginBottom: 12 },
  countGrid: { flexDirection: "row", gap: 10, marginBottom: 16 },
  countBtn: {
    flex: 1, backgroundColor: "#0c0c0c", borderRadius: 12,
    borderWidth: 1, borderColor: "#1c1c1c",
    paddingVertical: 14, alignItems: "center", gap: 2,
  },
  countBtnActive: {
    backgroundColor: "rgba(16,185,129,0.08)",
    borderColor: "#10b981",
  },
  countBtnNum: { fontSize: 22, fontWeight: "800", color: "#374151", letterSpacing: -1 },
  countBtnNumActive: { color: "#10b981" },
  countBtnLabel: { fontSize: 10, color: "#2d3748", fontWeight: "600" },
  countBtnLabelActive: { color: "#10b981" },
  pickerHint: { fontSize: 10, color: "#1f2937", fontWeight: "500", textAlign: "center", marginBottom: 18 },
  startBtn: { borderRadius: 14, overflow: "hidden" },
  startBtnGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 16,
  },
  startBtnText: { fontSize: 15, fontWeight: "800", color: "#000", letterSpacing: -0.2 },

  // ── Session ──────────────────────────────────────────────────────────────
  sessionSheet: {
    backgroundColor: "#060606",
    borderTopLeftRadius: 26, borderTopRightRadius: 26,
    paddingHorizontal: 20, paddingTop: 14,
    borderWidth: 1, borderColor: "#141414", borderBottomWidth: 0,
    minHeight: 480,
  },
  sessionTopBar: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", marginBottom: 14,
  },
  sessionCloseBtn: {
    width: 28, height: 28, borderRadius: 9,
    backgroundColor: "#0c0c0c", borderWidth: 1, borderColor: "#1c1c1c",
    alignItems: "center", justifyContent: "center",
  },
  sessionCounter: { fontSize: 15, fontWeight: "800", color: "#f9fafb", letterSpacing: -0.3 },
  sessionScorePill: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 9,
    paddingVertical: 4, borderRadius: 7,
  },
  sessionScoreDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: "#10b981" },
  sessionScoreText: { fontSize: 11, color: "#10b981", fontWeight: "600" },
  progressTrack: {
    height: 3, backgroundColor: "#111", borderRadius: 2, marginBottom: 20, overflow: "hidden",
  },
  progressFill: { height: 3, backgroundColor: "#10b981", borderRadius: 2 },

  // Card
  card: {
    backgroundColor: "#0a0a0a", borderRadius: 18,
    borderWidth: 1, borderColor: "#1a1a1a",
    padding: 20, marginBottom: 18, minHeight: 180,
  },
  cardBadge: {
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 9,
    paddingVertical: 3, borderRadius: 6, alignSelf: "flex-start", marginBottom: 14,
  },
  cardBadgeText: { fontSize: 9, color: "#10b981", fontWeight: "700", letterSpacing: 1.5 },
  cardQuestionText: { fontSize: 16, color: "#f9fafb", fontWeight: "600", lineHeight: 24, letterSpacing: -0.2 },
  cardAnswerDivider: { height: StyleSheet.hairlineWidth, backgroundColor: "#1f2937", marginVertical: 14 },
  cardAnswerBadge: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 9,
    paddingVertical: 3, borderRadius: 6, alignSelf: "flex-start", marginBottom: 10,
  },
  cardAnswerBadgeText: { fontSize: 9, color: "#10b981", fontWeight: "700", letterSpacing: 1.5 },
  cardAnswerText: { fontSize: 14, color: "#d1fae5", lineHeight: 22 },
  cardAnswer: {},

  // Reveal
  revealBtn: { borderRadius: 14, overflow: "hidden" },
  revealBtnGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 16,
  },
  revealBtnText: { fontSize: 15, fontWeight: "800", color: "#000" },

  // Judgement
  judgementRow: { flexDirection: "row", gap: 12 },
  missedBtn: {
    flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 7, backgroundColor: "rgba(248,113,113,0.08)", borderWidth: 1,
    borderColor: "rgba(248,113,113,0.2)", borderRadius: 14, paddingVertical: 15,
  },
  missedBtnText: { fontSize: 14, fontWeight: "700", color: "#f87171" },
  gotItBtn: { flex: 1, borderRadius: 14, overflow: "hidden" },
  gotItBtnGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 7, paddingVertical: 15,
  },
  gotItBtnText: { fontSize: 14, fontWeight: "800", color: "#000" },

  // ── Complete ─────────────────────────────────────────────────────────────
  completeContent: { alignItems: "center", paddingTop: 10, paddingBottom: 8 },
  completeEmojiWrap: {
    width: 80, height: 80, borderRadius: 24,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", alignItems: "center",
    justifyContent: "center", marginBottom: 18,
  },
  completeEmoji: { fontSize: 40 },
  completeHeadline: {
    fontSize: 22, fontWeight: "800", color: "#f9fafb",
    textAlign: "center", letterSpacing: -0.5, marginBottom: 8,
  },
  completeSubline: {
    fontSize: 13, color: "#4b5563", textAlign: "center",
    lineHeight: 20, marginBottom: 24,
  },
  scoreRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#0a0a0a", borderWidth: 1, borderColor: "#1a1a1a",
    borderRadius: 16, padding: 18, gap: 0, marginBottom: 24, alignSelf: "stretch",
  },
  scoreCard: { flex: 1, alignItems: "center", gap: 4 },
  scoreNum: { fontSize: 26, fontWeight: "800", color: "#10b981", letterSpacing: -1 },
  scoreLabel: { fontSize: 10, color: "#4b5563", fontWeight: "600", letterSpacing: 0.5 },
  scoreDivider: { width: 1, height: 36, backgroundColor: "#1f2937" },
  doneBtn: {
    marginTop: 10, paddingVertical: 14, alignSelf: "stretch",
    borderRadius: 14, borderWidth: 1, borderColor: "#1c1c1c",
    alignItems: "center", backgroundColor: "#0c0c0c",
  },
  doneBtnText: { fontSize: 14, color: "#4b5563", fontWeight: "600" },
});

// ── Main styles ───────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  gradient: { flex: 1 },

  // ── Header ────────────────────────────────────────────────────────────────
  header: {
    flexDirection: "row", alignItems: "flex-start",
    paddingHorizontal: 18, paddingBottom: 16, gap: 12,
  },
  iconBtn: {
    width: 36, height: 36, borderRadius: 11,
    backgroundColor: "#0c0c0c", borderWidth: 1, borderColor: "#1c1c1c",
    alignItems: "center", justifyContent: "center",
    marginTop: 4, flexShrink: 0,
  },
  headerCenter: { flex: 1, gap: 3 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: "#10b981" },
  statusText: { fontSize: 9, color: "#10b981", fontWeight: "700", letterSpacing: 2.5 },
  headerTitle: { fontSize: 30, fontWeight: "800", color: "#f9fafb", letterSpacing: -1, lineHeight: 34 },
  contextPill: {
    flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start",
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.18)", paddingHorizontal: 8,
    paddingVertical: 3, borderRadius: 6, marginTop: 2,
  },
  contextPillText: { fontSize: 10, color: "#10b981", fontWeight: "600" },
  headerDivider: { height: StyleSheet.hairlineWidth, backgroundColor: "#141414", marginHorizontal: 18 },

  // ── Layout ────────────────────────────────────────────────────────────────
  kav: { flex: 1 },
  chatScroll: { flex: 1 },
  chatContent: { paddingHorizontal: 18, paddingTop: 20, gap: 12 },

  // ── Empty state ───────────────────────────────────────────────────────────
  emptyState: { alignItems: "center", paddingTop: 36, paddingBottom: 16, gap: 10 },
  emptyOuter: {
    width: 72, height: 72, borderRadius: 22,
    backgroundColor: "rgba(16,185,129,0.04)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.12)", alignItems: "center",
    justifyContent: "center", marginBottom: 4,
  },
  emptyInner: {
    width: 50, height: 50, borderRadius: 15,
    backgroundColor: "rgba(16,185,129,0.1)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.22)", alignItems: "center", justifyContent: "center",
  },
  emptyTitle: { fontSize: 18, fontWeight: "700", color: "#374151", letterSpacing: -0.3 },
  emptySubtitle: { fontSize: 12, color: "#1f2937", lineHeight: 18, textAlign: "center", letterSpacing: 0.1 },

  // ── Messages ──────────────────────────────────────────────────────────────
  messageRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  rowUser: { justifyContent: "flex-end" },
  rowAI: { justifyContent: "flex-start" },
  aiAvatar: {
    width: 28, height: 28, borderRadius: 9,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.18)", alignItems: "center", justifyContent: "center", flexShrink: 0,
  },
  bubble: { maxWidth: "78%", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11 },
  bubbleUser: { backgroundColor: "#10b981", borderBottomRightRadius: 4 },
  bubbleAI: { backgroundColor: "#0b0b0b", borderWidth: 1, borderColor: "#1a1a1a", borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: 13.5, color: "#d1fae5", lineHeight: 21, fontWeight: "400" },
  bubbleTextUser: { color: "#000000", fontWeight: "500" },
  bubbleTime: { fontSize: 9, color: "#374151", marginTop: 5, fontWeight: "500", letterSpacing: 0.3 },
  bubbleTimeUser: { color: "rgba(0,0,0,0.3)" },
  messageImage: { width: 220, height: 160, borderRadius: 10, marginBottom: 10, backgroundColor: "#111111" },

  // ── Quick prompts ─────────────────────────────────────────────────────────
  quickSection: { flexShrink: 0, paddingTop: 6 },
  quickHeading: { fontSize: 10, color: "#2d3748", fontWeight: "700", letterSpacing: 1.5, paddingHorizontal: 18, marginBottom: 8 },
  quickContent: { gap: 6, paddingHorizontal: 18, paddingBottom: 12 },
  quickChip: {
    flexDirection: "row", alignItems: "center", gap: 7,
    backgroundColor: "#080808", borderWidth: 1, borderColor: "#161616",
    paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10,
  },
  quickChipIcon: {
    width: 22, height: 22, borderRadius: 6,
    backgroundColor: "rgba(16,185,129,0.08)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", alignItems: "center", justifyContent: "center",
  },
  quickLabel: { fontSize: 11.5, color: "#4b5563", fontWeight: "600", letterSpacing: 0.1 },

  // ── @ Suggestions ─────────────────────────────────────────────────────────
  suggestContainer: { flexShrink: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#111111", paddingTop: 8 },
  suggestContent: { gap: 6, paddingHorizontal: 18, paddingBottom: 8 },
  suggestChip: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(16,185,129,0.05)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)", paddingHorizontal: 11, paddingVertical: 7, borderRadius: 9,
  },
  suggestText: { fontSize: 11, color: "#10b981", fontWeight: "600" },

  // ── Attachment preview (image) ─────────────────────────────────────────────
  attachmentPreview: {
    flexDirection: "row", alignItems: "center",
    marginHorizontal: 18, marginBottom: 8,
    backgroundColor: "#080808", borderRadius: 14,
    borderWidth: 1, borderColor: "rgba(16,185,129,0.2)",
    padding: 12, gap: 12,
  },
  attachPreviewThumbWrap: { position: "relative", flexShrink: 0 },
  attachPreviewThumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: "#1a1a1a" },
  attachPreviewBadge: {
    position: "absolute", bottom: -4, right: -4,
    width: 18, height: 18, borderRadius: 9,
    backgroundColor: "#10b981", borderWidth: 2, borderColor: "#080808",
    alignItems: "center", justifyContent: "center",
  },
  attachPreviewInfo: { flex: 1, gap: 3 },
  attachPreviewLabelRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  attachPreviewLabel: { fontSize: 10, color: "#10b981", fontWeight: "700", letterSpacing: 0.5 },
  attachPreviewName: { fontSize: 12, color: "#e5e7eb", fontWeight: "600" },
  attachPreviewHint: { fontSize: 10, color: "#4b5563", fontWeight: "400", lineHeight: 14 },
  attachPreviewRemove: { flexShrink: 0 },

  // ── PDF Options ────────────────────────────────────────────────────────────
  pdfOptionsModal: {
    marginHorizontal: 18, marginBottom: 8,
    backgroundColor: "#080808", borderRadius: 14,
    borderWidth: 1, borderColor: "rgba(59,130,246,0.2)",
    overflow: "hidden",
  },
  pdfOptionsHeader: {
    flexDirection: "row", justifyContent: "space-between",
    alignItems: "center", paddingHorizontal: 14, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: "#111111",
  },
  pdfOptionsTitleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  pdfOptionsIconWrap: {
    width: 32, height: 32, borderRadius: 9,
    backgroundColor: "rgba(59,130,246,0.1)", borderWidth: 1,
    borderColor: "rgba(59,130,246,0.2)", alignItems: "center", justifyContent: "center",
  },
  pdfOptionsTitle: { fontSize: 13, color: "#93c5fd", fontWeight: "700", letterSpacing: 0.1 },
  pdfOptionsSubtitle: { fontSize: 10, color: "#374151", fontWeight: "500", marginTop: 1 },
  pdfStatusRow: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 14, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: "#0f0f0f",
  },
  pdfStatusDot: { width: 6, height: 6, borderRadius: 3 },
  pdfStatusText: { fontSize: 11, fontWeight: "600" },
  pdfActionRow: { flexDirection: "row", gap: 8, padding: 12 },
  pdfActionBtn: { flex: 1, borderRadius: 10, overflow: "hidden" },
  pdfActionBtnDisabled: { opacity: 0.5 },
  pdfActionGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 6, paddingVertical: 11,
  },
  pdfActionText: { fontSize: 13, fontWeight: "700", color: "#fff" },

  // ── Input bar ─────────────────────────────────────────────────────────────
  inputBar: {
    flexShrink: 0, backgroundColor: "#010904",
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#0e1a13",
    paddingHorizontal: 14, paddingTop: 10, gap: 6,
  },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },

  // Attachment column — two stacked icon buttons to the left of the text field
  attachColumn: {
    flexShrink: 0,
    gap: 6,
    paddingBottom: 4,
  },
  attachBtn: {
    width: 38, height: 38, borderRadius: 11,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)", alignItems: "center", justifyContent: "center",
  },
  attachBtnPDF: {
    backgroundColor: "rgba(59,130,246,0.07)",
    borderColor: "rgba(59,130,246,0.2)",
  },

  inputWrapper: {
    flex: 1, flexDirection: "row", alignItems: "flex-end",
    backgroundColor: "#080808", borderRadius: 13,
    borderWidth: 1, borderColor: "#1c1c1c",
    paddingHorizontal: 14, minHeight: 48,
  },
  inputWrapperFocused: { borderColor: "rgba(16,185,129,0.3)", backgroundColor: "#090d0a" },
  inputWrapperWithImage: { borderColor: "rgba(16,185,129,0.25)", backgroundColor: "#07100a" },
  textInput: {
    flex: 1, color: "#f3f4f6", fontSize: 13.5, lineHeight: 20,
    paddingVertical: 13, maxHeight: 130, textAlignVertical: "top", fontWeight: "400",
  },
  clearInputBtn: { paddingBottom: 14, paddingLeft: 6 },

  sendBtn: { width: 46, height: 46, borderRadius: 13, overflow: "hidden", flexShrink: 0 },
  sendBtnOff: { opacity: 0.4 },
  sendBtnGrad: { flex: 1, alignItems: "center", justifyContent: "center" },

  inputFooter: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 2,
  },
  inputHint: { fontSize: 10, color: "#1f2937", letterSpacing: 0.3, fontWeight: "500" },
  loadingPill: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6,
  },
  loadingPillDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: "#10b981" },
  loadingPillText: { fontSize: 10, color: "#10b981", fontWeight: "600", letterSpacing: 0.3 },

  // Attachment icons
  attachmentIcons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingLeft: 6,
    paddingRight: 4,
    paddingVertical: 10,
  },
  attachIconBtn: {
    padding: 8,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },
});







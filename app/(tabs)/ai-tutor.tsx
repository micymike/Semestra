import { IconSymbol } from "@/components/ui/icon-symbol";
import { enhancedAIContext } from "@/lib/enhanced-ai-context.service";
import { supabase } from "@/lib/supabase-client";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Image,
  Keyboard,
  KeyboardAvoidingView,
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

// ── Quick Prompts ─────────────────────────────────────────────────────────────
const QUICK_PROMPTS = [
  {
    icon: "clock.arrow.circlepath",
    label: "Missed this week?",
    text: "What did I miss this week? Please summarize my recent notifications.",
  },
  {
    icon: "calendar.badge.exclamationmark",
    label: "Deadlines",
    text: "Show my upcoming deadlines for my units.",
  },
  {
    icon: "doc.text.magnifyingglass",
    label: "Summarise",
    text: "Summarise lecture notes I tagged.",
  },
  {
    icon: "lightbulb",
    label: "Exam tips",
    text: "Give me exam tips and encouragement for this unit.",
  },
  {
    icon: "archivebox",
    label: "Vault Help",
    text: "Help me understand my vault notes and materials.",
  },
  {
    icon: "star",
    label: "Starred Notes",
    text: "What are my most important starred notes?",
  },
  {
    icon: "magnifyingglass",
    label: "Find Notes",
    text: "Search my vault for information about [topic].",
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
const formatFileSize = (bytes: number) =>
  bytes > 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${(bytes / 1024).toFixed(0)} KB`;

const formatTime = (date: Date) =>
  date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

/**
 * Converts a local file URI to a base64-encoded data URL.
 * Works on both iOS and Android in Expo/React Native.
 */
async function uriToBase64DataUrl(uri: string, mimeType: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.responseType = "blob";
    xhr.onload = () => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === "string") {
          resolve(reader.result); // "data:<mimeType>;base64,<data>"
        } else {
          reject(new Error("FileReader did not return a string"));
        }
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
  // pendingImage holds the file chosen by the user but not yet sent
  const [pendingImage, setPendingImage] = useState<UploadedFile | null>(null);
  const [inputFocused, setInputFocused] = useState(false);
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
        .from("files")
        .select("id, title")
        .eq("uploader_id", user.id);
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
            .filter((opt) => opt.label.toLowerCase().includes(text.slice(atIndex + 1).toLowerCase()))
            .map((opt) => opt.label)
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
    setInput("");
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
        // Focus input so user can type their question
        setTimeout(() => inputRef.current?.focus(), 300);
      }
    } catch {
      Alert.alert("Error", "Failed to pick image. Please try again.");
    }
  };

  // ── Send (text-only OR text+image) ────────────────────────────────────────
  const sendMessage = async (overrideText?: string) => {
    const textContent = (overrideText || input).trim();
    const hasImage = !!pendingImage;

    // Must have text OR image (or both)
    if (!textContent && !hasImage) return;
    if (isLoading) return;

    // Default prompt if user sent image without any text
    const userText = textContent || "Please analyze this image and describe what you see.";

    // Optimistically add the user bubble
    const userMsg: Message = {
      role: "user",
      content: userText,
      timestamp: new Date(),
      imageUri: pendingImage?.uri,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSuggestions([]);

    // Capture and clear pending image so UI resets immediately
    const imageSnapshot = pendingImage;
    setPendingImage(null);

    setIsLoading(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("User not authenticated");

      // ── Build context ───────────────────────────────────────────────────
      let enhancedContext = "";
      let extraContext: Record<string, any> = {};

      try {
        enhancedContext = await enhancedAIContext.getContextForAI(userText, unitId, {
          useSemanticSearch: true,
          maxResults: 5,
        });
      } catch {
        enhancedContext = await vaultAIContext.getContextForAI();
      }

      // @ mentioned files
      const mentionedFiles = userFiles.filter((f) => userText.includes(f.label));
      if (mentionedFiles.length > 0) {
        const fileContents: string[] = [];
        for (const file of mentionedFiles) {
          try {
            const { data: fileData } = await supabase
              .from("files")
              .select("title, description, file_url, file_type, category")
              .eq("id", file.id)
              .single();
            if (fileData) {
              const processResult = await enhancedAIContext.processFileForAI(
                file.id, fileData.title, fileData.file_url || "",
                unitId || "", fileData.file_type || "application/pdf",
              );
              let fileContent =
                processResult.success && processResult.extractedText
                  ? processResult.extractedText
                  : await vaultAIContext.getEmbeddedContent(file.id);
              let fc = `File: ${fileData.title}\nType: ${fileData.file_type || "Document"}\nCategory: ${fileData.category}\n`;
              if (fileContent?.length > 0) fc += `Content:\n${fileContent.substring(0, 3000)}...\n`;
              else if (fileData.description) fc += `Description: ${fileData.description}\n`;
              else fc += `Link: ${fileData.file_url || "N/A"}\n`;
              fileContents.push(fc);
            }
          } catch (err) {
            console.error(`Failed to fetch file ${file.id}:`, err);
          }
        }
        if (fileContents.length > 0)
          extraContext.retrievedContext = fileContents.join("\n---\n");
      }

      if (userText.toLowerCase().includes("deadline") || userText.toLowerCase().includes("when is")) {
        const { data } = await supabase
          .from("announcements").select("*").order("created_at", { ascending: false }).limit(10);
        extraContext.announcements = data;
      }

      if (
        userText.toLowerCase().includes("missed") ||
        userText.toLowerCase().includes("notification") ||
        userText.toLowerCase().includes("announcement")
      ) {
        const { data } = await supabase
          .from("announcements").select("*").order("created_at", { ascending: false }).limit(15);
        extraContext.notifications = data;
      }

      const conversationHistory = messages.slice(-10).map((m) => ({
        role: m.role === "user" ? "user" : "assistant",
        content: m.content,
      }));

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

      // ── Convert image to base64 if present ─────────────────────────────
      let imageData: string | undefined;
      if (imageSnapshot) {
        try {
          imageData = await uriToBase64DataUrl(imageSnapshot.uri, imageSnapshot.mimeType);
          console.log("[AITutor] Image converted to base64, routing to vision model");
        } catch (e) {
          console.error("[AITutor] Base64 conversion failed:", e);
          // Proceed without image rather than crashing
        }
      }

      // ── Call AI ─────────────────────────────────────────────────────────
      const aiResponse = await queryAI(userText, context, imageData);

      setMessages((prev) => [
        ...prev,
        { role: "ai", content: aiResponse, timestamp: new Date() },
      ]);
    } catch (error) {
      console.error("[AITutor] AI request failed:", error);
      setMessages((prev) => [
        ...prev,
        { role: "ai", content: "Sorry, I encountered an error. Please try again.", timestamp: new Date() },
      ]);
    } finally {
      setIsLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    }
  };

  const hasMessages = messages.length > 0;
  // Can send if: typed something, OR an image is attached (will use default prompt)
  const canSend = (input.trim().length > 0 || !!pendingImage) && !isLoading;

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <View style={styles.root}>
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
            contentContainerStyle={[
              styles.chatContent,
              { paddingBottom: hasMessages ? 20 : 8 },
            ]}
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
                style={[
                  styles.messageRow,
                  msg.role === "user" ? styles.rowUser : styles.rowAI,
                ]}
              >
                {msg.role === "ai" && (
                  <View style={styles.aiAvatar}>
                    <IconSymbol name="sparkles" size={11} color="#10b981" />
                  </View>
                )}
                <View
                  style={[
                    styles.bubble,
                    msg.role === "user" ? styles.bubbleUser : styles.bubbleAI,
                  ]}
                >
                  {msg.imageUri && (
                    <Image source={{ uri: msg.imageUri }} style={styles.messageImage} />
                  )}
                  <Text
                    style={[
                      styles.bubbleText,
                      msg.role === "user" && styles.bubbleTextUser,
                    ]}
                  >
                    {msg.content}
                  </Text>
                  <Text
                    style={[
                      styles.bubbleTime,
                      msg.role === "user" && styles.bubbleTimeUser,
                    ]}
                  >
                    {formatTime(msg.timestamp)}
                  </Text>
                </View>
              </View>
            ))}

            {/* Typing indicator */}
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

          {/* Quick prompts (empty state only) */}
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
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.suggestContent}
                keyboardShouldPersistTaps="handled"
              >
                {suggestions.map((s, i) => (
                  <TouchableOpacity
                    key={i}
                    style={styles.suggestChip}
                    onPress={() => applySuggestion(s)}
                  >
                    <IconSymbol name="at" size={10} color="#10b981" />
                    <Text style={styles.suggestText}>{s.replace("@", "")}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* ── Pending image preview (attached, not yet sent) ─────────────── */}
          {pendingImage && (
            <View style={styles.imageAttachBar}>
              <View style={styles.imageAttachThumbWrap}>
                <Image source={{ uri: pendingImage.uri }} style={styles.imageAttachThumb} />
                {/* Green vision badge */}
                <View style={styles.imageAttachBadge}>
                  <IconSymbol name="eye.fill" size={9} color="#000000" />
                </View>
              </View>

              <View style={styles.imageAttachInfo}>
                <View style={styles.imageAttachLabelRow}>
                  <IconSymbol name="sparkles" size={10} color="#10b981" />
                  <Text style={styles.imageAttachLabel}>Vision AI ready</Text>
                </View>
                <Text style={styles.imageAttachName} numberOfLines={1}>
                  {pendingImage.name}
                </Text>
                <Text style={styles.imageAttachHint}>
                  Add a message below or tap Send to analyze
                </Text>
              </View>

              <TouchableOpacity
                style={styles.imageAttachRemove}
                onPress={() => setPendingImage(null)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <IconSymbol name="xmark.circle.fill" size={20} color="#374151" />
              </TouchableOpacity>
            </View>
          )}

          {/* ── Upload button (when no image is attached) ─────────────────── */}
          {!pendingImage && (
            <TouchableOpacity
              style={styles.uploadBtn}
              onPress={pickImage}
              activeOpacity={0.7}
            >
              <View style={styles.uploadBtnIconWrap}>
                <IconSymbol name="photo" size={18} color="#10b981" />
              </View>
              <View style={styles.uploadBtnTextWrap}>
                <Text style={styles.uploadBtnTitle}>Attach Image</Text>
                <Text style={styles.uploadBtnSub}>
                  Share a photo or screenshot — AI will analyze it
                </Text>
              </View>
              <View style={styles.uploadBtnArrow}>
                <IconSymbol name="chevron.right" size={11} color="#374151" />
              </View>
            </TouchableOpacity>
          )}

          {/* ── Input bar ─────────────────────────────────────────────────── */}
          <View
            style={[
              styles.inputBar,
              { paddingBottom: insets.bottom > 0 ? insets.bottom : 14 },
            ]}
          >
            <View style={styles.inputRow}>
              <View
                style={[
                  styles.inputWrapper,
                  inputFocused && styles.inputWrapperFocused,
                  pendingImage && styles.inputWrapperWithImage,
                ]}
              >
                <TextInput
                  ref={inputRef}
                  style={styles.textInput}
                  placeholder={
                    pendingImage
                      ? "Ask about this image… (optional)"
                      : unitName
                      ? `Ask about ${unitName}…`
                      : "Ask anything…"
                  }
                  placeholderTextColor="#2a3744"
                  value={input}
                  onChangeText={(text) => { setInput(text); updateSuggestions(text); }}
                  onFocus={() => setInputFocused(true)}
                  onBlur={() => setInputFocused(false)}
                  multiline
                  maxLength={1000}
                  returnKeyType="default"
                  blurOnSubmit={false}
                />
                {input.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setInput("")}
                    style={styles.clearInputBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <IconSymbol name="xmark.circle" size={15} color="#374151" />
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                style={[styles.sendBtn, !canSend && styles.sendBtnOff]}
                onPress={() => sendMessage()}
                disabled={!canSend}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={canSend ? ["#10b981", "#059669"] : ["#0e0e0e", "#0e0e0e"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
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

// ── Main styles ───────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  gradient: { flex: 1 },

  // ── Header ────────────────────────────────────────────────────────────────
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 18,
    paddingBottom: 16,
    gap: 12,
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
  headerTitle: {
    fontSize: 30, fontWeight: "800", color: "#f9fafb",
    letterSpacing: -1, lineHeight: 34,
  },
  contextPill: {
    flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start",
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.18)", paddingHorizontal: 8,
    paddingVertical: 3, borderRadius: 6, marginTop: 2,
  },
  contextPillText: { fontSize: 10, color: "#10b981", fontWeight: "600" },
  headerDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#141414", marginHorizontal: 18,
  },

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
  emptyTitle: {
    fontSize: 18, fontWeight: "700", color: "#374151", letterSpacing: -0.3,
  },
  emptySubtitle: {
    fontSize: 12, color: "#1f2937", lineHeight: 18,
    textAlign: "center", letterSpacing: 0.1,
  },

  // ── Messages ──────────────────────────────────────────────────────────────
  messageRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  rowUser: { justifyContent: "flex-end" },
  rowAI: { justifyContent: "flex-start" },
  aiAvatar: {
    width: 28, height: 28, borderRadius: 9,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.18)", alignItems: "center",
    justifyContent: "center", flexShrink: 0,
  },
  bubble: { maxWidth: "78%", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11 },
  bubbleUser: { backgroundColor: "#10b981", borderBottomRightRadius: 4 },
  bubbleAI: {
    backgroundColor: "#0b0b0b", borderWidth: 1,
    borderColor: "#1a1a1a", borderBottomLeftRadius: 4,
  },
  bubbleText: { fontSize: 13.5, color: "#d1fae5", lineHeight: 21, fontWeight: "400" },
  bubbleTextUser: { color: "#000000", fontWeight: "500" },
  bubbleTime: { fontSize: 9, color: "#374151", marginTop: 5, fontWeight: "500", letterSpacing: 0.3 },
  bubbleTimeUser: { color: "rgba(0,0,0,0.3)" },
  messageImage: {
    width: 220, height: 160, borderRadius: 10,
    marginBottom: 10, backgroundColor: "#111111",
  },

  // ── Quick prompts ─────────────────────────────────────────────────────────
  quickSection: { flexShrink: 0, paddingTop: 6 },
  quickHeading: {
    fontSize: 10, color: "#2d3748", fontWeight: "700",
    letterSpacing: 1.5, paddingHorizontal: 18, marginBottom: 8,
  },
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
  suggestContainer: {
    flexShrink: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#111111", paddingTop: 8,
  },
  suggestContent: { gap: 6, paddingHorizontal: 18, paddingBottom: 8 },
  suggestChip: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(16,185,129,0.05)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)", paddingHorizontal: 11,
    paddingVertical: 7, borderRadius: 9,
  },
  suggestText: { fontSize: 11, color: "#10b981", fontWeight: "600" },

  // ── Image attach bar (pending image preview) ──────────────────────────────
  imageAttachBar: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 18,
    marginBottom: 8,
    backgroundColor: "#080808",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)",
    padding: 12,
    gap: 12,
  },
  imageAttachThumbWrap: { position: "relative", flexShrink: 0 },
  imageAttachThumb: {
    width: 64, height: 64, borderRadius: 10, backgroundColor: "#1a1a1a",
  },
  imageAttachBadge: {
    position: "absolute", bottom: -4, right: -4,
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: "#10b981", borderWidth: 2, borderColor: "#080808",
    alignItems: "center", justifyContent: "center",
  },
  imageAttachInfo: { flex: 1, gap: 3 },
  imageAttachLabelRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  imageAttachLabel: { fontSize: 10, color: "#10b981", fontWeight: "700", letterSpacing: 0.5 },
  imageAttachName: { fontSize: 12, color: "#e5e7eb", fontWeight: "600" },
  imageAttachHint: { fontSize: 10, color: "#4b5563", fontWeight: "400", lineHeight: 14 },
  imageAttachRemove: { flexShrink: 0, padding: 2 },

  // ── Upload button (no image attached) ────────────────────────────────────
  uploadBtn: {
    marginHorizontal: 18, marginBottom: 8,
    backgroundColor: "#080808", borderRadius: 13,
    borderWidth: 1, borderColor: "#141414",
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 16, paddingVertical: 13, gap: 13,
  },
  uploadBtnIconWrap: {
    width: 42, height: 42, borderRadius: 12,
    backgroundColor: "rgba(16,185,129,0.08)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.18)", alignItems: "center",
    justifyContent: "center", flexShrink: 0,
  },
  uploadBtnTextWrap: { flex: 1, gap: 2 },
  uploadBtnTitle: { fontSize: 14, fontWeight: "600", color: "#d1d5db" },
  uploadBtnSub: { fontSize: 11, color: "#4b5563", fontWeight: "400" },
  uploadBtnArrow: {
    width: 26, height: 26, borderRadius: 8,
    backgroundColor: "#111111", alignItems: "center",
    justifyContent: "center", flexShrink: 0,
  },

  // ── Input bar ─────────────────────────────────────────────────────────────
  inputBar: {
    flexShrink: 0, backgroundColor: "#010904",
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#0e1a13",
    paddingHorizontal: 18, paddingTop: 12, gap: 8,
  },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 10 },
  inputWrapper: {
    flex: 1, flexDirection: "row", alignItems: "flex-end",
    backgroundColor: "#080808", borderRadius: 13,
    borderWidth: 1, borderColor: "#1c1c1c",
    paddingHorizontal: 14, paddingVertical: 0, minHeight: 48,
  },
  inputWrapperFocused: {
    borderColor: "rgba(16,185,129,0.3)", backgroundColor: "#090d0a",
  },
  // Subtle emerald tint when an image is attached
  inputWrapperWithImage: {
    borderColor: "rgba(16,185,129,0.25)",
    backgroundColor: "#07100a",
  },
  textInput: {
    flex: 1, color: "#f3f4f6", fontSize: 13.5, lineHeight: 20,
    paddingVertical: 13, maxHeight: 130,
    textAlignVertical: "top", fontWeight: "400",
  },
  clearInputBtn: { paddingBottom: 14, paddingLeft: 6 },
  sendBtn: { width: 48, height: 48, borderRadius: 13, overflow: "hidden", flexShrink: 0 },
  sendBtnOff: { opacity: 0.45 },
  sendBtnGrad: { flex: 1, alignItems: "center", justifyContent: "center" },
  inputFooter: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", paddingHorizontal: 2,
  },
  inputHint: { fontSize: 10, color: "#1f2937", letterSpacing: 0.3, fontWeight: "500" },
  loadingPill: {
    flexDirection: "row", alignItems: "center", gap: 5,
    backgroundColor: "rgba(16,185,129,0.07)", borderWidth: 1,
    borderColor: "rgba(16,185,129,0.15)", paddingHorizontal: 9,
    paddingVertical: 4, borderRadius: 6,
  },
  loadingPillDot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: "#10b981" },
  loadingPillText: { fontSize: 10, color: "#10b981", fontWeight: "600", letterSpacing: 0.3 },
});
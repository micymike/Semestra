import { IconSymbol } from "@/components/ui/icon-symbol";
import { useOnboarding } from "@/contexts/onboarding-context";
import { supabase } from "@/lib/supabase-client";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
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

interface AITutorScreenProps {
  unitName?: string;
  unitId?: string;
}

type Message = { role: "user" | "ai"; content: string; timestamp: Date };

// ── Typing Indicator ─────────────────────────────────────────────────────────
function TypingDots() {
  const dot1 = useRef(new Animated.Value(0.25)).current;
  const dot2 = useRef(new Animated.Value(0.25)).current;
  const dot3 = useRef(new Animated.Value(0.25)).current;

  useEffect(() => {
    const pulse = (dot: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(dot, {
            toValue: 1,
            duration: 380,
            delay,
            useNativeDriver: true,
          }),
          Animated.timing(dot, {
            toValue: 0.25,
            duration: 380,
            useNativeDriver: true,
          }),
          Animated.delay(380),
        ]),
      );
    const a1 = pulse(dot1, 0);
    const a2 = pulse(dot2, 140);
    const a3 = pulse(dot3, 280);
    a1.start();
    a2.start();
    a3.start();
    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, []);

  return (
    <View style={typingStyles.wrap}>
      {[dot1, dot2, dot3].map((dot, i) => (
        <Animated.View key={i} style={[typingStyles.dot, { opacity: dot }]} />
      ))}
    </View>
  );
}

// ── Quick Prompts ────────────────────────────────────────────────────────────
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

// ── Component ────────────────────────────────────────────────────────────────
export default function AITutorScreen({
  unitName,
  unitId,
}: AITutorScreenProps) {
  const { selectedCourse } = useOnboarding();
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [userFiles, setUserFiles] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const inputRef = useRef<TextInput>(null);
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // ── Keyboard listeners ─────────────────────────────────────────────────────
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (e) => {
        setKeyboardHeight(e.endCoordinates.height);
        setTimeout(
          () => scrollRef.current?.scrollToEnd({ animated: true }),
          100,
        );
      },
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      () => setKeyboardHeight(0),
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // ── Load chat history ──────────────────────────────────────────────────────
  // Chat history is kept in-memory only for this session (no AsyncStorage)
  useEffect(() => {
    setMessages([]);
  }, []);

  // ── Fetch files ────────────────────────────────────────────────────────────
  useEffect(() => {
    const fetchData = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      await vaultAIContext.initialize(user.id);

      const { data: files } = await supabase
        .from("files")
        .select("id, title")
        .eq("uploader_id", user.id);
      if (files)
        setUserFiles(
          files.map((f: any) => ({
            id: f.id,
            label: `@${f.title}`,
            type: "file",
          })),
        );

      await syncVaultContext();
    };
    fetchData();
  }, []);

  const syncVaultContext = async () => {
    try {
      await vaultAIContext.syncWithVault(unitId);
    } catch (error) {
      console.error("[AITutor] Error syncing vault context:", error);
    }
  };

  // ── @ Mentions ─────────────────────────────────────────────────────────────
  const updateSuggestions = (text: string) => {
    const atIndex = text.lastIndexOf("@");
    if (atIndex !== -1) {
      const query = text.slice(atIndex + 1).toLowerCase();
      const filtered = userFiles
        .filter((opt) => opt.label.toLowerCase().includes(query))
        .map((opt) => opt.label)
        .slice(0, 5);
      setSuggestions(filtered);
    } else {
      setSuggestions([]);
    }
  };

  const applySuggestion = (suggestion: string) => {
    const atIndex = input.lastIndexOf("@");
    setInput(input.slice(0, atIndex) + suggestion + " ");
    setSuggestions([]);
  };

  // ── Clear conversation ─────────────────────────────────────────────────────
  const clearHistory = async () => {
    setMessages([]);
  };

  // ── Send message ───────────────────────────────────────────────────────────
  const sendMessage = async (text?: string) => {
    const content = (text || input).trim();
    if (!content || isLoading) return;

    const userMsg: Message = { role: "user", content, timestamp: new Date() };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSuggestions([]);
    setIsLoading(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("User not authenticated");

      const vaultContext = await vaultAIContext.getContextForAI();
      let extraContext = {};

      // Check for @ mentions and fetch file content
      const mentionedFiles = userFiles.filter((f) => content.includes(f.label));
      if (mentionedFiles.length > 0) {
        console.log(`[AI] Found ${mentionedFiles.length} mentioned files`);
        const fileContents: string[] = [];
        
        for (const file of mentionedFiles) {
          try {
            // Get file metadata
            const { data: fileData } = await supabase
              .from("files")
              .select("title, description, file_url, file_type, category")
              .eq("id", file.id)
              .single();
            
            // Try to get embedded content first, then fallback to extracting text
            let fileContent = "";
            const embeddedContent = await vaultAIContext.getEmbeddedContent(file.id);
            
            if (embeddedContent && embeddedContent.length > 0) {
              fileContent = embeddedContent;
            } else {
              // Extract text from file directly (no embeddings needed)
              try {
                const extractResponse = await fetch(
                  `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/extract-text`,
                  {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      "Authorization": `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`,
                      "apikey": process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
                    },
                    body: JSON.stringify({ fileId: file.id, maxChars: 6000 }),
                  }
                );
                if (extractResponse.ok) {
                  const extractData = await extractResponse.json();
                  fileContent = extractData.text || "";
                  console.log(`[AI] Extracted ${extractData.charCount} chars from ${fileData?.title}`);
                }
              } catch (extractErr) {
                console.error(`[AI] Failed to extract text for ${file.id}:`, extractErr);
              }
            }
            
            if (fileData) {
              let content = `File: ${fileData.title}\nType: ${fileData.file_type || 'Document'}\nCategory: ${fileData.category}\n`;
              
              if (fileContent && fileContent.length > 0) {
                content += `Content:\n${fileContent}\n`;
              } else if (fileData.description) {
                content += `Description: ${fileData.description}\n`;
              } else {
                content += `Link: ${fileData.file_url || 'N/A'}\n`;
              }
              
              fileContents.push(content);
            }
          } catch (err) {
            console.error(`Failed to fetch file ${file.id}:`, err);
          }
        }

        if (fileContents.length > 0) {
          extraContext = {
            ...extraContext,
            retrievedContext: fileContents.join("\n---\n"),
          };
        }
      }

      if (
        content.toLowerCase().includes("deadline") ||
        content.toLowerCase().includes("when is")
      ) {
        const { data: announcements } = await supabase
          .from("announcements")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(10);
        extraContext = { ...extraContext, announcements };
      }

      if (
        content.toLowerCase().includes("missed") ||
        content.toLowerCase().includes("notification") ||
        content.toLowerCase().includes("announcement")
      ) {
        const { data: notifications } = await supabase
          .from("announcements")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(15);
        extraContext = { ...extraContext, notifications };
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
        vaultContext,
        query: content,
        ...extraContext,
      };

      const aiResponse = await queryAI(content, context);
      console.log("[AITutor] AI Response:", aiResponse);
      setMessages((prev) => [
        ...prev,
        { role: "ai", content: aiResponse, timestamp: new Date() },
      ]);
    } catch (error) {
      console.error("[AITutor] AI request failed:", error);
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          content: "Sorry, I encountered an error. Please try again.",
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    }
  };

  const hasMessages = messages.length > 0;

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <View style={styles.root}>
      <LinearGradient colors={["#020704", "#000000"]} style={styles.gradient}>
        {/* ── Header ──────────────────────────────────────────────────────── */}
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <IconSymbol name="chevron.left" size={16} color="#10b981" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <View style={styles.aiBadge}>
              <View style={styles.aiBadgeDot} />
              <Text style={styles.aiBadgeText}>AI TUTOR</Text>
            </View>
            <Text style={styles.headerTitle}>Semestra AI</Text>
            {selectedCourse?.name && (
              <View style={styles.contextRow}>
                <IconSymbol
                  name="arrow.turn.down.right"
                  size={10}
                  color="#10b981"
                />
                <Text style={styles.contextText}>{selectedCourse.name}</Text>
              </View>
            )}
          </View>

          <TouchableOpacity
            style={styles.clearBtn}
            onPress={clearHistory}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <IconSymbol name="trash" size={14} color="#374151" />
          </TouchableOpacity>
        </View>

        <View style={styles.headerDivider} />

        {/* ── Chat area + input stacked ────────────────────────────────────── */}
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
              { paddingBottom: hasMessages ? 16 : 8 },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() =>
              scrollRef.current?.scrollToEnd({ animated: false })
            }
          >
            {/* Empty state */}
            {!hasMessages && (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconRing}>
                  <IconSymbol name="sparkles" size={28} color="#10b981" />
                </View>
                <Text style={styles.emptyTitle}>Ask me anything</Text>
                <Text style={styles.emptySubtitle}>
                  Use @ to mention units or files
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
                    <IconSymbol name="sparkles" size={12} color="#10b981" />
                  </View>
                )}
                <View
                  style={[
                    styles.bubble,
                    msg.role === "user" ? styles.bubbleUser : styles.bubbleAI,
                  ]}
                >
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
                    {msg.timestamp.toLocaleTimeString("en-US", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                </View>
              </View>
            ))}

            {/* AI typing indicator */}
            {isLoading && (
              <View style={[styles.messageRow, styles.rowAI]}>
                <View style={styles.aiAvatar}>
                  <IconSymbol name="sparkles" size={12} color="#10b981" />
                </View>
                <View style={[styles.bubble, styles.bubbleAI]}>
                  <TypingDots />
                </View>
              </View>
            )}
          </ScrollView>

          {/* Quick prompts — only when no messages */}
          {!hasMessages && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.quickScroll}
              contentContainerStyle={styles.quickContent}
              keyboardShouldPersistTaps="handled"
            >
              {QUICK_PROMPTS.map((q, i) => (
                <TouchableOpacity
                  key={i}
                  style={styles.quickChip}
                  onPress={() => sendMessage(q.text)}
                >
                  <IconSymbol name={q.icon} size={11} color="#10b981" />
                  <Text style={styles.quickLabel}>{q.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {/* @ Suggestions */}
          {suggestions.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.suggestScroll}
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
          )}

          {/* ── Input bar ─────────────────────────────────────────────────── */}
          <View
            style={[
              styles.inputBar,
              { paddingBottom: insets.bottom > 0 ? insets.bottom : 12 },
            ]}
          >
            <View style={styles.inputRow}>
              <View style={styles.inputWrapper}>
                <TextInput
                  ref={inputRef}
                  style={styles.textInput}
                  placeholder={
                    unitName ? `Ask about ${unitName}…` : "Ask anything…"
                  }
                  placeholderTextColor="#2d3748"
                  value={input}
                  onChangeText={(text) => {
                    setInput(text);
                    updateSuggestions(text);
                  }}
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
                    <IconSymbol
                      name="xmark.circle"
                      size={15}
                      color="#374151"
                    />
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                style={[
                  styles.sendBtn,
                  (!input.trim() || isLoading) && styles.sendBtnOff,
                ]}
                onPress={() => sendMessage()}
                disabled={!input.trim() || isLoading}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={
                    input.trim() && !isLoading
                      ? ["#10b981", "#059669"]
                      : ["#111111", "#111111"]
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.sendBtnGrad}
                >
                  <IconSymbol
                    name={isLoading ? "clock" : "arrow.up"}
                    size={16}
                    color={input.trim() && !isLoading ? "#000000" : "#374151"}
                  />
                </LinearGradient>
              </TouchableOpacity>
            </View>

            <Text style={styles.inputHint}>@ to mention a unit or file</Text>
            {isLoading && (
              <Text style={styles.loadingHint}>Waiting for AI response…</Text>
            )}
          </View>
        </KeyboardAvoidingView>
      </LinearGradient>
    </View>
  );
}

// ── Typing dots styles ────────────────────────────────────────────────────────
const typingStyles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: "#10b981",
  },
});

// ── Main styles ───────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#000000",
  },
  gradient: {
    flex: 1,
  },

  // ── Header ──────────────────────────────────────────────────────────────────
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 16,
    paddingBottom: 14,
    gap: 10,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#1a1a1a",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
    flexShrink: 0,
  },
  headerCenter: {
    flex: 1,
  },
  aiBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.3)",
    backgroundColor: "rgba(16,185,129,0.06)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    marginBottom: 8,
  },
  aiBadgeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#10b981",
  },
  aiBadgeText: {
    fontSize: 9,
    color: "#10b981",
    fontWeight: "700",
    letterSpacing: 2,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: -0.8,
    lineHeight: 32,
    marginBottom: 5,
  },
  contextRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  contextText: {
    fontSize: 11,
    color: "#10b981",
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  clearBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#1a1a1a",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
    flexShrink: 0,
  },
  headerDivider: {
    height: 1,
    backgroundColor: "#0d0d0d",
    marginHorizontal: 16,
    marginBottom: 0,
  },

  // ── KeyboardAvoidingView ─────────────────────────────────────────────────────
  kav: {
    flex: 1,
  },

  // ── Chat ─────────────────────────────────────────────────────────────────────
  chatScroll: {
    flex: 1,
  },
  chatContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },

  // Empty state
  emptyState: {
    flex: 1,
    alignItems: "center",
    paddingTop: 40,
    paddingBottom: 20,
    gap: 10,
  },
  emptyIconRing: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: "rgba(16,185,129,0.07)",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#2d3748",
    letterSpacing: -0.3,
  },
  emptySubtitle: {
    fontSize: 12,
    color: "#1f2937",
    letterSpacing: 0.2,
  },

  // Messages
  messageRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  rowUser: { justifyContent: "flex-end" },
  rowAI: { justifyContent: "flex-start" },

  aiAvatar: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "rgba(16,185,129,0.08)",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.2)",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },

  bubble: {
    maxWidth: "76%",
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  bubbleUser: {
    backgroundColor: "#10b981",
    borderBottomRightRadius: 4,
  },
  bubbleAI: {
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#161616",
    borderBottomLeftRadius: 4,
  },
  bubbleText: {
    fontSize: 13,
    color: "#d1fae5",
    lineHeight: 20,
  },
  bubbleTextUser: {
    color: "#000000",
    fontWeight: "500",
  },
  bubbleTime: {
    fontSize: 9,
    color: "rgba(209,250,229,0.35)",
    marginTop: 5,
    textAlign: "right",
    letterSpacing: 0.4,
  },
  bubbleTimeUser: {
    color: "rgba(0,0,0,0.35)",
  },

  // ── Quick prompts ─────────────────────────────────────────────────────────────
  quickScroll: {
    flexShrink: 0,
    marginTop: 4,
  },
  quickContent: {
    gap: 6,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  quickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#080808",
    borderWidth: 1,
    borderColor: "#181818",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  quickLabel: {
    fontSize: 11,
    color: "#4b5563",
    fontWeight: "600",
    letterSpacing: 0.1,
  },

  // ── @ Suggestions ─────────────────────────────────────────────────────────────
  suggestScroll: {
    flexShrink: 0,
  },
  suggestContent: {
    gap: 6,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  suggestChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(16,185,129,0.06)",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.25)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  suggestText: {
    fontSize: 11,
    color: "#10b981",
    fontWeight: "600",
  },

  // ── Input bar ─────────────────────────────────────────────────────────────────
  inputBar: {
    flexShrink: 0,
    backgroundColor: "#020704",
    borderTopWidth: 1,
    borderTopColor: "#0d160f",
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 6,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
  },
  inputWrapper: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    backgroundColor: "#0a0a0a",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#1a1a1a",
    paddingHorizontal: 12,
    paddingVertical: 0,
    minHeight: 46,
  },
  textInput: {
    flex: 1,
    color: "#ffffff",
    fontSize: 13,
    lineHeight: 20,
    paddingVertical: 12,
    maxHeight: 120,
    textAlignVertical: "top",
  },
  clearInputBtn: {
    paddingBottom: 13,
    paddingLeft: 4,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 12,
    overflow: "hidden",
    flexShrink: 0,
  },
  sendBtnOff: {
    opacity: 0.5,
  },
  sendBtnGrad: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  inputHint: {
    fontSize: 10,
    color: "#1f2937",
    letterSpacing: 0.3,
    textAlign: "center",
  },
  loadingHint: {
    fontSize: 10,
    color: "#10b981",
    letterSpacing: 0.3,
    textAlign: "center",
    marginTop: 2,
  },
});

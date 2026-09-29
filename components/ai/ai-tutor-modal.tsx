import { queryAI } from "@/lib/services/ai-service";
import { MarkdownText } from "@/components/markdown-text";
import { renderLatex } from "@/lib/latex-renderer";
import { supabase } from "@/lib/supabase-client";
import { buildAITutorContext } from "@/lib/ai-tutor-context";
import { vaultAIContext } from "@/lib/vault-ai-context.service";
import { suggestVideos, YouTubeVideo } from "@/lib/youtube-search";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import {
    Animated,
    Dimensions,
    Image,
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
import { enhancedAIContext } from "../../lib/enhanced-ai-context.service";

interface AITutorModalProps {
  isVisible: boolean;
  onClose: () => void;
  unitName?: string;
  unitId?: string;
  onRequest?: (prompt: string) => Promise<void>;
  isConnected?: boolean;
  lastSync?: Date | null;
}

type Message = { role: "user" | "ai"; content: string; timestamp: Date; videos?: YouTubeVideo[] };

function buildGuestTutorResponse(content: string) {
  const question = content.toLowerCase();

  if (/\b(price|plan|premium|pro|go|pay|subscription|cost)\b/.test(question)) {
    return "Semestra has Free, Pro, and Premium plans. Free lets you browse, chat, and use limited study AI. Pro adds cloud sync, sharing, unlimited quizzes/flashcards, transcription, Pomodoro, card view, bookmark tags, and Google Meet sessions. Premium adds mock exams, exam prediction, AI marking, weak-topic analysis, revision plans, blackboard tools, live study support, and priority AI.";
  }

  if (/\b(class|code|representative|rep|join|create)\b/.test(question)) {
    return "You do not need a class to use Semestra. After signing in, open Class Management only if you want to join a class with a code or create/manage a class. Study Hub can work without class setup.";
  }

  if (/\b(note|pdf|docx|upload|organize)\b/.test(question)) {
    return "In Study Hub, notes are file-first: upload PDFs or DOCX files from your device. Free users can organize locally on the phone. Pro and Premium users can use cloud sync and sharing.";
  }

  if (/\b(quiz|flashcard|exam|revise|study)\b/.test(question)) {
    return "For revision, focus on examinable ideas: definitions, formulas, comparisons, applications, and scenario questions. A strong routine is: read one section, create flashcards, attempt exam-style questions, mark weak areas, then revise those weak topics again.";
  }

  return "I can help you understand how Semestra works and give study guidance in guest mode. For full AI answers using your notes, files, class context, and chat history, sign in and use the AI Tutor inside the app.";
}

function TypingDots() {
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const pulse = (dot: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(dot, {
            toValue: 1,
            duration: 400,
            delay,
            useNativeDriver: true,
          }),
          Animated.timing(dot, {
            toValue: 0.3,
            duration: 400,
            useNativeDriver: true,
          }),
          Animated.delay(400),
        ]),
      );
    const a1 = pulse(dot1, 0);
    const a2 = pulse(dot2, 150);
    const a3 = pulse(dot3, 300);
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

export function AITutorModal({
  isVisible,
  onClose,
  unitName,
  unitId,
  onRequest,
  isConnected,
}: AITutorModalProps) {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [userFiles, setUserFiles] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [quickPrompts, setQuickPrompts] = useState<any[]>([]);
  const scrollRef = useRef<ScrollView>(null);
  const slideAnim = useRef(new Animated.Value(300)).current;
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (isVisible) {
      Animated.spring(slideAnim, {
        toValue: 0,
        tension: 65,
        friction: 11,
        useNativeDriver: true,
      }).start();
      fetchFiles();
      loadQuickPrompts();
    } else {
      slideAnim.setValue(300);
    }
  }, [isVisible]);

  const fetchFiles = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      await vaultAIContext.initialize(user.id);
      await enhancedAIContext.initialize(user.id);

      const { data: files } = await supabase
        .from("files")
        .select("id, title")
        .eq("uploader_id", user.id)
        .limit(50);
      
      if (files) {
        setUserFiles(
          files
            .filter((f: any) => f.title) // Filter out files with null/empty titles
            .map((f: any) => ({
              label: `@${f.title}`,
              id: f.id,
              type: "file",
              title: f.title,
            })),
        );
        console.log(`[AI] Loaded ${files.length} files for @ mentions`);
      }
    } catch (error) {
      console.error("Error fetching files:", error);
    }
  };

  const loadQuickPrompts = () => {
    setQuickPrompts([
      {
        icon: "◷",
        label: "Missed this week?",
        text: "What did I miss this week? Summarize recent announcements.",
      },
      {
        icon: "◈",
        label: "Deadlines",
        text: "Tell me about any upcoming deadlines.",
      },
      { icon: "◉", label: "Summarise", text: "Can you summarize @ " },
      {
        icon: "◇",
        label: "Support",
        text: "I am feeling a bit stressed about my exams.",
      },
    ]);
  };

  const updateSuggestions = (text: string) => {
    const atIndex = text.lastIndexOf("@");
    if (atIndex !== -1) {
      const query = text.slice(atIndex + 1).toLowerCase();
      const filtered = userFiles
        .filter((f) => f.title && f.title.toLowerCase().includes(query))
        .map((f) => f.label)
        .slice(0, 5);
      setSuggestions(filtered);
      console.log(`[AI] @ suggestions: query="${query}", found=${filtered.length}`);
    } else {
      setSuggestions([]);
    }
  };

  const applySuggestion = (suggestion: string) => {
    const atIndex = input.lastIndexOf("@");
    const newText = input.slice(0, atIndex) + suggestion + " ";
    setInput(newText);
    setSuggestions([]);
  };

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
      // Use enhanced AI context with semantic search
      let extraContext = {};
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setMessages((prev) => [
          ...prev,
          { role: "ai", content: buildGuestTutorResponse(content), timestamp: new Date() },
        ]);
        return;
      }
      const tutorContext = await buildAITutorContext(user.id, content, unitId);

      // Check for @ mentions and fetch embedded file content
      const mentionedFiles = userFiles.filter((f) => content.includes(f.label));
      if (mentionedFiles.length > 0) {
        console.log(`[AI Modal] Found ${mentionedFiles.length} mentioned files`);
        const fileContents: string[] = [];
        
        for (const file of mentionedFiles) {
          try {
            // Get file metadata
            const { data: fileData } = await supabase
              .from("files")
              .select("title, description, file_url, file_type, category")
              .eq("id", file.id)
              .single();
            
            if (fileData) {
              // Use enhanced AI context to process the file
              const processResult = await enhancedAIContext.processFileForAI(
                file.id,
                fileData.title,
                fileData.file_url || "",
                unitId || "",
                fileData.file_type || "application/pdf"
              );

              let fileContent = "";
              if (processResult.success && processResult.extractedText) {
                fileContent = processResult.extractedText;
              } else {
                // Fallback to existing embedded content
                const embeddedContent = await vaultAIContext.getEmbeddedContent(file.id);
                fileContent = embeddedContent;
              }

              let content = `File: ${fileData.title}\nType: ${fileData.file_type || 'Document'}\nCategory: ${fileData.category}\n`;
              
              if (fileContent && fileContent.length > 0) {
                content += `Content:\n${fileContent.substring(0, 2000)}...\n`;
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

      const [response, videos] = await Promise.all([
        queryAI(content, {
          currentUnit: unitId || "main",
          unitName: unitName || "AI Tutor",
          courseName: tutorContext.academicContext?.courseName,
          searchScope: ["notifications", "notes", "pdfs", "assignments"],
          vaultContext: tutorContext.vaultContext,
          academicContext: tutorContext.academicContext,
          units: tutorContext.units,
          announcements: tutorContext.announcements,
          notifications: tutorContext.notifications,
          conversationHistory: messages.map(m => ({
            role: m.role === 'ai' ? 'assistant' : 'user',
            content: m.content,
          })),
          ...extraContext,
        }),
        suggestVideos(content),
      ]);

      setMessages((prev) => [
        ...prev,
        { role: "ai", content: response, timestamp: new Date(), videos: videos.length > 0 ? videos : undefined },
      ]);
      if (onRequest) await onRequest(content);
    } catch (error) {
      console.error("AI error:", error);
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
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  if (!isVisible) return null;

  return (
    <Modal
      visible={isVisible}
      animationType="none"
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          activeOpacity={1}
        />

        <Animated.View
          style={[styles.sheet, { transform: [{ translateY: slideAnim }] }]}
        >
          <View style={styles.gridOverlay} pointerEvents="none">
            {Array.from({ length: 6 }).map((_, i) => (
              <View
                key={i}
                style={[
                  styles.gridLine,
                  { left: (Dimensions.get("window").width / 6) * i },
                ]}
              />
            ))}
          </View>

          <LinearGradient
            colors={["#060606", "#030a03"]}
            style={styles.sheetInner}
          >
            <View style={styles.handle} />

            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <View style={styles.aiBadge}>
                  <Text style={styles.aiBadgeText}>◉ AI TUTOR</Text>
                </View>
                <Text style={styles.title}>Semestra{"\n"}AI</Text>
                {unitName && (
                  <Text style={styles.unitContext}>↳ {unitName}</Text>
                )}
              </View>
              <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.headerDivider} />

            <KeyboardAvoidingView
              behavior="padding"
              style={styles.body}
              keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
            >
              <ScrollView
                ref={scrollRef}
                style={styles.chatScroll}
                contentContainerStyle={styles.chatContent}
                showsVerticalScrollIndicator={false}
              >
                {messages.length === 0 && (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyGlyph}>◎</Text>
                    <Text style={styles.emptyTitle}>Ask me anything</Text>
                    <Text style={styles.emptySubtitle}>
                      Use @ to mention notes or files
                    </Text>
                  </View>
                )}

                {messages.map((msg, i) => (
                  <View
                    key={i}
                    style={[
                      styles.messageRow,
                      msg.role === "user"
                        ? styles.messageRowUser
                        : styles.messageRowAI,
                    ]}
                  >
                    {msg.role === "ai" && (
                      <View style={styles.aiAvatar}>
                        <Text style={styles.aiAvatarText}>◉</Text>
                      </View>
                    )}
                    <View
                      style={[
                        styles.bubble,
                        msg.role === "user"
                          ? styles.bubbleUser
                          : styles.bubbleAI,
                      ]}
                    >
                      <MarkdownText
                        text={renderLatex(msg.content)}
                        fontSize={13}
                        color={msg.role === "user" ? "#000000" : "#e0e0e0"}
                        lineHeight={19}
                        fontWeight={msg.role === "user" ? "500" : "400"}
                      />
                      {msg.videos && msg.videos.length > 0 && (
                        <View style={styles.videoSuggestions}>
                          <Text style={styles.videoSuggestLabel}>📺 Suggested videos</Text>
                          {msg.videos.map((video, vi) => (
                            <TouchableOpacity
                              key={vi}
                              style={styles.videoCard}
                              onPress={() => {
                                const { Linking } = require("react-native");
                                Linking.openURL(video.url);
                              }}
                            >
                              <Image
                                source={{ uri: video.thumbnail }}
                                style={styles.videoThumb}
                                resizeMode="cover"
                              />
                              <View style={styles.videoInfo}>
                                <Text style={styles.videoTitle} numberOfLines={2}>{video.title}</Text>
                                <Text style={styles.videoChannel}>{video.channel} · {video.duration}</Text>
                              </View>
                            </TouchableOpacity>
                          ))}
                        </View>
                      )}
                      <Text style={styles.bubbleTime}>
                        {msg.timestamp.toLocaleTimeString("en-US", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </Text>
                    </View>
                  </View>
                ))}

                {isLoading && (
                  <View style={[styles.messageRow, styles.messageRowAI]}>
                    <View style={styles.aiAvatar}>
                      <Text style={styles.aiAvatarText}>◉</Text>
                    </View>
                    <View style={[styles.bubble, styles.bubbleAI]}>
                      <TypingDots />
                    </View>
                  </View>
                )}
              </ScrollView>

              {messages.length === 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.quickScroll}
                  contentContainerStyle={styles.quickContent}
                >
                  {quickPrompts.map((q, i) => (
                    <TouchableOpacity
                      key={i}
                      style={styles.quickChip}
                      onPress={() => sendMessage(q.text)}
                    >
                      <Text style={styles.quickIcon}>{q.icon}</Text>
                      <Text style={styles.quickLabel}>{q.label}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              {suggestions.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.suggestScroll}
                  contentContainerStyle={styles.suggestContent}
                >
                  {suggestions.map((s, i) => (
                    <TouchableOpacity
                      key={i}
                      style={styles.suggestChip}
                      onPress={() => applySuggestion(s)}
                    >
                      <Text style={styles.suggestText}>{s}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}

              <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, 12) }]}>
                <TextInput
                  style={styles.input}
                  placeholder={
                    unitName ? `Ask about ${unitName}...` : "Ask anything..."
                  }
                  placeholderTextColor="#2a2a2a"
                  value={input}
                  onChangeText={(text) => {
                    setInput(text);
                    updateSuggestions(text);
                  }}
                  multiline
                  maxLength={1000}
                  onKeyPress={Platform.OS === 'web' ? (e: any) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.shiftKey) {
                      e.preventDefault?.();
                      if (input.trim() && !isLoading) sendMessage();
                    }
                  } : undefined}
                />
                <TouchableOpacity
                  style={[
                    styles.sendBtn,
                    (!input.trim() || isLoading) && styles.sendBtnDisabled,
                  ]}
                  onPress={() => sendMessage()}
                  disabled={!input.trim() || isLoading}
                >
                  <LinearGradient
                    colors={
                      input.trim() && !isLoading
                        ? ["#10b981", "#059669"]
                        : ["#141414", "#141414"]
                    }
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.sendBtnGradient}
                  >
                    <Text
                      style={[
                        styles.sendBtnText,
                        (!input.trim() || isLoading) &&
                          styles.sendBtnTextDisabled,
                      ]}
                    >
                      {isLoading ? "◷" : "↑"}
                    </Text>
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </KeyboardAvoidingView>
          </LinearGradient>
        </Animated.View>
      </View>
    </Modal>
  );
}

const typingStyles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
    paddingVertical: 4,
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#10b981" },
});

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "flex-end",
  },
  sheet: {
    height: Dimensions.get("window").height * 0.85,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
    overflow: "hidden",
  },
  sheetInner: {
    height: Dimensions.get("window").height * 0.85,
  },
  gridOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  },
  gridLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: "rgba(16,185,129,0.03)",
  },
  handle: {
    width: 32,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#1e1e1e",
    alignSelf: "center",
    marginTop: 12,
    marginBottom: 4,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
  },
  headerLeft: { flex: 1 },
  aiBadge: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.35)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
    marginBottom: 10,
  },
  aiBadgeText: {
    fontSize: 9,
    color: "#10b981",
    fontWeight: "700",
    letterSpacing: 2.5,
  },
  title: {
    fontSize: 36,
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: -1,
    lineHeight: 38,
    marginBottom: 6,
  },
  unitContext: {
    fontSize: 11,
    color: "#10b981",
    letterSpacing: 0.5,
    fontWeight: "600",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: "#1e1e1e",
    backgroundColor: "#0a0a0a",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  closeBtnText: {
    fontSize: 12,
    color: "#4a4a4a",
    fontWeight: "700",
  },
  headerDivider: {
    height: 1,
    backgroundColor: "#0f0f0f",
    marginHorizontal: 20,
  },
  body: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    minHeight: 0,
  },
  chatScroll: { flex: 1 },
  chatContent: { paddingBottom: 12, gap: 12 },
  emptyState: {
    alignItems: "center",
    paddingVertical: 40,
  },
  emptyGlyph: {
    fontSize: 40,
    color: "#1a1a1a",
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#3a3a3a",
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 12,
    color: "#2a2a2a",
    letterSpacing: 0.3,
  },
  messageRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  messageRowUser: { justifyContent: "flex-end" },
  messageRowAI: { justifyContent: "flex-start" },
  aiAvatar: {
    width: 28,
    height: 28,
    borderRadius: 2,
    backgroundColor: "rgba(16,185,129,0.1)",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.25)",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  aiAvatarText: { fontSize: 12, color: "#10b981" },
  bubble: {
    maxWidth: "75%",
    borderRadius: 2,
    padding: 12,
  },
  bubbleUser: {
    backgroundColor: "#10b981",
  },
  bubbleAI: {
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#161616",
  },
  bubbleText: {
    fontSize: 13,
    color: "#e0e0e0",
    lineHeight: 19,
  },
  bubbleTextUser: {
    color: "#000000",
    fontWeight: "500",
  },
  bubbleTime: {
    fontSize: 9,
    color: "rgba(255,255,255,0.2)",
    marginTop: 6,
    textAlign: "right",
    letterSpacing: 0.5,
  },
  videoSuggestions: {
    marginTop: 12,
    gap: 8,
  },
  videoSuggestLabel: {
    color: "#10b981",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 2,
  },
  videoCard: {
    flexDirection: "row",
    gap: 10,
    padding: 8,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  videoThumb: {
    width: 80,
    height: 50,
    borderRadius: 4,
    backgroundColor: "#111",
  },
  videoInfo: {
    flex: 1,
    justifyContent: "center",
  },
  videoTitle: {
    color: "#e5e5e5",
    fontSize: 12,
    fontWeight: "500",
    marginBottom: 2,
  },
  videoChannel: {
    color: "#777",
    fontSize: 10,
  },
  quickScroll: { marginBottom: 8 },
  quickContent: { gap: 4, paddingRight: 0 },
  quickChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#080808",
    borderWidth: 1,
    borderColor: "#181818",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 2,
  },
  quickIcon: { fontSize: 10, color: "#10b981" },
  quickLabel: {
    fontSize: 9,
    color: "#6a6a6a",
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  suggestScroll: { marginBottom: 4 },
  suggestContent: { gap: 4, paddingRight: 0 },
  suggestChip: {
    backgroundColor: "#080808",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.25)",
  },
  suggestText: {
    fontSize: 9,
    color: "#10b981",
    fontWeight: "600",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: "#0f0f0f",
  },
  input: {
    flex: 1,
    backgroundColor: "#080808",
    borderRadius: 2,
    borderWidth: 1,
    borderColor: "#181818",
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#ffffff",
    fontSize: 13,
    minHeight: 46,
    maxHeight: 120,
    textAlignVertical: "top",
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: 2,
    overflow: "hidden",
    flexShrink: 0,
  },
  sendBtnDisabled: { opacity: 0.4 },
  sendBtnGradient: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnText: {
    fontSize: 18,
    color: "#000000",
    fontWeight: "900",
  },
  sendBtnTextDisabled: {
    color: "#3a3a3a",
  },
});

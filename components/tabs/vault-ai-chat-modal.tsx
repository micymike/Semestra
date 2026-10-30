// VaultAIChatModal - FIXED
// Bug fix: Chat input was permanently disabled if extractDocumentContext() failed
// because documentContext stayed null and the disabled check required it to be set.
// Fix: track a separate `contextReady` boolean so the UI always unblocks after
// the init attempt, whether or not extraction succeeded. The AI service already
// handles the "no content" case gracefully.

import { IconSymbol } from "@/components/ui/icon-symbol";
import { MathMarkdownText } from "@/components/math-markdown";
import { useAuth } from "@/contexts/auth-context";
import {
    extractDocumentContext,
    queryVaultAI
} from "@/lib/vault-ai-service-streaming";
import { suggestVideos, YouTubeVideo } from "@/lib/youtube-search";
import { getMemoryContext } from "@/lib/ai-memory-import";
import { useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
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
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "@/components/web-view";
import * as DocumentPicker from "expo-document-picker";

const isWeb = Platform.OS === "web";

interface VaultAIChatModalProps {
  visible: boolean;
  onClose: () => void;
  fileId?: string;
  pdfUrl?: string;
  pdfTitle?: string;
  /** Full document text the caller already has (e.g. local note body) —
   *  used when files.extracted_text is empty so the AI can still read it. */
  fallbackContent?: string;
  viewerOnly?: boolean;
  resources?: Array<{
    id: string;
    title: string;
    description?: string;
    category: string;
    downloadUrl?: string;
  }>;
}

interface ChatMessage {
  sender: "user" | "ai";
  text: string;
  imageDataUrl?: string;
  videos?: YouTubeVideo[];
}

/** Reads a file URI into a base64 data URL (e.g. "data:image/jpeg;base64,..."). */
async function uriToBase64DataUrl(uri: string): Promise<string> {
  const response = await fetch(uri);
  const blob = await response.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("FileReader did not return a string"));
    };
    reader.onerror = () => reject(new Error("FileReader error"));
    reader.readAsDataURL(blob);
  });
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000000",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#080808",
    borderBottomWidth: 1,
    borderBottomColor: "#1c2e27",
    gap: 12,
  },
  headerCenter: {
    flex: 1,
  },
  headerTitle: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
  headerSubtitle: {
    color: "#10b981",
    fontSize: 11,
    fontWeight: "600",
  },
  splitContainer: {
    flex: 1,
    flexDirection: "column",
  },
  // Web: side-by-side — document on the left, chat on the right.
  splitContainerWeb: {
    flexDirection: "row",
  },
  pdfContainer: {
    flex: 0.4,
    backgroundColor: "#020704",
    borderBottomWidth: 1,
    borderBottomColor: "#1c2e27",
  },
  // Web: document panel takes the left half, divider on the right edge.
  pdfContainerWeb: {
    flex: 1,
    borderBottomWidth: 0,
    borderRightWidth: 1,
    borderRightColor: "#1c2e27",
  },
  pdfHeader: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#080808",
    borderBottomWidth: 1,
    borderBottomColor: "#1c2e27",
  },
  pdfHeaderText: {
    color: "#10b981",
    fontSize: 12,
    fontWeight: "600",
  },
  pdfViewer: {
    flex: 1,
  },
  pdfLoading: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  pdfLoadingText: {
    color: "#6b7280",
    fontSize: 13,
  },
  chatContainer: {
    flex: 0.6,
    backgroundColor: "#020704",
    flexDirection: "column",
  },
  // Web: chat panel on the right, fixed width so it stays readable on wide screens.
  chatContainerWeb: {
    flex: 1,
    maxWidth: 520,
  },
  chatHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: "#080808",
    borderBottomWidth: 1,
    borderBottomColor: "#1c2e27",
    gap: 12,
  },
  chatHeaderTitle: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
  chatHeaderSubtitle: {
    color: "#6b7280",
    fontSize: 11,
    marginTop: 2,
  },
  messagesContainer: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  emptyTitle: {
    color: "#d1fae5",
    fontSize: 14,
    fontWeight: "600",
  },
  emptySubtext: {
    color: "#374151",
    fontSize: 11,
  },
  messageRow: {
    flexDirection: "row",
    marginBottom: 8,
  },
  rowUser: {
    justifyContent: "flex-end",
  },
  rowAI: {
    justifyContent: "flex-start",
  },
  bubble: {
    maxWidth: "80%",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  bubbleUser: {
    backgroundColor: "#10b981",
    borderBottomRightRadius: 4,
  },
  bubbleAI: {
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#1a1a1a",
    borderBottomLeftRadius: 4,
  },
  bubbleText: {
    color: "#d1fae5",
    fontSize: 12,
    lineHeight: 18,
  },
  bubbleTextUser: {
    color: "#000000",
    fontWeight: "500",
  },
  typingContainer: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
  },
  typingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#10b981",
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
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: "#080808",
    borderTopWidth: 1,
    borderTopColor: "#1c2e27",
  },
  input: {
    flex: 1,
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#1a1a1a",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: "#ffffff",
    fontSize: 12,
    maxHeight: 60,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#10b981",
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: {
    opacity: 0.5,
  },
  attachBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#1a1a1a",
    alignItems: "center",
    justifyContent: "center",
  },
  imagePreviewBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
    backgroundColor: "#080808",
    gap: 8,
  },
  imagePreviewThumb: {
    width: 48,
    height: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#1c2e27",
  },
  imagePreviewInfo: {
    flex: 1,
  },
  imagePreviewLabel: {
    color: "#10b981",
    fontSize: 11,
    fontWeight: "600",
  },
  imagePreviewHint: {
    color: "#374151",
    fontSize: 10,
    marginTop: 2,
  },
  imageRemoveBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#1a1a1a",
    alignItems: "center",
    justifyContent: "center",
  },
  messageImage: {
    width: 200,
    height: 200,
    borderRadius: 12,
    marginBottom: 4,
  },
  extractingBanner: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: "#0a1a12",
    borderBottomWidth: 1,
    borderBottomColor: "#1c2e27",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  extractingText: {
    color: "#6b7280",
    fontSize: 11,
  },
  pdfContainerFull: {
    flex: 1,
    borderBottomWidth: 0,
    borderRightWidth: 0,
  },
  chatCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#0a0a0a",
    borderWidth: 1,
    borderColor: "#1a1a1a",
    alignItems: "center",
    justifyContent: "center",
  },
  floatingChatBtn: {
    position: "absolute",
    bottom: 140,
    right: 20,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#10b981",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#10b981",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
  },
});

export function VaultAIChatModal({
  visible,
  onClose,
  fileId,
  pdfUrl,
  pdfTitle,
  fallbackContent,
  viewerOnly = false,
  resources = [],
}: VaultAIChatModalProps) {
  const { user } = useAuth();
  const scrollViewRef = useRef<ScrollView>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [documentContext, setDocumentContext] = useState<any>(null);

  // FIX: Track initialisation state separately from documentContext.
  // Previously the input was gated on `!!documentContext`, so if extraction
  // failed and context stayed null, the user could never type anything.
  // Now we gate on `contextReady` which flips to true after the init attempt
  // regardless of whether extraction succeeded.
  const [contextReady, setContextReady] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [chatVisible, setChatVisible] = useState(!viewerOnly);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (!visible) return;

    // Reset when modal re-opens
    setChatVisible(!viewerOnly);
    setContextReady(false);
    setDocumentContext(null);
    setMessages([]);
    setInput("");
    setPendingImage(null);

    // In viewer-only mode, skip AI document extraction
    if (viewerOnly) {
      setContextReady(true);
      return;
    }

    if (!fileId || !pdfTitle) {
      // No file to extract — allow chatting in generic mode
      setContextReady(true);
      return;
    }

    const initializeDocument = async () => {
      setExtracting(true);
      try {
        const context = await extractDocumentContext({
          id: fileId,
          title: pdfTitle,
          description: "",
          downloadUrl: pdfUrl,
          category: "document",
          fallbackText: fallbackContent,
        });
        setDocumentContext(context);
        console.log("[VaultAI] Document context initialized:", pdfTitle);
      } catch (error) {
        console.error("[VaultAI] Failed to initialize document:", error);
        // Even on failure, build a minimal context so the AI can still respond
        setDocumentContext({
          title: pdfTitle,
          content: `DOCUMENT: ${pdfTitle}\n\n[Text extraction failed. Answer based on document title only.]`,
          type: "document",
        });
      } finally {
        // Always unblock the input after the init attempt
        setContextReady(true);
        setExtracting(false);
      }
    };

    initializeDocument();
  }, [visible, fileId, pdfUrl, pdfTitle, fallbackContent]);

  // --- Image attachment ---

  const pickImage = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["image/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const dataUrl = await uriToBase64DataUrl(asset.uri);
      setPendingImage(dataUrl);
      setTimeout(() => inputRef.current?.focus(), 200);
    } catch (err) {
      console.error("[VaultAIChatModal] Image pick failed:", err);
    }
  };

  // Web: intercept pasted images from the clipboard.
  useEffect(() => {
    if (!isWeb || !visible) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (!file) continue;
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === "string") {
              setPendingImage(reader.result);
              setTimeout(() => inputRef.current?.focus(), 200);
            }
          };
          reader.readAsDataURL(file);
          e.preventDefault();
          break;
        }
      }
    };
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [visible]);

  const handleSend = async () => {
    if ((!input.trim() && !pendingImage) || loading || !contextReady) return;

    const userMessage = input.trim() || "Look at this image. If it contains a question or problem, solve it step by step. If it contains notes or study material, summarize the key points. If it's something else, describe what you see and explain how I can use it for my studies.";
    const imageDataUrl = pendingImage;
    setInput("");
    setPendingImage(null);
    setLoading(true);

    setMessages((prev) => [...prev, { sender: "user", text: userMessage, imageDataUrl }]);

    try {
      const conversationHistory = messages.map((m) => ({
        role: m.sender === "user" ? "user" : "assistant",
        content: m.text,
      }));

      // If we have no document context (no fileId), still allow generic chat
      const ctx = documentContext ?? {
        title: "General",
        content: "No specific document loaded.",
        type: "document",
      };

      const [aiResponse, videos] = await Promise.all([
        (async () => {
          const memCtx = await getMemoryContext();
          return queryVaultAI(userMessage, ctx, conversationHistory, fileId, {
            imageDataUrl: imageDataUrl ?? undefined,
            persona: memCtx.persona,
            memory: memCtx.memory,
            customInstructions: memCtx.customInstructions,
          });
        })(),
        suggestVideos(userMessage),
      ]);

      console.log("[VaultAI] AI Response:", aiResponse);

      setMessages((prev) => [...prev, { sender: "ai", text: aiResponse, videos: videos.length > 0 ? videos : undefined }]);
    } catch (err) {
      console.error("[VaultAIChatModal] Error:", err);
      setMessages((prev) => [
        ...prev,
        { sender: "ai", text: "Sorry, something went wrong. Please try again." },
      ]);
    }

    setLoading(false);
  };

  const handleClose = () => {
    setMessages([]);
    setInput("");
    setPendingImage(null);
    setDocumentContext(null);
    setContextReady(false);
    onClose();
  };

  // Whether the send button should be active
  const canSend = (input.trim().length > 0 || !!pendingImage) && !loading && contextReady;

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView
          behavior={isWeb ? undefined : "padding"}
          style={{ flex: 1 }}
          keyboardVerticalOffset={0}
        >
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={handleClose}>
              <IconSymbol name="chevron.left" size={20} color="#10b981" />
            </TouchableOpacity>
            <View style={styles.headerCenter}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {pdfTitle || (viewerOnly ? "Document Viewer" : "Vault AI Assistant")}
              </Text>
              <Text style={styles.headerSubtitle}>
                {viewerOnly ? "Document Preview" : "Chat with AI about your document"}
              </Text>
            </View>
            {!viewerOnly && (
              <TouchableOpacity
                onPress={() => {
                  setMessages([]);
                  setInput("");
                }}
              >
                <IconSymbol name="trash" size={18} color="#374151" />
              </TouchableOpacity>
            )}
          </View>

          {/* Extraction status banner */}
          {extracting && (
            <View style={styles.extractingBanner}>
              <ActivityIndicator size="small" color="#10b981" />
              <Text style={styles.extractingText}>Reading document…</Text>
            </View>
          )}

          {/* Split View Container */}
          <View style={[styles.splitContainer, isWeb && styles.splitContainerWeb]}>
            {/* PDF Viewer (flex: 1 when chat hidden, 0.4 when visible) */}
            <View style={[styles.pdfContainer, isWeb && styles.pdfContainerWeb, !chatVisible && styles.pdfContainerFull]}>
              <View style={styles.pdfHeader}>
                <Text style={styles.pdfHeaderText}>📄 Document Preview</Text>
              </View>
              {pdfUrl ? (
                <WebView
                  source={{ uri: `https://docs.google.com/viewer?url=${encodeURIComponent(pdfUrl)}&embedded=true` }}
                  style={styles.pdfViewer}
                  startInLoadingState
                  renderLoading={() => (
                    <View style={styles.pdfLoading}>
                      <ActivityIndicator color="#10b981" size="large" />
                      <Text style={styles.pdfLoadingText}>Loading document…</Text>
                    </View>
                  )}
                  onError={() => {}}
                />
              ) : (
                <View style={styles.pdfLoading}>
                  <IconSymbol name="doc.fill" size={32} color="#374151" />
                  <Text style={styles.pdfLoadingText}>No document selected</Text>
                </View>
              )}
            </View>

            {/* Chat Interface (Bottom 60% on native, right panel on web) */}
            {chatVisible && (
            <View style={[styles.chatContainer, isWeb && styles.chatContainerWeb]}>
              <View style={styles.chatHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.chatHeaderTitle}>💬 AI Assistant</Text>
                  <Text style={styles.chatHeaderSubtitle}>
                    {contextReady
                      ? "Ask questions about your document"
                      : "Preparing document context…"}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setChatVisible(false)} style={styles.chatCloseBtn}>
                  <IconSymbol name="xmark.circle.fill" size={22} color="#6b7280" />
                </TouchableOpacity>
              </View>

              {/* Messages */}
              <ScrollView
                ref={scrollViewRef}
                style={styles.messagesContainer}
                contentContainerStyle={{ flexGrow: 1 }}
                onContentSizeChange={() =>
                  scrollViewRef.current?.scrollToEnd({ animated: true })
                }
              >
                {messages.length === 0 && !loading && (
                  <View style={styles.emptyState}>
                    <IconSymbol name="sparkles" size={28} color="#10b981" />
                    <Text style={styles.emptyTitle}>Ask about your notes</Text>
                    <Text style={styles.emptySubtext}>
                      {contextReady
                        ? "Get summaries, explanations, or study help"
                        : "Loading document…"}
                    </Text>
                    {contextReady && (
                      <Text style={[styles.emptySubtext, { marginTop: 4 }]}>
                        You can also attach or paste an image
                      </Text>
                    )}
                  </View>
                )}

                {messages.map((msg, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.messageRow,
                      msg.sender === "user" ? styles.rowUser : styles.rowAI,
                    ]}
                  >
                    <View
                      style={[
                        styles.bubble,
                        msg.sender === "user" ? styles.bubbleUser : styles.bubbleAI,
                      ]}
                    >
                      {msg.imageDataUrl && (
                        <Image
                          source={{ uri: msg.imageDataUrl }}
                          style={styles.messageImage}
                          resizeMode="cover"
                        />
                      )}
                      <MathMarkdownText
                        text={msg.text}
                        fontSize={12}
                        color={msg.sender === "user" ? "#000000" : "#d1fae5"}
                        lineHeight={18}
                        fontWeight={msg.sender === "user" ? "500" : "400"}
                      />
                      {msg.videos && msg.videos.length > 0 && (
                        <View style={styles.videoSuggestions}>
                          <Text style={styles.videoSuggestLabel}>📺 Suggested videos</Text>
                          {msg.videos.map((video, vi) => (
                            <TouchableOpacity
                              key={vi}
                              style={styles.videoCard}
                              onPress={() => {
                                if (isWeb) {
                                  window.open(video.url, "_blank");
                                } else {
                                  const { Linking } = require("react-native");
                                  Linking.openURL(video.url);
                                }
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
                    </View>
                  </View>
                ))}

                {loading && (
                  <View style={[styles.messageRow, styles.rowAI]}>
                    <View style={[styles.bubble, styles.bubbleAI]}>
                      <View style={styles.typingContainer}>
                        <View style={[styles.typingDot, { opacity: 0.3 }]} />
                        <View style={[styles.typingDot, { opacity: 0.5 }]} />
                        <View style={[styles.typingDot, { opacity: 0.7 }]} />
                      </View>
                    </View>
                  </View>
                )}
              </ScrollView>

              {/* Image preview bar */}
              {pendingImage && (
                <View style={styles.imagePreviewBar}>
                  <Image
                    source={{ uri: pendingImage }}
                    style={styles.imagePreviewThumb}
                    resizeMode="cover"
                  />
                  <View style={styles.imagePreviewInfo}>
                    <Text style={styles.imagePreviewLabel}>Image attached</Text>
                    <Text style={styles.imagePreviewHint}>
                      {isWeb ? "Paste or pick another to replace" : "Tap send to ask about it"}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.imageRemoveBtn}
                    onPress={() => setPendingImage(null)}
                  >
                    <IconSymbol name="xmark" size={14} color="#6b7280" />
                  </TouchableOpacity>
                </View>
              )}

              {/* Input Area */}
              <View style={styles.inputRow}>
                <TouchableOpacity
                  style={styles.attachBtn}
                  onPress={pickImage}
                  disabled={loading || !contextReady}
                >
                  <IconSymbol name="photo" size={18} color="#10b981" />
                </TouchableOpacity>
                <TextInput
                  ref={inputRef}
                  style={styles.input}
                  placeholder={
                    contextReady
                      ? "Ask about the document..."
                      : "Preparing document…"
                  }
                  placeholderTextColor="#374151"
                  value={input}
                  onChangeText={setInput}
                  multiline
                  maxLength={500}
                  editable={contextReady && !loading}
                  onKeyPress={Platform.OS === 'web' ? (e: any) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.shiftKey) {
                      e.preventDefault?.();
                      if (canSend) handleSend();
                    }
                  } : undefined}
                />
                <TouchableOpacity
                  style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
                  onPress={handleSend}
                  disabled={!canSend}
                >
                  {loading ? (
                    <ActivityIndicator size="small" color="#000" />
                  ) : (
                    <IconSymbol name="arrow.up" size={16} color="#000" />
                  )}
                </TouchableOpacity>
              </View>
            </View>
            )}

            {!chatVisible && !viewerOnly && (
              <TouchableOpacity
                style={styles.floatingChatBtn}
                onPress={() => setChatVisible(true)}
                activeOpacity={0.8}
              >
                <IconSymbol name="sparkles" size={20} color="#000000" />
              </TouchableOpacity>
            )}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
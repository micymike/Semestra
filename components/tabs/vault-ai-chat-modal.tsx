// VaultAIChatModal - FIXED
// Bug fix: Chat input was permanently disabled if extractDocumentContext() failed
// because documentContext stayed null and the disabled check required it to be set.
// Fix: track a separate `contextReady` boolean so the UI always unblocks after
// the init attempt, whether or not extraction succeeded. The AI service already
// handles the "no content" case gracefully.

import { IconSymbol } from "@/components/ui/icon-symbol";
import { useAuth } from "@/contexts/auth-context";
import { renderLatex } from "@/lib/latex-renderer";
import {
    extractDocumentContext,
    queryVaultAI
} from "@/lib/vault-ai-service-streaming";
import { useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "@/components/web-view";

interface VaultAIChatModalProps {
  visible: boolean;
  onClose: () => void;
  fileId?: string;
  pdfUrl?: string;
  pdfTitle?: string;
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
  pdfContainer: {
    flex: 0.4,
    backgroundColor: "#020704",
    borderBottomWidth: 1,
    borderBottomColor: "#1c2e27",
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
  const [chatVisible, setChatVisible] = useState(true);

  useEffect(() => {
    if (!visible) return;

    // Reset when modal re-opens
    setChatVisible(true);
    setContextReady(false);
    setDocumentContext(null);
    setMessages([]);
    setInput("");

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
  }, [visible, fileId, pdfUrl, pdfTitle]);

  const handleSend = async () => {
    if (!input.trim() || loading || !contextReady) return;

    const userMessage = input.trim();
    setInput("");
    setLoading(true);

    setMessages((prev) => [...prev, { sender: "user", text: userMessage }]);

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

      const aiResponse = await queryVaultAI(userMessage, ctx, conversationHistory, fileId);
      
      console.log("[VaultAI] AI Response:", aiResponse);
      console.log("[VaultAI] Full conversation history:", [...conversationHistory, { role: "user", content: userMessage }, { role: "assistant", content: aiResponse }]);

      setMessages((prev) => [...prev, { sender: "ai", text: aiResponse }]);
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
    setDocumentContext(null);
    setContextReady(false);
    onClose();
  };

  // Whether the send button should be active
  const canSend = input.trim().length > 0 && !loading && contextReady;

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      onRequestClose={handleClose}
    >
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView
          behavior="padding"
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
                {pdfTitle || "Vault AI Assistant"}
              </Text>
              <Text style={styles.headerSubtitle}>
                Chat with AI about your document
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setMessages([]);
                setInput("");
              }}
            >
              <IconSymbol name="trash" size={18} color="#374151" />
            </TouchableOpacity>
          </View>

          {/* Extraction status banner */}
          {extracting && (
            <View style={styles.extractingBanner}>
              <ActivityIndicator size="small" color="#10b981" />
              <Text style={styles.extractingText}>Reading document…</Text>
            </View>
          )}

          {/* Split View Container */}
          <View style={styles.splitContainer}>
            {/* PDF Viewer (flex: 1 when chat hidden, 0.4 when visible) */}
            <View style={[styles.pdfContainer, !chatVisible && styles.pdfContainerFull]}>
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

            {/* Chat Interface (Bottom 60%) */}
            {chatVisible && (
            <View style={styles.chatContainer}>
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
                      <Text
                        style={[
                          styles.bubbleText,
                          msg.sender === "user" && styles.bubbleTextUser,
                        ]}
                      >
                        {renderLatex(msg.text)}
                      </Text>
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

              {/* Input Area */}
              <View style={styles.inputRow}>
                <TextInput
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
                  editable={contextReady && !loading}  // FIX: no longer requires documentContext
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

            {!chatVisible && (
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
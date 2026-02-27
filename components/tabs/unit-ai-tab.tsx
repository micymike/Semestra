import { useAuth } from '@/contexts/auth-context';
import { queryAI } from '@/lib/services/ai-service';
import { supabase } from '@/lib/supabase-client';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import {
    Animated,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';

interface Message {
  role: 'user' | 'ai';
  content: string;
  timestamp: Date;
}

function TypingDots() {
  const dot1 = useRef(new Animated.Value(0.3)).current;
  const dot2 = useRef(new Animated.Value(0.3)).current;
  const dot3 = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const pulse = (dot: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(dot, { toValue: 1, duration: 400, delay, useNativeDriver: true }),
          Animated.timing(dot, { toValue: 0.3, duration: 400, useNativeDriver: true }),
          Animated.delay(400),
        ])
      );
    const a1 = pulse(dot1, 0);
    const a2 = pulse(dot2, 150);
    const a3 = pulse(dot3, 300);
    a1.start(); a2.start(); a3.start();
    return () => { a1.stop(); a2.stop(); a3.stop(); };
  }, []);

  return (
    <View style={typingStyles.wrap}>
      {[dot1, dot2, dot3].map((dot, i) => (
        <Animated.View key={i} style={[typingStyles.dot, { opacity: dot }]} />
      ))}
    </View>
  );
}

export function UnitAITab({ unitId, unitName }: { unitId: string; unitName: string }) {
  const { user } = useAuth();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [unitFiles, setUnitFiles] = useState<any[]>([]);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    // Initial welcome message
    setMessages([
      {
        role: 'ai',
        content: `Hi! I'm your AI assistant for ${unitName}. I can help you summarize notes, check deadlines, or explain concepts. What's on your mind?`,
        timestamp: new Date()
      }
    ]);
    
    // Fetch unit files for tagging
    const fetchFiles = async () => {
      const { data } = await supabase
        .from('files')
        .select('id, title')
        .eq('unit_id', unitId);
      if (data) setUnitFiles(data.map((f: any) => ({ label: `@${f.title}`, id: f.id })));
    };
    fetchFiles();
  }, [unitId, unitName]);

  const updateSuggestions = (text: string) => {
    const atIndex = text.lastIndexOf('@');
    if (atIndex !== -1) {
      const query = text.slice(atIndex + 1).toLowerCase();
      const filtered = unitFiles
        .filter((f: any) => f.label.toLowerCase().includes(query))
        .map((f: any) => f.label);
      setSuggestions(filtered.slice(0, 5));
    } else {
      setSuggestions([]);
    }
  };

  const applySuggestion = (suggestion: string) => {
    const atIndex = input.lastIndexOf('@');
    const newText = input.slice(0, atIndex) + suggestion + ' ';
    setInput(newText);
    setSuggestions([]);
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText || input).trim();
    if (!text || isLoading) return;

    const userMsg: Message = { role: 'user', content: text, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setSuggestions([]);
    setIsLoading(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      // 1. Context Gathering
      let extraContext: any = {};
      
      // Check for deadline/announcement queries
      if (text.toLowerCase().includes('deadline') || text.toLowerCase().includes('when is') || text.toLowerCase().includes('missed') || text.toLowerCase().includes('announcement')) {
        const { data: announcements } = await supabase
          .from('announcements')
          .select('*')
          .eq('unit_id', unitId)
          .order('created_at', { ascending: false })
          .limit(10);
        extraContext.announcements = announcements;
      }

      // Check for tagged files (RAG)
      const taggedFiles = unitFiles.filter((f: any) => text.includes(f.label));
      if (taggedFiles.length > 0) {
        const { data: embeddings } = await supabase
          .from('document_embeddings')
          .select('chunk_text')
          .in('file_id', taggedFiles.map((f: any) => f.id))
          .limit(5);
        if (embeddings) {
          extraContext.retrievedContext = embeddings.map((e: any) => e.chunk_text).join('\n---\n');
        }
      }

      // 2. Query AI
      const aiResponse = await queryAI(text, {
        unitId,
        unitName,
        conversationHistory: messages.slice(-5).map(m => ({ 
          role: m.role === 'user' ? 'user' : 'assistant', 
          content: m.content 
        })),
        ...extraContext
      });

      setMessages(prev => [...prev, { role: 'ai', content: aiResponse, timestamp: new Date() }]);
    } catch (error) {
      console.error('Unit AI error:', error);
      setMessages(prev => [...prev, { 
        role: 'ai', 
        content: "Oops! I hit a snag. But don't worry, you're doing great! Can we try that again?", 
        timestamp: new Date() 
      }]);
    } finally {
      setIsLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  return (
    <KeyboardAvoidingView 
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
      style={styles.container}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 80 : 0}
    >
      <LinearGradient colors={['#000000', '#064e3b', '#000000']} style={styles.gradient}>
        <ScrollView 
          ref={scrollRef}
          style={styles.chatScroll}
          contentContainerStyle={styles.chatContent}
          showsVerticalScrollIndicator={false}
        >
          {messages.map((msg, i) => (
            <View key={i} style={[styles.messageRow, msg.role === 'user' ? styles.messageRowUser : styles.messageRowAI]}>
              {msg.role === 'ai' && (
                <View style={styles.aiAvatar}>
                  <Text style={styles.aiAvatarText}>◉</Text>
                </View>
              )}
              <View style={[styles.bubble, msg.role === 'user' ? styles.bubbleUser : styles.bubbleAI]}>
                <Text style={[styles.bubbleText, msg.role === 'user' && styles.bubbleTextUser]}>
                  {msg.content}
                </Text>
                <Text style={styles.bubbleTime}>
                  {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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

        {/* Dynamic Suggestions */}
        {suggestions.length > 0 && (
          <View style={styles.suggestBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.suggestContent}>
              {suggestions.map((s, i) => (
                <TouchableOpacity key={i} style={styles.suggestChip} onPress={() => applySuggestion(s)}>
                  <Text style={styles.suggestText}>{s}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Input area */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            placeholder="Ask anything about this unit..."
            placeholderTextColor="#444"
            value={input}
            onChangeText={(t) => { setInput(t); updateSuggestions(t); }}
            multiline
          />
          <TouchableOpacity 
            style={[styles.sendBtn, (!input.trim() || isLoading) && styles.sendBtnDisabled]}
            disabled={!input.trim() || isLoading}
            onPress={() => sendMessage()}
          >
            <Text style={styles.sendIcon}>↑</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </KeyboardAvoidingView>
  );
}

const typingStyles = StyleSheet.create({
  wrap: { flexDirection: 'row', gap: 4, alignItems: 'center', paddingVertical: 4 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10b981' },
});

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1 },
  chatScroll: { flex: 1 },
  chatContent: { padding: 16, gap: 12 },
  messageRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  messageRowUser: { justifyContent: 'flex-end' },
  messageRowAI: { justifyContent: 'flex-start' },
  aiAvatar: {
    width: 24, height: 24, borderRadius: 2,
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)',
    alignItems: 'center', justifyContent: 'center',
  },
  aiAvatarText: { fontSize: 10, color: '#10b981' },
  bubble: { maxWidth: '80%', padding: 12, borderRadius: 8 },
  bubbleUser: { backgroundColor: '#10b981' },
  bubbleAI: { backgroundColor: '#0a0a0a', borderWidth: 1, borderColor: '#161616' },
  bubbleText: { fontSize: 13, color: '#e0e0e0', lineHeight: 18 },
  bubbleTextUser: { color: '#000000', fontWeight: '500' },
  bubbleTime: { fontSize: 8, color: 'rgba(255,255,255,0.3)', marginTop: 4, textAlign: 'right' },
  suggestBar: { backgroundColor: '#050505', borderTopWidth: 1, borderTopColor: '#111', paddingVertical: 8 },
  suggestContent: { paddingHorizontal: 16, gap: 8 },
  suggestChip: { backgroundColor: '#0a0a0a', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 4, borderWidth: 1, borderColor: '#10b981' },
  suggestText: { color: '#10b981', fontSize: 11, fontWeight: '600' },
  inputContainer: { 
    flexDirection: 'row', alignItems: 'center', padding: 12, 
    borderTopWidth: 1, borderTopColor: '#111', backgroundColor: '#000' 
  },
  input: {
    flex: 1, backgroundColor: '#080808', color: '#fff', 
    borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8,
    borderWidth: 1, borderColor: '#111', fontSize: 13,
    maxHeight: 100,
  },
  sendBtn: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: '#10b981', marginLeft: 12,
    alignItems: 'center', justifyContent: 'center',
  },
  sendBtnDisabled: { opacity: 0.3 },
  sendIcon: { fontSize: 20, color: '#000', fontWeight: 'bold' },
});

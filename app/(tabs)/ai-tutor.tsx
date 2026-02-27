import { useOnboarding } from '@/contexts/onboarding-context';
import { queryAI } from '@/lib/services/ai-service';
import { supabase } from '@/lib/supabase-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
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
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface AITutorScreenProps {
  unitName?: string;
  unitId?: string;
}

type Message = { role: 'user' | 'ai'; content: string; timestamp: Date };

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

const QUICK_PROMPTS = [
  { icon: '◷', label: 'Missed this week?', text: 'What did I miss this week? Please summarize my recent notifications.' },
  { icon: '◈', label: 'Deadlines', text: 'Show my upcoming deadlines for my units.' },
  { icon: '◉', label: 'Summarise', text: 'Summarise the lecture notes I tagged.' },
  { icon: '◇', label: 'Exam tips', text: 'Give me exam tips and encouragement for this unit.' },
];

// dynamic mention suggestions

export default function AITutorScreen({ unitName, unitId }: AITutorScreenProps) {
  const { selectedCourse } = useOnboarding();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [userUnits, setUserUnits] = useState<any[]>([]);
  const [userFiles, setUserFiles] = useState<any[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [quickPrompts, setQuickPrompts] = useState<any[]>([]);
  const scrollRef = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // Load conversation history on mount
  useEffect(() => {
    const loadHistory = async () => {
      try {
        const stored = await AsyncStorage.getItem('ai_chat_history');
        if (stored) {
          const parsed = JSON.parse(stored);
          setMessages(parsed.map((m: any) => ({ ...m, timestamp: new Date(m.timestamp) })));
        }
      } catch (error) {
        console.error('Failed to load chat history:', error);
      }
    };
    loadHistory();
  }, []);

  // Save conversation history whenever messages change
  useEffect(() => {
    if (messages.length > 0) {
      AsyncStorage.setItem('ai_chat_history', JSON.stringify(messages)).catch(console.error);
    }
  }, [messages]);

  // Load quick suggestions on mount
  useEffect(() => {
    setQuickPrompts(QUICK_PROMPTS);
  }, [unitId, unitName]);

  // Fetch units and files for mentions
  useEffect(() => {
    const fetchData = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Fetch units
      const { data: units } = await supabase
        .from('units')
        .select('id, name, code');
      
      if (units) {
        setUserUnits(units.map((u: any) => ({ id: u.id, label: `@${u.name}`, type: 'unit' })));
      }

      // Fetch files
      const { data: files } = await supabase
        .from('files')
        .select('id, title');
      
      if (files) {
        setUserFiles(files.map((f: any) => ({ id: f.id, label: `@${f.title}`, type: 'file' })));
      }
    };
    fetchData();
  }, []);

  const updateSuggestions = (text: string) => {
    const atIndex = text.lastIndexOf('@');
    if (atIndex !== -1) {
      const query = text.slice(atIndex + 1).toLowerCase();
      const allOptions = [...userUnits, ...userFiles];
      
      const filtered = allOptions
        .filter(opt => opt.label.toLowerCase().includes(query))
        .map(opt => opt.label);
      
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

  const sendMessage = async (text?: string) => {
    const content = (text || input).trim();
    if (!content || isLoading) return;

    const userMsg: Message = { role: 'user', content, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setSuggestions([]);
    setIsLoading(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      console.log('Pushing boundary of intelligence for:', content);
      
      const { data: { user } } = await supabase.auth.getUser();

      // Check for deadline or notification keywords
      let extraContext = {};
      
      if (content.toLowerCase().includes('deadline') || content.toLowerCase().includes('when is')) {
        // Try to find if a unit was mentioned
        const mentionedUnit = userUnits.find(u => content.toLowerCase().includes(u.label.toLowerCase().slice(1)));
        
        let query = supabase.from('announcements').select('*');
        if (mentionedUnit) {
          query = query.eq('unit_id', mentionedUnit.id);
        } else if (unitId) {
          query = query.eq('unit_id', unitId);
        }
        
        const { data: announcements } = await query
          .order('created_at', { ascending: false })
          .limit(10);
        extraContext = { ...extraContext, announcements };
      }

      if (content.toLowerCase().includes('missed') || content.toLowerCase().includes('notification')) {
        const { data: notifications } = await supabase
          .from('announcements') // In this v2 schema, announcements serve as notifications
          .select('*')
          .order('created_at', { ascending: false })
          .limit(15);
        extraContext = { ...extraContext, notifications };
      }

      // Check for tagged files to provide RAG context
      const taggedFiles = userFiles.filter(f => content.includes(f.label));
      if (taggedFiles.length > 0) {
        const { data: embeddings } = await supabase
          .from('document_embeddings')
          .select('chunk_text')
          .in('file_id', taggedFiles.map((f: any) => f.id))
          .limit(5);
        
        if (embeddings) {
          extraContext = { 
            ...extraContext, 
            retrievedContext: embeddings.map((e: any) => e.chunk_text).join('\n---\n') 
          };
        }
      }
      
      const conversationHistory = messages.slice(-10).map(m => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content
      }));
      
      const context = {
        currentUnit: unitId || 'main_dashboard',
        unitName: selectedCourse?.name || 'Main Dashboard',
        courseName: selectedCourse?.name,
        searchScope: ['notifications', 'notes', 'pdfs', 'assignments'],
        conversationHistory,
        ...extraContext
      };
      
      const aiResponse = await queryAI(content, context);
      console.log('AI Response:', aiResponse);
      
      setMessages(prev => [...prev, { 
        role: 'ai', 
        content: aiResponse, 
        timestamp: new Date() 
      }]);
      
    } catch (error) {
      console.error('AI request failed:', error);
      setMessages(prev => [...prev, {
        role: 'ai',
        content: 'Sorry, I encountered an error. Please try again.',
        timestamp: new Date(),
      }]);
    } finally {
      setIsLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#060606', '#030a03']} style={styles.gradient}>
        {/* Header */}
        <View style={[styles.header, { paddingTop: 16 + insets.top }]}>
          <View style={styles.headerLeft}>
            <View style={styles.aiBadge}>
              <Text style={styles.aiBadgeText}>◉ AI TUTOR</Text>
            </View>
            <Text style={styles.title}>Semestra{'\n'}AI</Text>
            {selectedCourse?.name && (
              <Text style={styles.unitContext}>↳ {selectedCourse.name}</Text>
            )}
          </View>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backButtonText}>←</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.headerDivider} />

        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'} 
          style={styles.body}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
        >
          {/* Chat history */}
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
                  Use @ to mention units or PDFs
                </Text>
              </View>
            )}

            {messages.map((msg, i) => (
              <View
                key={i}
                style={[
                  styles.messageRow,
                  msg.role === 'user' ? styles.messageRowUser : styles.messageRowAI,
                ]}
              >
                {msg.role === 'ai' && (
                  <View style={styles.aiAvatar}>
                    <Text style={styles.aiAvatarText}>◉</Text>
                  </View>
                )}
                <View style={[
                  styles.bubble,
                  msg.role === 'user' ? styles.bubbleUser : styles.bubbleAI,
                ]}>
                  <Text style={[
                    styles.bubbleText,
                    msg.role === 'user' && styles.bubbleTextUser,
                  ]}>
                    {msg.content}
                  </Text>
                  <Text style={styles.bubbleTime}>
                    {msg.timestamp.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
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

          {/* Quick prompts */}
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

          {/* @ Suggestions */}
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

          {/* Input row */}
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder={unitName ? `Ask about ${unitName}...` : 'Ask anything...'}
              placeholderTextColor="#2a2a2a"
              value={input}
              onChangeText={text => { setInput(text); updateSuggestions(text); }}
              multiline
              maxLength={1000}
            />
            <TouchableOpacity
              style={[styles.sendBtn, (!input.trim() || isLoading) && styles.sendBtnDisabled]}
              onPress={() => sendMessage()}
              disabled={!input.trim() || isLoading}
            >
              <LinearGradient
                colors={input.trim() && !isLoading ? ['#10b981', '#059669'] : ['#141414', '#141414']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.sendBtnGradient}
              >
                <Text style={[styles.sendBtnText, (!input.trim() || isLoading) && styles.sendBtnTextDisabled]}>
                  {isLoading ? '◷' : '↑'}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </LinearGradient>
    </View>
  );
}

const typingStyles = StyleSheet.create({
  wrap: { flexDirection: 'row', gap: 4, alignItems: 'center', paddingVertical: 4 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10b981' },
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: {
    flex: 1,
  },

  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 16,
  },
  headerLeft: { flex: 1 },
  backButton: {
    width: 32, height: 32, borderRadius: 2,
    borderWidth: 1, borderColor: '#1e1e1e',
    backgroundColor: '#0a0a0a',
    alignItems: 'center', justifyContent: 'center',
    marginRight: 12,
  },
  backButtonText: {
    fontSize: 16, color: '#10b981', fontWeight: '700',
  },
  aiBadge: {
    alignSelf: 'flex-start',
    borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)',
    paddingHorizontal: 10, paddingVertical: 4, borderRadius: 2, marginBottom: 10,
  },
  aiBadgeText: {
    fontSize: 9, color: '#10b981', fontWeight: '700', letterSpacing: 2.5,
  },
  title: {
    fontSize: 36, fontWeight: '900', color: '#ffffff',
    letterSpacing: -1, lineHeight: 38, marginBottom: 6,
  },
  unitContext: {
    fontSize: 11, color: '#10b981', letterSpacing: 0.5,
    fontWeight: '600',
  },
  headerDivider: {
    height: 1, backgroundColor: '#0f0f0f', marginHorizontal: 20,
  },

  // Body
  body: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
  },

  // Chat
  chatScroll: { flex: 1 },
  chatContent: { paddingBottom: 12, gap: 12 },

  emptyState: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyGlyph: {
    fontSize: 40, color: '#1a1a1a', marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18, fontWeight: '800', color: '#3a3a3a', marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 12, color: '#2a2a2a', letterSpacing: 0.3,
  },

  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  messageRowUser: { justifyContent: 'flex-end' },
  messageRowAI: { justifyContent: 'flex-start' },

  aiAvatar: {
    width: 28, height: 28, borderRadius: 2,
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1, borderColor: 'rgba(16,185,129,0.25)',
    alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  aiAvatarText: { fontSize: 12, color: '#10b981' },

  bubble: {
    maxWidth: '75%', borderRadius: 2, padding: 12,
  },
  bubbleUser: {
    backgroundColor: '#10b981',
  },
  bubbleAI: {
    backgroundColor: '#0a0a0a',
    borderWidth: 1, borderColor: '#161616',
  },
  bubbleText: {
    fontSize: 13, color: '#e0e0e0', lineHeight: 19,
  },
  bubbleTextUser: {
    color: '#000000', fontWeight: '500',
  },
  bubbleTime: {
    fontSize: 9, color: 'rgba(255,255,255,0.2)',
    marginTop: 6, textAlign: 'right',
    letterSpacing: 0.5,
  },

  // Quick prompts
  quickScroll: { marginBottom: 8 },
  quickContent: { gap: 4, paddingRight: 0 },
  quickChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#080808',
    borderWidth: 1, borderColor: '#181818',
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 2,
  },
  quickIcon: { fontSize: 10, color: '#10b981' },
  quickLabel: {
    fontSize: 9, color: '#6a6a6a', fontWeight: '600', letterSpacing: 0.2,
  },

  // Suggestions
  suggestScroll: { marginBottom: 4 },
  suggestContent: { gap: 4, paddingRight: 0 },
  suggestChip: {
    backgroundColor: '#080808',
    borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)',
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 2,
  },
  suggestText: {
    fontSize: 9, color: '#10b981', fontWeight: '600',
  },

  // Input
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#0f0f0f',
  },
  input: {
    flex: 1,
    backgroundColor: '#080808',
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#181818',
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#ffffff',
    fontSize: 13,
    minHeight: 46,
    maxHeight: 120,
    textAlignVertical: 'top',
  },
  sendBtn: {
    width: 46, height: 46, borderRadius: 2, overflow: 'hidden', flexShrink: 0,
  },
  sendBtnDisabled: { opacity: 0.4 },
  sendBtnGradient: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
  },
  sendBtnText: {
    fontSize: 18, color: '#000000', fontWeight: '900',
  },
  sendBtnTextDisabled: {
    color: '#3a3a3a',
  },
});

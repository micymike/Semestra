import { useState, useRef, useEffect } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

interface HelpTopic {
  id: string;
  title: string;
  content: string;
}

interface HelpSection {
  id: string;
  title: string;
  icon: string;
  topics: HelpTopic[];
}

const HELP_SECTIONS: HelpSection[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    icon: '🚀',
    topics: [
      { id: 'create-account', title: 'Creating Your Account', content: '1. Tap "Sign Up" on the welcome screen.\n2. Enter your name, email, and password.\n3. Choose Student or Class Rep.\n4. Verify your email via the confirmation link.\n5. Sign in to enter the app.' },
      { id: 'join-class', title: 'Joining a Class', content: '1. Get the Class Code from your class rep.\n2. Go to Class Mgmt tab.\n3. Tap "Join Class" and enter the code.\n4. You\'ll see all units, materials, and announcements.' },
      { id: 'guest-mode', title: 'Guest Mode', content: 'Explore without signing in:\n• Browse home and study tools\n• Try AI Tutor with limited features\n• Can\'t save progress or join classes\n\nTap "Sign in" to access full features.' },
    ],
  },
  {
    id: 'home',
    title: 'Home Dashboard',
    icon: '🏠',
    topics: [
      { id: 'stats', title: 'Your Stats', content: 'The home screen shows Active Units and Study Materials count. Pull down to refresh.' },
      { id: 'activity-feed', title: 'Activity Feed', content: 'See recent announcements, new materials, and assignment deadlines from your classes.' },
      { id: 'quick-actions', title: 'Quick Actions', content: 'Three shortcut cards: Class management, Study hub, and Explore courses. Use the tab bar to navigate.' },
    ],
  },
  {
    id: 'class-mgmt',
    title: 'Class Management',
    icon: '📚',
    topics: [
      { id: 'create-class', title: 'Creating a Class', content: 'Class reps: Go to Class Mgmt → "Create Class" → search for your course → enter details → share the generated Class Code with students.' },
      { id: 'manage-units', title: 'Managing Units', content: 'Units are subjects within a class. Class reps can add units, upload materials, post announcements, and set deadlines. Students can view and download materials.' },
      { id: 'import-units', title: 'Importing Units', content: 'Class reps can bulk-import from a syllabus: tap "Import Units" → photo of syllabus → AI extracts units → confirm.' },
    ],
  },
  {
    id: 'study-hub',
    title: 'Study Hub',
    icon: '✨',
    topics: [
      { id: 'flashcards', title: 'Flashcards', content: 'Go to Study Hub → Flashcards → select notes → AI generates cards → flip and mark Known/Review → see your score. Supports LaTeX for math.' },
      { id: 'quizzes', title: 'Quizzes', content: 'Study Hub → Quiz → select a unit → AI creates MCQ and short-answer questions → get instant feedback → see your final score.' },
      { id: 'study-timer', title: 'Study Timer', content: 'Built-in Pomodoro: 25 min study, 5 min break, repeat. After 4 cycles, 15-min break. Tracks total study time.' },
    ],
  },
  {
    id: 'ai-tutor',
    title: 'AI Tutor',
    icon: '🤖',
    topics: [
      { id: 'chat-tutor', title: 'Chatting with AI', content: 'Tap AI Tutor tab → type any question → get detailed explanations with examples. Uses your enrolled units and notes as context. Supports photo problem-solving.' },
      { id: 'guided-learning', title: 'Guided Learning', content: 'Structured Socratic mode: enter a topic → AI walks you through concepts, practice questions, evaluation, and summary. Great for learning new topics.' },
      { id: 'ai-context', title: 'AI & Your Materials', content: 'The AI reads your uploaded notes for course-specific answers. More materials = better answers. Renders LaTeX equations properly.' },
    ],
  },
  {
    id: 'materials',
    title: 'Materials & Downloads',
    icon: '📎',
    topics: [
      { id: 'view-materials', title: 'Viewing Materials', content: 'Class Mgmt → your class → unit → Materials tab → tap to preview, tap download icon to save offline.' },
      { id: 'vault', title: 'The Vault', content: 'Personal offline storage: downloaded materials, your uploads, organized by unit. Available without internet.' },
      { id: 'offline', title: 'Offline Mode', content: 'View cached materials, flashcards, and stats offline. AI Tutor, joining classes, and uploading require internet.' },
    ],
  },
  {
    id: 'progress',
    title: 'Progress & Reminders',
    icon: '📊',
    topics: [
      { id: 'progress-dashboard', title: 'Progress Dashboard', content: 'Track study streaks, weekly activity, deck mastery, and exam history. Updates in real-time as you study.' },
      { id: 'study-reminders', title: 'Study Reminders', content: 'Daily notifications at 4 PM. Manage in Account → Notification Settings.' },
    ],
  },
  {
    id: 'account',
    title: 'Account & Settings',
    icon: '⚙️',
    topics: [
      { id: 'edit-profile', title: 'Editing Profile', content: 'Account tab → Edit Profile → update name, photo, contact info → Save.' },
      { id: 'referrals', title: 'Share & Earn', content: 'Account → Share & Earn → share your referral code → earn rewards when friends sign up.' },
      { id: 'change-class', title: 'Switching Classes', content: 'Class Mgmt → "Join Class" with a new code, or leave a class via its settings. Vault files are not affected.' },
    ],
  },
];

type ChatMessage = {
  id: number;
  from: 'bot' | 'user';
  text: string;
  chips?: { label: string; action: () => void }[];
};

let msgId = 0;

export function FloatingHelpButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const scrollRef = useRef<ScrollView>(null);
  const router = useRouter();

  const addMessage = (msg: Omit<ChatMessage, 'id'>) => {
    setMessages(prev => [...prev, { ...msg, id: ++msgId }]);
  };

  const showCategories = () => {
    addMessage({
      from: 'bot',
      text: 'What would you like to know about?',
      chips: HELP_SECTIONS.map(s => ({
        label: `${s.icon} ${s.title}`,
        action: () => selectCategory(s),
      })),
    });
  };

  const selectCategory = (section: HelpSection) => {
    addMessage({ from: 'user', text: section.title });
    addMessage({
      from: 'bot',
      text: `Here are some topics about ${section.title}:`,
      chips: section.topics.map(t => ({
        label: t.title,
        action: () => selectTopic(section, t),
      })),
    });
  };

  const selectTopic = (section: HelpSection, topic: HelpTopic) => {
    addMessage({ from: 'user', text: topic.title });
    addMessage({ from: 'bot', text: topic.content });
    addMessage({
      from: 'bot',
      text: 'Anything else?',
      chips: [
        { label: `📚 More on ${section.title}`, action: () => selectCategory(section) },
        { label: '🏠 All categories', action: showCategories },
        { label: '⚙️ Go to Settings', action: () => { handleClose(); router.push('/(tabs)/settings'); } },
      ],
    });
  };

  const handleOpen = () => {
    setIsOpen(true);
    if (messages.length === 0) {
      addMessage({ from: 'bot', text: "Hi! I'm Semestra Bot. New here? Start with Getting Started below — or pick any topic." });
      showCategories();
    }
  };

  const handleClose = () => {
    setIsOpen(false);
  };

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [messages, isOpen]);

  return (
    <>
      <View style={styles.container}>
        <TouchableOpacity style={styles.helpButton} onPress={handleOpen} activeOpacity={0.8} accessibilityLabel="How to use Semestra">
          <Ionicons name="help-circle" size={22} color="#FFFFFF" />
          <Text style={styles.helpButtonLabel}>How to use Semestra</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={isOpen} transparent animationType="fade" presentationStyle="overFullScreen" onRequestClose={handleClose}>
        <View style={styles.overlay}>
          <View style={styles.card}>
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.avatar}>
                <Ionicons name="sparkles" size={18} color="#0F766E" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.botName}>Semestra Bot</Text>
                <Text style={styles.botStatus}>Online — here to help</Text>
              </View>
              <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color="#4B5563" />
              </TouchableOpacity>
            </View>

            {/* Chat area */}
            <ScrollView
              ref={scrollRef}
              style={styles.chatArea}
              contentContainerStyle={styles.chatContent}
            >
              {messages.map(msg => (
                <View key={msg.id} style={msg.from === 'bot' ? styles.botRow : styles.userRow}>
                  <View style={msg.from === 'bot' ? styles.botBubble : styles.userBubble}>
                    <Text style={msg.from === 'bot' ? styles.botText : styles.userText}>{msg.text}</Text>
                  </View>
                  {msg.chips && (
                    <View style={styles.chipsRow}>
                      {msg.chips.map((chip, i) => (
                        <TouchableOpacity
                          key={i}
                          style={styles.chip}
                          onPress={chip.action}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.chipText}>{chip.label}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}

const EM = '#14B8A6';

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    zIndex: 9998,
  },
  helpButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: 'rgba(16, 185, 129, 0.9)',
    justifyContent: 'center',
    shadowColor: '#14B8A6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  helpButtonLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 480,
    height: '80%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#99F6E4',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#99F6E4',
    gap: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  botName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#11181C',
  },
  botStatus: {
    fontSize: 11,
    color: EM,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F9FAFB',
  },
  chatArea: {
    flex: 1,
  },
  chatContent: {
    padding: 16,
    paddingBottom: 24,
    gap: 12,
  },
  botRow: {
    alignItems: 'flex-start',
  },
  userRow: {
    alignItems: 'flex-end',
  },
  botBubble: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 16,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '85%',
  },
  userBubble: {
    backgroundColor: '#F9FAFB',
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '85%',
  },
  botText: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 20,
  },
  userText: {
    fontSize: 13,
    color: '#11181C',
    fontWeight: '600',
    lineHeight: 20,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  chip: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipText: {
    fontSize: 12,
    color: EM,
    fontWeight: '600',
  },
});

export default FloatingHelpButton;

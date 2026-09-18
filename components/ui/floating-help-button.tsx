import { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';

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
      {
        id: 'create-account',
        title: 'Creating Your Account',
        content:
          '1. Open Semestra and tap "Sign Up" on the welcome screen.\n\n2. Enter your full name, email address, and a secure password.\n\n3. Choose your role:\n   • Student — Join classes, study with AI, track progress.\n   • Class Rep — Create and manage classes, upload materials, post announcements.\n\n4. Verify your email via the confirmation link sent to your inbox.\n\n5. Sign in with your email and password to enter the app.',
      },
      {
        id: 'join-class',
        title: 'Joining a Class',
        content:
          'As a student, you join a class using a Class Code from your class rep.\n\n1. Get the Class Code from your class rep (e.g. "CS101-XYZ").\n\n2. Open the app and go to Class Mgmt tab.\n\n3. Tap "Join Class" and enter the code.\n\n4. Once joined, you\'ll see all units, materials, announcements, and assignments for that class.\n\n5. You can join multiple classes if you\'re taking units across different courses.',
      },
      {
        id: 'guest-mode',
        title: 'Guest Mode',
        content:
          'You can explore Semestra without signing in using Guest Mode.\n\n• Browse the home screen and study tools.\n• Try the AI Tutor with limited features.\n• You cannot save progress, join classes, or upload materials in guest mode.\n\nTo access full features, tap "Sign in" in the green banner at the top and create an account or log in.',
      },
    ],
  },
  {
    id: 'home',
    title: 'Home Dashboard',
    icon: '🏠',
    topics: [
      {
        id: 'stats',
        title: 'Understanding Your Stats',
        content:
          'The home screen shows three key stats:\n\n• Active Units — The number of units you\'re currently enrolled in.\n• Study Materials — Total files uploaded across all your units.\n• Due Soon — Assignments with deadlines in the next 7 days.\n\nPull down on the home screen to refresh these numbers and update your activity feed.',
      },
      {
        id: 'activity-feed',
        title: 'Activity Feed',
        content:
          'Below your stats, the Activity Feed shows recent updates from your classes:\n\n• New announcements from your class rep.\n• Newly uploaded materials or notes.\n• Assignment deadlines approaching.\n\nTap any activity item to jump directly to the relevant unit or announcement.',
      },
      {
        id: 'quick-actions',
        title: 'Quick Actions',
        content:
          'The home screen has shortcuts to common tasks:\n\n• Tap "Study" to jump to the Study Hub and start flashcards or quizzes.\n• Tap "AI Tutor" to open the AI chat tutor.\n• Tap any unit card to view its materials and details.\n\nUse the bottom tab bar to navigate between Home, Class Mgmt, Study Hub, AI Tutor, and Account.',
      },
    ],
  },
  {
    id: 'class-mgmt',
    title: 'Class Management',
    icon: '📚',
    topics: [
      {
        id: 'create-class',
        title: 'Creating a Class (Class Reps)',
        content:
          'If you\'re a class rep, you can create and manage classes:\n\n1. Go to Class Mgmt tab and tap "Create Class".\n\n2. Search for your course (e.g. "Computer Science"). If it doesn\'t exist, you can create a custom course.\n\n3. Enter the class year/semester and a description.\n\n4. A unique Class Code is generated automatically (e.g. "CS101-A3X7").\n\n5. Share this code with your students so they can join.\n\n6. Once created, you can add units, upload materials, post announcements, and manage enrollments.',
      },
      {
        id: 'manage-units',
        title: 'Managing Units',
        content:
          'Units are individual subjects within a class (e.g. "Data Structures", "Calculus").\n\nAs a class rep:\n• Tap your class to view its units.\n• Tap "Add Unit" to create a new unit with a name and code.\n• Upload materials (PDFs, images, notes) to each unit.\n• Post announcements that all enrolled students will see.\n• Set assignment deadlines.\n\nAs a student:\n• Tap any unit to view its materials and download them.\n• Check announcements for important updates.',
      },
      {
        id: 'import-units',
        title: 'Importing Units from a Syllabus',
        content:
          'Class reps can bulk-import units from a syllabus or course outline:\n\n1. In your class, tap "Import Units".\n\n2. Take a clear photo or screenshot of your syllabus document.\n\n3. The AI will scan the image and extract unit names and codes.\n\n4. Review the detected units and edit any errors.\n\n5. Tap "Confirm" to add all units at once.\n\nTip: For PDFs, screenshot the relevant page first, then upload the image.',
      },
    ],
  },
  {
    id: 'study-hub',
    title: 'Study Hub',
    icon: '✨',
    topics: [
      {
        id: 'flashcards',
        title: 'Flashcards',
        content:
          'Turn your notes into interactive flashcards:\n\n1. Go to Study Hub and tap "Flashcards".\n\n2. Select a unit or choose specific notes to study from.\n\n3. Choose how many cards (5–10) you want in the session.\n\n4. The AI generates flashcards from your materials — each card has a question and answer.\n\n5. Swipe or tap to flip cards. Mark each as "Known" or "Review".\n\n6. At the end, see your score and which cards need more practice.\n\nFlashcards support LaTeX formatting for math and science equations.',
      },
      {
        id: 'quizzes',
        title: 'Quizzes',
        content:
          'Test your knowledge with AI-generated quizzes:\n\n1. In Study Hub, tap "Quiz".\n\n2. Select a unit or topic to quiz yourself on.\n\n3. The AI creates multiple-choice and short-answer questions from your materials.\n\n4. Answer each question and get instant feedback with explanations.\n\n5. See your final score and review incorrect answers.\n\nQuizzes adapt to your materials — the more notes uploaded, the better the questions.',
      },
      {
        id: 'study-timer',
        title: 'Study Timer (Pomodoro)',
        content:
          'Use the built-in Pomodoro timer to stay focused:\n\n1. Tap the study timer icon on the home or unit dashboard.\n\n2. The default cycle is 25 minutes of study, 5 minute break, then repeat.\n\n3. After 4 study cycles, you get a longer 15-minute break.\n\n4. The timer tracks your total study time per session.\n\n5. Use it alongside flashcards or quizzes for structured study sessions.',
      },
    ],
  },
  {
    id: 'ai-tutor',
    title: 'AI Tutor',
    icon: '🤖',
    topics: [
      {
        id: 'chat-tutor',
        title: 'Chatting with the AI Tutor',
        content:
          'The AI Tutor is your personal study assistant available 24/7:\n\n1. Tap the "AI Tutor" tab in the bottom bar.\n\n2. Type any question about your coursework, concepts, or homework.\n\n3. The AI responds with detailed explanations, examples, and step-by-step solutions.\n\n4. It uses your enrolled units and uploaded notes as context — so answers are specific to your courses.\n\n5. You can also take a photo of a problem and ask the AI to solve it (vision mode).\n\n6. Your chat history is saved automatically.',
      },
      {
        id: 'guided-learning',
        title: 'Guided Learning Mode',
        content:
          'Guided Learning is a structured Socratic tutoring mode:\n\n1. In the AI Tutor, tap "Guided Learning".\n\n2. Enter the topic you want to learn (e.g. "Binary Search Trees").\n\n3. The AI walks you through the topic in phases:\n   • Concept introduction\n   • Guided practice questions\n   • Evaluation of your answers\n   • Summary and next steps\n\n4. You must answer each question before moving forward.\n\n5. The AI adapts based on whether your answers are correct or need refinement.\n\nThis mode is ideal for learning new topics from scratch.',
      },
      {
        id: 'ai-context',
        title: 'How the AI Uses Your Materials',
        content:
          'The AI Tutor is most powerful when it has context about your courses:\n\n• It reads your uploaded notes and materials to give course-specific answers.\n• It knows which units you\'re enrolled in and tailors explanations accordingly.\n• For math and science, it renders LaTeX equations properly.\n• In guest mode, the AI gives general guidance without your personal context.\n\nTip: The more materials uploaded to your units, the better the AI\'s answers become.',
      },
    ],
  },
  {
    id: 'materials',
    title: 'Materials & Downloads',
    icon: '📎',
    topics: [
      {
        id: 'view-materials',
        title: 'Viewing Unit Materials',
        content:
          'To access materials for a unit:\n\n1. Go to Class Mgmt and tap your class.\n\n2. Tap the unit you want to view.\n\n3. The Materials tab shows all files uploaded by your class rep.\n\n4. Tap any file to preview it within the app.\n\n5. Tap the download icon to save it to your device for offline access.\n\nMaterials include PDFs, images, documents, and notes.',
      },
      {
        id: 'vault',
        title: 'The Vault',
        content:
          'The Vault is your personal offline storage:\n\n• All downloaded materials are saved here for access without internet.\n• Upload your own files to the Vault to keep everything in one place.\n• Organize files by unit or topic.\n• Vault files are available even when you\'re offline.\n\nAccess the Vault from the home screen or Study Hub.',
      },
      {
        id: 'offline',
        title: 'Offline Mode',
        content:
          'Semestra works partially offline:\n\n• View previously downloaded materials and cached data.\n• Review flashcards and quizzes from cached sessions.\n• See your stats and activity feed (from last sync).\n\nWhat requires internet:\n• Joining classes and syncing new materials.\n• AI Tutor (needs server connection).\n• Uploading files or posting announcements.\n\nWhen offline, a yellow banner appears at the top. Pull down to refresh once you\'re back online.',
      },
    ],
  },
  {
    id: 'progress',
    title: 'Progress & Reminders',
    icon: '📊',
    topics: [
      {
        id: 'progress-dashboard',
        title: 'Progress Dashboard',
        content:
          'Track your study habits over time:\n\n1. Open the Progress dashboard from the home screen.\n\n2. View your study streak — consecutive days you\'ve studied.\n\n3. See weekly activity — flashcards completed, quizzes taken, AI chats.\n\n4. Track deck mastery — how well you know each flashcard deck.\n\n5. Use these insights to identify weak areas and plan your study schedule.',
      },
      {
        id: 'study-reminders',
        title: 'Study Reminders',
        content:
          'Semestra sends daily reminders to keep you on track:\n\n• A friendly notification at 4 PM every day prompting you to study.\n• Each reminder has a fun, motivational message.\n• Tap the notification to open the app and start studying.\n\nTo manage notifications:\n• Go to Account → Notification Settings.\n• You can enable or disable study reminders.\n• Make sure notifications are allowed in your device settings.',
      },
    ],
  },
  {
    id: 'account',
    title: 'Account & Settings',
    icon: '⚙️',
    topics: [
      {
        id: 'edit-profile',
        title: 'Editing Your Profile',
        content:
          'To update your personal information:\n\n1. Go to the Account tab.\n\n2. Tap your profile icon or "Edit Profile".\n\n3. Update your name, profile photo, and contact info.\n\n4. To change your photo, tap the avatar and choose from your gallery or take a new photo.\n\n5. Tap "Save" to apply changes.\n\nYour profile helps your class rep and classmates identify you.',
      },
      {
        id: 'referrals',
        title: 'Share & Earn (Referrals)',
        content:
          'Invite friends to Semestra and earn rewards:\n\n1. Go to Account → Share & Earn.\n\n2. Your unique referral code is displayed (e.g. "SEM-ABC123").\n\n3. Tap "Share" to send your code via WhatsApp, SMS, or social media.\n\n4. When someone signs up using your code, they appear in your referral list.\n\n5. Track your total referrals and any rewards earned.\n\n6. The progress bar shows your progress toward referral milestones.',
      },
      {
        id: 'change-class',
        title: 'Switching or Leaving a Class',
        content:
          'If you need to change your class or course:\n\n1. Go to Class Mgmt.\n\n2. Tap "Switch" on your current class card to view other enrolled classes.\n\n3. To join a new class, tap "Join Class" and enter the new Class Code.\n\n4. To leave a class, tap the class settings and select "Leave Class".\n\nNote: Leaving a class removes access to its materials and announcements. Your downloaded files in the Vault are not affected.',
      },
    ],
  },
];

export function FloatingHelpButton() {
  const [isOpen, setIsOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<HelpSection | null>(null);
  const [activeTopic, setActiveTopic] = useState<HelpTopic | null>(null);
  const router = useRouter();

  const handleClose = () => {
    setIsOpen(false);
    setActiveSection(null);
    setActiveTopic(null);
  };

  return (
    <>
      <View style={styles.container}>
        <TouchableOpacity
          style={styles.helpButton}
          onPress={() => setIsOpen(true)}
          activeOpacity={0.8}
        >
          <Text style={styles.helpIcon}>?</Text>
        </TouchableOpacity>
      </View>

      <Modal
        visible={isOpen}
        animationType="slide"
        presentationStyle="overFullScreen"
        onRequestClose={handleClose}
      >
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={handleClose} style={styles.closeHit}>
              <Text style={styles.closeX}>✕</Text>
            </TouchableOpacity>
            <Text style={styles.modalTitle}>
              {activeTopic ? activeTopic.title : activeSection ? activeSection.title : 'Semestra Guide'}
            </Text>
            <View style={styles.closeHit} />
          </View>

          <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent}>
            {!activeSection && !activeTopic && (
              <>
                <Text style={styles.intro}>
                  Welcome to Semestra! This guide covers everything you need to know.
                  Tap a category to explore its topics.
                </Text>
                {HELP_SECTIONS.map((section) => (
                  <TouchableOpacity
                    key={section.id}
                    style={styles.sectionCard}
                    onPress={() => setActiveSection(section)}
                  >
                    <Text style={styles.sectionIcon}>{section.icon}</Text>
                    <View style={styles.sectionText}>
                      <Text style={styles.sectionTitle}>{section.title}</Text>
                      <Text style={styles.sectionCount}>
                        {section.topics.length} topic{section.topics.length > 1 ? 's' : ''}
                      </Text>
                    </View>
                    <Text style={styles.sectionArrow}>→</Text>
                  </TouchableOpacity>
                ))}
              </>
            )}

            {activeSection && !activeTopic && (
              <>
                <TouchableOpacity
                  style={styles.backRow}
                  onPress={() => setActiveSection(null)}
                >
                  <Text style={styles.backText}>← All Categories</Text>
                </TouchableOpacity>
                {activeSection.topics.map((topic) => (
                  <TouchableOpacity
                    key={topic.id}
                    style={styles.topicCard}
                    onPress={() => setActiveTopic(topic)}
                  >
                    <Text style={styles.topicTitle}>{topic.title}</Text>
                    <Text style={styles.topicArrow}>→</Text>
                  </TouchableOpacity>
                ))}
              </>
            )}

            {activeTopic && (
              <>
                <TouchableOpacity
                  style={styles.backRow}
                  onPress={() => setActiveTopic(null)}
                >
                  <Text style={styles.backText}>← {activeSection?.title}</Text>
                </TouchableOpacity>
                <Text style={styles.topicContent}>{activeTopic.content}</Text>
              </>
            )}
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity
              style={styles.footerBtn}
              onPress={() => {
                handleClose();
                router.push('/(tabs)/settings');
              }}
            >
              <Text style={styles.footerBtnText}>Go to Settings</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const EM = '#10b981';

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    zIndex: 9998,
  },
  helpButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(16, 185, 129, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  helpIcon: {
    fontSize: 22,
    fontWeight: '700',
    color: '#ffffff',
  },
  modalRoot: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 56,
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(16,185,129,0.15)',
  },
  closeHit: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeX: {
    fontSize: 18,
    color: '#6a6a6a',
    fontWeight: '600',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#ffffff',
    flex: 1,
    textAlign: 'center',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 100,
  },
  intro: {
    fontSize: 14,
    color: '#8a8a8a',
    lineHeight: 22,
    marginBottom: 24,
  },
  sectionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#141414',
    padding: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    marginBottom: 10,
  },
  sectionIcon: {
    fontSize: 24,
    marginRight: 14,
  },
  sectionText: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#e0e0e0',
  },
  sectionCount: {
    fontSize: 12,
    color: '#6a6a6a',
    marginTop: 2,
  },
  sectionArrow: {
    fontSize: 18,
    color: EM,
  },
  backRow: {
    marginBottom: 16,
    paddingVertical: 4,
  },
  backText: {
    fontSize: 14,
    color: EM,
    fontWeight: '600',
  },
  topicCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#141414',
    padding: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    marginBottom: 8,
  },
  topicTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#d0d0d0',
    flex: 1,
  },
  topicArrow: {
    fontSize: 16,
    color: EM,
  },
  topicContent: {
    fontSize: 14,
    color: '#b0b0b0',
    lineHeight: 24,
  },
  modalFooter: {
    padding: 16,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  footerBtn: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  footerBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: EM,
  },
});

export default FloatingHelpButton;

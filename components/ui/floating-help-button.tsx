import { useRef, useState } from 'react';
import {
  Modal,
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { IconSymbol } from './ui/icon-symbol';
import { useRouter } from 'expo-router';

interface HelpItem {
  id: string;
  title: string;
  content: string;
}

const SCREEN_GUIDES: Record<string, HelpItem[]> = {
  default: [
    {
      id: 'stats',
      title: 'My Stats',
      content: 'Your active units and study materials are counted from the units you\'re enrolled in. Pull down to refresh.',
    },
    {
      id: 'activity',
      title: 'Activity Feed',
      content: 'Recent announcements and updates from your enrolled units appear here.',
    },
  ],
  'index': [
    {
      id: 'home-stats',
      title: 'Stats Explained',
      content: 'Active Units = units you\'re enrolled in.\nStudy Materials = files uploaded to your units.\nDue Soon = assignments due in the next 7 days.',
    },
    {
      id: 'refresh',
      title: 'Refresh Data',
      content: 'Pull down on the main screen to refresh your data. This updates your stats and activities.',
    },
    {
      id: 'switch-course',
      title: 'Switch Course',
      content: 'Tap "SWITCH" on your course card to view or change your enrolled class.',
    },
  ],
  'units': [
    {
      id: 'units-guide',
      title: 'Units',
      content: 'Units are individual courses within your class. Tap a unit to view materials, assignments, and announcements.',
    },
  ],
  'vault': [
    {
      id: 'vault-guide',
      title: 'Vault',
      content: 'The Vault stores all your study materials in one place. Upload files to access them offline.',
    },
  ],
  'bulletin': [
    {
      id: 'bulletin-guide',
      title: 'Bulletin',
      content: 'Bulletin is your class noticeboard. Check here for important announcements from your class rep.',
    },
  ],
  'commons': [
    {
      id: 'commons-guide',
      title: 'Commons',
      content: 'Commons is a shared space for all classes in your course. Connect with students across years.',
    },
  ],
};

interface FloatingHelpButtonProps {
  screenKey?: string;
}

export function FloatingHelpButton({ screenKey = 'default' }: FloatingHelpButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedHelp, setSelectedHelp] = useState<HelpItem | null>(null);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const router = useRouter();

  const helpItems = SCREEN_GUIDES[screenKey] || SCREEN_GUIDES.default;

  const handlePress = () => {
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: 0.9,
        duration: 80,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 80,
        useNativeDriver: true,
      }),
    ]).start();

    setIsOpen(true);
  };

  const handleSelectHelp = (item: HelpItem) => {
    setSelectedHelp(item);
  };

  const handleClose = () => {
    setIsOpen(false);
    setSelectedHelp(null);
  };

  const handleContactSupport = () => {
    handleClose();
    router.push('/settings');
  };

  const handleSelectSettingsGuide = (item: HelpItem) => {
    setSelectedHelp(item);
  };

  const handleGoToSettings = () => {
    handleClose();
    router.push('/settings');
  };

  const settingsGuides = [
    {
      id: 'profile',
      title: 'Update Profile',
      content: 'Change your name, profile picture, and contact info in your user profile. Tap your profile icon at the top to edit.',
    },
    {
      id: 'notifications',
      title: 'Notification Settings',
      content: 'Control how you receive alerts - push notifications, email, and in-app notices.',
    },
    {
      id: 'course',
      title: 'Change Course/Class',
      content: 'Switch to a different class or course if you transferred or changed programs.',
    },
    {
      id: 'theme',
      title: 'Appearance',
      content: 'Toggle between light and dark theme, customize the app look.',
    },
    {
      id: 'about',
      title: 'About & Help',
      content: 'App version, terms of service, privacy policy, and contact information.',
    },
  ];

  return (
    <>
      <View style={styles.container}>
        <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
          <TouchableOpacity
            style={styles.helpButton}
            onPress={handlePress}
            activeOpacity={0.8}
          >
            <Text style={styles.helpIcon}>?</Text>
          </TouchableOpacity>
        </Animated.View>
      </View>

      <Modal
        visible={isOpen}
        animationType="slide"
        presentationStyle="overFullScreen"
        onRequestClose={handleClose}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {selectedHelp ? (
              <>
                <TouchableOpacity
                  style={styles.backButton}
                  onPress={() => setSelectedHelp(null)}
                >
                  <Text style={styles.backButtonText}>← Back</Text>
                </TouchableOpacity>
                <Text style={styles.helpTitle}>{selectedHelp.title}</Text>
                <Text style={styles.helpContent}>{selectedHelp.content}</Text>
              </>
            ) : (
              <>
                <Text style={styles.modalTitle}>How can I help?</Text>
                <Text style={styles.modalSubtitle}>
                  Tap a topic below for quick guidance
                </Text>
                
                <View style={styles.helpList}>
                  {helpItems.map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={styles.helpItem}
                      onPress={() => handleSelectHelp(item)}
                    >
                      <Text style={styles.helpItemTitle}>{item.title}</Text>
                      <Text style={styles.helpItemArrow}>→</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={styles.supportButton}
                  onPress={() => setSelectedHelp({ id: 'settings', title: 'Settings Guide', content: '' } as HelpItem)}
                >
                  <Text style={styles.supportButtonText}>
                    Settings Guide
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.supportButton}
                  onPress={handleContactSupport}
                >
                  <Text style={styles.supportButtonText}>
                    Go to Settings
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.closeButton}
                  onPress={handleClose}
                >
                  <Text style={styles.closeButtonText}>Close</Text>
                </TouchableOpacity>
              </>
            )}

            {/* Show settings guides if settings guide is selected */}
            {selectedHelp?.id === 'settings' && (
              <>
                <TouchableOpacity
                  style={styles.backButton}
                  onPress={() => setSelectedHelp(null)}
                >
                  <Text style={styles.backButtonText}>← Back to Help</Text>
                </TouchableOpacity>
                <Text style={styles.helpTitle}>Settings Guide</Text>
                <Text style={styles.helpContent}>
                  Here's what you can find in Settings. Tap a topic to learn more or go directly to that setting.
                </Text>
                
                <View style={styles.helpList}>
                  {settingsGuides.map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={styles.helpItem}
                      onPress={() => handleSelectSettingsGuide(item)}
                    >
                      <Text style={styles.helpItemTitle}>{item.title}</Text>
                      <Text style={styles.helpItemArrow}>→</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={styles.closeButton}
                  onPress={handleClose}
                >
                  <Text style={styles.closeButtonText}>Close</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#0a0a0a',
    borderRadius: 4,
    padding: 24,
    margin: 20,
    maxWidth: 400,
    width: '100%',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#ffffff',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 13,
    color: '#6a6a6a',
    marginBottom: 24,
  },
  helpList: {
    gap: 8,
    marginBottom: 24,
  },
  helpItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#141414',
    padding: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  helpItemTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#e0e0e0',
  },
  helpItemArrow: {
    fontSize: 16,
    color: '#10b981',
  },
  backButton: {
    marginBottom: 16,
  },
  backButtonText: {
    fontSize: 14,
    color: '#10b981',
    fontWeight: '600',
  },
  helpTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 16,
  },
  helpContent: {
    fontSize: 14,
    color: '#a0a0a0',
    lineHeight: 22,
    marginBottom: 24,
  },
  supportButton: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    padding: 14,
    borderRadius: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    marginBottom: 12,
  },
  supportButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#10b981',
  },
  closeButton: {
    backgroundColor: '#141414',
    padding: 14,
    borderRadius: 4,
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6a6a6a',
  },
});

export default FloatingHelpButton;
import { AVAILABLE_COURSES } from '@/constants/courses';
import { Course, storage } from '@/lib/storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface CourseSelectionScreenProps {
  visible: boolean;
  onComplete: () => void;
  isInitialSetup?: boolean;
  /** Called with picked course data when isInitialSetup=false so
   * the caller can show a role-aware confirmation modal before committing. */
  onCourseSelected?: (courseId: string, courseName: string, joiningYear: number) => void;
}

const { width, height } = Dimensions.get('window');

function FadeInView({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 600, delay, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 600, delay, useNativeDriver: true }),
    ]).start();
  }, []);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

export function CourseSelectionScreen({ 
  visible, 
  onComplete, 
  isInitialSetup = true,
  onCourseSelected,
}: CourseSelectionScreenProps) {
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownAnim = useRef(new Animated.Value(0)).current;

  const toggleDropdown = () => {
    const toValue = dropdownOpen ? 0 : 1;
    setDropdownOpen(!dropdownOpen);
    Animated.timing(dropdownAnim, {
      toValue,
      duration: 200,
      useNativeDriver: false,
    }).start();
  };

  const handleCourseSelect = async () => {
    if (!selectedCourse) {
      Alert.alert('Course Required', 'Please select your course to continue.');
      return;
    }
    setIsLoading(true);
    try {
      if (!isInitialSetup && onCourseSelected) {
        // For course changes: bubble up selection so the caller can show a warning modal
        // before performing any database writes
        setIsLoading(false);
        onCourseSelected(
          selectedCourse.id,
          selectedCourse.name,
          new Date().getFullYear() // default joining year; caller can override
        );
        return;
      }
      await storage.setSelectedCourse(selectedCourse);
      await storage.setOnboardingCompleted(true);
      if (dontShowAgain) {
        await storage.setDontShowOnboarding(true);
      }
      onComplete();
    } catch (error) {
      console.error('Error saving course selection:', error);
      Alert.alert('Error', 'Failed to save course selection. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSkip = async () => {
    if (!isInitialSetup) {
      onComplete();
      return;
    }
    Alert.alert(
      'Course Required',
      'You must select a course to use Semestra. This helps us organize your academic content properly.',
      [{ text: 'OK', style: 'default' }]
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent={true}
    >
      <SafeAreaView style={styles.container}>
        {/* Background grid */}
        <View style={styles.gridOverlay} pointerEvents="none">
          {Array.from({ length: 8 }).map((_, i) => (
            <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
          ))}
        </View>

        {/* Glow orbs */}
        <View style={styles.glowOrbTop} pointerEvents="none" />
        <View style={styles.glowOrbBottom} pointerEvents="none" />

        <LinearGradient
          colors={['#000000', '#050f05', '#000000']}
          style={styles.gradient}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Header */}
            <FadeInView delay={0} style={styles.header}>
              <View style={styles.stepBadge}>
                <Text style={styles.stepBadgeText}>
                  {isInitialSetup ? '◈ SETUP' : '◈ UPDATE'}
                </Text>
              </View>
              <Text style={styles.title}>
                {isInitialSetup ? 'Choose\nyour path.' : 'Switch\ncourse.'}
              </Text>
              <View style={styles.titleUnderline} />
              <Text style={styles.subtitle}>
                {isInitialSetup
                  ? 'Select your course to organise your academic journey'
                  : 'Choose your new course of study'}
              </Text>
            </FadeInView>

            {/* Content */}
            <FadeInView delay={150} style={styles.content}>
              {/* Dropdown trigger */}
              <View style={styles.inputSection}>
                <Text style={styles.label}>◇ COURSE</Text>
                <TouchableOpacity
                  style={[styles.dropdown, dropdownOpen && styles.dropdownOpen]}
                  onPress={toggleDropdown}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.dropdownText, !selectedCourse && styles.dropdownPlaceholder]}>
                    {selectedCourse ? selectedCourse.name : 'Select your course...'}
                  </Text>
                  <Text style={styles.dropdownArrow}>
                    {dropdownOpen ? '▲' : '▼'}
                  </Text>
                </TouchableOpacity>

                {dropdownOpen && (
                  <View style={styles.dropdownList}>
                    <ScrollView
                      style={styles.dropdownScroll}
                      nestedScrollEnabled={true}
                      showsVerticalScrollIndicator={false}
                    >
                      {AVAILABLE_COURSES.map((course, index) => {
                        const isSelected = selectedCourse?.id === course.id;
                        return (
                          <TouchableOpacity
                            key={course.id}
                            style={[
                              styles.dropdownItem,
                              isSelected && styles.dropdownItemSelected,
                              index === AVAILABLE_COURSES.length - 1 && styles.dropdownItemLast,
                            ]}
                            onPress={() => {
                              setSelectedCourse(course);
                              setDropdownOpen(false);
                            }}
                            activeOpacity={0.7}
                          >
                            <View style={styles.dropdownItemInner}>
                              <Text style={[
                                styles.dropdownItemText,
                                isSelected && styles.dropdownItemTextSelected
                              ]}>
                                {course.name}
                              </Text>
                              <Text style={styles.dropdownItemSubtext}>
                                {course.faculty}
                              </Text>
                            </View>
                            {isSelected && (
                              <Text style={styles.dropdownCheckmark}>✓</Text>
                            )}
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}
              </View>

              {/* Course preview card */}
              {selectedCourse && (
                <View style={styles.coursePreview}>
                  <LinearGradient
                    colors={['rgba(16,185,129,0.08)', 'rgba(16,185,129,0.02)']}
                    style={styles.coursePreviewGradient}
                  >
                    <View style={styles.previewTopRow}>
                      <View style={styles.previewBadge}>
                        <Text style={styles.previewBadgeText}>◈ SELECTED</Text>
                      </View>
                    </View>
                    <Text style={styles.previewTitle}>{selectedCourse.name}</Text>
                    <View style={styles.previewDivider} />
                    <Text style={styles.previewDetails}>{selectedCourse.faculty}</Text>
                    <Text style={styles.previewDetails}>{selectedCourse.department}</Text>
                  </LinearGradient>
                </View>
              )}

              {/* Don't show again checkbox */}
              {isInitialSetup && (
                <TouchableOpacity
                  style={styles.checkboxContainer}
                  onPress={() => setDontShowAgain(!dontShowAgain)}
                  activeOpacity={0.7}
                >
                  <View style={[styles.checkbox, dontShowAgain && styles.checkboxChecked]}>
                    {dontShowAgain && <Text style={styles.checkmark}>✓</Text>}
                  </View>
                  <Text style={styles.checkboxLabel}>Don't show this screen again</Text>
                </TouchableOpacity>
              )}
            </FadeInView>

            {/* Footer */}
            <FadeInView delay={280} style={styles.footer}>
              {!isInitialSetup && (
                <TouchableOpacity
                  style={styles.buttonSecondary}
                  onPress={handleSkip}
                  activeOpacity={0.7}
                >
                  <Text style={styles.buttonSecondaryText}>CANCEL</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[
                  styles.buttonPrimaryWrapper,
                  (!selectedCourse || isLoading) && styles.buttonDisabledWrapper,
                ]}
                onPress={handleCourseSelect}
                disabled={!selectedCourse || isLoading}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={
                    !selectedCourse || isLoading
                      ? ['#1a1a1a', '#1a1a1a']
                      : ['#10b981', '#059669']
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.buttonPrimaryGradient}
                >
                  <Text style={[
                    styles.buttonPrimaryText,
                    (!selectedCourse || isLoading) && styles.buttonPrimaryTextDisabled,
                  ]}>
                    {isLoading
                      ? 'SAVING...'
                      : isInitialSetup
                      ? 'GET STARTED →'
                      : 'UPDATE COURSE →'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>

              {isInitialSetup && (
                <Text style={styles.footnote}>
                  You can change your course at any time from your profile.
                </Text>
              )}
            </FadeInView>
          </ScrollView>
        </LinearGradient>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: {
    flex: 1,
  },
  gridOverlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    zIndex: 0,
  },
  gridLine: {
    position: 'absolute',
    top: 0, bottom: 0,
    width: 1,
    backgroundColor: 'rgba(16,185,129,0.04)',
  },
  glowOrbTop: {
    position: 'absolute',
    top: -100,
    left: -60,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(16,185,129,0.07)',
    zIndex: 0,
  },
  glowOrbBottom: {
    position: 'absolute',
    bottom: -80,
    right: -60,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(16,185,129,0.05)',
    zIndex: 0,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    zIndex: 1,
  },

  // Header
  header: {
    paddingTop: 56,
    paddingBottom: 40,
  },
  stepBadge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 2,
    marginBottom: 24,
  },
  stepBadgeText: {
    fontSize: 10,
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 2.5,
  },
  title: {
    fontSize: 52,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -1.5,
    lineHeight: 56,
    marginBottom: 16,
  },
  titleUnderline: {
    width: 48,
    height: 2,
    backgroundColor: '#10b981',
    marginBottom: 16,
  },
  subtitle: {
    fontSize: 13,
    color: '#5a5a5a',
    letterSpacing: 0.3,
    lineHeight: 20,
  },

  // Content
  content: {
    flex: 1,
  },
  inputSection: {
    marginBottom: 20,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 2.5,
    marginBottom: 10,
  },
  dropdown: {
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#222222',
  },
  dropdownOpen: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderColor: 'rgba(16,185,129,0.4)',
    borderBottomColor: '#111111',
  },
  dropdownText: {
    fontSize: 15,
    color: '#ffffff',
    flex: 1,
    fontWeight: '500',
  },
  dropdownPlaceholder: {
    color: '#3a3a3a',
  },
  dropdownArrow: {
    fontSize: 10,
    color: '#10b981',
    marginLeft: 8,
  },
  dropdownList: {
    backgroundColor: '#080808',
    borderRadius: 0,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: 'rgba(16,185,129,0.4)',
    maxHeight: 220,
    overflow: 'hidden',
  },
  dropdownScroll: {
    maxHeight: 220,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#141414',
  },
  dropdownItemLast: {
    borderBottomWidth: 0,
  },
  dropdownItemSelected: {
    backgroundColor: 'rgba(16,185,129,0.06)',
  },
  dropdownItemInner: {
    flex: 1,
  },
  dropdownItemText: {
    fontSize: 14,
    color: '#cccccc',
    marginBottom: 3,
    fontWeight: '500',
  },
  dropdownItemTextSelected: {
    color: '#10b981',
    fontWeight: '700',
  },
  dropdownItemSubtext: {
    fontSize: 11,
    color: '#3a3a3a',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  dropdownCheckmark: {
    color: '#10b981',
    fontSize: 13,
    fontWeight: '700',
  },

  // Course Preview
  coursePreview: {
    borderRadius: 2,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    overflow: 'hidden',
  },
  coursePreviewGradient: {
    padding: 20,
  },
  previewTopRow: {
    marginBottom: 14,
  },
  previewBadge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  previewBadgeText: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 2,
  },
  previewTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -0.3,
    marginBottom: 12,
    lineHeight: 24,
  },
  previewDivider: {
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.12)',
    marginBottom: 10,
  },
  previewDetails: {
    fontSize: 11,
    color: '#5a5a5a',
    marginBottom: 3,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },

  // Checkbox
  checkboxContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
    gap: 12,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#2a2a2a',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#080808',
  },
  checkboxChecked: {
    backgroundColor: '#10b981',
    borderColor: '#10b981',
  },
  checkmark: {
    color: '#000000',
    fontSize: 11,
    fontWeight: '900',
  },
  checkboxLabel: {
    fontSize: 13,
    color: '#4a4a4a',
    letterSpacing: 0.2,
  },

  // Footer
  footer: {
    paddingBottom: 20,
    paddingTop: 8,
    gap: 12,
  },
  buttonPrimaryWrapper: {
    borderRadius: 2,
    overflow: 'hidden',
  },
  buttonDisabledWrapper: {
    opacity: 0.4,
  },
  buttonPrimaryGradient: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  buttonPrimaryText: {
    color: '#000000',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
  },
  buttonPrimaryTextDisabled: {
    color: '#4a4a4a',
  },
  buttonSecondary: {
    borderRadius: 2,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    backgroundColor: 'transparent',
  },
  buttonSecondaryText: {
    color: '#4a4a4a',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
  },
  footnote: {
    fontSize: 11,
    color: '#2a2a2a',
    textAlign: 'center',
    letterSpacing: 0.3,
    marginTop: 4,
  },
});
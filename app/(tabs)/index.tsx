import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '@/contexts/auth-context';
import { ArchiveMode, ArchiveModeService } from '@/lib/archive-mode-service';
import HomeDataService from '@/lib/home-data-service';
import { SupabaseHelper, supabase } from '@/lib/supabase-client';
import { storage } from '@/lib/storage';
import { useDataWithCache } from '@/lib/use-data-with-cache';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FloatingHelpButton } from '@/components/ui/floating-help-button';
import { PremiumFeaturesCard } from '@/components/ui/premium-features';
import { VaultAIChatModal } from '@/components/tabs/vault-ai-chat-modal';
import { extractDocumentContext, queryVaultAI } from '@/lib/vault-ai-service-streaming';

const { width } = Dimensions.get('window');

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
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    zIndex: 0,
  },
  gridLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(16,185,129,0.04)',
  },
  glowOrb: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(16,185,129,0.07)',
    zIndex: 0,
  },
  scrollView: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  header: {
    paddingTop: 16,
    paddingBottom: 36,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dotContainer: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
    position: 'absolute',
  },
  dotRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#10b981',
    position: 'absolute',
  },
  liveText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 3,
  },
  dateText: {
    fontSize: 10,
    color: '#4a4a4a',
    letterSpacing: 2,
    fontWeight: '600',
  },
  greeting: {
    fontSize: 52,
    fontWeight: '900',
    color: '#ffffff',
    lineHeight: 56,
    letterSpacing: -1.5,
    marginBottom: 16,
  },
  greetingLine: {
    width: 48,
    height: 2,
    backgroundColor: '#10b981',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 13,
    color: '#5a5a5a',
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '500',
  },
  featureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 22,
  },
  featureCard: {
    width: '48%',
    backgroundColor: '#080808',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#161616',
    padding: 16,
    minHeight: 126,
    justifyContent: 'space-between',
  },
  featureTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 8,
  },
  featureDesc: {
    color: '#8b8b8b',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  featureCTA: {
    color: '#10b981',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  courseCard: {
    borderRadius: 2,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    overflow: 'hidden',
  },
  courseGradient: {
    padding: 24,
  },
  courseTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  courseBadge: {
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.4)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  courseBadgeText: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 2,
  },
  changeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  changeButtonText: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  courseName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -0.5,
    marginBottom: 12,
    lineHeight: 30,
  },
  courseDivider: {
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.15)',
    marginBottom: 12,
  },
  courseFaculty: {
    fontSize: 12,
    color: '#6a6a6a',
    marginBottom: 4,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  courseDepartment: {
    fontSize: 12,
    color: '#5a5a5a',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  unitsInfo: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  unitsCount: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  enrollmentInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  enrollmentCount: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  playStoreInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  playStoreText: {
    fontSize: 10,
    color: '#6a6a6a',
    fontWeight: '500',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  noCourseCard: {
    borderRadius: 2,
    padding: 32,
    marginBottom: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderStyle: 'dashed',
    backgroundColor: '#080808',
  },
  noCourseGlyph: {
    fontSize: 40,
    color: '#2a2a2a',
    marginBottom: 16,
  },
  noCourseTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  noCourseSubtitle: {
    fontSize: 13,
    color: '#5a5a5a',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  filterRow: {
    gap: 8,
    paddingBottom: 8,
  },
  dropdownStack: {
    gap: 10,
    marginTop: 4,
    marginBottom: 8,
  },
  dropdownField: {
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    backgroundColor: '#0a0a0a',
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownFieldTextWrap: {
    flex: 1,
    paddingRight: 12,
  },
  dropdownLabel: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '800',
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  dropdownValue: {
    fontSize: 14,
    color: '#ffffff',
    fontWeight: '700',
  },
  dropdownChevron: {
    fontSize: 18,
    color: '#6a6a6a',
    fontWeight: '700',
    marginTop: -2,
  },
  dropdownModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: 20,
  },
  dropdownModalCard: {
    backgroundColor: '#0a0a0a',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1b1b1b',
    padding: 18,
  },
  dropdownModalTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 14,
  },
  searchInput: {
    backgroundColor: '#080808',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: '#ffffff',
    marginBottom: 12,
  },
  dropdownOption: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    backgroundColor: '#080808',
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  dropdownOptionActive: {
    borderColor: 'rgba(16,185,129,0.35)',
    backgroundColor: 'rgba(16,185,129,0.1)',
  },
  dropdownOptionText: {
    fontSize: 14,
    color: '#cfcfcf',
    fontWeight: '600',
  },
  dropdownOptionTextActive: {
    color: '#10b981',
  },
  dropdownOptionCount: {
    color: '#4a4a4a',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    backgroundColor: '#0a0a0a',
  },
  filterChipActive: {
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderColor: 'rgba(16,185,129,0.35)',
  },
  filterChipText: {
    color: '#7a7a7a',
    fontSize: 11,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: '#10b981',
  },
  publicNotesList: {
    gap: 10,
    marginBottom: 12,
  },
  publicNoteCard: {
    backgroundColor: '#080808',
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#141414',
    padding: 14,
    gap: 4,
  },
  publicNoteCourse: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  publicNoteTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  publicNoteMeta: {
    color: '#6a6a6a',
    fontSize: 11,
  },
  publicNoteDescription: {
    color: '#c0c0c0',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  publicNoteAIBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  publicNoteAIBtnText: {
    color: '#10b981',
    fontSize: 11,
    fontWeight: '700',
  },
  guestSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0a0a0a',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    paddingHorizontal: 12,
    marginBottom: 12,
    gap: 8,
  },
  guestSearchInput: {
    flex: 1,
    paddingVertical: 11,
    color: '#ffffff',
    fontSize: 13,
  },
  sortRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  sortChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    backgroundColor: '#0a0a0a',
  },
  sortChipActive: {
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderColor: 'rgba(16,185,129,0.35)',
  },
  sortChipText: {
    color: '#7a7a7a',
    fontSize: 11,
    fontWeight: '700',
  },
  sortChipTextActive: {
    color: '#10b981',
  },
  likeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
  },
  likeBtnActive: {
    backgroundColor: 'rgba(239,68,68,0.12)',
  },
  likeBtnText: {
    fontSize: 16,
    color: '#4a4a4a',
  },
  likeBtnTextActive: {
    color: '#ef4444',
  },
  noteDetailOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'flex-end',
  },
  noteDetailCard: {
    backgroundColor: '#080808',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderColor: '#1b1b1b',
    borderBottomWidth: 0,
    padding: 24,
    paddingBottom: 40,
    maxHeight: '80%',
  },
  noteDetailHandle: {
    width: 36,
    height: 4,
    backgroundColor: '#1e1e1e',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 20,
  },
  noteDetailCourse: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  noteDetailTitle: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 6,
  },
  noteDetailMeta: {
    color: '#6a6a6a',
    fontSize: 12,
    marginBottom: 16,
  },
  noteDetailDesc: {
    color: '#d1d5db',
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 20,
  },
  noteDetailAIButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#10b981',
  },
  noteDetailAIButtonText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '800',
  },
  studyBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  studyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  studyBtnFlashcards: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: 'rgba(16,185,129,0.3)',
  },
  studyBtnQuiz: {
    backgroundColor: 'rgba(59,130,246,0.1)',
    borderColor: 'rgba(59,130,246,0.3)',
  },
  studyBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  studyCard: {
    backgroundColor: '#0a0a0a',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    padding: 20,
    marginBottom: 16,
  },
  studyCardQuestion: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    marginBottom: 16,
  },
  studyCardAnswer: {
    color: '#d1fae5',
    fontSize: 14,
    lineHeight: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#1e1e1e',
  },
  studyOption: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    marginBottom: 8,
    backgroundColor: '#080808',
  },
  studyOptionSelected: {
    borderColor: '#10b981',
    backgroundColor: 'rgba(16,185,129,0.1)',
  },
  studyOptionCorrect: {
    borderColor: '#10b981',
    backgroundColor: 'rgba(16,185,129,0.15)',
  },
  studyOptionWrong: {
    borderColor: '#ef4444',
    backgroundColor: 'rgba(239,68,68,0.1)',
  },
  studyOptionText: {
    color: '#cfcfcf',
    fontSize: 13,
    fontWeight: '600',
  },
  studyOptionTextCorrect: {
    color: '#10b981',
  },
  studyOptionTextWrong: {
    color: '#ef4444',
  },
  studyCounter: {
    color: '#4a4a4a',
    fontSize: 11,
    textAlign: 'center',
    marginBottom: 10,
  },
  studyNavRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  studyNavBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#080808',
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  studyNavBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
  studyRevealBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#10b981',
  },
  studyRevealBtnText: {
    color: '#000000',
    fontSize: 13,
    fontWeight: '700',
  },
  studyScore: {
    color: '#10b981',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 16,
  },
  studyCloseBtn: {
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#080808',
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  studyCloseBtnText: {
    color: '#6a6a6a',
    fontSize: 12,
    fontWeight: '600',
  },
  holidayCard: {
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 20,
    marginBottom: 28,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.18)',
  },
  holidayEyebrow: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 8,
  },
  holidayTitle: {
    fontSize: 18,
    color: '#ffffff',
    fontWeight: '800',
    marginBottom: 8,
  },
  holidayText: {
    fontSize: 12,
    color: '#5a5a5a',
    lineHeight: 18,
  },
  archiveModeCard: {
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderRadius: 2,
    padding: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.24)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  archiveModeTextWrap: {
    flex: 1,
  },
  archiveModeLabel: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 3,
  },
  archiveModeTitle: {
    fontSize: 13,
    color: '#ffffff',
    fontWeight: '700',
  },
  archiveExitButton: {
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.35)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 2,
  },
  archiveExitText: {
    color: '#10b981',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 12,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 2.5,
  },
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  featureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  featureCard: {
    width: '48%',
    backgroundColor: '#080808',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#181818',
    padding: 16,
    gap: 6,
  },
  featureIcon: {
    fontSize: 20,
    marginBottom: 4,
  },
  featureTitle: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  featureDesc: {
    color: '#6a6a6a',
    fontSize: 11,
    lineHeight: 16,
  },
  featureCtaPill: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginTop: 'auto',
  },
  featureCTAText: {
    color: '#10b981',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statsSection: {
    marginBottom: 32,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#181818',
  },
  statIcon: {
    fontSize: 16,
    color: '#10b981',
    marginBottom: 10,
  },
  statNumber: {
    fontSize: 30,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -1,
    marginBottom: 6,
  },
  statLabel: {
    fontSize: 10,
    color: '#4a4a4a',
    textAlign: 'center',
    lineHeight: 14,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activitySection: {
    marginBottom: 16,
  },
  activityList: {
    gap: 8,
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 16,
    borderWidth: 1,
    borderColor: '#141414',
    gap: 14,
  },
  activityIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityIcon: {
    fontSize: 13,
    color: '#10b981',
    fontWeight: '700',
  },
  activityContent: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#e0e0e0',
    marginBottom: 3,
    letterSpacing: 0.1,
  },
  activityTime: {
    fontSize: 11,
    color: '#3a3a3a',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activityArrow: {
    fontSize: 20,
    color: '#2a2a2a',
    fontWeight: '300',
  },
  noActivity: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
  },
  noActivityText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4a4a4a',
    marginBottom: 8,
    textAlign: 'center',
  },
  noActivitySubtext: {
    fontSize: 12,
    color: '#2a2a2a',
    textAlign: 'center',
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#0a0a0a',
    borderRadius: 8,
    padding: 24,
    margin: 20,
    maxWidth: 400,
    width: '100%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 16,
    textAlign: 'center',
  },
  courseList: {
    gap: 8,
  },
  courseOption: {
    backgroundColor: '#080808',
    borderRadius: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: '#141414',
  },
  selectedCourseOption: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: '#10b981',
  },
  courseOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    marginBottom: 2,
  },
  courseOptionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  selectedIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedIndicatorText: {
    fontSize: 12,
    color: '#000000',
    fontWeight: '700',
  },
  courseOptionSubtext: {
    fontSize: 12,
    color: '#6a6a6a',
  },
  modalCancelButton: {
    backgroundColor: '#141414',
    borderRadius: 4,
    padding: 12,
    marginTop: 8,
  },
  modalCancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    textAlign: 'center',
  },
});
//home screen showing the course, and stats
function FadeInView({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(18)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 600,
        delay,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 600,
        delay,
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

function PulsingDot() {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0.4)).current;

  useEffect(() => {
    Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.6, duration: 900, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 900, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0, duration: 900, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0.4, duration: 900, useNativeDriver: true }),
        ]),
      ])
    ).start();
  }, []);

  return (
    <View style={styles.dotContainer}>
      <Animated.View style={[styles.dotRing, { transform: [{ scale }], opacity }]} />
      <View style={styles.dot} />
    </View>
  );
}

export default function HomeScreen() {
  const { user, role, isEnrolled, loading: authLoading, subscriptionTier } = useAuth();
  const router = useRouter();
  const isGuest = !user;

  // Simplified state for invite code flow
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [academicInfo, setAcademicInfo] = useState<any>(null);
  const [availableCourses, setAvailableCourses] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showCourseSwitcher, setShowCourseSwitcher] = useState(false);
  const [enrollmentCounts, setEnrollmentCounts] = useState<Record<string, number>>({});
  const [archiveMode, setArchiveMode] = useState<ArchiveMode | null>(null);
  const [guestNotes, setGuestNotes] = useState<any[]>([]);
  const [guestNotesPage, setGuestNotesPage] = useState(1);
  const [guestNotesHasMore, setGuestNotesHasMore] = useState(true);
  const [guestNotesLoading, setGuestNotesLoading] = useState(false);
  const [guestCourseOptions, setGuestCourseOptions] = useState<string[]>([]);
  const [guestCourseFilter, setGuestCourseFilter] = useState('all');
  const [guestYearFilter, setGuestYearFilter] = useState('all');
  const [guestPeriodFilter, setGuestPeriodFilter] = useState('all');
  const [guestUnitFilter, setGuestUnitFilter] = useState('all');
  const [guestTagFilter, setGuestTagFilter] = useState('all');
  const [guestCategoryFilter, setGuestCategoryFilter] = useState('all');
  const guestCategoryOptions = ['NOTES', 'CATS', 'ASSIGNMENTS', 'PAST_PAPERS', 'REFERENCES'];
  const [activeGuestFilter, setActiveGuestFilter] = useState<null | 'course' | 'year' | 'period' | 'unit' | 'tag' | 'category'>(null);
  const [courseSearchText, setCourseSearchText] = useState('');
  const [guestAIChatFileId, setGuestAIChatFileId] = useState<string>('');
  const [guestAIChatPdfUrl, setGuestAIChatPdfUrl] = useState<string>('');
  const [guestAIChatPdfTitle, setGuestAIChatPdfTitle] = useState<string>('');
  const [showGuestAIChat, setShowGuestAIChat] = useState(false);
  const [guestSearchQuery, setGuestSearchQuery] = useState('');
  const [guestSortOrder, setGuestSortOrder] = useState<'recent' | 'trending'>('recent');
  const [guestLikedIds, setGuestLikedIds] = useState<Set<string>>(new Set());
  const [selectedGuestNote, setSelectedGuestNote] = useState<any | null>(null);
  const [showGuestNoteDetail, setShowGuestNoteDetail] = useState(false);
  const [guestStudyMode, setGuestStudyMode] = useState<'flashcards' | 'quiz' | null>(null);
  const [guestStudyData, setGuestStudyData] = useState<any[]>([]);
  const [guestStudyLoading, setGuestStudyLoading] = useState(false);
  const [guestStudyError, setGuestStudyError] = useState('');
  const [guestStudyCurrent, setGuestStudyCurrent] = useState(0);
  const [guestStudyRevealed, setGuestStudyRevealed] = useState(false);
  const [guestQuizScore, setGuestQuizScore] = useState(0);
  const [guestQuizAnswered, setGuestQuizAnswered] = useState(false);
  const [guestStudySelectedAnswer, setGuestStudySelectedAnswer] = useState(-1);
  const unsubscribeRef = useRef<(() => void) | null>(null);

  // Load guest liked IDs from local storage
  useEffect(() => {
    const loadLiked = async () => {
      try {
        const raw = await AsyncStorage.getItem('@guest_liked_notes');
        if (raw) {
          const arr = JSON.parse(raw) as string[];
          setGuestLikedIds(new Set(arr));
        }
      } catch {}
    };
    if (isGuest) loadLiked();
  }, [isGuest]);

  // Enrollment check
  useEffect(() => {
    // Guests stay on the home feed now; auth is only required for private actions.
  }, [authLoading, user, isEnrolled, role]);

  useEffect(() => {
    const loadCourseOptions = async () => {
      try {
        const { data, error } = await supabase
          .from('courses')
          .select('name')
          .order('name', { ascending: true });
        if (error) throw error;
        const uniqueCourses = Array.from(new Set((data || []).map((course: any) => course.name).filter(Boolean)));
        setGuestCourseOptions(uniqueCourses);
      } catch (error) {
        console.error('[Home] Course options load failed:', error);
      }
    };
    loadCourseOptions();
  }, []);

  useEffect(() => {
    const loadNotes = async () => {
      if (guestNotesLoading || !guestNotesHasMore) return;
      setGuestNotesLoading(true);
      try {
        const from = (guestNotesPage - 1) * 12;
        const to = from + 11;
        const { data: fileRows, error } = await supabase
          .from('files')
          .select('id, title, description, created_at, unit_id, class_id, course_id, ownership_scope, category, file_url, tags')
          .eq('ownership_scope', 'community')
          .neq('category', 'OTHER')
          .not('category', 'is', null)
          .order('created_at', { ascending: false })
          .range(from, to);
        if (error) throw error;

        const unitIds = Array.from(new Set((fileRows || []).map((item: any) => item.unit_id).filter(Boolean)));
        const classIds = Array.from(new Set((fileRows || []).map((item: any) => item.class_id).filter(Boolean)));
        const courseIds = Array.from(new Set((fileRows || []).map((item: any) => item.course_id).filter(Boolean)));

        const [unitsResult, classesResult, coursesResult] = await Promise.all([
          unitIds.length
            ? supabase.from('units').select('id, name, code, period_id').in('id', unitIds)
            : Promise.resolve({ data: [] as any[], error: null }),
          classIds.length
            ? supabase.from('classes').select('id, name, course_name').in('id', classIds)
            : Promise.resolve({ data: [] as any[], error: null }),
          courseIds.length
            ? supabase.from('courses').select('id, name').in('id', courseIds)
            : Promise.resolve({ data: [] as any[], error: null }),
        ]);

        if (unitsResult.error) throw unitsResult.error;
        if (classesResult.error) throw classesResult.error;
        if (coursesResult.error) throw coursesResult.error;

        const unitMap = new Map((unitsResult.data || []).map((unit: any) => [unit.id, unit]));
        const periodIds = Array.from(new Set((unitsResult.data || []).map((unit: any) => unit.period_id).filter(Boolean)));
        const periodsResult = periodIds.length
          ? await supabase.from('academic_periods').select('id, name, joining_year, semester').in('id', periodIds)
          : { data: [] as any[], error: null };
        if (periodsResult.error) throw periodsResult.error;
        const periodMap = new Map((periodsResult.data || []).map((period: any) => [period.id, period]));
        const classMap = new Map((classesResult.data || []).map((cls: any) => [cls.id, cls]));
        const courseMap = new Map((coursesResult.data || []).map((course: any) => [course.id, course]));

        const mapped = (fileRows || []).map((item: any) => ({
          id: item.id,
          title: item.title,
          description: item.description || '',
          downloadUrl: item.file_url || '',
          tags: Array.isArray(item.tags) ? item.tags.filter(Boolean) : [],
          category: item.category || 'NOTES',
          courseName: classMap.get(item.class_id)?.course_name
            || classMap.get(item.class_id)?.name
            || courseMap.get(item.course_id)?.name
            || 'General Studies',
          unitName: unitMap.get(item.unit_id)?.name || 'General Studies',
          unitCode: unitMap.get(item.unit_id)?.code || '',
          year: periodMap.get(unitMap.get(item.unit_id)?.period_id)?.joining_year
            ? `Year ${periodMap.get(unitMap.get(item.unit_id)?.period_id)?.joining_year}`
            : 'All years',
          period: periodMap.get(unitMap.get(item.unit_id)?.period_id)?.semester
            || periodMap.get(unitMap.get(item.unit_id)?.period_id)?.name
            || 'All periods',
        }));
        setGuestNotes(prev => {
          const existingIds = new Set(prev.map(n => n.id));
          const unique = mapped.filter((n: any) => !existingIds.has(n.id));
          return [...prev, ...unique];
        });
        setGuestNotesHasMore((fileRows || []).length === 12);
      } catch (error) {
        console.error('[Home] Notes load failed:', error);
      } finally {
        setGuestNotesLoading(false);
      }
    };
    loadNotes();
  }, [guestNotesPage]);

  // Simplified functions - using same method as settings.tsx
  const refreshCourse = async () => {
   // console.log('Course refresh requested');
    try {
      if (!user?.id) return;

      // Get user's enrollment/course info using the same reliable method as settings
      const { data: userData } = await supabase
        .from('users')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

      const isClassRep = userData?.role === 'class_rep';
      
      let courseInfo = null;
      
      if (isClassRep) {
        // For class reps, get all classes they're enrolled/assigned to through class_enrollments
        const { data: enrollmentData, error: enrollmentError } = await supabase
          .from('class_enrollments')
          .select('class_id')
          .eq('user_id', user.id)
          .eq('is_active', true);
        
        if (enrollmentError) {
          console.error('[Index] Class rep enrollment query failed:', enrollmentError);
        } else if (enrollmentData && enrollmentData.length > 0) {
          // Get all class details for the enrolled classes
          const classIds = enrollmentData.map(e => e.class_id);
          const { data: classesData, error: classesError } = await supabase
            .from('classes')
            .select('id, course_name, name, code, faculty')
            .in('id', classIds);
          
          if (classesError) {
            console.error('[Index] Classes data query failed:', classesError);
          } else if (classesData && classesData.length > 0) {
            // Fetch enrollment counts for each class
            const counts: Record<string, number> = {};
            for (const classData of classesData) {
              const { count, error: countError } = await supabase
                .from('class_enrollments')
                .select('*', { count: 'exact', head: true })
                .eq('class_id', classData.id)
                .eq('is_active', true);
              
              if (!countError && count !== null) {
                counts[classData.id] = count;
                console.log('[Index] Enrollment count for class', classData.id, ':', count, 'Error:', countError);
              } else if (countError) {
                console.error('[Index] Failed to get enrollment count for class', classData.id, countError);
                // Fallback: try without is_active filter
                const { count: fallbackCount, error: fallbackError } = await supabase
                  .from('class_enrollments')
                  .select('*', { count: 'exact', head: true })
                  .eq('class_id', classData.id);
                
                if (!fallbackError && fallbackCount !== null) {
                  counts[classData.id] = fallbackCount;
                  console.log('[Index] Fallback count for class', classData.id, ':', fallbackCount);
                }
              }
            }
            setEnrollmentCounts(counts);
            
            // Transform class data for course switcher
            const allCourses = classesData.map(classData => ({
              id: classData.id,
              name: classData.course_name,
              faculty: classData.faculty || classData.course_name || 'General Studies',
              department: classData.course_name || classData.faculty || 'General Studies',
              code: classData.code,
              displayName: classData.name
            }));
            
            // Set available courses for switcher
            setAvailableCourses(allCourses);
            
            // Use first course as default (or maintain previously selected if it exists)
            const defaultCourse = selectedCourse && allCourses.find(c => c.id === selectedCourse.id) 
              ? selectedCourse 
              : allCourses[0];
            
            courseInfo = defaultCourse;
            
            console.log('[Index] Class rep enrolled in multiple classes:', {
              totalEnrollments: enrollmentData.length,
              availableCourses: allCourses.length,
              selectedCourse: defaultCourse.name
            });
          }
        } else {
          console.warn('[Index] Class rep not enrolled in any class:', user.id);
          setAvailableCourses([]);
        }
      } else {
        // For students, use same reliable method as settings.tsx
        try {
          const { InviteCodeService } = await import('@/lib/invite-code-service');
          const enrolledClass = await InviteCodeService.getUserClassEnrollments(user.id);
          if (enrolledClass) {
            courseInfo = {
              id: enrolledClass.id,
              name: enrolledClass.course_name,
              faculty: enrolledClass.course_name || 'General Studies',
              department: enrolledClass.course_name || 'General Studies'
            };
          }
        } catch (error) {
          console.error('[Home] Error loading course enrollment:', error);
        }
      }

      if (courseInfo) {
        setSelectedCourse(courseInfo);
        console.log('[Home] Course loaded:', courseInfo);
      } else {
        console.log('[Home] No course info available');
      }
    } catch (error) {
      console.error('[Home] Error loading course:', error);
    }
  };

  const switchCourse = (course: any) => {
    setSelectedCourse(course);
    setShowCourseSwitcher(false);
  };
  const guestYears = Array.from(new Set(guestNotes.map((note) => note.year))).filter(Boolean);
  const guestPeriods = Array.from(new Set(guestNotes.map((note) => note.period))).filter(Boolean);
  const guestUnits = Array.from(new Set(guestNotes.map((note) => note.unitName))).filter(Boolean);
  const guestTags = Array.from(new Set(guestNotes.flatMap((note) => note.tags))).filter(Boolean).sort();
  const guestCourseStatsVal = useMemo(() => {
    const counts: Record<string, number> = {};
    guestNotes.forEach((n) => {
      const name = n.courseName || 'General Studies';
      counts[name] = (counts[name] || 0) + 1;
    });
    return counts;
  }, [guestNotes]);
  const filteredGuestNotes = guestNotes
    .filter((note) =>
      (guestCourseFilter === 'all' || note.courseName === guestCourseFilter) &&
      (guestYearFilter === 'all' || note.year === guestYearFilter) &&
      (guestPeriodFilter === 'all' || note.period === guestPeriodFilter) &&
      (guestUnitFilter === 'all' || note.unitName === guestUnitFilter) &&
      (guestTagFilter === 'all' || (note.tags || []).includes(guestTagFilter)) &&
      (guestCategoryFilter === 'all' || note.category === guestCategoryFilter) &&
      (!guestSearchQuery.trim() ||
        note.title.toLowerCase().includes(guestSearchQuery.toLowerCase()) ||
        note.description.toLowerCase().includes(guestSearchQuery.toLowerCase()))
    )
    .sort((a, b) => {
      if (guestSortOrder === 'trending') {
        const aLikes = guestLikedIds.has(a.id) ? 1 : 0;
        const bLikes = guestLikedIds.has(b.id) ? 1 : 0;
        return bLikes - aLikes;
      }
      return 0;
    });
  const guestNotesPreview = filteredGuestNotes.slice(0, 6);
  const tierFeatures = useMemo(() => {
    const base = [
      {
        key: 'class',
        title: 'Class management',
        desc: 'Announcements, unit work, rep tools, and class coordination.',
        cta: 'Open class tools',
        onPress: () => router.push('/(tabs)/unit-dashboard'),
      },
      {
        key: 'study',
        title: 'Study hub',
        desc: subscriptionTier === 'free'
          ? 'Offline notes, flashcards, and local organization.'
          : 'Cloud notes, flashcards, quiz tools, and organized study flows.',
        cta: 'Open study tools',
        onPress: () => router.push('/(tabs)/ai-tools'),
      },
      {
        key: 'social',
        title: 'Study partners',
        desc: subscriptionTier === 'free'
          ? 'Find partners, chat, and build daily streaks.'
          : 'Chat, notes sharing, and stronger collaboration tools.',
        cta: 'Find partners',
        onPress: () => router.push('/(tabs)/explore'),
      },
      {
        key: 'live',
        title: 'Live study',
        desc: subscriptionTier === 'premium'
          ? 'Video sessions, transcription, and blackboard support.'
          : subscriptionTier === 'pro'
            ? 'Google Meet study sessions and shared notes.'
            : 'Upgrade to unlock live collaboration.',
        cta: subscriptionTier === 'free' ? 'See plans' : 'Start live study',
        onPress: () => router.push('/(tabs)/explore'),
      },
    ];

    return base;
  }, [router, subscriptionTier]);
// add a functionility of indicating when there is no internet instead of routing to the login screen
  // Cache-first data loading: shows cached data immediately, syncs fresh data in background
  const { data: homeData, loading, refresh: refreshHomeData } = useDataWithCache({
    cacheKey: '@cache_home_data',
    fetchFn: () => HomeDataService.getHomeData(false),
  });

  
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (user?.id) {
        await HomeDataService.clearUserCache(user.id);
      } else {
        await storage.clearCache();
      }
      await refreshHomeData();
      await refreshCourse();
    } catch (err) {
      console.error('[Home] Refresh failed:', err);
    } finally {
      setRefreshing(false);
    }
  }, [refreshCourse, refreshHomeData, user?.id]);

  // Load course on component mount (only if no course already selected)
  useEffect(() => {
    if (user && !selectedCourse) {
      refreshCourse();
    }
  }, [user]);

  useEffect(() => {
    // Set up real-time subscriptions after initial data loads
    const user = SupabaseHelper.getCurrentUser();
    if (!user) return;

    user.then((currentUser) => {
      if (!currentUser) return;

      unsubscribeRef.current = HomeDataService.subscribeToHomeUpdates(
        currentUser.id,
        () => {
          // Refresh data when real-time updates arrive
          refreshHomeData().catch(console.error);
        }
      );
    });

    return () => {
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
      }
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      ArchiveModeService.get().then((mode) => {
        if (mounted) setArchiveMode(mode);
      });
      refreshHomeData().catch(console.error);
      return () => {
        mounted = false;
      };
    }, [refreshHomeData]),
  );

  const stats = [
    { number: homeData?.stats.activeUnits.toString() || '0', label: 'Active\nUnits', icon: '◈' },
    { number: homeData?.stats.totalMaterials.toString() || '0', label: 'Study\nMaterials', icon: '◉' },
  ];

  const activities = homeData?.activities.slice(0, 5) || [];
  const isHolidayState = !!selectedCourse && !loading && !archiveMode && (homeData?.stats.activeUnits || 0) === 0;

  const exitArchiveMode = async () => {
    await ArchiveModeService.exit();
    setArchiveMode(null);
    if (user?.id) await HomeDataService.clearUserCache(user.id);
    await refreshHomeData();
  };

  const requireAuth = (actionLabel: string, router: any, isGuest: boolean) => {
    if (!isGuest) return true;
    Alert.alert(
      "Sign in required",
      `${actionLabel} is available after you sign in. Guest mode is for browsing and previewing only.`,
      [
        { text: "Later", style: "cancel" },
        { text: "Sign in", onPress: () => router.push("/auth") },
      ]
    );
    return false;
  };

  const handleGenerateStudy = async (mode: 'flashcards' | 'quiz') => {
    if (!requireAuth("Using study tools", router, isGuest)) return;
    if (!selectedGuestNote) return;
    setGuestStudyMode(mode);
    setGuestStudyLoading(true);
    setGuestStudyError('');
    setGuestStudyData([]);
    setGuestStudyCurrent(0);
    setGuestStudyRevealed(false);
    setGuestQuizScore(0);
    setGuestQuizAnswered(false);
    try {
      const ctx = {
        title: selectedGuestNote.title,
        content: selectedGuestNote.description || 'No content available.',
        type: 'document' as const,
      };
      const prompt = mode === 'flashcards'
        ? `Generate 5 flashcards from this note. Format each flashcard as:
Q: [question]
A: [answer]

Separate each flashcard with a blank line. Keep questions clear and answers concise.`
        : `Generate 5 multiple-choice quiz questions from this note. Format each as:
Q: [question]
A) [option]
B) [option]
C) [option]
D) [option]
Correct: [letter A/B/C/D]

Separate each question with a blank line.`;
      const response = await queryVaultAI(prompt, ctx, [], selectedGuestNote.id);
      if (mode === 'flashcards') {
        const cards: any[] = [];
        const blocks = response.split(/\n\n+/);
        for (const block of blocks) {
          const qMatch = block.match(/Q:\s*(.+)/i);
          const aMatch = block.match(/A:\s*(.+)/i);
          if (qMatch && aMatch) cards.push({ q: qMatch[1].trim(), a: aMatch[1].trim() });
        }
        if (cards.length === 0) throw new Error('Could not parse flashcards from response');
        setGuestStudyData(cards);
      } else {
        const questions: any[] = [];
        const blocks = response.split(/\n\n+/);
        for (const block of blocks) {
          const qMatch = block.match(/Q:\s*(.+)/i);
          const options = Array.from(block.matchAll(/[A-D]\)\s*(.+)/g)).map(m => m[1].trim());
          const correctMatch = block.match(/Correct:\s*([A-D])/i);
          if (qMatch && options.length === 4 && correctMatch) {
            const correctIdx = 'ABCD'.indexOf(correctMatch[1].toUpperCase());
            if (correctIdx >= 0) questions.push({ q: qMatch[1].trim(), options, correct: correctIdx });
          }
        }
        if (questions.length === 0) throw new Error('Could not parse quiz from response');
        setGuestStudyData(questions);
      }
    } catch (err: any) {
      setGuestStudyError(err.message || 'Failed to generate study content');
    } finally {
      setGuestStudyLoading(false);
    }
  };

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'announcement':
        return '!';
      case 'assignment':
        return '✓';
      case 'file':
        return '+';
      case 'material':
        return '+';
      default:
        return '';
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Ambient background grid */}
      <View style={styles.gridOverlay} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>

      {/* Glow orb */}
      <View style={styles.glowOrb} pointerEvents="none" />

      <LinearGradient
        colors={['#000000', '#050f05', '#000000']}
        style={styles.gradient}
      >
        <ScrollView
          style={styles.scrollView}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor="#10b981"
              colors={["#10b981"]}
            />
          }
        >
          {/* Header */}
          <FadeInView delay={0} style={styles.header}>
            <View style={styles.headerTop}>
              <View style={styles.liveIndicator}>
                <PulsingDot />
                <Text style={styles.liveText}>LIVE</Text>
              </View>
              <Text style={styles.dateText}>
                {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()}
              </Text>
            </View>
            <Text style={styles.greeting}>Welcome{'\n'}back.</Text>
            <View style={styles.greetingLine} />
            <Text style={styles.subtitle}>Your academic journey continues</Text>
          </FadeInView>

          {/* Course Card */}
          <FadeInView delay={120}>
            <View style={styles.featureGrid}>
              {tierFeatures.map((feature) => (
                <TouchableOpacity key={feature.key} style={styles.featureCard} onPress={feature.onPress}>
                  <Text style={styles.featureTitle}>{feature.title}</Text>
                  <Text style={styles.featureDesc}>{feature.desc}</Text>
                  <View style={styles.featureCtaPill}>
                    <Text style={styles.featureCTAText}>{feature.cta}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </FadeInView>

          {!isGuest && subscriptionTier === 'free' && (
            <FadeInView delay={150}>
              <PremiumFeaturesCard
                currentTier={subscriptionTier}
              />
            </FadeInView>
          )}

          <FadeInView delay={180}>
            {selectedCourse ? (
              <View style={styles.courseCard}>
                <LinearGradient
                  colors={['rgba(16,185,129,0.08)', 'rgba(16,185,129,0.02)']}
                  style={styles.courseGradient}
                >
                  <View style={styles.courseTopRow}>
                    <View style={styles.courseBadge}>
                      <Text style={styles.courseBadgeText}>◈ ENROLLED</Text>
                    </View>
                    {availableCourses.length > 1 && (
                      <TouchableOpacity style={styles.changeButton} onPress={() => setShowCourseSwitcher(true)}>
                        <Text style={styles.changeButtonText}>SWITCH →</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <Text style={styles.courseName}>
                    {selectedCourse?.name || 'No Course Selected'}
                  </Text>
                  <View style={styles.courseDivider} />
                  <Text style={styles.courseFaculty}>
                    {selectedCourse?.faculty || 'Faculty'}
                  </Text>
                  <Text style={styles.courseDepartment}>
                    {selectedCourse?.department || 'Department'}
                  </Text>
                  {homeData?.enrolledUnits && homeData.enrolledUnits.length > 0 && (
                    <View style={styles.unitsInfo}>
                      <Text style={styles.unitsCount}>
                        {homeData.enrolledUnits.length} units enrolled
                      </Text>
                    </View>
                  )}
                  {role === 'class_rep' && enrollmentCounts[selectedCourse?.id] !== undefined && (
                    <View style={styles.enrollmentInfo}>
                      <Text style={styles.enrollmentCount}>
                        {enrollmentCounts[selectedCourse.id]} member{enrollmentCounts[selectedCourse.id] !== 1 ? 's' : ''} enrolled
                      </Text>
                    </View>
                  )}
                  {role === 'class_rep' && (
                    <View style={styles.playStoreInfo}>
                      <Text style={styles.playStoreText}>
                        Share: https://play.google.com/store/apps/details?id=com.semestra.app&pcampaignid=web_share
                      </Text>
                    </View>
                  )}
                </LinearGradient>
              </View>
            ) : (
              <View style={styles.noCourseCard}>
                <Text style={styles.noCourseGlyph}>◎</Text>
                <Text style={styles.noCourseTitle}>
                  {isGuest ? 'Connect your class to begin' : 'No Course Linked'}
                </Text>
                <Text style={styles.noCourseSubtitle}>
                  {isGuest
                    ? 'Log in to connect your class and unlock class filters, notes, and updates.'
                    : 'Please complete your profile to connect your course'}
                </Text>
                <TouchableOpacity style={styles.changeButton} onPress={() => router.push('/auth')}>
                  <Text style={styles.changeButtonText}>{isGuest ? 'Log in / Connect class' : 'Join / Sign in'}</Text>
                </TouchableOpacity>
              </View>
            )}
          </FadeInView>

          {/* Notes Feed - shown for ALL users (logged-in get extra features) */}
          <FadeInView delay={150}>
            <View style={styles.sectionHeader}>
                <Text style={styles.sectionLabel}>PUBLIC NOTES</Text>
                <View style={styles.sectionLine} />
              </View>
              <Text style={styles.noCourseSubtitle}>
                Browse class-tagged notes now. Connect your class to unlock course, year, period, and unit filters.
              </Text>

              {/* Search */}
              <View style={styles.guestSearchRow}>
                <Text style={{ color: '#4a4a4a', fontSize: 14 }}>🔍</Text>
                <TextInput
                  style={styles.guestSearchInput}
                  placeholder="Search notes..."
                  placeholderTextColor="#4a4a4a"
                  value={guestSearchQuery}
                  onChangeText={setGuestSearchQuery}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>

              {/* Sort toggle */}
              <View style={styles.sortRow}>
                <TouchableOpacity
                  style={[styles.sortChip, guestSortOrder === 'recent' && styles.sortChipActive]}
                  onPress={() => setGuestSortOrder('recent')}
                >
                  <Text style={[styles.sortChipText, guestSortOrder === 'recent' && styles.sortChipTextActive]}>Recent</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.sortChip, guestSortOrder === 'trending' && styles.sortChipActive]}
                  onPress={() => setGuestSortOrder('trending')}
                >
                  <Text style={[styles.sortChipText, guestSortOrder === 'trending' && styles.sortChipTextActive]}>♥ Liked</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.dropdownStack}>
                <TouchableOpacity style={styles.dropdownField} onPress={() => setActiveGuestFilter('course')}>
                  <View style={styles.dropdownFieldTextWrap}>
                    <Text style={styles.dropdownLabel}>Course</Text>
                    <Text style={styles.dropdownValue}>{guestCourseFilter === 'all' ? 'All courses' : guestCourseFilter}</Text>
                  </View>
                  <Text style={styles.dropdownChevron}>⌄</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.dropdownField} onPress={() => setActiveGuestFilter('category')}>
                  <View style={styles.dropdownFieldTextWrap}>
                    <Text style={styles.dropdownLabel}>Type</Text>
                    <Text style={styles.dropdownValue}>{guestCategoryFilter === 'all' ? 'All types' : guestCategoryFilter}</Text>
                  </View>
                  <Text style={styles.dropdownChevron}>⌄</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.dropdownField} onPress={() => setActiveGuestFilter('year')}>
                  <View style={styles.dropdownFieldTextWrap}>
                    <Text style={styles.dropdownLabel}>Year</Text>
                    <Text style={styles.dropdownValue}>{guestYearFilter === 'all' ? 'All years' : guestYearFilter}</Text>
                  </View>
                  <Text style={styles.dropdownChevron}>⌄</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.dropdownField} onPress={() => setActiveGuestFilter('period')}>
                  <View style={styles.dropdownFieldTextWrap}>
                    <Text style={styles.dropdownLabel}>Period</Text>
                    <Text style={styles.dropdownValue}>{guestPeriodFilter === 'all' ? 'All periods' : guestPeriodFilter}</Text>
                  </View>
                  <Text style={styles.dropdownChevron}>⌄</Text>
                </TouchableOpacity>
                {guestTags.length > 0 && (
                  <TouchableOpacity style={styles.dropdownField} onPress={() => setActiveGuestFilter('tag')}>
                    <View style={styles.dropdownFieldTextWrap}>
                      <Text style={styles.dropdownLabel}>Tag</Text>
                      <Text style={styles.dropdownValue}>{guestTagFilter === 'all' ? 'All tags' : guestTagFilter}</Text>
                    </View>
                    <Text style={styles.dropdownChevron}>⌄</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.dropdownField} onPress={() => setActiveGuestFilter('unit')}>
                  <View style={styles.dropdownFieldTextWrap}>
                    <Text style={styles.dropdownLabel}>Unit</Text>
                    <Text style={styles.dropdownValue}>{guestUnitFilter === 'all' ? 'All units' : guestUnitFilter}</Text>
                  </View>
                  <Text style={styles.dropdownChevron}>⌄</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.publicNotesList}>
                {guestNotesPreview.length > 0 ? (
                  guestNotesPreview.map((note, idx) => (
                    <TouchableOpacity
                      key={`${note.id}_${idx}`}
                      style={styles.publicNoteCard}
                      activeOpacity={0.7}
                      onPress={() => { setSelectedGuestNote(note); setShowGuestNoteDetail(true); }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                            <Text style={styles.publicNoteCourse}>{note.courseName}</Text>
                            <View style={{ backgroundColor: 'rgba(16,185,129,0.08)', borderRadius: 3, paddingHorizontal: 5, paddingVertical: 1 }}>
                              <Text style={{ color: '#10b981', fontSize: 8, fontWeight: '700', letterSpacing: 0.5 }}>{note.category}</Text>
                            </View>
                          </View>
                          <Text style={styles.publicNoteTitle}>{note.title}</Text>
                          <Text style={styles.publicNoteMeta}>{note.unitName} • {note.year} • {note.period}</Text>
                          {note.description ? (
                            <Text style={styles.publicNoteDescription} numberOfLines={2}>{note.description}</Text>
                          ) : null}
                          {note.tags && note.tags.length > 0 && (
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                              {note.tags.slice(0, 3).map((tag: string) => (
                                <View key={tag} style={{ backgroundColor: 'rgba(16,185,129,0.1)', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 }}>
                                  <Text style={{ color: '#10b981', fontSize: 9, fontWeight: '600' }}>{tag}</Text>
                                </View>
                              ))}
                              {note.tags.length > 3 && (
                                <Text style={{ color: '#4a4a4a', fontSize: 9 }}>+{note.tags.length - 3}</Text>
                              )}
                            </View>
                          )}
                        </View>
                        <TouchableOpacity
                          style={[styles.likeBtn, guestLikedIds.has(note.id) && styles.likeBtnActive]}
                          onPress={async (e) => {
                            e.stopPropagation();
                            const next = new Set(guestLikedIds);
                            if (next.has(note.id)) next.delete(note.id);
                            else next.add(note.id);
                            setGuestLikedIds(next);
                            await AsyncStorage.setItem('@guest_liked_notes', JSON.stringify([...next]));
                          }}
                        >
                          <Text style={[styles.likeBtnText, guestLikedIds.has(note.id) && styles.likeBtnTextActive]}>
                            {guestLikedIds.has(note.id) ? '♥' : '♡'}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      <TouchableOpacity
                        style={styles.publicNoteAIBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          setGuestAIChatFileId(note.id);
                          setGuestAIChatPdfUrl(note.downloadUrl);
                          setGuestAIChatPdfTitle(note.title);
                          setShowGuestAIChat(true);
                        }}
                      >
                        <Text style={styles.publicNoteAIBtnText}>✦ Chat with AI</Text>
                      </TouchableOpacity>
                    </TouchableOpacity>
                  ))
                ) : (
                  <View style={styles.publicNoteCard}>
                    <Text style={styles.publicNoteTitle}>No public notes yet</Text>
                    <Text style={styles.publicNoteMeta}>
                      {guestSearchQuery.trim()
                        ? 'No notes match your search. Try different keywords.'
                        : 'Public notes only appear when a file is marked community-visible in the files table.'}
                    </Text>
                  </View>
                )}
              </View>
              {guestNotesLoading && <Text style={styles.noCourseSubtitle}>Loading more notes...</Text>}
              {guestNotesHasMore && (
                <TouchableOpacity style={styles.changeButton} onPress={() => setGuestNotesPage(p => p + 1)}>
                  <Text style={styles.changeButtonText}>Load more notes</Text>
                </TouchableOpacity>
              )}

              {/* Quick Actions */}
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionLabel}>⚡ QUICK ACTIONS</Text>
                <View style={styles.sectionLine} />
              </View>
              <View style={styles.featureGrid}>
                <TouchableOpacity style={styles.featureCard} onPress={() => setActiveGuestFilter('course')}>
                  <Text style={styles.featureIcon}>🔍</Text>
                  <Text style={styles.featureTitle}>Filter by course</Text>
                  <Text style={styles.featureDesc}>{guestCourseFilter === 'all' ? 'Tap to pick a course' : guestCourseFilter}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.featureCard} onPress={() => guestTags.length > 0 && setActiveGuestFilter('tag')}>
                  <Text style={styles.featureIcon}>🏷️</Text>
                  <Text style={styles.featureTitle}>Filter by tag</Text>
                  <Text style={styles.featureDesc}>{guestTagFilter === 'all' ? `${guestTags.length || 0} available` : guestTagFilter}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.featureCard} onPress={() => { setGuestSearchQuery(''); }}>
                  <Text style={styles.featureIcon}>📝</Text>
                  <Text style={styles.featureTitle}>Clear search</Text>
                  <Text style={styles.featureDesc}>{guestSearchQuery ? `"${guestSearchQuery}"` : 'No active search'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.featureCard} onPress={() => { setGuestLikedIds(new Set()); AsyncStorage.setItem('@guest_liked_notes', '[]'); }}>
                  <Text style={styles.featureIcon}>♥</Text>
                  <Text style={styles.featureTitle}>Liked notes</Text>
                  <Text style={styles.featureDesc}>{guestLikedIds.size} saved</Text>
                </TouchableOpacity>
              </View>
            </FadeInView>

          {archiveMode && (
            <FadeInView delay={170}>
              <View style={styles.archiveModeCard}>
                <View style={styles.archiveModeTextWrap}>
                  <Text style={styles.archiveModeLabel}>ARCHIVE MODE</Text>
                  <Text style={styles.archiveModeTitle}>{archiveMode.periodName}</Text>
                </View>
                <TouchableOpacity style={styles.archiveExitButton} onPress={exitArchiveMode}>
                  <Text style={styles.archiveExitText}>EXIT</Text>
                </TouchableOpacity>
              </View>
            </FadeInView>
          )}

          {isHolidayState && (
            <FadeInView delay={180}>
              <View style={styles.holidayCard}>
                <Text style={styles.holidayEyebrow}>SEMESTER ENDED</Text>
                <Text style={styles.holidayTitle}>Long holiday mode</Text>
                <Text style={styles.holidayText}>
                  Your class is between semesters right now. Current units are paused until your class representative opens the next semester.
                </Text>
              </View>
            </FadeInView>
          )}

          {/* Stats */}
          <FadeInView delay={220} style={styles.statsSection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>◈ PROGRESS</Text>
              <View style={styles.sectionLine} />
            </View>
            <View style={styles.statsGrid}>
              {stats.map((stat, i) => (
                <View key={i} style={styles.statCard}>
                  <Text style={styles.statIcon}>{stat.icon}</Text>
                  <Text style={styles.statNumber}>{stat.number}</Text>
                  <Text style={styles.statLabel}>{stat.label}</Text>
                </View>
              ))}
            </View>
          </FadeInView>

          {/* Activity Feed */}
          <FadeInView delay={320} style={styles.activitySection}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionLabel}>◉ ACTIVITY</Text>
              <View style={styles.sectionLine} />
            </View>
            <View style={styles.activityList}>
              {activities.length > 0 ? (
                activities.map((item, i) => (
                  <View key={item.id} style={styles.activityItem}>
                    <View style={styles.activityIconWrap}>
                      <Text style={styles.activityIcon}>
                        {getActivityIcon(item.type)}
                      </Text>
                    </View>
                    <View style={styles.activityContent}>
                      <Text style={styles.activityTitle}>{item.title}</Text>
                      <Text style={styles.activityTime}>
                        {item.unitName && `${item.unitName} • `}{item.time}
                      </Text>
                    </View>
                    <Text style={styles.activityArrow}>›</Text>
                  </View>
                ))
              ) : (
                <View style={styles.noActivity}>
                  <Text style={styles.noActivityText}>No recent activity</Text>
                  <Text style={styles.noActivitySubtext}>
                    {isHolidayState
                      ? 'New updates will appear when the next semester starts.'
                      : 'Activity from your enrolled units will appear here'}
                  </Text>
                </View>
              )}
            </View>
          </FadeInView>

          <View style={{ height: 32 }} />
        </ScrollView>
      </LinearGradient>

      <Modal
        transparent
        visible={activeGuestFilter !== null}
        animationType="fade"
        onRequestClose={() => { setActiveGuestFilter(null); setCourseSearchText('') }}
      >
        <TouchableOpacity style={styles.dropdownModalOverlay} activeOpacity={1} onPress={() => { setActiveGuestFilter(null); setCourseSearchText('') }}>
          <TouchableOpacity style={styles.dropdownModalCard} activeOpacity={1} onPress={() => {}}>
            <Text style={styles.dropdownModalTitle}>
              {activeGuestFilter === 'course' ? 'Select course' : activeGuestFilter === 'category' ? 'Select type' : activeGuestFilter === 'year' ? 'Select year' : activeGuestFilter === 'period' ? 'Select period' : activeGuestFilter === 'tag' ? 'Select tag' : 'Select unit'}
            </Text>
            {activeGuestFilter === 'course' && (
              <TextInput
                style={styles.searchInput}
                placeholder="Type a course name..."
                placeholderTextColor="#4a4a4a"
                value={courseSearchText}
                onChangeText={setCourseSearchText}
                autoCapitalize="none"
                autoCorrect={false}
              />
            )}
            <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 8 }}>
                {[
                  { key: 'all', label: activeGuestFilter === 'course' ? 'All courses' : activeGuestFilter === 'category' ? 'All types' : activeGuestFilter === 'year' ? 'All years' : activeGuestFilter === 'period' ? 'All periods' : activeGuestFilter === 'tag' ? 'All tags' : 'All units' },
                  ...(activeGuestFilter === 'course'
                    ? guestCourseOptions
                        .filter((item) => item.toLowerCase().includes(courseSearchText.toLowerCase()))
                        .map((item) => ({ key: item, label: item, count: guestCourseStatsVal[item] || 0 }))
                    : activeGuestFilter === 'category'
                      ? guestCategoryOptions.map((item) => ({ key: item, label: item }))
                      : activeGuestFilter === 'year'
                      ? guestYears.map((item) => ({ key: item, label: item }))
                      : activeGuestFilter === 'period'
                      ? guestPeriods.map((item) => ({ key: item, label: item }))
                      : activeGuestFilter === 'tag'
                      ? guestTags.map((item) => ({ key: item, label: item }))
                      : guestUnits.map((item) => ({ key: item, label: item })))
              ].map((option) => {
                const isSelected =
                  (activeGuestFilter === 'course' && guestCourseFilter === option.key) ||
                  (activeGuestFilter === 'category' && guestCategoryFilter === option.key) ||
                  (activeGuestFilter === 'year' && guestYearFilter === option.key) ||
                  (activeGuestFilter === 'period' && guestPeriodFilter === option.key) ||
                  (activeGuestFilter === 'unit' && guestUnitFilter === option.key) ||
                  (activeGuestFilter === 'tag' && guestTagFilter === option.key)

                return (
                  <TouchableOpacity
                    key={option.key}
                    style={[styles.dropdownOption, isSelected && styles.dropdownOptionActive]}
                    onPress={() => {
                      if (activeGuestFilter === 'course') setGuestCourseFilter(option.key)
                      if (activeGuestFilter === 'category') setGuestCategoryFilter(option.key)
                      if (activeGuestFilter === 'year') setGuestYearFilter(option.key)
                      if (activeGuestFilter === 'period') setGuestPeriodFilter(option.key)
                      if (activeGuestFilter === 'unit') setGuestUnitFilter(option.key)
                      if (activeGuestFilter === 'tag') setGuestTagFilter(option.key)
                      setActiveGuestFilter(null)
                      setCourseSearchText('')
                    }}
                  >
                    <Text style={[styles.dropdownOptionText, isSelected && styles.dropdownOptionTextActive]}>{option.label}</Text>
                    {(activeGuestFilter === 'course' && option.key !== 'all') && (
                      <Text style={styles.dropdownOptionCount}>{option.count || 0} note{(option.count || 0) !== 1 ? 's' : ''}</Text>
                    )}
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Course Switcher Modal */}
      <Modal
        visible={showCourseSwitcher}
        animationType="slide"
        presentationStyle="overFullScreen"
        onRequestClose={() => setShowCourseSwitcher(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Switch Course</Text>
            <View style={styles.courseList}>
              {availableCourses.map((course) => (
                <TouchableOpacity
                  key={course.id}
                  style={[
                    styles.courseOption,
                    selectedCourse?.id === course.id && styles.selectedCourseOption
                  ]}
                  onPress={() => {
                    switchCourse(course);
                    setShowCourseSwitcher(false);
                  }}
                >
                  <View style={styles.courseOptionHeader}>
                    <Text style={styles.courseOptionText}>{course.displayName || course.name}</Text>
                    {selectedCourse?.id === course.id && (
                      <View style={styles.selectedIndicator}>
                        <Text style={styles.selectedIndicatorText}>✓</Text>
                      </View>
                    )}
                  </View>
                  <Text style={styles.courseOptionSubtext}>
                    {course.code} • {course.faculty}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={styles.modalCancelButton}
              onPress={() => setShowCourseSwitcher(false)}
            >
              <Text style={styles.modalCancelButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Note Detail Modal */}
      <Modal
        visible={showGuestNoteDetail}
        transparent
        animationType="slide"
        onRequestClose={() => { setShowGuestNoteDetail(false); setSelectedGuestNote(null); }}
      >
        <TouchableOpacity
          style={styles.noteDetailOverlay}
          activeOpacity={1}
          onPress={() => { setShowGuestNoteDetail(false); setSelectedGuestNote(null); }}
        >
          <TouchableOpacity style={styles.noteDetailCard} activeOpacity={1}>
            <View style={styles.noteDetailHandle} />
            {selectedGuestNote && (
              <>
                <Text style={styles.noteDetailCourse}>{selectedGuestNote.courseName}</Text>
                <Text style={styles.noteDetailTitle}>{selectedGuestNote.title}</Text>
                <Text style={styles.noteDetailMeta}>{selectedGuestNote.unitName} • {selectedGuestNote.year} • {selectedGuestNote.period}</Text>
                {selectedGuestNote.tags && selectedGuestNote.tags.length > 0 && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                    {selectedGuestNote.tags.map((tag: string) => (
                      <View key={tag} style={{ backgroundColor: 'rgba(16,185,129,0.1)', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 }}>
                        <Text style={{ color: '#10b981', fontSize: 11, fontWeight: '600' }}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {selectedGuestNote.description ? (
                  <ScrollView style={{ maxHeight: guestStudyMode ? 120 : 240 }}>
                    <Text style={styles.noteDetailDesc}>{selectedGuestNote.description}</Text>
                  </ScrollView>
                ) : (
                  <Text style={styles.noteDetailDesc}>No description available for this note.</Text>
                )}

                {!guestStudyMode ? (
                  <>
                    <View style={styles.studyBtnRow}>
                      <TouchableOpacity
                        style={[styles.studyBtn, styles.studyBtnFlashcards]}
                        onPress={() => handleGenerateStudy('flashcards')}
                      >
                        <Text style={{ fontSize: 16 }}>🃏</Text>
                        <Text style={[styles.studyBtnText, { color: '#10b981' }]}>Flashcards</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.studyBtn, styles.studyBtnQuiz]}
                        onPress={() => handleGenerateStudy('quiz')}
                      >
                        <Text style={{ fontSize: 16 }}>✍️</Text>
                        <Text style={[styles.studyBtnText, { color: '#3b82f6' }]}>Quiz</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                      {!isGuest && (
                        <TouchableOpacity
                          style={[styles.studyBtn, { flex: 1, backgroundColor: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.2)' }]}
                          onPress={async () => {
                            const { NoteOrganizerService } = await import('@/lib/note-organizer-service');
                            const note = NoteOrganizerService.organizeFromText({
                              title: selectedGuestNote.title,
                              body: selectedGuestNote.description || 'No description',
                              folder: 'General',
                              label: 'Study',
                              tags: [selectedGuestNote.category || 'NOTES', ...(selectedGuestNote.tags || [])],
                              source: subscriptionTier === 'free' ? 'device' : 'cloud',
                              uploadType: 'text',
                            });
                            await NoteOrganizerService.saveLocalNote(note);
                            Alert.alert('Saved', 'Note added to your Notes Organizer in Study Hub.');
                          }}
                        >
                          <Text style={{ fontSize: 14 }}>📥</Text>
                          <Text style={[styles.studyBtnText, { color: '#10b981' }]}>Save</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={[styles.studyBtn, { flex: 1, backgroundColor: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.2)' }]}
                        onPress={() => {
                          setShowGuestNoteDetail(false);
                          setSelectedGuestNote(null);
                          setGuestAIChatFileId(selectedGuestNote.id);
                          setGuestAIChatPdfUrl(selectedGuestNote.downloadUrl);
                          setGuestAIChatPdfTitle(selectedGuestNote.title);
                          setShowGuestAIChat(true);
                        }}
                      >
                        <Text style={{ fontSize: 14 }}>✦</Text>
                        <Text style={[styles.studyBtnText, { color: '#10b981' }]}>AI Chat</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : guestStudyLoading ? (
                  <View style={{ alignItems: 'center', paddingVertical: 24, gap: 10 }}>
                    <ActivityIndicator color="#10b981" size="large" />
                    <Text style={{ color: '#6b7280', fontSize: 13 }}>Generating {guestStudyMode}…</Text>
                  </View>
                ) : guestStudyError ? (
                  <View style={{ alignItems: 'center', paddingVertical: 16, gap: 8 }}>
                    <Text style={{ color: '#ef4444', fontSize: 13 }}>{guestStudyError}</Text>
                    <TouchableOpacity style={styles.studyCloseBtn} onPress={() => setGuestStudyMode(null)}>
                      <Text style={styles.studyCloseBtnText}>Back</Text>
                    </TouchableOpacity>
                  </View>
                ) : guestStudyMode === 'flashcards' && guestStudyData.length > 0 ? (
                  <>
                    <Text style={styles.studyCounter}>{guestStudyCurrent + 1} / {guestStudyData.length}</Text>
                    <ScrollView style={{ maxHeight: 280 }}>
                      <View style={styles.studyCard}>
                        <Text style={styles.studyCardQuestion}>{guestStudyData[guestStudyCurrent]?.q}</Text>
                        {guestStudyRevealed && (
                          <Text style={styles.studyCardAnswer}>{guestStudyData[guestStudyCurrent]?.a}</Text>
                        )}
                      </View>
                    </ScrollView>
                    {!guestStudyRevealed ? (
                      <TouchableOpacity style={styles.studyRevealBtn} onPress={() => setGuestStudyRevealed(true)}>
                        <Text style={styles.studyRevealBtnText}>Reveal Answer</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.studyNavRow}>
                        {guestStudyCurrent > 0 && (
                          <TouchableOpacity style={styles.studyNavBtn} onPress={() => { setGuestStudyCurrent(p => p - 1); setGuestStudyRevealed(false); }}>
                            <Text style={styles.studyNavBtnText}>← Prev</Text>
                          </TouchableOpacity>
                        )}
                        {guestStudyCurrent < guestStudyData.length - 1 ? (
                          <TouchableOpacity style={styles.studyNavBtn} onPress={() => { setGuestStudyCurrent(p => p + 1); setGuestStudyRevealed(false); }}>
                            <Text style={styles.studyNavBtnText}>Next →</Text>
                          </TouchableOpacity>
                        ) : (
                          <TouchableOpacity style={styles.studyCloseBtn} onPress={() => setGuestStudyMode(null)}>
                            <Text style={styles.studyCloseBtnText}>Done</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}
                  </>
                ) : guestStudyMode === 'quiz' && guestStudyData.length > 0 ? (
                  <>
                    <Text style={styles.studyScore}>Score: {guestQuizScore} / {guestStudyData.length}</Text>
                    <Text style={styles.studyCounter}>{guestStudyCurrent + 1} / {guestStudyData.length}</Text>
                    <ScrollView style={{ maxHeight: 300 }}>
                      <View style={styles.studyCard}>
                        <Text style={styles.studyCardQuestion}>{guestStudyData[guestStudyCurrent]?.q}</Text>
                        {guestStudyData[guestStudyCurrent]?.options.map((opt: string, oi: number) => {
                          const correct = guestStudyData[guestStudyCurrent]?.correct;
                          let optStyle = styles.studyOption;
                          let textStyle = styles.studyOptionText;
                          if (guestQuizAnswered) {
                            if (oi === correct) {
                              optStyle = styles.studyOptionCorrect;
                              textStyle = styles.studyOptionTextCorrect;
                            } else if (guestStudySelectedAnswer === oi) {
                              optStyle = styles.studyOptionWrong;
                              textStyle = styles.studyOptionTextWrong;
                            }
                          } else if (guestStudySelectedAnswer === oi) {
                            optStyle = styles.studyOptionSelected;
                          }
                          return (
                            <TouchableOpacity
                              key={oi}
                              style={optStyle}
                              disabled={guestQuizAnswered}
                              onPress={() => setGuestStudySelectedAnswer(oi)}
                            >
                              <Text style={textStyle}>{String.fromCharCode(65 + oi)}) {opt}</Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </ScrollView>
                    {!guestQuizAnswered ? (
                      <TouchableOpacity
                        style={[styles.studyRevealBtn, { opacity: guestStudySelectedAnswer === -1 ? 0.5 : 1 }]}
                        disabled={guestStudySelectedAnswer === -1}
                        onPress={() => {
                          const correct = guestStudyData[guestStudyCurrent]?.correct;
                          if (guestStudySelectedAnswer === correct) setGuestQuizScore(s => s + 1);
                          setGuestQuizAnswered(true);
                        }}
                      >
                        <Text style={styles.studyRevealBtnText}>Submit</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.studyNavRow}>
                        {guestStudyCurrent < guestStudyData.length - 1 ? (
                          <TouchableOpacity style={styles.studyNavBtn} onPress={() => { setGuestStudyCurrent(p => p + 1); setGuestQuizAnswered(false); setGuestStudySelectedAnswer(-1); }}>
                            <Text style={styles.studyNavBtnText}>Next →</Text>
                          </TouchableOpacity>
                        ) : (
                          <TouchableOpacity style={styles.studyCloseBtn} onPress={() => setGuestStudyMode(null)}>
                            <Text style={styles.studyCloseBtnText}>Done</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}
                  </>
                ) : null}
              </>
            )}
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      <VaultAIChatModal
        visible={showGuestAIChat}
        onClose={() => setShowGuestAIChat(false)}
        fileId={guestAIChatFileId}
        pdfUrl={guestAIChatPdfUrl}
        pdfTitle={guestAIChatPdfTitle}
      />
      <FloatingHelpButton screenKey="index" />
    </SafeAreaView>
  );
}

/* const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: {
    flex: 1,
  },
  gridOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    zIndex: 0,
  },
  gridLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(16,185,129,0.04)',
  },
  glowOrb: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(16,185,129,0.07)',
    zIndex: 0,
  },
  scrollView: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  header: {
    paddingTop: 16,
    paddingBottom: 36,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  liveIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dotContainer: {
    width: 10,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10b981',
    position: 'absolute',
  },
  dotRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#10b981',
    position: 'absolute',
  },
  liveText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 3,
  },
  dateText: {
    fontSize: 10,
    color: '#4a4a4a',
    letterSpacing: 2,
    fontWeight: '600',
  },
  greeting: {
    fontSize: 52,
    fontWeight: '900',
    color: '#ffffff',
    lineHeight: 56,
    letterSpacing: -1.5,
    marginBottom: 16,
  },
  greetingLine: {
    width: 48,
    height: 2,
    backgroundColor: '#10b981',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 13,
    color: '#5a5a5a',
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '500',
  },
  courseCard: {
    borderRadius: 2,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    overflow: 'hidden',
  },
  courseGradient: {
    padding: 24,
  },
  courseTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  courseBadge: {
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.4)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  courseBadgeText: {
    fontSize: 9,
    color: '#10b981',
    fontWeight: '700',
    letterSpacing: 2,
  },
  changeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  changeButtonText: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  courseName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -0.5,
    marginBottom: 12,
    lineHeight: 30,
  },
  courseDivider: {
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.15)',
    marginBottom: 12,
  },
  courseFaculty: {
    fontSize: 12,
    color: '#6a6a6a',
    marginBottom: 4,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  courseDepartment: {
    fontSize: 12,
    color: '#5a5a5a',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  unitsInfo: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  unitsCount: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  enrollmentInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  enrollmentCount: {
    fontSize: 11,
    color: '#10b981',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  playStoreInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(16,185,129,0.1)',
  },
  playStoreText: {
    fontSize: 10,
    color: '#6a6a6a',
    fontWeight: '500',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  noCourseCard: {
    borderRadius: 2,
    padding: 32,
    marginBottom: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e1e1e',
    borderStyle: 'dashed',
    backgroundColor: '#080808',
  },
  noCourseGlyph: {
    fontSize: 40,
    color: '#2a2a2a',
    marginBottom: 16,
  },
  noCourseTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#ffffff',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  noCourseSubtitle: {
    fontSize: 13,
    color: '#5a5a5a',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 12,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10b981',
    letterSpacing: 2.5,
  },
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(16,185,129,0.12)',
  },
  statsSection: {
    marginBottom: 32,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#181818',
  },
  statIcon: {
    fontSize: 16,
    color: '#10b981',
    marginBottom: 10,
  },
  statNumber: {
    fontSize: 30,
    fontWeight: '900',
    color: '#ffffff',
    letterSpacing: -1,
    marginBottom: 6,
  },
  statLabel: {
    fontSize: 10,
    color: '#4a4a4a',
    textAlign: 'center',
    lineHeight: 14,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activitySection: {
    marginBottom: 16,
  },
  activityList: {
    gap: 8,
  },
  activityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#080808',
    borderRadius: 2,
    padding: 16,
    borderWidth: 1,
    borderColor: '#141414',
    gap: 14,
  },
  activityIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.3)',
    backgroundColor: 'rgba(16,185,129,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityIcon: {
    fontSize: 13,
    color: '#10b981',
    fontWeight: '700',
  },
  activityContent: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#e0e0e0',
    marginBottom: 3,
    letterSpacing: 0.1,
  },
  activityTime: {
    fontSize: 11,
    color: '#3a3a3a',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activityArrow: {
    fontSize: 20,
    color: '#2a2a2a',
    fontWeight: '300',
  },
  noActivity: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
  },
  noActivityText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4a4a4a',
    marginBottom: 8,
    textAlign: 'center',
  },
  noActivitySubtext: {
    fontSize: 12,
    color: '#2a2a2a',
    textAlign: 'center',
    lineHeight: 18,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#0a0a0a',
    borderRadius: 8,
    padding: 24,
    margin: 20,
    maxWidth: 400,
    width: '100%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 16,
    textAlign: 'center',
  },
  courseList: {
    gap: 8,
  },
  courseOption: {
    backgroundColor: '#080808',
    borderRadius: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: '#141414',
  },
  selectedCourseOption: {
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderColor: '#10b981',
  },
  courseOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    marginBottom: 2,
  },
  courseOptionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  selectedIndicator: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedIndicatorText: {
    fontSize: 12,
    color: '#000000',
    fontWeight: '700',
  },
  courseOptionSubtext: {
    fontSize: 12,
    color: '#6a6a6a',
  },
  modalCancelButton: {
    backgroundColor: '#141414',
    borderRadius: 4,
    padding: 12,
    marginTop: 8,
  },
  modalCancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
    textAlign: 'center',
  },
});
 */

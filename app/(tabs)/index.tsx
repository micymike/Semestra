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
import { ActivityIndicator, Animated, Dimensions, Modal, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { Alert } from '@/lib/alert';
import { Share } from '@/lib/share';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FloatingHelpButton } from '@/components/ui/floating-help-button';
import { FirstRunTour, FIRST_RUN_STORAGE_KEY, SMART_DEFAULT_KEY } from '@/components/ui/whats-new-tour';
import { FeatureAnnouncementBanner } from '@/components/ui/feature-announcement-banner';
import { RateAppBanner } from '@/components/rate-app-banner';
import { RateReviewService } from '@/lib/rate-review-service';
import { VaultAIChatModal } from '@/components/tabs/vault-ai-chat-modal';
import { extractDocumentContext, queryVaultAI } from '@/lib/vault-ai-service-streaming';
import { getMemoryContext } from '@/lib/ai-memory-import';
import { MarkdownText } from '@/components/markdown-text';
import { renderLatex } from '@/lib/latex-renderer';
import { r2FileUploadService } from '@/lib/r2-file-upload';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import { useActiveCourse } from '@/contexts/active-course-context';


const { width } = Dimensions.get('window');

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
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
    backgroundColor: 'rgba(20,184,166,0.04)',
  },
  glowOrb: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(20,184,166,0.07)',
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
    backgroundColor: '#14B8A6',
    position: 'absolute',
  },
  dotRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#14B8A6',
    position: 'absolute',
  },
  liveText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0F766E',
    letterSpacing: 3,
  },
  dateText: {
    fontSize: 10,
    color: '#4B5563',
    letterSpacing: 2,
    fontWeight: '600',
  },
  greeting: {
    fontSize: 52,
    fontWeight: '900',
    color: '#11181C',
    lineHeight: 56,
    letterSpacing: -1.5,
    marginBottom: 16,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusPillText: { fontSize: 10, fontWeight: '800', letterSpacing: 1.6 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  greetingLine: {
    width: 96,
    height: 3,
    borderRadius: 2,
    marginBottom: 12,
  },
  // ── Continue-learning hero ──
  continueCard: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
    overflow: 'hidden',
  },
  continueEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.8, marginBottom: 10 },
  continueTitle: { fontSize: 19, fontWeight: '800', lineHeight: 26, letterSpacing: -0.3, marginBottom: 6 },
  continueMeta: { fontSize: 12, fontWeight: '500', marginBottom: 16 },
  continueCtaRow: { flexDirection: 'row', gap: 10 },
  continuePrimary: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  continuePrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', letterSpacing: 0.2 },
  continueGhost: {
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 1,
  },
  continueGhostText: { fontSize: 13, fontWeight: '700' },
  // ── Quick-action rail ──
  chipRail: { gap: 10, paddingRight: 4 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 16,
  },
  chipDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipGlyph: { fontSize: 14, fontWeight: '800' },
  chipLabel: { fontSize: 13, fontWeight: '700' },
  chipArrow: { fontSize: 18, fontWeight: '300', marginLeft: 2 },
  subtitle: {
    fontSize: 13,
    color: '#4B5563',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    minHeight: 126,
    justifyContent: 'space-between',
  },
  featureTitle: {
    color: '#11181C',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 8,
  },
  featureDesc: {
    color: '#4B5563',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  featureCTA: {
    color: '#0F766E',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  courseCard: {
    borderRadius: 2,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: '#99F6E4',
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
    borderColor: '#99F6E4',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  courseBadgeText: {
    fontSize: 9,
    color: '#0F766E',
    fontWeight: '700',
    letterSpacing: 2,
  },
  changeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  changeButtonText: {
    color: '#0F766E',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  courseName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#11181C',
    letterSpacing: -0.5,
    marginBottom: 12,
    lineHeight: 30,
  },
  courseDivider: {
    height: 1,
    backgroundColor: 'rgba(20,184,166,0.15)',
    marginBottom: 12,
  },
  courseFaculty: {
    fontSize: 12,
    color: '#4B5563',
    marginBottom: 4,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  courseDepartment: {
    fontSize: 12,
    color: '#4B5563',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  unitsInfo: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#99F6E4',
  },
  unitsCount: {
    fontSize: 11,
    color: '#0F766E',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  enrollmentInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#99F6E4',
  },
  enrollmentCount: {
    fontSize: 11,
    color: '#0F766E',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  playStoreInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#99F6E4',
  },
  playStoreText: {
    fontSize: 10,
    color: '#4B5563',
    fontWeight: '500',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  playStoreShareBtn: {
    marginTop: 4,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.08)',
  },
  playStoreShareText: {
    fontSize: 11,
    color: '#0F766E',
    fontWeight: '600',
  },
  noCourseCard: {
    borderRadius: 2,
    padding: 32,
    marginBottom: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderStyle: 'dashed',
    backgroundColor: '#FFFFFF',
  },
  noCourseGlyph: {
    fontSize: 40,
    color: '#4B5563',
    marginBottom: 16,
  },
  noCourseTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#11181C',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  noCourseSubtitle: {
    fontSize: 13,
    color: '#4B5563',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  filterRow: {
    gap: 8,
    paddingBottom: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  filterChipActive: {
    backgroundColor: 'rgba(20,184,166,0.12)',
    borderColor: '#99F6E4',
  },
  filterChipText: {
    color: '#4B5563',
    fontSize: 11,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: '#0F766E',
  },
  guestSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    marginBottom: 12,
    gap: 8,
  },
  guestSearchInput: {
    flex: 1,
    paddingVertical: 11,
    color: '#11181C',
    fontSize: 13,
  },
  categoryTabsRow: { marginBottom: 12 },
  categoryTabsContent: { paddingHorizontal: 20, gap: 8 },
  categoryTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  categoryTabActive: {
    backgroundColor: 'rgba(20,184,166,0.12)',
    borderColor: '#99F6E4',
  },
  categoryTabText: { color: '#4B5563', fontSize: 12, fontWeight: '600' },
  categoryTabTextActive: { color: '#0F766E' },
  noteCarousel: { marginBottom: 16 },
  noteCarouselContent: { paddingHorizontal: 20, gap: 12 },
  notePreviewCard: {
    width: 160,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    overflow: 'hidden',
  },
  noteAccentBar: { height: 3, width: '100%' },
  notePreviewBody: { padding: 12, minHeight: 140, justifyContent: 'space-between' },
  notePreviewUnitCode: { color: '#4B5563', fontSize: 10, fontWeight: '700', letterSpacing: 0.5, marginBottom: 6 },
  notePreviewTitle: { color: '#11181C', fontSize: 13, fontWeight: '700', lineHeight: 18 },
  notePreviewFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  notePreviewBadge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  notePreviewBadgeText: { fontSize: 9, fontWeight: '700' },
  notePreviewHeart: { fontSize: 16, color: '#4B5563' },
  notePreviewHeartActive: { color: '#ef4444' },
  noteEmptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 24,
    marginHorizontal: 20,
    alignItems: 'center',
  },
  noteEmptyTitle: { color: '#11181C', fontSize: 14, fontWeight: '700', marginBottom: 4 },
  noteEmptyMeta: { color: '#4B5563', fontSize: 12, textAlign: 'center' },
  communityNotesCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginBottom: 20,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  communityNotesIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(20,184,166,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  communityNotesIcon: { fontSize: 24 },
  communityNotesBody: { flex: 1 },
  communityNotesTitle: { color: '#11181C', fontSize: 16, fontWeight: '800', marginBottom: 4 },
  communityNotesSubtitle: { color: '#4B5563', fontSize: 12, lineHeight: 17 },
  communityNotesArrow: { color: '#0F766E', fontSize: 20, fontWeight: '700', marginLeft: 12 },
  loadMoreBtn: {
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 16,
  },
  loadMoreBtnText: { color: '#0F766E', fontSize: 12, fontWeight: '700' },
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
    color: '#4B5563',
  },
  likeBtnTextActive: {
    color: '#ef4444',
  },
  noteDetailOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  noteDetailCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 24,
    paddingBottom: 30,
    width: '92%',
    maxWidth: 520,
    maxHeight: '88%',
  },
  noteDetailHandle: {
    width: 36,
    height: 4,
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 20,
  },
  noteDetailCourse: {
    color: '#0F766E',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  noteDetailTitle: {
    color: '#11181C',
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 6,
  },
  noteDetailMeta: {
    color: '#4B5563',
    fontSize: 12,
    marginBottom: 16,
  },
  noteDetailDesc: {
    color: '#4B5563',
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
    backgroundColor: '#14B8A6',
  },
  noteDetailAIButtonText: {
    color: '#FFFFFF',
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
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderColor: '#99F6E4',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
    marginBottom: 16,
  },
  studyCardQuestion: {
    color: '#11181C',
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    marginBottom: 16,
  },
  studyCardAnswer: {
    color: '#99F6E4',
    fontSize: 14,
    lineHeight: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  studyOption: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 8,
    backgroundColor: '#FFFFFF',
  },
  studyOptionSelected: {
    borderColor: '#14B8A6',
    backgroundColor: 'rgba(20,184,166,0.1)',
  },
  studyOptionCorrect: {
    borderColor: '#14B8A6',
    backgroundColor: 'rgba(20,184,166,0.15)',
  },
  studyOptionWrong: {
    borderColor: '#ef4444',
    backgroundColor: 'rgba(239,68,68,0.1)',
  },
  studyOptionText: {
    color: '#4B5563',
    fontSize: 13,
    fontWeight: '600',
  },
  studyOptionTextCorrect: {
    color: '#0F766E',
  },
  studyOptionTextWrong: {
    color: '#ef4444',
  },
  studyCounter: {
    color: '#4B5563',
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
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  studyNavBtnText: {
    color: '#11181C',
    fontSize: 13,
    fontWeight: '600',
  },
  studyRevealBtn: {
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#14B8A6',
  },
  studyRevealBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  studyScore: {
    color: '#0F766E',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 16,
  },
  studyCloseBtn: {
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  studyCloseBtnText: {
    color: '#4B5563',
    fontSize: 12,
    fontWeight: '600',
  },
  endStudyBtn: {
    marginTop: 10,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  endStudyBtnText: {
    color: '#4B5563',
    fontSize: 12,
    fontWeight: '600',
  },
  gradeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  againBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(248,113,113,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(248,113,113,0.2)',
    borderRadius: 12,
    paddingVertical: 12,
  },
  againBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#f87171',
  },
  hardBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(251,191,36,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.2)',
    borderRadius: 12,
    paddingVertical: 12,
  },
  hardBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#fbbf24',
  },
  goodBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(20,184,166,0.08)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 12,
    paddingVertical: 12,
  },
  goodBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F766E',
  },
  easyBtn: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(59,130,246,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(59,130,246,0.2)',
    borderRadius: 12,
    paddingVertical: 12,
  },
  easyBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#3b82f6',
  },
  gradeSubText: {
    fontSize: 9,
    color: '#4B5563',
    fontWeight: '500',
  },
  holidayCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    padding: 20,
    marginBottom: 28,
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  holidayEyebrow: {
    fontSize: 9,
    color: '#0F766E',
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 8,
  },
  holidayTitle: {
    fontSize: 18,
    color: '#11181C',
    fontWeight: '800',
    marginBottom: 8,
  },
  holidayText: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 18,
  },
  archiveModeCard: {
    backgroundColor: 'rgba(20,184,166,0.08)',
    borderRadius: 2,
    padding: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#99F6E4',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  archiveModeTextWrap: {
    flex: 1,
  },
  archiveModeLabel: {
    fontSize: 9,
    color: '#0F766E',
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 3,
  },
  archiveModeTitle: {
    fontSize: 13,
    color: '#11181C',
    fontWeight: '700',
  },
  archiveExitButton: {
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 2,
  },
  archiveExitText: {
    color: '#0F766E',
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
  sectionLink: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  activityRail: { width: 14, alignItems: 'center', alignSelf: 'stretch', paddingTop: 4 },
  activityDot: { width: 9, height: 9, borderRadius: 5 },
  activityRailLine: { width: 1.5, flex: 1, marginTop: 5, borderRadius: 1 },
  activityChevron: { fontSize: 20, fontWeight: '300', alignSelf: 'center' },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0F766E',
    letterSpacing: 2.5,
  },
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(20,184,166,0.12)',
  },
  featureCtaPill: {
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginTop: 'auto',
  },
  featureCTAText: {
    color: '#0F766E',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  statIcon: {
    fontSize: 16,
    color: '#0F766E',
    marginBottom: 10,
  },
  statNumber: {
    fontSize: 30,
    fontWeight: '900',
    color: '#11181C',
    letterSpacing: -1,
    marginBottom: 6,
  },
  statLabel: {
    fontSize: 10,
    color: '#4B5563',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 14,
  },
  activityIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityIcon: {
    fontSize: 13,
    color: '#0F766E',
    fontWeight: '700',
  },
  activityContent: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#11181C',
    marginBottom: 3,
    letterSpacing: 0.1,
  },
  activityTime: {
    fontSize: 11,
    color: '#4B5563',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activityArrow: {
    fontSize: 20,
    color: '#4B5563',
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
    color: '#4B5563',
    marginBottom: 8,
    textAlign: 'center',
  },
  noActivitySubtext: {
    fontSize: 12,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 18,
  },
  noActivityCta: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#14B8A6',
  },
  noActivityCtaText: {
    color: '#0F766E',
    fontSize: 12,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 24,
    margin: 20,
    maxWidth: 400,
    width: '100%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#11181C',
    marginBottom: 16,
    textAlign: 'center',
  },
  courseList: {
    gap: 8,
  },
  courseOption: {
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  selectedCourseOption: {
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderColor: '#14B8A6',
  },
  courseOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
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
    backgroundColor: '#14B8A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedIndicatorText: {
    fontSize: 12,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  courseOptionSubtext: {
    fontSize: 12,
    color: '#4B5563',
  },
  modalCancelButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    padding: 12,
    marginTop: 8,
  },
  modalCancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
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

export default function HomeScreen() {
  const { user, role, isEnrolled, loading: authLoading } = useAuth();
  const { palette, isDark } = useTheme();
  const { activeClassId, setActiveClass } = useActiveCourse();
  const router = useRouter();
  const isGuest = !user;

  // Simplified state for invite code flow
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [academicInfo, setAcademicInfo] = useState<any>(null);
  const [availableCourses, setAvailableCourses] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showRateBanner, setShowRateBanner] = useState(false);

  // Review nudge lifecycle: count the launch once, then ask the service
  // whether this session earned a gentle prompt.
  useEffect(() => {
    RateReviewService.recordAppLaunch();
  }, []);
  const [showCourseSwitcher, setShowCourseSwitcher] = useState(false);
  const [enrollmentCounts, setEnrollmentCounts] = useState<Record<string, number>>({});
  const [archiveMode, setArchiveMode] = useState<ArchiveMode | null>(null);
  const [guestNotes, setGuestNotes] = useState<any[]>([]);
  const [guestNotesPage, setGuestNotesPage] = useState(1);
  const [guestNotesHasMore, setGuestNotesHasMore] = useState(true);
  const [guestNotesLoading, setGuestNotesLoading] = useState(false);
  const [guestCategoryFilter, setGuestCategoryFilter] = useState('all');
  const CATEGORY_COLORS: Record<string, string> = {
    NOTES: '#14B8A6',
    CATS: '#f59e0b',
    PAST_PAPERS: '#3b82f6',
    ASSIGNMENTS: '#8b5cf6',
    REFERENCES: '#6b7280',
  };
  const CATEGORY_TABS = ['All', 'Notes', 'CATs', 'Past Papers', 'Assignments'];
  const [guestAIChatFileId, setGuestAIChatFileId] = useState<string>('');
  const [guestAIChatPdfUrl, setGuestAIChatPdfUrl] = useState<string>('');
  const [guestAIChatPdfTitle, setGuestAIChatPdfTitle] = useState<string>('');
  const [showGuestAIChat, setShowGuestAIChat] = useState(false);
  const [viewerVisible, setViewerVisible] = useState(false);
  const [viewerFileId, setViewerFileId] = useState<string>('');
  const [viewerPdfUrl, setViewerPdfUrl] = useState<string>('');
  const [viewerPdfTitle, setViewerPdfTitle] = useState<string>('');
  const [guestSearchQuery, setGuestSearchQuery] = useState('');
  const [guestLikedIds, setGuestLikedIds] = useState<Set<string>>(new Set());
  const [selectedGuestNote, setSelectedGuestNote] = useState<any | null>(null);
  const [showGuestNoteDetail, setShowGuestNoteDetail] = useState(false);

  const resolveFileUrl = async (note: any): Promise<string> => {
    if (note.downloadUrl) return note.downloadUrl;
    try {
      const { downloadUrl } = await r2FileUploadService.getDownloadUrl(note.id);
      return downloadUrl || '';
    } catch {
      return '';
    }
  };
  const [guestStudyMode, setGuestStudyMode] = useState<'flashcards' | 'quiz' | null>(null);
  const [guestStudyData, setGuestStudyData] = useState<any[]>([]);
  const [guestStudyLoading, setGuestStudyLoading] = useState(false);
  const [guestStudyError, setGuestStudyError] = useState('');
  const [guestStudyCurrent, setGuestStudyCurrent] = useState(0);
  const [guestStudyRevealed, setGuestStudyRevealed] = useState(false);
  const [guestQuizScore, setGuestQuizScore] = useState(0);
  const [guestQuizAnswered, setGuestQuizAnswered] = useState(false);
  const [guestStudySelectedAnswer, setGuestStudySelectedAnswer] = useState(-1);
  const [guestStudyCount, setGuestStudyCount] = useState(5);
  const [guestStudyPicking, setGuestStudyPicking] = useState<'flashcards' | 'quiz' | null>(null);
  const [guestFlashcardScore, setGuestFlashcardScore] = useState(0);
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

      // Single enrollment query for every role — reps and students alike.
      // The switcher (and the whole app) follows activeClassId from context.
      const { data: enrollmentData, error: enrollmentError } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', user.id)
        .eq('is_active', true);

      let courseInfo = null;

      if (enrollmentError) {
        console.error('[Index] Enrollment query failed:', enrollmentError);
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

            // Active course wins (context, persisted); otherwise keep the
            // previous selection if still enrolled, else first class.
            const defaultCourse =
              allCourses.find((c) => c.id === activeClassId) ??
              (selectedCourse && allCourses.find(c => c.id === selectedCourse.id)
                ? selectedCourse
                : allCourses[0]);

            courseInfo = defaultCourse;

            console.log('[Index] Enrolled classes:', {
              totalEnrollments: enrollmentData.length,
              availableCourses: allCourses.length,
              selectedCourse: defaultCourse.name
            });
          }
        } else {
          console.warn('[Index] Not enrolled in any class:', user.id);
          setAvailableCourses([]);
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
    setActiveClass(course.id);
    setShowCourseSwitcher(false);
  };
  const filteredGuestNotes = guestNotes
    .filter((note) =>
      (guestCategoryFilter === 'all' || note.category === guestCategoryFilter) &&
      (!guestSearchQuery.trim() ||
        note.title.toLowerCase().includes(guestSearchQuery.toLowerCase()) ||
        note.description.toLowerCase().includes(guestSearchQuery.toLowerCase()))
    );
  const guestNotesPreview = filteredGuestNotes.slice(0, 12);
  const tierFeatures = useMemo(() => {
    const base = [
      {
        key: 'ai',
        title: 'AI tutor',
        desc: 'Ask anything, upload notes, get flashcards — your study buddy.',
        cta: '✦ Ask AI',
        onPress: () => router.push('/(tabs)/ai-tutor'),
      },
      {
        key: 'study',
        title: 'Study hub',
        desc: 'Notes, flashcards, quizzes, and study tools — online or offline.',
        cta: '📄 Study tools',
        onPress: () => router.push('/(tabs)/ai-tools'),
      },
      {
        key: 'class',
        title: 'Class management',
        desc: 'Announcements, units, and updates from your class rep.',
        cta: 'Open class tools',
        onPress: () => router.push('/(tabs)/unit-dashboard'),
      },
      {
        key: 'explore',
        title: 'Explore courses',
        desc: 'Browse open courses from MIT, Coursera, edX, and more.',
        cta: 'Browse courses',
        onPress: () => router.push('/explore-courses' as any),
      },
    ];

    return base;
  }, [router]);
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

  // Follow the global active course (e.g. switched from Settings)
  useEffect(() => {
    if (user && activeClassId && (!selectedCourse || selectedCourse.id !== activeClassId)) {
      refreshCourse();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClassId]);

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
      // Rate nudge is live. No native rebuild needed: on old binaries
      // isAvailableAsync() is false and it falls back to the Play Store link.
      RateReviewService.shouldShowRatePrompt().then((show) => {
        if (mounted) setShowRateBanner(show);
      });
      return () => {
        mounted = false;
      };
    }, [refreshHomeData]),
  );

  const stats = [
    { number: homeData?.stats.activeUnits.toString() || '0', label: 'Active\nUnits', icon: '◈' },
    { number: homeData?.stats.totalMaterials.toString() || '0', label: 'Study\nMaterials', icon: '◉' },
  ];

  // Smart default tab: brand-new accounts with nothing yet skip the empty
  // Home dashboard and land straight in the Study Hub. Runs once ever —
  // existing users and anyone with content never get redirected. First
  // launch is exempt (the welcome tour guides instead of yanking).
  useEffect(() => {
    if (loading || !homeData) return;
    let cancelled = false;
    (async () => {
      const [done, tourSeen] = await Promise.all([
        storage.getRawData<boolean>(SMART_DEFAULT_KEY),
        storage.getRawData<boolean>(FIRST_RUN_STORAGE_KEY),
      ]);
      if (cancelled || done) return;
      const empty = (homeData.stats.activeUnits || 0) === 0 && (homeData.stats.totalMaterials || 0) === 0;
      if (!empty || !tourSeen) {
        await storage.saveRawData(SMART_DEFAULT_KEY, true);
        return;
      }
      await storage.saveRawData(SMART_DEFAULT_KEY, true);
      router.replace('/(tabs)/ai-tools');
    })();
    return () => { cancelled = true; };
  }, [loading, homeData]);

  const activities = homeData?.activities.slice(0, 5) || [];
  // Hero inputs: time-aware greeting + the single freshest update.
  const dayPart = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);
  const latestActivity = activities[0] as any | undefined;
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
    setGuestStudyPicking(null);
    setGuestStudyLoading(true);
    setGuestStudyError('');
    setGuestStudyData([]);
    setGuestStudyCurrent(0);
    setGuestStudyRevealed(false);
    setGuestQuizScore(0);
    setGuestQuizAnswered(false);
    setGuestFlashcardScore(0);
    try {
      const ctx = {
        title: selectedGuestNote.title,
        content: selectedGuestNote.description || 'No content available.',
        type: 'document' as const,
      };
      const count = guestStudyCount;
      const prompt = mode === 'flashcards'
        ? `Generate ${count} flashcards from this note. Format each flashcard as:
Q: [question]
A: [answer]

Separate each flashcard with a blank line. Keep questions clear and answers concise.`
        : `Generate ${count} multiple-choice quiz questions from this note. Format each as:
Q: [question]
A) [option]
B) [option]
C) [option]
D) [option]
Correct: [letter A/B/C/D]

Separate each question with a blank line.`;
      const memCtxHome = await getMemoryContext();
      const response = await queryVaultAI(prompt, ctx, [], selectedGuestNote.id, {
        persona: memCtxHome.persona,
        memory: memCtxHome.memory,
        customInstructions: memCtxHome.customInstructions,
      });
      if (mode === 'flashcards') {
        const qaRegex = /(?:Q|Question)\s*\d*\s*:\s*([\s\S]*?)\s*(?:A|Answer)\s*\d*\s*:\s*([\s\S]*?)(?=\s*(?:-{2,}\s*)?(?:Q|Question)\s*\d*\s*:|$)/gi;
        const cards = Array.from(response.matchAll(qaRegex))
          .map((m) => ({ q: m[1].trim(), a: m[2].trim() }))
          .filter((c) => c.q && c.a);
        if (cards.length === 0) throw new Error('Could not parse flashcards from response');
        setGuestStudyData(cards);
      } else {
        const quizRegex = /(?:Q|Question)\s*\d*\s*:\s*([\s\S]*?)\s*A\)\s*([\s\S]*?)\s*B\)\s*([\s\S]*?)\s*C\)\s*([\s\S]*?)\s*D\)\s*([\s\S]*?)\s*Correct\s*:\s*([A-D])/gi;
        const questions = Array.from(response.matchAll(quizRegex))
          .map((m) => ({
            q: m[1].trim(),
            options: [m[2], m[3], m[4], m[5]].map((o) => o.trim()),
            correct: 'ABCD'.indexOf(m[6].toUpperCase()),
          }))
          .filter((question) => question.q && question.options.every(Boolean) && question.correct >= 0);
        if (questions.length === 0) throw new Error('Could not parse quiz from response');
        setGuestStudyData(questions);
      }
    } catch (err: any) {
      // Don't surface raw parser/network errors to students — translate them.
      const msg = String(err?.message || '');
      setGuestStudyError(
        msg.includes('parse flashcards') || msg.includes('parse quiz')
          ? "The AI's answer came back in an unexpected format. Try generating again."
          : "Couldn't generate that right now. Check your connection and try again.",
      );
    } finally {
      setGuestStudyLoading(false);
    }
  };

  const handleGradeFlashcard = (rating: 0 | 1 | 2 | 3) => {
    if (rating >= 2) setGuestFlashcardScore(s => s + 1);
    if (guestStudyCurrent < guestStudyData.length - 1) {
      setGuestStudyCurrent(p => p + 1);
      setGuestStudyRevealed(false);
    } else {
      const finalScore = guestFlashcardScore + (rating >= 2 ? 1 : 0);
      const total = guestStudyData.length;
      Alert.alert(
        'Session Complete!',
        `Score: ${Math.round((finalScore / total) * 100)}%\n${finalScore}/${total} correct`
      );
      setGuestStudyMode(null);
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
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
      {/* Ambient background grid */}
      <View style={styles.gridOverlay} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>

      {/* Glow orb */}
      <View style={styles.glowOrb} pointerEvents="none" />

      <LinearGradient
        colors={isDark ? ['#060D0C', '#0B1A17', '#060D0C'] : ['#FFFFFF', '#F0FDFA', '#FFFFFF']}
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
              tintColor="#0F766E"
              colors={["#14B8A6"]}
            />
          }
        >
          {/* Header — the Daily Desk */}
          <FadeInView delay={0} style={styles.header}>
            <View style={styles.statusRow}>
              <View style={[styles.statusPill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                <Text style={[styles.statusPillText, { color: palette.primary }]}>
                  {new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()}
                </Text>
              </View>
              <View style={[styles.statusPill, { borderColor: palette.border, backgroundColor: palette.card }]}>
                <View style={[styles.statusDot, { backgroundColor: palette.primary }]} />
                <Text style={[styles.statusPillText, { color: palette.muted }]}>
                  {isGuest ? 'EXPLORE MODE' : `${homeData?.stats.activeUnits || 0} ACTIVE`}
                </Text>
              </View>
            </View>
            <Text style={[styles.greeting, { color: palette.text }]}>
              {`${dayPart}, ${user?.user_metadata?.full_name?.split(' ')[0] || 'there'}!\nWelcome back.`}
            </Text>
            <LinearGradient
              colors={[palette.primary, 'transparent']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.greetingLine}
            />
            <Text style={[styles.subtitle, { color: palette.muted }]}>Your academic journey continues</Text>
          </FadeInView>

          {/* First-run fork (Nov 5): new users with no class + no activity + 0 units
              Friendly reassurance first — no code needed to get value.
              All buttons route to existing screens, no logic change. */}
          {!loading && !selectedCourse && !latestActivity && (homeData?.stats.activeUnits || 0) === 0 && (
            <FadeInView delay={20}>
              <View style={[styles.continueCard, { backgroundColor: palette.card, borderColor: palette.tintBorder, borderWidth: 1.5 }]}>
                <Text style={[styles.continueEyebrow, { color: palette.primary }]}>✦ NEW HERE? DO NOT WORRY</Text>
                <Text style={[styles.continueTitle, { color: palette.text }]} numberOfLines={3}>
                  No class code? Start here.
                </Text>
                <Text style={[styles.continueMeta, { color: palette.muted }]} numberOfLines={3}>
                  Upload notes, ask AI, make flashcards — join your class anytime later.
                </Text>
                <TouchableOpacity
                  style={[styles.continuePrimary, { backgroundColor: palette.primary, marginBottom: 10 }]}
                  onPress={() => router.push('/(tabs)/ai-tools')}
                  activeOpacity={0.85}
                >
                  <Text style={styles.continuePrimaryText}>Start studying →</Text>
                </TouchableOpacity>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <TouchableOpacity
                    style={[styles.continueGhost, { borderColor: palette.tintBorder, flex: 1, alignItems: 'center' }]}
                    onPress={() =>
                      isGuest
                        ? router.push('/auth')
                        : router.push('/class-management/role-selection-screen')
                    }
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.continueGhostText, { color: palette.primary }]}>🎓 I have a code</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.continueGhost, { borderColor: palette.tintBorder, flex: 1, alignItems: 'center' }]}
                    onPress={() => router.push('/(tabs)/ai-tutor')}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.continueGhostText, { color: palette.primary }]}>✦ Ask AI</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </FadeInView>
          )}

          {/* Continue learning — the hero. Most important card on the screen:
              one tap back into whatever moved last. */}
          <FadeInView delay={40}>
            {latestActivity && !isGuest ? (
              <View style={[styles.continueCard, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
                <Text style={[styles.continueEyebrow, { color: palette.primary }]}>◉ PICK UP WHERE YOU LEFT OFF</Text>
                <Text style={[styles.continueTitle, { color: palette.text }]} numberOfLines={2}>
                  {latestActivity.title}
                </Text>
                <Text style={[styles.continueMeta, { color: palette.muted }]} numberOfLines={1}>
                  {latestActivity.unitName}{latestActivity.time ? ` • ${latestActivity.time}` : ''}
                </Text>
                <View style={styles.continueCtaRow}>
                  <TouchableOpacity
                    style={[styles.continuePrimary, { backgroundColor: palette.primary }]}
                    onPress={() => router.push('/(tabs)/unit-dashboard')}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.continuePrimaryText}>Open my units →</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.continueGhost, { borderColor: palette.tintBorder }]}
                    onPress={() => router.push('/(tabs)/ai-tutor')}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.continueGhostText, { color: palette.primary }]}>Ask AI</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={[styles.continueCard, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder }]}>
                <Text style={[styles.continueEyebrow, { color: palette.primary }]}>✦ START HERE</Text>
                <Text style={[styles.continueTitle, { color: palette.text }]} numberOfLines={2}>
                  {isGuest ? 'Chat with the AI tutor — no account needed' : 'Ask the AI tutor anything'}
                </Text>
                <Text style={[styles.continueMeta, { color: palette.muted }]} numberOfLines={1}>
                  Notes, past papers, flashcards — all in Study hub
                </Text>
                <View style={styles.continueCtaRow}>
                  <TouchableOpacity
                    style={[styles.continuePrimary, { backgroundColor: palette.primary }]}
                    onPress={() => router.push('/(tabs)/ai-tutor')}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.continuePrimaryText}>Chat with AI →</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.continueGhost, { borderColor: palette.tintBorder }]}
                    onPress={() => router.push('/(tabs)/ai-tools')}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.continueGhostText, { color: palette.primary }]}>Study hub</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </FadeInView>

          {/* Feature Announcement Banner */}
          <FadeInView delay={60}>
            <FeatureAnnouncementBanner />
          </FadeInView>

          {/* Gentle review nudge — appears rarely, dismissible forever.
              Safe without a rebuild: falls back to the Play Store link
              until a fresh APK ships the native dialog. */}
          {showRateBanner && (
            <FadeInView delay={80}>
              <RateAppBanner onDone={() => setShowRateBanner(false)} />
            </FadeInView>
          )}

          {/* Quick actions — one-thumb rail instead of three heavy cards */}
          <FadeInView delay={120}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRail}
            >
              {tierFeatures.map((feature) => (
                <TouchableOpacity
                  key={feature.key}
                  style={[styles.chip, { backgroundColor: palette.card, borderColor: palette.border }]}
                  onPress={feature.onPress}
                  activeOpacity={0.75}
                >
                  <View style={[styles.chipDot, { backgroundColor: palette.primarySoft }]}>
                    <Text style={[styles.chipGlyph, { color: palette.primary }]}>
                      {feature.key === 'class' ? '◈' : feature.key === 'study' ? '✦' : '◎'}
                    </Text>
                  </View>
                  <Text style={[styles.chipLabel, { color: palette.text }]}>{feature.cta}</Text>
                  <Text style={[styles.chipArrow, { color: palette.primary }]}>›</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </FadeInView>

          <FadeInView delay={180}>
            {selectedCourse ? (
              <View style={[styles.courseCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <LinearGradient
                  colors={['rgba(20,184,166,0.08)', 'rgba(20,184,166,0.02)']}
                  style={styles.courseGradient}
                >
                  <View style={styles.courseTopRow}>
                    <View style={[styles.courseBadge, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                      <Text style={[styles.courseBadgeText, { color: palette.primary }]}>◈ ENROLLED</Text>
                    </View>
                    {availableCourses.length > 1 && (
                      <TouchableOpacity style={[styles.changeButton, { borderColor: palette.tintBorder }]} onPress={() => setShowCourseSwitcher(true)}>
                        <Text style={[styles.changeButtonText, { color: palette.primary }]}>SWITCH →</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  <Text style={[styles.courseName, { color: palette.text }]}>
                    {selectedCourse?.name || 'No Course Selected'}
                  </Text>
                  <View style={[styles.courseDivider, { backgroundColor: palette.border }]} />
                  <Text style={[styles.courseFaculty, { color: palette.text }]}>
                    {selectedCourse?.faculty || 'Faculty'}
                  </Text>
                  <Text style={[styles.courseDepartment, { color: palette.muted }]}>
                    {selectedCourse?.department || 'Department'}
                  </Text>
                  {homeData?.enrolledUnits && homeData.enrolledUnits.length > 0 && (
                    <View style={styles.unitsInfo}>
                      <Text style={[styles.unitsCount, { color: palette.primary }]}>
                        {homeData.enrolledUnits.length} units enrolled
                      </Text>
                    </View>
                  )}
                  {role === 'class_rep' && enrollmentCounts[selectedCourse?.id] !== undefined && (
                    <View style={styles.enrollmentInfo}>
                      <Text style={[styles.enrollmentCount, { color: palette.primary }]}>
                        {enrollmentCounts[selectedCourse.id]} member{enrollmentCounts[selectedCourse.id] !== 1 ? 's' : ''} enrolled
                      </Text>
                    </View>
                  )}
                  {role === 'class_rep' && (
                    <View style={styles.playStoreInfo}>
                      <TouchableOpacity
                        style={[styles.playStoreShareBtn, { borderColor: palette.tintBorder }]}
                        activeOpacity={0.8}
                        onPress={async () => {
                          const link =
                            'https://play.google.com/store/apps/details?id=com.semestra.app&pcampaignid=web_share';
                          try {
                            await Share.share({ message: `Study with Semestra: ${link}` });
                          } catch {
                            Alert.alert('Share Semestra', link);
                          }
                        }}
                      >
                        <Text style={[styles.playStoreShareText, { color: palette.primary }]}>Share Semestra with classmates ↗</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </LinearGradient>
              </View>
            ) : (
              <View style={[styles.noCourseCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <Text style={[styles.noCourseGlyph, { color: palette.primary }]}>◎</Text>
                <Text style={[styles.noCourseTitle, { color: palette.text }]}>
                  {isGuest ? 'Connect your class to begin' : 'No Course Linked'}
                </Text>
                <Text style={[styles.noCourseSubtitle, { color: palette.muted }]}>
                  {isGuest
                    ? 'Log in to connect your class and unlock class filters, notes, and updates.'
                    : 'Join your class with the class code from your class rep to unlock units, notes, and updates.'}
                </Text>
                <TouchableOpacity
                  style={[styles.changeButton, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
                  onPress={() =>
                    isGuest
                      ? router.push('/auth')
                      : router.push('/class-management/role-selection-screen')
                  }
                >
                  <Text style={[styles.changeButtonText, { color: palette.primary }]}>{isGuest ? 'Log in / Connect class' : 'Join your class'}</Text>
                </TouchableOpacity>
              </View>
            )}
          </FadeInView>

          {/* Don't know where to start? — shown only when the account is
              empty (no units, no materials). Action, not docs: each button
              drops the student straight into the flow. */}
          {(homeData?.stats.activeUnits || 0) === 0 &&
            (homeData?.stats.totalMaterials || 0) === 0 &&
            !loading && (
            <FadeInView delay={140}>
              <View style={[styles.communityNotesCard, { backgroundColor: palette.card, borderColor: palette.primary }]}>
                <View style={styles.communityNotesBody}>
                  <Text style={[styles.communityNotesTitle, { color: palette.text }]}>
                    Don&apos;t know where to start? 👇
                  </Text>
                  <Text style={[styles.communityNotesSubtitle, { color: palette.muted }]}>
                    Pick one — you&apos;ll be studying in under a minute.
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                    <TouchableOpacity
                      style={[styles.changeButton, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
                      activeOpacity={0.8}
                      onPress={() => router.push('/(tabs)/ai-tools')}
                    >
                      <Text style={[styles.changeButtonText, { color: palette.primary }]}>📝 Upload a note → get flashcards</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.changeButton, { borderColor: palette.tintBorder }]}
                      activeOpacity={0.8}
                      onPress={() => router.push('/(tabs)/ai-tutor')}
                    >
                      <Text style={[styles.changeButtonText, { color: palette.primary }]}>💬 Ask AI a question</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.changeButton, { borderColor: palette.tintBorder }]}
                      activeOpacity={0.8}
                      onPress={() => router.push(isGuest ? '/auth' : '/class-management/role-selection-screen')}
                    >
                      <Text style={[styles.changeButtonText, { color: palette.primary }]}>🏫 Join your class with a code</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </FadeInView>
          )}

          {/* Community Notes card */}
          <FadeInView delay={150}>
            <TouchableOpacity
              style={[styles.communityNotesCard, { backgroundColor: palette.card, borderColor: palette.border }]}
              activeOpacity={0.7}
              onPress={() => router.push('/all-notes')}
            >
              <View style={styles.communityNotesIconWrap}>
                <Text style={styles.communityNotesIcon}>📚</Text>
              </View>
              <View style={styles.communityNotesBody}>
                <Text style={[styles.communityNotesTitle, { color: palette.text }]}>Community Notes</Text>
                <Text style={[styles.communityNotesSubtitle, { color: palette.muted }]}>
                  Browse class-tagged notes, CATs, past papers, and assignments shared by other students.
                </Text>
              </View>
              <Text style={[styles.communityNotesArrow, { color: palette.primary }]}>→</Text>
            </TouchableOpacity>
          </FadeInView>

          {/* WhatsApp channel — where update posts land */}
          <FadeInView delay={160}>
            <TouchableOpacity
              style={[styles.communityNotesCard, { backgroundColor: palette.card, borderColor: palette.border }]}
              activeOpacity={0.7}
              onPress={() => {
                const { Linking } = require("react-native");
                Linking.openURL('https://whatsapp.com/channel/0029VbDnYapInlqWn91kQq3Q');
              }}
            >
              <View style={[styles.communityNotesIconWrap, { backgroundColor: palette.primarySoft, borderColor: palette.tintBorder, borderWidth: 1 }]}>
                <Text style={styles.communityNotesIcon}>📢</Text>
              </View>
              <View style={styles.communityNotesBody}>
                <Text style={[styles.communityNotesTitle, { color: palette.text }]}>Semestra updates on WhatsApp</Text>
                <Text style={[styles.communityNotesSubtitle, { color: palette.muted }]}>
                  Follow the channel for new features, study tips & announcements.
                </Text>
              </View>
              <Text style={[styles.communityNotesArrow, { color: palette.primary }]}>→</Text>
            </TouchableOpacity>
          </FadeInView>

          {archiveMode && (
            <FadeInView delay={170}>
              <View style={[styles.archiveModeCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <View style={styles.archiveModeTextWrap}>
                  <Text style={[styles.archiveModeLabel, { color: palette.primary }]}>ARCHIVE MODE</Text>
                  <Text style={[styles.archiveModeTitle, { color: palette.text }]}>{archiveMode.periodName}</Text>
                </View>
                <TouchableOpacity style={[styles.archiveExitButton, { borderColor: palette.tintBorder }]} onPress={exitArchiveMode}>
                  <Text style={[styles.archiveExitText, { color: palette.primary }]}>EXIT</Text>
                </TouchableOpacity>
              </View>
            </FadeInView>
          )}

          {isHolidayState && (
            <FadeInView delay={180}>
              <View style={[styles.holidayCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                <Text style={[styles.holidayEyebrow, { color: palette.primary }]}>SEMESTER ENDED</Text>
                <Text style={[styles.holidayTitle, { color: palette.text }]}>Long holiday mode</Text>
                <Text style={[styles.holidayText, { color: palette.muted }]}>
                  Your class is between semesters right now. Current units are paused until your class representative opens the next semester.
                </Text>
              </View>
            </FadeInView>
          )}

          {/* Stats */}
          <FadeInView delay={220} style={styles.statsSection}>
            <TouchableOpacity
              style={styles.sectionHeader}
              onPress={() => router.push('/progress' as any)}
              activeOpacity={0.7}
            >
              <Text style={[styles.sectionLabel, { color: palette.primary }]}>◈ PROGRESS</Text>
              <View style={[styles.sectionLine, { backgroundColor: palette.border }]} />
              <Text style={[styles.sectionLink, { color: palette.primary }]}>View all ›</Text>
            </TouchableOpacity>
            <View style={styles.statsGrid}>
              {stats.map((stat, i) => (
                <TouchableOpacity key={i} style={[styles.statCard, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push('/progress' as any)} activeOpacity={0.75}>
                  <Text style={[styles.statIcon, { color: palette.primary }]}>{stat.icon}</Text>
                  <Text style={[styles.statNumber, { color: palette.text }]}>{stat.number}</Text>
                  <Text style={[styles.statLabel, { color: palette.muted }]}>{stat.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </FadeInView>

          {/* Activity Feed */}
          <FadeInView delay={320} style={styles.activitySection}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionLabel, { color: palette.primary }]}>◉ ACTIVITY</Text>
              <View style={styles.sectionLine} />
            </View>
            <View style={styles.activityList}>
              {activities.length > 0 ? (
                activities.map((item, i) => (
                  <TouchableOpacity key={item.id} style={[styles.activityItem, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => router.push('/(tabs)/unit-dashboard')} activeOpacity={0.7}>
                    <View style={styles.activityRail}>
                      <View style={[styles.activityDot, { backgroundColor: item.type === 'announcement' ? '#f59e0b' : palette.primary }]} />
                      {i < activities.length - 1 && <View style={[styles.activityRailLine, { backgroundColor: palette.border }]} />}
                    </View>
                    <View style={styles.activityContent}>
                      <Text style={[styles.activityTitle, { color: palette.text }]} numberOfLines={2}>{item.title}</Text>
                      <Text style={[styles.activityTime, { color: palette.muted }]}>
                        {item.unitName && `${item.unitName} • `}{item.time}{item.author ? ` • ${item.author}` : ''}
                      </Text>
                    </View>
                    <Text style={[styles.activityChevron, { color: palette.primary }]}>›</Text>
                  </TouchableOpacity>
                ))
              ) : (
                <View style={styles.noActivity}>
                  <Text style={[styles.noActivityText, { color: palette.text }]}>No recent activity</Text>
                  <Text style={[styles.noActivitySubtext, { color: palette.muted }]}>
                    {isHolidayState
                      ? 'New updates will appear when the next semester starts.'
                      : 'Activity from your enrolled units will appear here'}
                  </Text>
                  {!isHolidayState && (
                    <TouchableOpacity
                      style={styles.noActivityCta}
                      activeOpacity={0.8}
                      onPress={() =>
                        router.push(isGuest ? '/(tabs)/ai-tools' : '/(tabs)/unit-dashboard')
                      }
                    >
                      <Text style={[styles.noActivityCtaText, { color: palette.primary }]}>
                        {isGuest ? 'Try the study tools' : 'Open my units'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          </FadeInView>

          <View style={{ height: 32 }} />
        </ScrollView>
      </LinearGradient>

      {/* Course Switcher Modal */}
      <Modal
        visible={showCourseSwitcher}
        animationType="slide"
        presentationStyle="overFullScreen"
        onRequestClose={() => setShowCourseSwitcher(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={[styles.modalTitle, { color: palette.text }]}>Switch Course</Text>
            <View style={styles.courseList}>
              {availableCourses.map((course) => (
                <TouchableOpacity
                  key={course.id}
                  style={[
                    styles.courseOption,
                    { backgroundColor: palette.card, borderColor: palette.border },
                    selectedCourse?.id === course.id && { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }
                  ]}
                  onPress={() => {
                    switchCourse(course);
                    setShowCourseSwitcher(false);
                  }}
                >
                  <View style={styles.courseOptionHeader}>
                    <Text style={[styles.courseOptionText, { color: palette.text }]}>{course.displayName || course.name}</Text>
                    {selectedCourse?.id === course.id && (
                      <View style={[styles.selectedIndicator, { backgroundColor: palette.primary }]}>
                        <Text style={styles.selectedIndicatorText}>✓</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.courseOptionSubtext, { color: palette.muted }]}>
                    {course.code} • {course.faculty}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={[styles.modalCancelButton, { borderColor: palette.border }]}
              onPress={() => setShowCourseSwitcher(false)}
            >
              <Text style={[styles.modalCancelButtonText, { color: palette.muted }]}>Cancel</Text>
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
          <TouchableOpacity style={[styles.noteDetailCard, { backgroundColor: palette.card, borderColor: palette.border }]} activeOpacity={1}>
            <View style={[styles.noteDetailHandle, { backgroundColor: palette.border }]} />
            {selectedGuestNote && (
              <>
                <Text style={[styles.noteDetailCourse, { color: palette.primary }]}>{selectedGuestNote.courseName}</Text>
                <Text style={[styles.noteDetailTitle, { color: palette.text }]}>{selectedGuestNote.title}</Text>
                <Text style={[styles.noteDetailMeta, { color: palette.muted }]}>{selectedGuestNote.unitName} • {selectedGuestNote.year} • {selectedGuestNote.period}</Text>
                {selectedGuestNote.tags && selectedGuestNote.tags.length > 0 && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                    {selectedGuestNote.tags.map((tag: string) => (
                      <View key={tag} style={{ backgroundColor: 'rgba(20,184,166,0.1)', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 4 }}>
                        <Text style={{ color: '#0F766E', fontSize: 11, fontWeight: '600' }}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {selectedGuestNote.description ? (
                  <ScrollView style={{ maxHeight: guestStudyMode ? 120 : 240 }}>
                    <Text style={[styles.noteDetailDesc, { color: palette.muted }]}>{selectedGuestNote.description}</Text>
                  </ScrollView>
                ) : (
                  <Text style={[styles.noteDetailDesc, { color: palette.muted }]}>No description available for this note.</Text>
                )}

                {!guestStudyMode ? (
                  <>
                    {guestStudyPicking ? (
                      <View style={{ paddingVertical: 8 }}>
                        <Text style={{ color: '#4B5563', fontSize: 12, fontWeight: '600', marginBottom: 10, textAlign: 'center' }}>
                          How many questions?
                        </Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginBottom: 14 }}>
                          {[5, 6, 7, 8, 9, 10].map(n => (
                            <TouchableOpacity
                              key={n}
                              onPress={() => setGuestStudyCount(n)}
                              style={{
                                width: 44, height: 44, borderRadius: 10,
                                alignItems: 'center', justifyContent: 'center',
                                backgroundColor: guestStudyCount === n ? 'rgba(20,184,166,0.12)' : '#0c0c0c',
                                borderWidth: 1,
                                borderColor: guestStudyCount === n ? '#14B8A6' : '#1c1c1c',
                              }}
                            >
                              <Text style={{
                                fontSize: 16, fontWeight: '700',
                                color: guestStudyCount === n ? '#14B8A6' : '#6b7280',
                              }}>{n}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <TouchableOpacity
                            style={[styles.studyBtn, { flex: 1, backgroundColor: '#F9FAFB', borderColor: '#E5E7EB' }]}
                            onPress={() => setGuestStudyPicking(null)}
                          >
                            <Text style={[styles.studyBtnText, { color: '#4B5563' }]}>Cancel</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.studyBtn, { flex: 1, backgroundColor: 'rgba(20,184,166,0.12)', borderColor: '#99F6E4' }]}
                            onPress={() => handleGenerateStudy(guestStudyPicking === 'flashcards' ? 'flashcards' : 'quiz')}
                          >
                            <Text style={[styles.studyBtnText, { color: '#0F766E' }]}>Start</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <>
                        <View style={styles.studyBtnRow}>
                          <TouchableOpacity
                            style={[styles.studyBtn, styles.studyBtnFlashcards]}
                            onPress={() => { setGuestStudyPicking('flashcards' as any); setGuestStudyCount(5); }}
                          >
                            <IconSymbol name="rectangle.stack.fill" size={16} color="#0F766E" />
                            <Text style={[styles.studyBtnText, { color: '#0F766E' }]}>Flashcards</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.studyBtn, styles.studyBtnQuiz]}
                            onPress={() => { setGuestStudyPicking('quiz' as any); setGuestStudyCount(5); }}
                          >
                            <IconSymbol name="checklist" size={16} color="#3b82f6" />
                            <Text style={[styles.studyBtnText, { color: '#3b82f6' }]}>Quiz</Text>
                          </TouchableOpacity>
                        </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                      {!isGuest && (
                        <TouchableOpacity
                          style={[styles.studyBtn, { flex: 1, backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#99F6E4' }]}
                          onPress={async () => {
                            const { NoteOrganizerService } = await import('@/lib/note-organizer-service');
                            const note = NoteOrganizerService.organizeFromText({
                              title: selectedGuestNote.title,
                              body: selectedGuestNote.description || 'No description',
                              folder: 'General',
                              label: 'Study',
                              tags: [selectedGuestNote.category || 'NOTES', ...(selectedGuestNote.tags || [])],
                              source: 'device',
                              uploadType: 'text',
                            });
                            await NoteOrganizerService.saveLocalNote(note);
                            Alert.alert('Saved', 'Added to My Notes in Study Hub — open it there to chat, quiz, or summarize with AI.');
                          }}
                        >
                          <Text style={{ fontSize: 14 }}>📥</Text>
                          <Text style={[styles.studyBtnText, { color: '#0F766E' }]}>Save</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={[styles.studyBtn, { flex: 1, backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#99F6E4' }]}
                        onPress={async () => {
                          const url = await resolveFileUrl(selectedGuestNote);
                          if (!url) { Alert.alert('Error', 'Could not load document.'); return; }
                          setShowGuestNoteDetail(false);
                          setSelectedGuestNote(null);
                          setViewerFileId(selectedGuestNote.id);
                          setViewerPdfUrl(url);
                          setViewerPdfTitle(selectedGuestNote.title);
                          setViewerVisible(true);
                        }}
                      >
                        <IconSymbol name="doc.fill" size={16} color="#0F766E" />
                        <Text style={[styles.studyBtnText, { color: '#0F766E' }]}>Open Notes</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.studyBtn, { flex: 1, backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#99F6E4' }]}
                        onPress={async () => {
                          const url = await resolveFileUrl(selectedGuestNote);
                          if (!url) { Alert.alert('Error', 'Could not load document.'); return; }
                          setShowGuestNoteDetail(false);
                          setSelectedGuestNote(null);
                          setGuestAIChatFileId(selectedGuestNote.id);
                          setGuestAIChatPdfUrl(url);
                          setGuestAIChatPdfTitle(selectedGuestNote.title);
                          setShowGuestAIChat(true);
                        }}
                      >
                        <IconSymbol name="sparkles" size={16} color="#0F766E" />
                        <Text style={[styles.studyBtnText, { color: '#0F766E' }]}>AI Chat</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                    )}
                  </>
                ) : guestStudyLoading ? (
                  <View style={{ alignItems: 'center', paddingVertical: 24, gap: 10 }}>
                    <ActivityIndicator color="#0F766E" size="large" />
                    <Text style={{ color: '#4B5563', fontSize: 13 }}>Generating {guestStudyMode}…</Text>
                  </View>
                ) : guestStudyError ? (
                  <View style={{ alignItems: 'center', paddingVertical: 16, gap: 8 }}>
                    <Text style={{ color: '#ef4444', fontSize: 13 }}>{guestStudyError}</Text>
                    <TouchableOpacity style={[styles.studyCloseBtn, { backgroundColor: palette.card, borderColor: palette.border }]} onPress={() => setGuestStudyMode(null)}>
                      <Text style={[styles.studyCloseBtnText, { color: palette.muted }]}>Back</Text>
                    </TouchableOpacity>
                  </View>
                ) : guestStudyMode === 'flashcards' && guestStudyData.length > 0 ? (
                  <>
                    <Text style={[styles.studyCounter, { color: palette.muted }]}>{guestStudyCurrent + 1} / {guestStudyData.length} • {guestFlashcardScore} correct</Text>
                    <ScrollView style={{ maxHeight: 280 }}>
                      <View style={[styles.studyCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                        <MarkdownText text={renderLatex(guestStudyData[guestStudyCurrent]?.q || '')} fontSize={16} color="#11181C" />
                        {guestStudyRevealed && (
                          <View style={{ paddingTop: 14, borderTopWidth: 1, borderTopColor: '#E5E7EB' }}>
                            <MarkdownText text={renderLatex(guestStudyData[guestStudyCurrent]?.a || '')} fontSize={14} color="#99F6E4" />
                          </View>
                        )}
                      </View>
                    </ScrollView>
                    {!guestStudyRevealed ? (
                      <TouchableOpacity style={styles.studyRevealBtn} onPress={() => setGuestStudyRevealed(true)}>
                        <Text style={styles.studyRevealBtnText}>Reveal Answer</Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.gradeRow}>
                        <TouchableOpacity style={styles.againBtn} onPress={() => handleGradeFlashcard(0)}>
                          <Text style={styles.againBtnText}>Again</Text>
                          <Text style={[styles.gradeSubText, { color: palette.muted }]}>&lt;1m</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.hardBtn} onPress={() => handleGradeFlashcard(1)}>
                          <Text style={styles.hardBtnText}>Hard</Text>
                          <Text style={styles.gradeSubText}>~6m</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.goodBtn} onPress={() => handleGradeFlashcard(2)}>
                          <Text style={styles.goodBtnText}>Good</Text>
                          <Text style={styles.gradeSubText}>~1d</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.easyBtn} onPress={() => handleGradeFlashcard(3)}>
                          <Text style={styles.easyBtnText}>Easy</Text>
                          <Text style={styles.gradeSubText}>~4d</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                    <TouchableOpacity style={styles.endStudyBtn} onPress={() => setGuestStudyMode(null)}>
                      <Text style={styles.endStudyBtnText}>End Session</Text>
                    </TouchableOpacity>
                  </>
                ) : guestStudyMode === 'quiz' && guestStudyData.length > 0 ? (
                  <>
                    <Text style={styles.studyScore}>Score: {guestQuizScore} / {guestStudyData.length}</Text>
                    <Text style={styles.studyCounter}>{guestStudyCurrent + 1} / {guestStudyData.length}</Text>
                    <ScrollView style={{ maxHeight: 300 }}>
                      <View style={[styles.studyCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
                        <MarkdownText text={renderLatex(guestStudyData[guestStudyCurrent]?.q || '')} fontSize={16} color="#11181C" />
                        {guestStudyData[guestStudyCurrent]?.options.map((opt: string, oi: number) => {
                          const correct = guestStudyData[guestStudyCurrent]?.correct;
                          let optStyle: StyleProp<ViewStyle> = styles.studyOption;
                          let textStyle: StyleProp<TextStyle> = styles.studyOptionText;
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
                              <Text style={textStyle}>{String.fromCharCode(65 + oi)}) {renderLatex(opt.replace(/^[A-Za-z][).]\s*/, ''))}</Text>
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
                          <TouchableOpacity style={[styles.studyCloseBtn, { backgroundColor: 'rgba(20,184,166,0.08)', borderColor: '#99F6E4' }]} onPress={() => setGuestStudyMode(null)}>
                            <Text style={[styles.studyCloseBtnText, { color: '#0F766E', fontSize: 13, fontWeight: '700' }]}>Done</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    )}
                    <TouchableOpacity style={styles.endStudyBtn} onPress={() => setGuestStudyMode(null)}>
                      <Text style={styles.endStudyBtnText}>End Session</Text>
                    </TouchableOpacity>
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
      <VaultAIChatModal
        visible={viewerVisible}
        onClose={() => setViewerVisible(false)}
        fileId={viewerFileId}
        pdfUrl={viewerPdfUrl}
        pdfTitle={viewerPdfTitle}
        viewerOnly
      />

      <FloatingHelpButton />
      <FirstRunTour />
    </SafeAreaView>
  );
}

/* const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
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
    backgroundColor: 'rgba(20,184,166,0.04)',
  },
  glowOrb: {
    position: 'absolute',
    top: -120,
    right: -80,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: 'rgba(20,184,166,0.07)',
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
    backgroundColor: '#14B8A6',
    position: 'absolute',
  },
  dotRing: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#14B8A6',
    position: 'absolute',
  },
  liveText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0F766E',
    letterSpacing: 3,
  },
  dateText: {
    fontSize: 10,
    color: '#4B5563',
    letterSpacing: 2,
    fontWeight: '600',
  },
  greeting: {
    fontSize: 52,
    fontWeight: '900',
    color: '#11181C',
    lineHeight: 56,
    letterSpacing: -1.5,
    marginBottom: 16,
  },
  greetingLine: {
    width: 48,
    height: 2,
    backgroundColor: '#14B8A6',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 13,
    color: '#4B5563',
    letterSpacing: 1,
    textTransform: 'uppercase',
    fontWeight: '500',
  },
  courseCard: {
    borderRadius: 2,
    marginBottom: 32,
    borderWidth: 1,
    borderColor: '#99F6E4',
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
    borderColor: '#99F6E4',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  courseBadgeText: {
    fontSize: 9,
    color: '#0F766E',
    fontWeight: '700',
    letterSpacing: 2,
  },
  changeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  changeButtonText: {
    color: '#0F766E',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  courseName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#11181C',
    letterSpacing: -0.5,
    marginBottom: 12,
    lineHeight: 30,
  },
  courseDivider: {
    height: 1,
    backgroundColor: 'rgba(20,184,166,0.15)',
    marginBottom: 12,
  },
  courseFaculty: {
    fontSize: 12,
    color: '#4B5563',
    marginBottom: 4,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  courseDepartment: {
    fontSize: 12,
    color: '#4B5563',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  unitsInfo: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#99F6E4',
  },
  unitsCount: {
    fontSize: 11,
    color: '#0F766E',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  enrollmentInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#99F6E4',
  },
  enrollmentCount: {
    fontSize: 11,
    color: '#0F766E',
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  playStoreInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#99F6E4',
  },
  playStoreText: {
    fontSize: 10,
    color: '#4B5563',
    fontWeight: '500',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  playStoreShareBtn: {
    marginTop: 4,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.08)',
  },
  playStoreShareText: {
    fontSize: 11,
    color: '#0F766E',
    fontWeight: '600',
  },
  noCourseCard: {
    borderRadius: 2,
    padding: 32,
    marginBottom: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderStyle: 'dashed',
    backgroundColor: '#FFFFFF',
  },
  noCourseGlyph: {
    fontSize: 40,
    color: '#4B5563',
    marginBottom: 16,
  },
  noCourseTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#11181C',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  noCourseSubtitle: {
    fontSize: 13,
    color: '#4B5563',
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
    color: '#0F766E',
    letterSpacing: 2.5,
  },
  sectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(20,184,166,0.12)',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    padding: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  statIcon: {
    fontSize: 16,
    color: '#0F766E',
    marginBottom: 10,
  },
  statNumber: {
    fontSize: 30,
    fontWeight: '900',
    color: '#11181C',
    letterSpacing: -1,
    marginBottom: 6,
  },
  statLabel: {
    fontSize: 10,
    color: '#4B5563',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 14,
  },
  activityIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityIcon: {
    fontSize: 13,
    color: '#0F766E',
    fontWeight: '700',
  },
  activityContent: {
    flex: 1,
  },
  activityTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#11181C',
    marginBottom: 3,
    letterSpacing: 0.1,
  },
  activityTime: {
    fontSize: 11,
    color: '#4B5563',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  activityArrow: {
    fontSize: 20,
    color: '#4B5563',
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
    color: '#4B5563',
    marginBottom: 8,
    textAlign: 'center',
  },
  noActivitySubtext: {
    fontSize: 12,
    color: '#4B5563',
    textAlign: 'center',
    lineHeight: 18,
  },
  noActivityCta: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#14B8A6',
  },
  noActivityCtaText: {
    color: '#0F766E',
    fontSize: 12,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 24,
    margin: 20,
    maxWidth: 400,
    width: '100%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#11181C',
    marginBottom: 16,
    textAlign: 'center',
  },
  courseList: {
    gap: 8,
  },
  courseOption: {
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  selectedCourseOption: {
    backgroundColor: 'rgba(20,184,166,0.1)',
    borderColor: '#14B8A6',
  },
  courseOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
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
    backgroundColor: '#14B8A6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedIndicatorText: {
    fontSize: 12,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  courseOptionSubtext: {
    fontSize: 12,
    color: '#4B5563',
  },
  modalCancelButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    padding: 12,
    marginTop: 8,
  },
  modalCancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#11181C',
    textAlign: 'center',
  },
});
 */

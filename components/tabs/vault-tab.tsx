import { IconSymbol } from "@/components/ui/icon-symbol";
import { useAuth } from "@/contexts/auth-context";
import { useTheme } from "@/contexts/theme-context";
import { BACKEND_URL } from "@/lib/api-config";
import { enhanceUploadWithAI } from "@/lib/ai-enhancement-service";
import { ensureDocumentsEmbedded } from "@/lib/document-embedding";
import BaasService from "@/lib/baas-service";
import { GUEST_LEARNING_FEATURES } from "@/lib/guest-learning-features";
import { sendDocumentUploadNotification } from "@/lib/notification-service";
import { r2FileUploadService } from "@/lib/r2-file-upload";
import { GOOGLE_DRIVE_ENABLED } from '@/lib/google-drive-service';
import { formatFileName } from "@/lib/format-file-name";
import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase-client";
import { createClient } from "@supabase/supabase-js";
import { fileExtractionService } from "@/lib/file-extraction-service";
import * as DocumentPicker from "expo-document-picker";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Animated, FlatList, KeyboardAvoidingView, Linking, Modal, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Alert } from '@/lib/alert';
import { Share } from '@/lib/share';
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "@/components/web-view";
import { vaultAIContext } from "../../lib/vault-ai-context.service";
import { VaultAIChatModal } from "./vault-ai-chat-modal";

interface ResourceItem {
  id: string;
  title: string;
  description?: string;
  category:
    | "NOTES"
    | "CATS"
    | "ASSIGNMENTS"
    | "PAST_PAPERS"
    | "REFERENCES"
    | "OTHER";
  size: string;
  uploadDate: string;
  starred: boolean;
  star_type?: "everyone" | "me";
  pinned: boolean;
  pin_type?: "everyone" | "me";
  downloadUrl?: string;
  fileUrl?: string;
  unitId: string;
  uploaderName: string;
  processingStatus?: string;
  public_id?: string;
  fileType?: string;
  cached: boolean;
  embeddingProgress?: number; // 0-100, undefined means not started
}

interface VaultTabProps {
  unitId: string;
  readOnly?: boolean;
}

/**
 * Vault management (upload / delete / retag) is a class-rep job, but admins
 * own every class: gate on the rep role OR any admin tier. `role` here is the
 * global users.role from useAuth — a super_admin on web was locked out of the
 * Upload FAB while a class_rep account on mobile saw it fine, which read as
 * "upload removed from web". Per-class enrollment roles stay out of scope:
 * global admins manage all vaults by design.
 */
const canManageVault = (role: unknown) =>
  role === "class_rep" || role === "admin" || role === "super_admin";

// ─── Category config ──────────────────────────────────────────────────────────
const CATEGORY_CONFIG: Record<string, { label: string; icon: string }> = {
  NOTES: { label: "Notes", icon: "doc.text" },
  CATS: { label: "CATs", icon: "pencil.and.list.clipboard" },
  ASSIGNMENTS: { label: "Assignments", icon: "tray.and.arrow.up" },
  PAST_PAPERS: { label: "Past Papers", icon: "clock" },
  REFERENCES: { label: "References", icon: "books.vertical" },
  OTHER: { label: "Other", icon: "folder" },
};

// Theme-driven: every surface/text/border reads from the palette so the
// Settings → Appearance switcher actually works. `p` is the active palette.
const makeStyles = (p: Record<string, string>) =>
  StyleSheet.create({
  // ── Containers ──────────────────────────────────────────────────────────────
  container: {
    flex: 1,
    backgroundColor: p.card,
  },
  gradient: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 100,
    paddingTop: 8,
    // Web: stop the mobile layout stretching edge-to-edge on desktop.
    // Centers content in a readable column like Notion/Drive.
    width: "100%",
    maxWidth: 1024,
    alignSelf: "center",
  },

  // ── Search & Filter ─────────────────────────────────────────────────────────
  searchWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: p.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: p.border,
    paddingHorizontal: 12,
    marginBottom: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 11,
    color: p.text,
    fontSize: 13,
    fontFamily: "System",
  },

  filterScroll: {
    marginBottom: 16,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingRight: 4,
  },
  filterChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: p.card,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: p.border,
  },
  filterChipActive: {
    backgroundColor: p.primarySoft,
    borderColor: "#14B8A6",
  },
  filterChipText: {
    color: p.muted,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  filterChipTextActive: {
    color: p.primaryDark,
  },

  // ── Stats Row ───────────────────────────────────────────────────────────────
  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: p.card,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: p.border,
    gap: 4,
  },
  statIconWrapper: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: p.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  statNumber: {
    color: p.primaryDark,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  statLabel: {
    color: p.muted,
    fontSize: 10,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },

  // ── Starred Toggle ──────────────────────────────────────────────────────────
  starredToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    backgroundColor: p.card,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: p.border,
    marginBottom: 16,
  },
  starredToggleActive: {
    backgroundColor: p.card,
    borderColor: "#7f1d1d",
  },
  starredToggleText: {
    color: p.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  starredToggleTextActive: {
    color: "#f87171",
  },

  // ── Section Header ──────────────────────────────────────────────────────────
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
    gap: 8,
  },
  sectionHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: p.border,
  },
  sectionHeaderText: {
    color: p.muted,
    fontSize: 10,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1.2,
  },

  // ── Resource Card (WhatsApp-style bubble) ─────────────────────────────────
  resourceCard: {
    marginBottom: 12,
    marginHorizontal: 0,
  },
  messageBubble: {
    backgroundColor: p.primarySoft,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: p.border,
    padding: 12,
    marginBottom: 2,
  },
  bubbleHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  uploaderName: {
    color: p.primaryDark,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  bubbleContent: {
    flex: 1,
  },
  resourceTitle: {
    color: p.text,
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 6,
    lineHeight: 20,
  },
  resourceDescription: {
    color: p.muted,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 8,
  },

  // Card Actions (Bottom action bar)
  actionBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: p.border,
    marginTop: 8,
  },
  actionButtons: {
    flexDirection: "row",
    gap: 8,
    flex: 1,
  },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  actionBtnEdit: {
    backgroundColor: p.primarySoft,
    borderColor: p.border,
  },
  actionBtnStar: {
    backgroundColor: p.card,
    borderColor: p.border,
  },
  actionBtnDelete: {
    backgroundColor: p.card,
    borderColor: "#7f1d1d",
  },
  actionBtnText: {
    color: p.muted,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  actionBtnTextDelete: {
    color: "#ef4444",
  },
  actionBtnTextStar: {
    color: p.primaryDark,
  },
  categoryBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: p.primarySoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#14B8A6",
  },
  categoryBadgeText: {
    color: p.primaryDark,
    fontSize: 9,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },

  // Metadata
  cardMetaGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaDot: {
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: p.muted,
  },
  metaText: {
    color: p.muted,
    fontSize: 10,
  },

  // ── Processing Status ────────────────────────────────────────────────────────
  processingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
  },
  processingBadgePending: {
    backgroundColor: p.card,
    borderColor: p.border,
  },
  processingBadgeText: {
    fontSize: 10,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },

  // ── Empty / Loading ──────────────────────────────────────────────────────────
  loadingContainer: {
    paddingVertical: 60,
    alignItems: "center",
    gap: 12,
  },
  loadingText: {
    color: p.muted,
    fontSize: 13,
  },
  editInput: {
    backgroundColor: p.card,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 10,
    color: p.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    minHeight: 80,
    textAlignVertical: "top",
    marginTop: 12,
  },
  editRow: { flexDirection: "row", gap: 10, marginTop: 14 },
  editCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: p.border,
    alignItems: "center",
  },
  editCancelText: { color: p.muted, fontSize: 13, fontWeight: "600" },
  editSaveBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#14B8A6",
    alignItems: "center",
  },
  editSaveText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  clearFilterBtn: {
    marginTop: 4,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#14B8A6",
  },
  clearFilterText: { color: p.primaryDark, fontSize: 12, fontWeight: "600" },
  emptyState: {
    paddingVertical: 60,
    alignItems: "center",
    gap: 12,
  },
  emptyIconWrapper: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: p.card,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: p.border,
    marginBottom: 4,
  },
  emptyTitle: {
    color: p.muted,
    fontSize: 15,
    fontWeight: "600",
  },
  emptyText: {
    color: p.muted,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 20,
    paddingHorizontal: 32,
  },
  guestFeatureGrid: {
    gap: 12,
    marginBottom: 18,
  },
  guestFeatureCard: {
    backgroundColor: p.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: p.border,
    padding: 16,
    gap: 8,
  },
  guestFeatureTitle: {
    color: p.text,
    fontSize: 15,
    fontWeight: "800",
  },
  guestFeatureSubtitle: {
    color: p.primaryDark,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  guestFeatureDescription: {
    color: p.muted,
    fontSize: 12,
    lineHeight: 18,
  },
  guestFeatureBullets: {
    gap: 4,
    marginTop: 2,
  },
  guestFeatureBullet: {
    color: p.muted,
    fontSize: 11,
    lineHeight: 16,
  },

  // ── FAB ──────────────────────────────────────────────────────────────────────
  fab: {
    position: "absolute",
    bottom: 24,
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-end",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 28,
    backgroundColor: "#14B8A6",
    elevation: 8,
    shadowColor: "#14B8A6",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    zIndex: 10,
  },
  fabContainer: {
    position: "absolute",
    bottom: 28,
    right: 20,
    flexDirection: "row",
    gap: 8,
  },
  fabSmart: {
    backgroundColor: p.card,
    borderWidth: 1,
    borderColor: p.tintBorder,
    shadowColor: "#000",
    shadowOpacity: 0.3,
  },
  fabText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.3,
  },

  // ── Modal ────────────────────────────────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.85)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: p.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: p.border,
    borderBottomWidth: 0,
    paddingBottom: 40,
  },
  modalHandle: {
    width: 36,
    height: 4,
    backgroundColor: p.border,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 20,
  },
  modalTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 20,
  },
  modalTitleIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: p.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  modalTitle: {
    color: p.text,
    fontSize: 18,
    fontWeight: "700",
    letterSpacing: -0.3,
  },

  // File picker
  filePicker: {
    backgroundColor: p.card,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: p.border,
    borderStyle: "dashed",
    padding: 20,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 14,
  },
  filePickerActive: {
    borderColor: "#14B8A6",
    backgroundColor: p.primarySoft,
  },
  filePickerText: {
    color: p.muted,
    fontSize: 13,
    fontWeight: "500",
  },
  filePickerName: {
    color: p.primaryDark,
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  filePickerHint: {
    color: p.muted,
    fontSize: 11,
  },

  // Inputs
  inputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: p.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: p.border,
    paddingHorizontal: 12,
    marginBottom: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    color: p.text,
    fontSize: 14,
  },
  textAreaWrapper: {
    alignItems: "flex-start",
    paddingTop: 12,
  },
  textArea: {
    height: 80,
    textAlignVertical: "top",
  },

  // Category picker
  fieldLabel: {
    color: p.muted,
    fontSize: 10,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 8,
    marginTop: 4,
  },
  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: p.card,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: p.border,
  },
  catChipActive: {
    backgroundColor: p.primarySoft,
    borderColor: "#14B8A6",
  },
  catChipText: {
    color: p.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  catChipTextActive: {
    color: p.primaryDark,
  },

  // Progress
  progressContainer: {
    marginBottom: 16,
    gap: 6,
  },
  progressHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  progressLabel: {
    color: p.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  progressPercent: {
    color: p.primaryDark,
    fontSize: 12,
    fontWeight: "700",
  },
  progressTrack: {
    height: 6,
    backgroundColor: p.border,
    borderRadius: 3,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: p.border,
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#14B8A6",
    borderRadius: 3,
  },

  // Modal actions
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: p.card,
    borderWidth: 1,
    borderColor: p.border,
  },
  cancelBtnText: {
    color: p.muted,
    fontSize: 14,
    fontWeight: "600",
  },
  submitBtn: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: "#14B8A6",
  },
  submitBtnDisabled: {
    opacity: 0.45,
  },
  submitBtnText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },

  // ── Resource Menu ─────────────────────────────────────────────────────────────
  menuOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
  },
  menuContainer: {
    backgroundColor: p.card,
    borderRadius: 16,
    width: "90%",
    maxWidth: 320,
    borderWidth: 1,
    borderColor: p.border,
  },
  menuHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: p.border,
  },
  menuTitle: {
    color: p.text,
    fontSize: 18,
    fontWeight: "700",
  },
  menuContent: {
    paddingVertical: 8,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  menuItemText: {
    color: p.text,
    fontSize: 16,
    fontWeight: "500",
  },

  // ── PDF Viewer ────────────────────────────────────────────────────────────────
  pdfViewerContainer: {
    flex: 1,
    backgroundColor: p.card,
  },
  pdfViewerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: p.card,
    borderBottomWidth: 1,
    borderBottomColor: p.border,
    minHeight: 60,
  },
  pdfViewerTitle: {
    color: p.text,
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
    marginRight: 16,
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
    color: p.muted,
    fontSize: 16,
  },

  // ── Study Assist (PDF + AI Chat) ─────────────────────────────────────────────────
  studyAssistContainer: {
    flex: 1,
    backgroundColor: p.card,
  },
  studyAssistHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: p.card,
    borderBottomWidth: 1,
    borderBottomColor: p.border,
    gap: 12,
  },
  studyAssistHeaderCenter: {
    flex: 1,
  },
  studyAssistTitle: {
    color: p.text,
    fontSize: 16,
    fontWeight: "700",
  },
  studyAssistSubtitle: {
    color: p.primaryDark,
    fontSize: 11,
    fontWeight: "600",
  },
  studyAssistContent: {
    flex: 1,
  },
  studyAssistPdfContainer: {
    height: "40%",
    borderBottomWidth: 1,
    borderBottomColor: p.border,
  },
  studyAssistPdf: {
    flex: 1,
  },
  studyAssistChatContainer: {
    flex: 1,
    backgroundColor: p.primarySoft,
  },
  studyAssistChatMessages: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  studyAssistEmpty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 40,
    gap: 8,
  },
  studyAssistEmptyText: {
    color: p.text,
    fontSize: 15,
    fontWeight: "600",
  },
  studyAssistEmptySubtext: {
    color: p.muted,
    fontSize: 12,
  },
  studyAssistMessageRow: {
    flexDirection: "row",
    marginBottom: 10,
  },
  studyAssistRowUser: {
    justifyContent: "flex-end",
  },
  studyAssistRowAI: {
    justifyContent: "flex-start",
  },
  studyAssistBubble: {
    maxWidth: "80%",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  studyAssistBubbleUser: {
    backgroundColor: "#14B8A6",
    borderBottomRightRadius: 4,
  },
  studyAssistBubbleAI: {
    backgroundColor: p.card,
    borderWidth: 1,
    borderColor: p.border,
    borderBottomLeftRadius: 4,
  },
  studyAssistBubbleText: {
    color: p.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  studyAssistBubbleTextUser: {
    color: "#FFFFFF",
    fontWeight: "500",
  },
  studyAssistTyping: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
  },
  studyAssistTypingDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#14B8A6",
  },
  studyAssistInputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    backgroundColor: p.card,
    borderTopWidth: 1,
    borderTopColor: p.border,
  },
  studyAssistInput: {
    flex: 1,
    backgroundColor: p.card,
    borderWidth: 1,
    borderColor: p.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: p.text,
    fontSize: 13,
    maxHeight: 80,
  },
  studyAssistSendBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#14B8A6",
    alignItems: "center",
    justifyContent: "center",
  },
  studyAssistSendBtnOff: {
    opacity: 0.5,
  },
});

export function VaultTab({ unitId, readOnly = false }: VaultTabProps) {
  const { user, role } = useAuth();
  const router = useRouter();
  const { palette, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(palette as unknown as Record<string, string>), [palette]);
  const isGuest = !user;
  // Web desktop: 2-column card grid. Mobile stays single column.
  const { width: winWidth } = useWindowDimensions();
  const isWide = Platform.OS === "web" && winWidth >= 900;
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  // Retry state (Nov 5): per-file id while POST /file-extraction/reprocess runs.
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const handleRetryProcessing = async (resource: ResourceItem) => {
    if (!resource.id || retryingId) return;
    setRetryingId(resource.id);
    // Optimistic: flip the badge to Processing immediately.
    setResources(prev => prev.map(r => r.id === resource.id ? { ...r, processingStatus: 'processing', embeddingProgress: undefined } : r));
    try {
      const result = await fileExtractionService.reprocessFile(resource.id);
      if (!result.success) {
        throw new Error(result.message || 'The retry request was rejected.');
      }
      // Leave badge on Processing — realtime subscription + 10s poll pick up
      // the real status. Refresh once in case the row already flipped.
      fetchResources(true);
    } catch (e: any) {
      setResources(prev => prev.map(r => r.id === resource.id ? { ...r, processingStatus: 'failed' } : r));
      Alert.alert('Retry failed', e?.message || 'Could not restart processing. Check your connection and try again.');
    } finally {
      setRetryingId(null);
    }
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [showStarredOnly, setShowStarredOnly] = useState(false);
  // Enrollment-based rep flag (mirrors unit-bulletin-tab): a rep whose
  // GLOBAL users.role is still 'student' manages the vault via their
  // class_enrollments row. Without this, vault hid Upload from exactly the
  // people bulletin showed it to.
  const [isEnrolledRep, setIsEnrolledRep] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsEnrolledRep(false);
      if (!user?.id || !unitId) return;
      try {
        const { data: unit } = await supabase
          .from("units")
          .select("class_id")
          .eq("id", unitId)
          .maybeSingle();
        if (!unit?.class_id || cancelled) return;
        const { data: enr } = await supabase
          .from("class_enrollments")
          .select("role")
          .eq("user_id", user.id)
          .eq("class_id", unit.class_id)
          .maybeSingle();
        if (!cancelled) setIsEnrolledRep(enr?.role === "class_rep");
      } catch {
        // Non-blocking: upload gate simply stays global-role-only.
      }
    })();
    return () => { cancelled = true; };
  }, [unitId, user?.id]);
  const canManage = canManageVault(role) || isEnrolledRep;

  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newCategory, setNewCategory] =
    useState<ResourceItem["category"]>("NOTES");
  const [selectedFile, setSelectedFile] =
    useState<DocumentPicker.DocumentPickerResult | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState("");
  // Native has no upload-byte API (fetch can't report progress), so instead of
  // a fake % we show an indeterminate slide + live elapsed timer as proof of life.
  const [uploadElapsed, setUploadElapsed] = useState(0);
  const slideAnim = useRef(new Animated.Value(0)).current;
  const elapsedTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (isUploading && Platform.OS !== 'web') {
      setUploadElapsed(0);
      const loop = Animated.loop(
        Animated.timing(slideAnim, { toValue: 1, duration: 1400, useNativeDriver: false }),
      );
      slideAnim.setValue(0);
      loop.start();
      elapsedTimer.current = setInterval(() => setUploadElapsed((s) => s + 1), 1000);
      return () => {
        loop.stop();
        if (elapsedTimer.current) clearInterval(elapsedTimer.current);
      };
    }
    return undefined;
  }, [isUploading, slideAnim]);

  const elapsedLabel = `${Math.floor(uploadElapsed / 60)}:${String(uploadElapsed % 60).padStart(2, '0')}`;
  const slideLeft = slideAnim.interpolate({ inputRange: [0, 1], outputRange: ['-30%', '100%'] });
  const [showResourceMenu, setShowResourceMenu] = useState(false);
  const [selectedResource, setSelectedResource] = useState<ResourceItem | null>(
    null,
  );
  const [showPdfViewer, setShowPdfViewer] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string>("");
  const [pdfTitle, setPdfTitle] = useState<string>("");
  // AI Chat Modal
  const [showAIChat, setShowAIChat] = useState(false);
  const [aiChatFileId, setAiChatFileId] = useState<string>("");
  const [aiChatPdfUrl, setAiChatPdfUrl] = useState<string>("");
  const [aiChatPdfTitle, setAiChatPdfTitle] = useState<string>("");

  // Edit description — cross-platform modal (Alert.prompt is iOS-only, so the
  // old flow was a silent no-op on Android).
  const [editTarget, setEditTarget] = useState<ResourceItem | null>(null);
  const [editDesc, setEditDesc] = useState("");
  // Rep-only: fix a wrong file type (e.g. uploaded as Notes, actually an assignment).
  const [editCategory, setEditCategory] = useState<ResourceItem["category"]>("NOTES");

  // Smart Upload state
  const [showSmartUploadModal, setShowSmartUploadModal] = useState(false);
  const [isSmartRouting, setIsSmartRouting] = useState(false);
  const [smartRoutes, setSmartRoutes] = useState<Array<{
    fileName: string;
    fileUri?: any;
    fileType?: string;
    fileSize?: number;
    unitId: string | null;
    unitName: string | null;
    unitCode?: string;
    confidence: number;
    reason: string;
    needsReview: boolean;
  }>>([]);
  const [smartUploadProgress, setSmartUploadProgress] = useState(0);
  const [smartUploadStage, setSmartUploadStage] = useState("");
  const [isSmartUploading, setIsSmartUploading] = useState(false);

  const filterCategories = [
    { key: "all", label: "All", icon: "square.grid.2x2" },
    { key: "NOTES", label: "Notes", icon: "doc.text" },
    { key: "CATS", label: "CATs", icon: "pencil.and.list.clipboard" },
    { key: "ASSIGNMENTS", label: "Assignments", icon: "tray.and.arrow.up" },
    { key: "PAST_PAPERS", label: "Past Papers", icon: "clock" },
    { key: "REFERENCES", label: "References", icon: "books.vertical" },
  ];

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return "Today";
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  const fetchResources = useCallback(
    async (isSilent = false) => {
      if (!isSilent) setLoading(true);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const hasSession = !!session?.access_token;

        // The R2 backend path requires a real Supabase session. Guests (open
        // access) have no token, so skip it — the Baas read path below already
        // covers them, and calling the backend without a token only 401s.
        let r2Files: Awaited<
          ReturnType<typeof r2FileUploadService.getUnitFiles>
        > | null = null;
        if (hasSession) {
          try {
            r2Files = await r2FileUploadService.getUnitFiles(unitId, {
              page: 1,
              limit: 100,
              sortBy: 'created_at',
              sortOrder: 'desc',
            });
          } catch (r2Error) {
            console.warn(
              '[VaultTab] R2 fetch failed, falling back to BaasService:',
              r2Error,
            );
          }
        }

        let files: any[] | null = null;
        let uploaderName = (f: any) => f?.users?.full_name;
        if (r2Files && r2Files.files.length > 0) {
          files = r2Files.files;
        }

        if (files === null) {
          // Guest / fallback read path (BaasService reads via its own client)
          const fallbackResult = await BaasService.getUnitFiles(unitId);
          files = fallbackResult.files || [];
          uploaderName = (f: any) => f?.uploader?.full_name;
        }

        if (!files || files.length === 0) {
          setResources([]);
          return;
        }

        const mapped: ResourceItem[] = files.map((f: any) => ({
          id: f.id,
          title: formatFileName(f.title),
          description: f.description || '',
          category: f.category as ResourceItem['category'],
          size: f.file_size
            ? `${(f.file_size / (1024 * 1024)).toFixed(1)} MB`
            : '0 KB',
          uploadDate: formatDate(f.created_at),
          starred: f.is_starred || false,
          cached: false,
          downloadUrl: f.file_url,
          fileUrl: f.file_url,
          unitId,
          uploaderName: uploaderName(f) || 'Class Rep',
          processingStatus: f.processing_status,
          public_id: f.public_id,
          pinned: f.is_pinned || false,
          fileType: f.file_type,
        }));
        setResources(mapped);
        await storage.saveData(`VAULT_${unitId}`, mapped);
        // Self-heal: embed each listed document once per session if it never got embedded.
        ensureDocumentsEmbedded(mapped);
      } catch (error) {
        console.error('[VaultTab] Error fetching resources:', error);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [unitId, user?.id],
  );

  useEffect(() => {
    const load = async () => {
      try {
        const cached = await storage.getData<ResourceItem[]>(`VAULT_${unitId}`);
        if (cached && cached.length > 0) {
          setResources(cached);
          setLoading(false);
        }
      } catch (err) {
        console.error("[VaultTab] Error loading cache:", err);
      }
    };
    if (unitId) {
      load();
      fetchResources();
    }
    const subscription = BaasService.subscribeToFiles(unitId, () => {
      fetchResources(true);
    });

    // Poll for embedding progress every 10 seconds
    const embeddingPollInterval = setInterval(async () => {
      try {
        const { data: embeddingJobs } = await supabase
          .from("embedding_jobs")
          .select("id, file_id, status, total_chunks, processed_chunks")
          .in("file_id", resources.map(r => r.id).filter(Boolean))
          .neq("status", "completed");

        if (embeddingJobs && embeddingJobs.length > 0) {
          setResources(prev => prev.map(resource => {
            const job = embeddingJobs.find(j => j.file_id === resource.id);
            if (job && job.total_chunks > 0) {
              const progress = Math.round((job.processed_chunks / job.total_chunks) * 100);
              return { ...resource, embeddingProgress: progress };
            }
            return resource;
          }));
        } else {
          // All jobs completed - update to 100%
          setResources(prev => prev.map(resource => {
            if (resource.embeddingProgress !== undefined && resource.embeddingProgress < 100) {
              return { ...resource, embeddingProgress: 100 };
            }
            return resource;
          }));
        }
      } catch (err) {
        // Silently fail - embedding is optional
      }
    }, 10000);

    return () => {
      subscription.unsubscribe();
      clearInterval(embeddingPollInterval);
    };
  }, [unitId, fetchResources]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchResources(true);
  };

  const filteredResources = useMemo(() => {
    return resources.filter((resource) => {
      const matchesSearch =
        resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        resource.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory =
        selectedCategory === "all" || resource.category === selectedCategory;
      const matchesStarred = !showStarredOnly || resource.starred;
      return matchesSearch && matchesCategory && matchesStarred;
    });
  }, [resources, searchQuery, selectedCategory, showStarredOnly]);

  const stats = useMemo(
    () => ({
      total: resources.length,
      starred: resources.filter((r) => r.starred).length,
    }),
    [resources],
  );

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "application/pdf",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          "text/plain",
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/heic",
          "image/heif",
        ],
        copyToCacheDirectory: true,
      });
      if (!result.canceled) {
        setSelectedFile(result);
        if (!newTitle) setNewTitle(result.assets[0].name.split(".")[0]);
      }
    } catch (err) {
      console.error("Error picking document:", err);
      Alert.alert("Error", "Failed to pick document");
    }
  };

  const handleSmartUpload = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          "application/pdf",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          "text/plain",
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/heic",
          "image/heif",
        ],
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;

      // Guard: one giant multipart + serial server-side extraction blocks the
      // JS thread on native (black screen → ANR). Fail fast with a clear message.
      // 100 MB matches the backend (FilesInterceptor) + nginx (client_max_body_size).
      const MAX_SMART_FILES = 10;
      const MAX_SMART_FILE_BYTES = 100 * 1024 * 1024;
      if (result.assets.length > MAX_SMART_FILES) {
        Alert.alert(
          "Too many files",
          `Smart Bulk Upload handles up to ${MAX_SMART_FILES} files at once. You selected ${result.assets.length} — split them into smaller batches.`,
        );
        return;
      }
      const oversized = result.assets.filter((a: any) => (a.size ?? 0) > MAX_SMART_FILE_BYTES);
      if (oversized.length > 0) {
        Alert.alert(
          "Files too large",
          `These files are over 100 MB and the server can't accept them:\n• ${oversized.map((a: any) => a.name).join("\n• ")}\n\nUpload a smaller file instead.`,
        );
        return;
      }

      setIsSmartRouting(true);
      setShowSmartUploadModal(true);
      // Let the modal paint before the heavy FormData build + upload blocks JS.
      await new Promise((r) => setTimeout(r, 100));

      const { data: { session } } = await supabase.auth.getSession();
      const accessToken = session?.access_token;
      if (!accessToken) {
        Alert.alert("Error", "Please sign in to use smart upload");
        setIsSmartRouting(false);
        setShowSmartUploadModal(false);
        return;
      }

      const { data: currentUnit } = await supabase
        .from("units")
        .select("id, class_id, course_id")
        .eq("id", unitId)
        .maybeSingle();

      let unitQuery = supabase.from("units").select("id, name, code");
      if (currentUnit?.class_id) {
        unitQuery = unitQuery.eq("class_id", currentUnit.class_id);
      } else if (currentUnit?.course_id) {
        unitQuery = unitQuery.eq("course_id", currentUnit.course_id);
      } else {
        unitQuery = unitQuery.eq("is_active", true);
      }
      const { data: unitData } = await unitQuery;

      if (!unitData || unitData.length === 0) {
        Alert.alert("No units", "No active units found for routing");
        setIsSmartRouting(false);
        setShowSmartUploadModal(false);
        return;
      }

      const formData = new FormData();
      for (const asset of result.assets) {
        const fileObj = Platform.OS === "web"
          ? asset.file
          : { uri: asset.uri, name: asset.name, type: asset.mimeType || "application/octet-stream" };
        formData.append("files", fileObj as any);
      }
      formData.append("units", JSON.stringify(unitData));
      formData.append("userId", user?.id || "");

      const SMART_ROUTE_URL = `${BACKEND_URL}/file-extraction/smart-route`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 180_000);
      let response: Response;
      try {
        response = await fetch(SMART_ROUTE_URL, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
          body: formData,
          signal: controller.signal,
        });
      } catch (fetchErr: any) {
        if (fetchErr?.name === "AbortError") {
          throw new Error("Routing timed out after 3 minutes. Try fewer or smaller files.");
        }
        throw fetchErr;
      } finally {
        clearTimeout(timeout);
      }

      const data = await response.json();
      if (!data.success) {
        throw new Error(data.error || "Routing failed");
      }
      if (Array.isArray(data.errors) && data.errors.length > 0) {
        const detail = data.errors
          .map((e: any) => `• ${e.fileName || "file"}: ${e.error || "extraction failed"}`)
          .join("\n");
        Alert.alert("Some files were rejected", detail);
      }

      const routesWithFiles = (data.routes || []).map((r: any) => {
        // Match by fileName — the backend skips unprocessable files, so
        // routes[] can be shorter than assets[] and index-matching misaligns.
        const asset = result.assets.find((a: any) => a.name === r.fileName) ?? result.assets[0];
        return {
          ...r,
          fileUri: Platform.OS === "web" ? (asset as any)?.file : asset?.uri,
          fileType: asset?.mimeType,
          fileSize: asset?.size,
        };
      });

      setSmartRoutes(routesWithFiles);
      setIsSmartRouting(false);
    } catch (err) {
      console.error("Smart upload error:", err);
      Alert.alert("Smart Upload Didn't Work", "I couldn't auto-route your files. You can still upload them manually to a unit.");
      setIsSmartRouting(false);
      setShowSmartUploadModal(false);
    }
  };

  const confirmSmartUpload = async () => {
    const matchedRoutes = smartRoutes.filter((r) => r.unitId && r.fileUri);
    const unmatchedRoutes = smartRoutes.filter((r) => !r.unitId && r.fileUri);

    let routesToUpload = matchedRoutes;

    if (unmatchedRoutes.length > 0) {
      const shouldUploadGeneral = await new Promise<boolean>((resolve) => {
        Alert.alert(
          "Unmatched notes",
          `${unmatchedRoutes.length} note${unmatchedRoutes.length > 1 ? "s" : ""} didn't match any unit. Upload to General?`,
          [
            { text: "Skip", style: "cancel", onPress: () => resolve(false) },
            { text: "Upload to General", onPress: () => resolve(true) },
          ],
        );
      });

      if (shouldUploadGeneral) {
        const { data: generalUnit } = await supabase
          .from("units")
          .select("id")
          .ilike("name", "General")
          .limit(1)
          .maybeSingle();

        if (generalUnit?.id) {
          routesToUpload = [...matchedRoutes, ...unmatchedRoutes.map((r) => ({ ...r, unitId: generalUnit.id, unitName: "General" }))];
        } else {
          const { data: firstUnit } = await supabase
            .from("units")
            .select("id, name")
            .limit(1)
            .maybeSingle();

          if (firstUnit?.id) {
            routesToUpload = [...matchedRoutes, ...unmatchedRoutes.map((r) => ({ ...r, unitId: firstUnit.id, unitName: firstUnit.name }))];
          } else {
            Alert.alert("No units available", "Could not find a unit to upload to. Please create a unit first.");
            return;
          }
        }
      }
    }

    if (routesToUpload.length === 0) {
      Alert.alert("No files to upload", "Please review the routing suggestions");
      return;
    }

    setIsSmartUploading(true);
    setSmartUploadProgress(0);

    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < routesToUpload.length; i++) {
      const route = routesToUpload[i];
      setSmartUploadStage(`Uploading ${i + 1}/${routesToUpload.length}: ${route.fileName}`);
      // Yield so the progress label paints between blocking native uploads.
      await new Promise((r) => setTimeout(r, 0));

      try {
        await r2FileUploadService.uploadFile(route.fileUri as any, {
          unitId: route.unitId!,
          fileName: route.fileName,
          contentType: route.fileType || "application/octet-stream",
          category: "NOTES",
        });
        succeeded++;
      } catch (err) {
        console.error(`Upload failed for ${route.fileName}:`, err);
        failed++;
      }

      setSmartUploadProgress(Math.round(((i + 1) / routesToUpload.length) * 100));
    }

    setIsSmartUploading(false);
    setSmartUploadStage("");

    if (failed === 0) {
      Alert.alert("Success", `${succeeded} files uploaded and routed successfully`);
    } else {
      Alert.alert("Partial success", `${succeeded} uploaded, ${failed} failed`);
    }

    setShowSmartUploadModal(false);
    setSmartRoutes([]);
    setSmartUploadProgress(0);
    fetchResources();
  };

  const selfContainedFastUpload = async (
    fileUri: string | File | Blob,
    options: {
      unitId: string;
      fileName: string;
      fileType?: string;
      fileSize?: number;
    },
    onProgress?: (progress: number) => void,
  ) => {
    if (isGuest) {
      Alert.alert("Sign in required", "Uploading notes and resources requires an account.");
      return { success: false, error: "Guest users cannot upload files." };
    }
    try {
      onProgress?.(10);

      // Upload through the backend storage API. Real byte progress (web)
      // maps onto 30→70 so the bar keeps moving during big uploads instead
      // of sitting on a fake 30% for minutes.
      const uploadResult = await r2FileUploadService.uploadFile(fileUri as any, {
        unitId: options.unitId,
        fileName: options.fileName,
        contentType: options.fileType || "application/octet-stream",
        description: newDescription,
        category: newCategory as any,
        tags: [],
      }, (fraction) => onProgress?.(30 + Math.round(fraction * 40)));

      onProgress?.(70);

      // Get a fresh presigned download URL (fixes 401 errors)
      let downloadUrl = uploadResult.publicUrl || uploadResult.fileUrl;
      try {
        const downloadResult = await r2FileUploadService.getDownloadUrl(uploadResult.fileId);
        downloadUrl = downloadResult.downloadUrl;
      } catch (urlError) {
        console.warn('[VaultTab] Failed to get presigned URL, using default:', urlError);
      }

      // Enhance with AI processing (non-blocking)
      enhanceUploadWithAI(
        {
          fileId: uploadResult.fileId,
          fileName: options.fileName,
          fileUrl: downloadUrl, // Use fresh presigned URL for backend to download
          unitId: options.unitId,
          mimeType: options.fileType || 'application/pdf',
        },
        (progress, stage) => {
          console.log(`[AI Enhancement] ${stage}: ${progress}%`);
        }
      ).then((result) => {
        if (result.aiProcessing) {
          console.log('[VaultTab] AI processing started for file:', uploadResult.fileId);
        } else {
          console.log('[VaultTab] AI processing skipped:', result.message);
        }
      }).catch((error) => {
        console.warn('[VaultTab] AI enhancement failed:', error);
      });

      // NOTE: legacy Supabase process-embeddings trigger REMOVED (Nov 2026).
      // It always 500'd on fresh uploads: it was sent text=newDescription
      // (usually empty, needs >=200 chars) and fell back to files.extracted_text
      // which the backend hasn't populated yet at this point. The real path is
      // enhanceUploadWithAI above (NestJS /file-extraction/process). Keeping the
      // legacy call only produced console 500 noise.

      // Get course_id from unit for the files table
      const { data: unitCourseData } = await supabase
        .from('units')
        .select('course_id')
        .eq('id', options.unitId)
        .single();

      // Save file metadata using backend API (bypasses RLS policies)
      try {
        await r2FileUploadService.updateFileMetadata(uploadResult.fileId, {
          title: options.fileName,
          description: newDescription || '',
          category: newCategory as any,
          tags: [],
        });
        
        console.log("[VaultTab] File metadata updated via backend API");
      } catch (updateError) {
        console.error("[VaultTab] Failed to update file metadata via backend:", updateError);
      }

      // Get unit data to extract class_id for notification
      const { data: unitData } = await supabase
        .from('units')
        .select('class_id')
        .eq('id', options.unitId)
        .single();

      if (unitData?.class_id) {
        sendDocumentUploadNotification(
          unitData.class_id,
          options.unitId,
          options.fileName,
          user!.user_metadata?.full_name || user!.email || "A user",
        ).catch((error: Error) => {
          console.error("[VaultTab] Error sending notification:", error);
        });
      } else {
        console.warn("[VaultTab] No class_id found for unit, skipping notification");
      }

      setResources((prev) => {
        const newResources = [
          {
            id: uploadResult.fileId,
            title: options.fileName,
            description: newDescription || "",
            category: newCategory,
            size: `${((options.fileSize || 0) / (1024 * 1024)).toFixed(1)} MB`,
            uploadDate: "Today",
            starred: false,
            star_type: "everyone" as "everyone" | "me",
            pinned: false,
            pin_type: "everyone" as "everyone" | "me",
            cached: false,
            downloadUrl: downloadUrl || uploadResult.publicUrl || uploadResult.fileUrl,
            fileUrl: downloadUrl || uploadResult.publicUrl || uploadResult.fileUrl,
            unitId: options.unitId,
            uploaderName: "You",
            public_id: uploadResult.key,
            processingStatus: undefined,
            fileType: options.fileType,
          },
          ...prev,
        ];
        storage.saveData(`VAULT_${options.unitId}`, newResources);
        return newResources;
      });

      onProgress?.(100);
      return {
        path: uploadResult.key,
        publicUrl: uploadResult.publicUrl || uploadResult.fileUrl,
        error: undefined
      };
    } catch (err) {
      console.error("[VaultTab] Fast upload failed:", err);
      return {
        path: "",
        publicUrl: "",
        error: "Upload failed. Please try again.",
      };
    }
  };

  const handleAddResource = async () => {
    if (!selectedFile || selectedFile.canceled) {
      Alert.alert("Error", "Please select a file first");
      return;
    }
    if (!newTitle.trim()) {
      Alert.alert("Error", "Please provide a title");
      return;
    }

    // Check if user is enrolled in the class that this unit belongs to
    try {
      // Get the unit's class_id
      const { data: unitData, error: unitError } = await supabase
        .from('units')
        .select('class_id')
        .eq('id', unitId)
        .single();

      if (unitError || !unitData?.class_id) {
        console.error('[VaultTab] Unit not found or no class_id:', unitError);
        Alert.alert("Error", "Unit not found or not associated with a class.");
        return;
      }

      const classId = unitData.class_id;

      // Check if user is enrolled in that class
      const { data: enrollmentData, error: enrollmentError } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', user!.id)
        .eq('class_id', classId)
        .eq('is_active', true)
        .maybeSingle();

      if (enrollmentError) {
        console.error('[VaultTab] Enrollment check error:', enrollmentError);
        Alert.alert("Error", "Could not verify enrollment. Please try again.");
        return;
      }

      if (!enrollmentData) {
        Alert.alert(
          "Access Denied",
          "You are not enrolled in this class yet. Sign in and join a class to unlock uploads and class-specific actions."
        );
        return;
      }
    } catch (error) {
      console.error('[VaultTab] Enrollment check failed:', error);
      Alert.alert("Error", "Failed to verify enrollment.");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    try {
      const fileAsset = selectedFile.assets[0];
      // Fail fast: backend + nginx cap files at 100 MB. Anything bigger
      // gets a 413 and surfaces as a confusing generic error otherwise.
      const MAX_SINGLE_FILE_BYTES = 100 * 1024 * 1024;
      if ((fileAsset.size ?? 0) > MAX_SINGLE_FILE_BYTES) {
        Alert.alert(
          "File too large",
          `"${fileAsset.name}" is over 100 MB, which the server can't accept. Try a smaller file.`,
        );
        setIsUploading(false);
        setUploadProgress(0);
        return;
      }
      // Web: expo-document-picker gives a real JS File at asset.file.
      // Passing asset.uri (a blob: URL string) sends "[object Object]" bytes
      // and the backend rejects it — that was the "Upload failed" on web.
      // Native keeps the { uri } path which FormData handles fine.
      const fileForUpload =
        Platform.OS === "web"
          ? ((fileAsset as any).file ?? fileAsset.uri)
          : fileAsset.uri;
      const uploadResult = await selfContainedFastUpload(
        fileForUpload,
        {
          unitId,
          fileName: newTitle.trim() || fileAsset.name,
          fileType: fileAsset.mimeType || "application/pdf",
          fileSize: fileAsset.size,
        },
        (progress) => {
          setUploadProgress(progress);
          if (progress < 90) {
            setUploadStage("Uploading file...");
          } else {
            setUploadStage("Processing with AI...");
          }
        },
      );
      if (uploadResult.error) throw new Error(uploadResult.error);
      setIsUploading(false);
      setUploadProgress(100);
      setShowAddModal(false);
      setNewTitle("");
      setNewDescription("");
      setSelectedFile(null);
      Alert.alert("Success", "Resource uploaded successfully!");
    } catch (error) {
      try {
        const fileAsset = selectedFile.assets[0];
        
        // Fallback through the backend storage API.
        // Web must send the real File object; native sends the uri which
        // Expo's FormData turns into { uri, name, type }.
        const fallbackFile =
          Platform.OS === "web"
            ? ((fileAsset as any).file ?? fileAsset.uri)
            : fileAsset.uri;
        await r2FileUploadService.uploadFile(fallbackFile as any, {
          unitId,
          fileName: newTitle.trim() || fileAsset.name,
          contentType: fileAsset.mimeType || "application/pdf",
          description: newDescription,
          category: newCategory as any,
          tags: [],
        });
        
        setIsUploading(false);
        setUploadProgress(100);
        setShowAddModal(false);
        setNewTitle("");
        setNewDescription("");
        setSelectedFile(null);
        Alert.alert("Success", "Resource uploaded successfully!");
        fetchResources(true);
      } catch (fallbackError) {
        console.error("[VaultTab] Fallback upload also failed:", fallbackError);
        setIsUploading(false);
        setUploadProgress(0);
        Alert.alert("Error", "Upload failed. Please try again.");
      }
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDeleteResource = async (resource: ResourceItem) => {
    if (isGuest) {
      Alert.alert("Sign in required", "Deleting resources requires an account.");
      return;
    }
    Alert.alert(
      "Delete Resource",
      `Are you sure you want to delete "${resource.title}"? This action cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
                throw new Error(
                  "EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required",
                );
              }
              const serviceRoleClient = createClient(
                process.env.EXPO_PUBLIC_SUPABASE_URL!,
                process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
                { auth: { persistSession: false, autoRefreshToken: false } },
              );
              const { error: dbError } = await serviceRoleClient
                .from("files")
                .delete()
                .eq("id", resource.id);
              if (dbError) throw dbError;
              const { error: storageError } = await serviceRoleClient.storage
                .from("files")
                .remove([resource.public_id || ""]);
              if (storageError)
                console.warn(
                  "[VaultTab] Storage file not found, but DB record deleted",
                );
              setResources((prev) => prev.filter((r) => r.id !== resource.id));
              const newResources = resources.filter(
                (r) => r.id !== resource.id,
              );
              storage.saveData(`VAULT_${unitId}`, newResources);
            } catch (error) {
              console.error("[VaultTab] Error deleting resource:", error);
              Alert.alert("Error", "Could not delete this resource.");
            }
          },
        },
      ],
    );
  };

  const handleEditDescription = (resource: ResourceItem) => {
    if (isGuest) {
      Alert.alert("Sign in required", "Editing resource details requires an account.");
      return;
    }
    setEditDesc(resource.description || "");
    setEditCategory(resource.category);
    setEditTarget(resource);
  };

  const saveEditDescription = async () => {
    const resource = editTarget;
    if (!resource) return;
    // Category changes are class-rep only (same gate as Delete).
    const canChangeCategory = canManage && !readOnly;
    const nextCategory =
      canChangeCategory && editCategory ? editCategory : resource.category;
    try {
      if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
        throw new Error(
          "EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required",
        );
      }
      const serviceRoleClient = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );
      const changed: Record<string, unknown> = { description: editDesc };
      if (nextCategory !== resource.category) changed.category = nextCategory;
      const { error } = await serviceRoleClient
        .from("files")
        .update(changed)
        .eq("id", resource.id);
      if (error) throw error;
      const updatedFields =
        nextCategory !== resource.category
          ? { description: editDesc, category: nextCategory }
          : { description: editDesc };
      setResources((prev) =>
        prev.map((r) =>
          r.id === resource.id ? { ...r, ...updatedFields } : r,
        ),
      );
      const newResources = resources.map((r) =>
        r.id === resource.id ? { ...r, ...updatedFields } : r,
      );
      storage.saveData(`VAULT_${unitId}`, newResources);
      setEditTarget(null);
    } catch (error) {
      console.error("[VaultTab] Error updating details:", error);
      Alert.alert("Error", "Could not update details.");
    }
  };

  // Open the AI chat for a file — used by the visible Ask AI button and the
  // More menu. Previously the menu path failed silently when no link existed.
  const openAiChat = (resource: ResourceItem | null) => {
    if (resource?.downloadUrl) {
      setAiChatFileId(resource.id);
      setAiChatPdfUrl(resource.downloadUrl);
      setAiChatPdfTitle(resource.title);
      setShowAIChat(true);
    } else {
      Alert.alert(
        "Not ready yet",
        "This file has no readable link yet, so the AI can't open it. Try opening the file first.",
      );
    }
  };

  const handleOpenFile = async (resource: ResourceItem) => {
    if (!resource.downloadUrl && !resource.id) {
      Alert.alert("Error", "File URL is not available.");
      return;
    }

    let urlToOpen = resource.downloadUrl || '';

    // Always fetch a fresh presigned URL to avoid 401 errors
    if (resource.id) {
      try {
        const { r2FileUploadService } = await import('@/lib/r2-file-upload');
        const downloadResult = await r2FileUploadService.getDownloadUrl(resource.id);
        if (downloadResult.downloadUrl) {
          urlToOpen = downloadResult.downloadUrl;
        }
      } catch (error) {
        console.warn('[VaultTab] Failed to get fresh download URL:', error);
        // Continue with existing URL if available
      }
    }

    if (!urlToOpen) {
      Alert.alert("Error", "Could not get file URL.");
      return;
    }

    const isPdf =
      resource.fileType === "application/pdf" ||
      resource.title.toLowerCase().endsWith(".pdf") ||
      urlToOpen.toLowerCase().includes(".pdf");

    if (isPdf) {
      // Use Google Docs viewer for in-app PDF viewing
      setPdfUrl(urlToOpen);
      setPdfTitle(resource.title);
      setShowPdfViewer(true);
    } else {
      // For non-PDF files, try to open in external app
      Linking.openURL(urlToOpen).catch(() =>
        Alert.alert("Error", "Could not open file."),
      );
    }
  };

  const handleResourceMenu = (resource: ResourceItem) => {
    setSelectedResource(resource);
    setShowResourceMenu(true);
  };

  const handleShareResource = async (resource: ResourceItem) => {
    if (!resource.downloadUrl) {
      Alert.alert("Error", "File URL is not available.");
      return;
    }

    try {
      await Share.share({
        message: `${resource.title}\n${resource.downloadUrl}`,
        title: resource.title,
      });
    } catch (error) {
      console.error("Error sharing resource:", error);
    }
  };

  const handleLongPressResource = (resource: ResourceItem) => {
    Alert.alert(
      "Resource Options",
      `Choose an action for "${resource.title}":`,
      [
        {
          text: "Star for Everyone",
          onPress: () => handleStarResource(resource, false),
        },
        {
          text: "Star for Me Only",
          onPress: () => handleStarResource(resource, true),
        },
        {
          text: "Pin for Everyone",
          onPress: () => handlePinResource(resource, false),
        },
        {
          text: "Pin for Me Only",
          onPress: () => handlePinResource(resource, true),
        },
        {
          text: "Cancel",
          style: "cancel",
        },
      ],
    );
  };

  const handleStarResource = async (
    resource: ResourceItem,
    forMeOnly: boolean,
  ) => {
    if (isGuest) {
      Alert.alert("Sign in required", "Starring resources requires an account.");
      return;
    }
    try {
      if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
        throw new Error(
          "EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required",
        );
      }

      const serviceRoleClient = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );

      // Try to update with star_type first, fall back to just starred if column doesn't exist
      let updateData: any = { star_type: forMeOnly ? "me" : "everyone" };

      try {
        const { error } = await serviceRoleClient
          .from("files")
          .update({
            is_starred: !resource.starred,
            ...updateData,
          })
          .eq("id", resource.id);

        if (error) throw error;
      } catch (updateError: any) {
        // If star_type column doesn't exist, try without it
        if (updateError.message?.includes("star_type")) {
          const { error } = await serviceRoleClient
            .from("files")
            .update({
              is_starred: !resource.starred,
            })
            .eq("id", resource.id);

          if (error) throw error;
        } else {
          throw updateError;
        }
      }

      // Update local state
      setResources((prev) =>
        prev.map((r) =>
          r.id === resource.id
            ? {
                ...r,
                starred: !resource.starred,
                star_type: forMeOnly ? "me" : "everyone",
              }
            : r,
        ),
      );

      // Update cache
      const newResources = resources.map((r) =>
        r.id === resource.id
          ? {
              ...r,
              starred: !resource.starred,
              star_type: forMeOnly ? "me" : "everyone",
            }
          : r,
      );
      storage.saveData(`VAULT_${unitId}`, newResources);

      console.log("[VaultTab] Resource starred successfully");
    } catch (error) {
      console.error("[VaultTab] Error starring resource:", error);
      Alert.alert("Error", "Could not star this resource.");
    }
  };

  const handlePinResource = async (
    resource: ResourceItem,
    forMeOnly: boolean,
  ) => {
    if (isGuest) {
      Alert.alert("Sign in required", "Pinning resources requires an account.");
      return;
    }
    try {
      if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
        throw new Error(
          "EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required",
        );
      }

      const serviceRoleClient = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
        { auth: { persistSession: false, autoRefreshToken: false } },
      );

      // Note: is_pinned column will be added via migration, use correct column name
      try {
        const { error } = await serviceRoleClient
          .from("files")
          .update({
            is_pinned: !resource.pinned,
            pin_type: forMeOnly ? "me" : "everyone",
          })
          .eq("id", resource.id);

        if (error) throw error;
      } catch (updateError: any) {
        // If pin_type column doesn't exist, try without it
        if (updateError.message?.includes("pin_type")) {
          const { error } = await serviceRoleClient
            .from("files")
            .update({
              is_pinned: !resource.pinned,
            })
            .eq("id", resource.id);

          if (error) throw error;
        } else {
          throw updateError;
        }
      }

      // Update local state
      setResources((prev) =>
        prev.map((r) =>
          r.id === resource.id
            ? {
                ...r,
                pinned: !resource.pinned,
                pin_type: forMeOnly ? "me" : "everyone",
              }
            : r,
        ),
      );

      // Update cache
      const newResources = resources.map((r) =>
        r.id === resource.id
          ? {
              ...r,
              pinned: !resource.pinned,
              pin_type: forMeOnly ? "me" : "everyone",
            }
          : r,
      );
      storage.saveData(`VAULT_${unitId}`, newResources);

      console.log("[VaultTab] Resource pinned successfully");
    } catch (error) {
      console.error("[VaultTab] Error pinning resource:", error);
      Alert.alert("Error", "Could not pin this resource.");
    }
  };

  // ── Effects ───────────────────────────────────────────────────────────────
  useEffect(() => {
    fetchResources();
  }, [fetchResources]);

  useEffect(() => {
    // Initialize AI context service when component mounts
    if (user) {
      vaultAIContext.initialize(user.id);
    }
  }, [user]);

  useEffect(() => {
    // Sync AI context when resources change
    if (user && resources.length > 0) {
      vaultAIContext.updateContext(resources);
    }
  }, [resources, user]);

  const renderResource = ({ item: resource }: { item: ResourceItem }) => {
    const catConfig =
      CATEGORY_CONFIG[resource.category] || CATEGORY_CONFIG.OTHER;
    const hasPendingStatus =
      resource.processingStatus && resource.processingStatus !== "completed";

    return (
      <View style={[styles.resourceCard, isWide && { flex: 1 }]}>
        <TouchableOpacity
          style={styles.messageBubble}
          activeOpacity={0.75}
          onPress={() => handleOpenFile(resource)}
        >
          {/* Header: Uploader and timestamp */}
          <View style={styles.bubbleHeader}>
            <IconSymbol
              name={catConfig.icon as any}
              size={14}
              color={palette.primaryDark}
            />
            <Text style={styles.uploaderName}>{resource.uploaderName}</Text>
            <View style={styles.metaDot} />
            <Text style={styles.metaText}>{resource.uploadDate}</Text>
          </View>

          {/* Content: Title and description */}
          <View style={styles.bubbleContent}>
            <Text style={styles.resourceTitle} numberOfLines={3}>
              {resource.title}
            </Text>
            {!!resource.description && (
              <Text style={styles.resourceDescription} numberOfLines={2}>
                {resource.description}
              </Text>
            )}
          </View>

          {/* Processing status if pending */}
          {hasPendingStatus && (
            <View
              style={{
                marginBottom: 8,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              }}
            >
              <IconSymbol name="clock" size={10} color="#a3a300" />
              <Text
                style={{ fontSize: 10, color: "#a3a300", fontWeight: "600" }}
              >
                {(() => {
                  const s = (resource.processingStatus || "").toLowerCase();
                  if (s === "pending") return "Getting ready…";
                  if (s === "processing") return "Processing…";
                  if (s === 'failed') return "Couldn't read this file — tap Retry below";
                  return resource.processingStatus;
                })()}
              </Text>
            </View>
          )}

          {/* Retry — only on failed. Pending/processing resolve via cron/poll. */}
          {(resource.processingStatus || '').toLowerCase() === 'failed' && !readOnly && (
            <TouchableOpacity
              style={{
                marginBottom: 8,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                borderWidth: 1,
                borderColor: palette.tintBorder,
                backgroundColor: palette.primarySoft,
                borderRadius: 8,
                paddingVertical: 8,
              }}
              onPress={() => handleRetryProcessing(resource)}
              disabled={retryingId === resource.id}
              activeOpacity={0.8}
            >
              <IconSymbol name="arrow.clockwise" size={12} color={palette.primaryDark} />
              <Text style={{ fontSize: 12, color: palette.primaryDark, fontWeight: '700' }}>
                {retryingId === resource.id ? 'Retrying…' : 'Retry processing'}
              </Text>
            </TouchableOpacity>
          )}

          {/* Embedding progress bar */}
          {resource.embeddingProgress !== undefined && resource.embeddingProgress < 100 && (
            <View style={{ marginBottom: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
                <IconSymbol name="brain" size={10} color="#3b82f6" />
                <Text style={{ fontSize: 9, color: "#3b82f6", fontWeight: "600" }}>
                  AI Processing
                </Text>
                <Text style={{ fontSize: 9, color: palette.muted }}>
                  {resource.embeddingProgress}%
                </Text>
              </View>
              <View style={{ height: 3, backgroundColor: palette.card, borderRadius: 2, overflow: "hidden" }}>
                <View
                  style={{
                    height: "100%",
                    width: `${resource.embeddingProgress}%`,
                    backgroundColor: "#3b82f6",
                    borderRadius: 2,
                  }}
                />
              </View>
            </View>
          )}

          {/* AI Ready indicator */}
          {resource.embeddingProgress === 100 && (
            <View
              style={{
                marginBottom: 8,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
              }}
            >
              <IconSymbol name="brain" size={10} color={palette.primaryDark} />
              <Text style={{ fontSize: 10, color: palette.primaryDark, fontWeight: "600" }}>
                AI Ready
              </Text>
            </View>
          )}

          {/* Bottom action bar */}
          <View style={styles.actionBar}>
            {/* Category info */}
            <View style={styles.categoryBadge}>
              <IconSymbol
                name={catConfig.icon as any}
                size={9}
                color={palette.primaryDark}
              />
              <Text style={styles.categoryBadgeText}>{catConfig.label}</Text>
            </View>

            {/* Metadata: size */}
            <View style={styles.cardMetaGroup}>
              <IconSymbol name="doc.fill" size={9} color={palette.muted} />
              <Text style={styles.metaText}>{resource.size}</Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Action buttons below bubble */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            rowGap: 8,
            gap: 8,
            paddingHorizontal: 4,
            paddingTop: 8,
          }}
        >
          {/* Ask AI button — surfaced on the card, not buried in More */}
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnEdit]}
            onPress={() => openAiChat(resource)}
          >
            <IconSymbol name="sparkles" size={12} color={palette.primaryDark} />
            <Text style={styles.actionBtnText}>Ask AI</Text>
          </TouchableOpacity>

          {/* Edit button */}
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnEdit]}
            onPress={() => handleEditDescription(resource)}
          >
            <IconSymbol name="pencil" size={12} color={palette.primaryDark} />
            <Text style={styles.actionBtnText}>Edit</Text>
          </TouchableOpacity>

          {/* Star button — stars for me only; class-wide stars are an
              explicit choice in the More menu */}
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnStar]}
            onPress={() => handleStarResource(resource, true)}
          >
            <IconSymbol
              name={resource.starred ? "star.fill" : "star"}
              size={12}
              color={resource.starred ? "#f59e0b" : palette.faint}
            />
            <Text
              style={[
                styles.actionBtnText,
                resource.starred && { color: "#f59e0b" },
              ]}
            >
              {resource.starred ? "Starred" : "Star"}
            </Text>
          </TouchableOpacity>

          {/* More options button */}
          <TouchableOpacity
            style={[styles.actionBtn, styles.actionBtnStar]}
            onPress={() => handleResourceMenu(resource)}
          >
            <IconSymbol name="ellipsis" size={12} color={palette.muted} />
            <Text style={styles.actionBtnText}>More</Text>
          </TouchableOpacity>

          {/* Delete button - class reps and admins */}
          {canManage && !readOnly && (
            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnDelete]}
              onPress={() => handleDeleteResource(resource)}
            >
              <IconSymbol name="trash" size={12} color="#ef4444" />
              <Text style={[styles.actionBtnText, styles.actionBtnTextDelete]}>
                Delete
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const hasActiveFilter =
    !!searchQuery || showStarredOnly || selectedCategory !== "all";

  const ListHeader = (
    <View>
      {isGuest && (
        <View style={styles.guestFeatureGrid}>
          {GUEST_LEARNING_FEATURES.map((feature) => (
            <View key={feature.key} style={styles.guestFeatureCard}>
              <Text style={styles.guestFeatureSubtitle}>{feature.subtitle}</Text>
              <Text style={styles.guestFeatureTitle}>{feature.title}</Text>
              <Text style={styles.guestFeatureDescription}>{feature.description}</Text>
              <View style={styles.guestFeatureBullets}>
                {feature.bullets.map((bullet) => (
                  <Text key={bullet} style={styles.guestFeatureBullet}>• {bullet}</Text>
                ))}
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Search */}
      <View style={styles.searchWrapper}>
        <IconSymbol name="magnifyingglass" size={16} color={palette.muted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search resources..."
          placeholderTextColor={palette.placeholder}
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity
            onPress={() => setSearchQuery("")}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <IconSymbol name="xmark.circle.fill" size={16} color={palette.muted} />
          </TouchableOpacity>
        )}
      </View>

      {/* Filter chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterScroll}
      >
        <View style={styles.filterRow}>
          {filterCategories.map((cat) => (
            <TouchableOpacity
              key={cat.key}
              style={[
                styles.filterChip,
                selectedCategory === cat.key && styles.filterChipActive,
              ]}
              onPress={() => setSelectedCategory(cat.key)}
            >
              <IconSymbol
                name={cat.icon as any}
                size={12}
                color={selectedCategory === cat.key ? "#14B8A6" : palette.muted}
              />
              <Text
                style={[
                  styles.filterChipText,
                  selectedCategory === cat.key && styles.filterChipTextActive,
                ]}
              >
                {cat.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <View style={styles.statIconWrapper}>
            <IconSymbol name="doc.on.doc" size={14} color={palette.primaryDark} />
          </View>
          <Text style={styles.statNumber}>{stats.total}</Text>
          <Text style={styles.statLabel}>Files</Text>
        </View>
        <View style={styles.statCard}>
          <View style={styles.statIconWrapper}>
            <IconSymbol name="star.fill" size={14} color={palette.primaryDark} />
          </View>
          <Text style={styles.statNumber}>{stats.starred}</Text>
          <Text style={styles.statLabel}>Starred</Text>
        </View>
      </View>

      {/* Starred toggle */}
      <TouchableOpacity
        style={[
          styles.starredToggle,
          showStarredOnly && styles.starredToggleActive,
        ]}
        onPress={() => setShowStarredOnly(!showStarredOnly)}
      >
        <IconSymbol
          name={showStarredOnly ? "star.fill" : "star"}
          size={12}
          color={showStarredOnly ? "#f87171" : palette.faint}
        />
        <Text
          style={[
            styles.starredToggleText,
            showStarredOnly && styles.starredToggleTextActive,
          ]}
        >
          {showStarredOnly ? "Showing Starred" : "Show Starred Only"}
        </Text>
      </TouchableOpacity>

      {/* Section label */}
      {filteredResources.length > 0 && (
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLine} />
          <Text style={styles.sectionHeaderText}>
            {filteredResources.length}{" "}
            {filteredResources.length === 1 ? "resource" : "resources"}
          </Text>
          <View style={styles.sectionHeaderLine} />
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={styles.container}>
          <LinearGradient
            colors={[palette.bg, palette.primarySoft, palette.bg]}
            locations={[0, 0.5, 1]}
            style={styles.gradient}
          >
        <FlatList
          data={filteredResources}
          key={isWide ? "wide-2col" : "narrow-1col"}
          numColumns={isWide ? 2 : 1}
          columnWrapperStyle={isWide ? { gap: 12 } : undefined}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={palette.primaryDark}
            />
          }
          ListHeaderComponent={ListHeader}
          renderItem={renderResource}
          ListEmptyComponent={
            loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator color={palette.primaryDark} size="large" />
                <Text style={styles.loadingText}>Loading resources…</Text>
              </View>
            ) : (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconWrapper}>
                  <IconSymbol
                    name={searchQuery ? "magnifyingglass" : "tray"}
                    size={32}
                    color={palette.muted}
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  {searchQuery
                    ? "No results found"
                    : hasActiveFilter
                    ? "Nothing matches these filters"
                    : "No resources yet"}
                </Text>
                <Text style={styles.emptyText}>
                  {searchQuery
                    ? `Nothing matched "${searchQuery}". Try a different search term.`
                    : hasActiveFilter
                    ? "No files match your current search, category, or starred filter."
                    : canManage
                    ? "No files here yet. Upload the first one so your class can read + ask AI from it."
                    : "No files here yet. Your rep hasn't uploaded for this unit — you can study solo meanwhile."}
                </Text>
                {!searchQuery && !hasActiveFilter && !readOnly && (
                  <TouchableOpacity
                    style={styles.clearFilterBtn}
                    onPress={() => {
                      if (canManage) {
                        setShowAddModal(true);
                      } else {
                        router.push("/(tabs)/ai-tools");
                      }
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.clearFilterText}>
                      {canManage ? "Upload the first file" : "Upload to My Notes instead"}
                    </Text>
                  </TouchableOpacity>
                )}
                {hasActiveFilter && (
                  <TouchableOpacity
                    style={styles.clearFilterBtn}
                    onPress={() => {
                      setSearchQuery("");
                      setShowStarredOnly(false);
                      setSelectedCategory("all");
                    }}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.clearFilterText}>Show all files</Text>
                  </TouchableOpacity>
                )}
              </View>
            )
          }
        />
      </LinearGradient>

      {/* FAB */}
      {canManage && !readOnly && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => setShowAddModal(true)}
          activeOpacity={0.85}
        >
          <IconSymbol name="plus" size={18} color="#11181C" />
          <Text style={styles.fabText}>Upload</Text>
        </TouchableOpacity>
      )}

      {/* ── Add Resource Modal ───────────────────────────────────────────────── */}

      <Modal
        visible={showAddModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAddModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHandle} />

            <View style={styles.modalTitleRow}>
              <View style={styles.modalTitleIcon}>
                <IconSymbol name="plus" size={20} color={palette.primaryDark} />
              </View>
              <Text style={styles.modalTitle}>Upload Resource</Text>
            </View>

            {/* File picker — must be pressable (onPress), not View+onTouchEnd:
                onTouchEnd never fires for mouse clicks so the picker was dead on web. */}
            <TouchableOpacity
              style={[
                styles.filePicker,
                selectedFile && styles.filePickerActive,
              ]}
              onPress={pickDocument}
              activeOpacity={0.7}
            >
              <IconSymbol
                name={selectedFile ? "checkmark.circle.fill" : "doc.badge.plus"}
                size={32}
                color={selectedFile ? "#14B8A6" : palette.faint}
              />
              <Text
                style={[
                  styles.filePickerText,
                  selectedFile && styles.filePickerName,
                ]}
              >
                {selectedFile
                  ? selectedFile.assets?.[0]?.name || "File selected"
                  : "Tap to select file"}
              </Text>
              <Text style={styles.filePickerHint}>
                PDF, Word, PowerPoint, Text files
              </Text>
            </TouchableOpacity>

            {GOOGLE_DRIVE_ENABLED && (
            <TouchableOpacity
              style={[styles.filePicker, { marginTop: 10 }]}
              onPress={() => {
                setShowAddModal(false);
                router.push({ pathname: "/google-drive", params: { unitId } });
              }}
              activeOpacity={0.7}
            >
              <IconSymbol name="link" size={28} color={palette.primary} />
              <Text style={styles.filePickerText}>Import from Google Drive</Text>
              <Text style={styles.filePickerHint}>
                PDFs, Word, Slides — straight into this vault
              </Text>
            </TouchableOpacity>
            )}

            {/* Title input */}
            <View style={styles.inputWrapper}>
              <IconSymbol name="textformat" size={16} color={palette.muted} />
              <TextInput
                style={styles.input}
                placeholder="Resource title"
                placeholderTextColor={palette.placeholder}
                value={newTitle}
                onChangeText={setNewTitle}
                maxLength={100}
              />
            </View>

            {/* Description input */}
            <View style={[styles.inputWrapper, styles.textAreaWrapper]}>
              <IconSymbol name="text.alignleft" size={16} color={palette.muted} />
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Description (optional)"
                placeholderTextColor={palette.placeholder}
                value={newDescription}
                onChangeText={setNewDescription}
                multiline
                maxLength={500}
              />
            </View>

            {/* Category picker */}
            <Text style={styles.fieldLabel}>Category</Text>
            <View style={styles.categoryGrid}>
              {Object.entries(CATEGORY_CONFIG).map(([key, config]) => (
                <TouchableOpacity
                  key={key}
                  style={[
                    styles.catChip,
                    newCategory === key && styles.catChipActive,
                  ]}
                  onPress={() => setNewCategory(key as ResourceItem["category"])}
                >
                  <IconSymbol
                    name={config.icon as any}
                    size={12}
                    color={newCategory === key ? "#14B8A6" : palette.faint}
                  />
                  <Text
                    style={[
                      styles.catChipText,
                      newCategory === key && styles.catChipTextActive,
                    ]}
                  >
                    {config.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Upload progress — web shows REAL bytes; native (no byte API
                in fetch) shows an indeterminate slide + live timer instead
                of a fake % that looks frozen on big files. */}
            {isUploading && (
              <View style={styles.progressContainer}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressLabel}>
                    {uploadStage || "Uploading..."}
                  </Text>
                  {Platform.OS === 'web' ? (
                    <Text style={styles.progressPercent}>{uploadProgress}%</Text>
                  ) : (
                    <Text style={styles.progressPercent}>{elapsedLabel} elapsed</Text>
                  )}
                </View>
                <View style={styles.progressTrack}>
                  {Platform.OS === 'web' ? (
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${uploadProgress}%` },
                      ]}
                    />
                  ) : (
                    <Animated.View
                      style={[
                        styles.progressFill,
                        { width: '30%', left: slideLeft },
                      ]}
                    />
                  )}
                </View>
                {uploadProgress >= 90 && (
                  <Text style={[styles.filePickerHint, { textAlign: 'center', marginTop: 4 }]}>
                    🤖 AI is processing your document for smart search
                  </Text>
                )}
              </View>
            )}

            {/* Modal actions */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => {
                  setShowAddModal(false);
                  setNewTitle("");
                  setNewDescription("");
                  setSelectedFile(null);
                  setUploadProgress(0);
                  setUploadStage("");
                }}
                disabled={isUploading}
              >
                <IconSymbol name="xmark" size={16} color={palette.muted} />
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  (!newTitle.trim() || !selectedFile || isUploading) &&
                    styles.submitBtnDisabled,
                ]}
                onPress={handleAddResource}
                disabled={!newTitle.trim() || !selectedFile || isUploading}
              >
                <IconSymbol name="arrow.up" size={16} color="#11181C" />
                <Text style={styles.submitBtnText}>Upload</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Edit Description Modal (cross-platform) ───────────────────────── */}
      <Modal
        visible={!!editTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setEditTarget(null)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setEditTarget(null)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
            style={styles.modalContent}
          >
            <View style={styles.modalHandle} />
            <View style={styles.modalTitleRow}>
              <View style={styles.modalTitleIcon}>
                <IconSymbol name="pencil" size={20} color={palette.primaryDark} />
              </View>
              <Text style={styles.modalTitle}>Edit details</Text>
            </View>
            <TextInput
              style={styles.editInput}
              value={editDesc}
              onChangeText={setEditDesc}
              placeholder="What is this file about?"
              placeholderTextColor={palette.placeholder}
              multiline
              autoFocus
              maxLength={500}
            />
            {canManage && !readOnly && (
              <View style={{ marginTop: 14 }}>
                <Text style={styles.fieldLabel}>File type</Text>
                <Text style={{ fontSize: 11, color: palette.muted, marginBottom: 8 }}>
                  Wrong type? Fix it here — e.g. Notes that turned out to be an assignment.
                </Text>
                <View style={styles.categoryGrid}>
                  {Object.entries(CATEGORY_CONFIG).map(([key, config]) => (
                    <TouchableOpacity
                      key={key}
                      style={[
                        styles.catChip,
                        editCategory === key && styles.catChipActive,
                      ]}
                      onPress={() => setEditCategory(key as ResourceItem["category"])}
                      activeOpacity={0.8}
                    >
                      <IconSymbol
                        name={config.icon as any}
                        size={12}
                        color={editCategory === key ? "#14B8A6" : palette.faint}
                      />
                      <Text
                        style={[
                          styles.catChipText,
                          editCategory === key && styles.catChipTextActive,
                        ]}
                      >
                        {config.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
            <View style={styles.editRow}>
              <TouchableOpacity
                style={styles.editCancelBtn}
                onPress={() => setEditTarget(null)}
                activeOpacity={0.8}
              >
                <Text style={styles.editCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.editSaveBtn}
                onPress={saveEditDescription}
                activeOpacity={0.8}
              >
                <Text style={styles.editSaveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Resource Menu Modal */}
      <Modal
        visible={showResourceMenu}
        transparent
        animationType="fade"
        onRequestClose={() => setShowResourceMenu(false)}
      >
        <TouchableOpacity
          style={styles.menuOverlay}
          activeOpacity={1}
          onPress={() => setShowResourceMenu(false)}
        >
          <TouchableOpacity
            activeOpacity={1}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.menuContainer}>
              <View style={styles.menuHeader}>
                <Text style={styles.menuTitle}>Resource Options</Text>
                <TouchableOpacity
                  onPress={() => setShowResourceMenu(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <IconSymbol name="xmark" size={20} color={palette.text} />
                </TouchableOpacity>
              </View>

              {selectedResource && (
                <View style={styles.menuContent}>
                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => {
                      handleStarResource(selectedResource, false);
                      setShowResourceMenu(false);
                    }}
                  >
                    <IconSymbol name="star" size={20} color="#f59e0b" />
                    <Text style={styles.menuItemText}>Star for Everyone</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => {
                      handleStarResource(selectedResource, true);
                      setShowResourceMenu(false);
                    }}
                  >
                    <IconSymbol name="star" size={20} color="#f59e0b" />
                    <Text style={styles.menuItemText}>Star for Me Only</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => {
                      handlePinResource(selectedResource, false);
                      setShowResourceMenu(false);
                    }}
                  >
                    <IconSymbol name="pin" size={20} color={palette.primaryDark} />
                    <Text style={styles.menuItemText}>Pin for Everyone</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => {
                      handlePinResource(selectedResource, true);
                      setShowResourceMenu(false);
                    }}
                  >
                    <IconSymbol name="pin" size={20} color={palette.primaryDark} />
                    <Text style={styles.menuItemText}>Pin for Me Only</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => {
                      handleShareResource(selectedResource);
                      setShowResourceMenu(false);
                    }}
                  >
                    <IconSymbol
                      name="square.and.arrow.up"
                      size={20}
                      color={palette.muted}
                    />
                    <Text style={styles.menuItemText}>Share</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={async () => {
                      if (selectedResource) {
                        let urlToOpen = selectedResource.downloadUrl || '';

                        // Get fresh presigned URL to avoid 401 errors
                        if (selectedResource.id) {
                          try {
                            const { r2FileUploadService } = await import('@/lib/r2-file-upload');
                            const downloadResult = await r2FileUploadService.getDownloadUrl(selectedResource.id);
                            if (downloadResult.downloadUrl) {
                              urlToOpen = downloadResult.downloadUrl;
                            }
                          } catch (error) {
                            console.warn('[VaultTab] Failed to get fresh download URL:', error);
                          }
                        }

                        if (urlToOpen) {
                          setPdfUrl(urlToOpen);
                          setPdfTitle(selectedResource.title);
                          setShowPdfViewer(true);
                        } else {
                          Alert.alert("Error", "Could not get file URL.");
                        }
                      }
                      setShowResourceMenu(false);
                    }}
                  >
                    <IconSymbol name="doc.text" size={20} color={palette.muted} />
                    <Text style={styles.menuItemText}>Open in App</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.menuItem}
                    onPress={() => {
                      openAiChat(selectedResource);
                      setShowResourceMenu(false);
                    }}
                  >
                    <IconSymbol name="sparkles" size={20} color={palette.primaryDark} />
                    <Text style={styles.menuItemText}>Chat with AI</Text>
                  </TouchableOpacity>

                  {/* Delete option - class reps and admins */}
                  {canManage && !readOnly && (
                    <TouchableOpacity
                      style={styles.menuItem}
                      onPress={() => {
                        handleDeleteResource(selectedResource);
                        setShowResourceMenu(false);
                      }}
                    >
                      <IconSymbol name="trash" size={20} color="#ef4444" />
                      <Text style={[styles.menuItemText, { color: "#ef4444" }]}>Delete</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* PDF Viewer Modal */}
      <Modal
        visible={showPdfViewer}
        transparent={false}
        animationType="slide"
        onRequestClose={() => setShowPdfViewer(false)}
      >
        <SafeAreaView style={styles.pdfViewerContainer}>
          <View style={styles.pdfViewerHeader}>
            <Text style={styles.pdfViewerTitle} numberOfLines={1}>
              {pdfTitle}
            </Text>
            <TouchableOpacity onPress={() => setShowPdfViewer(false)}>
              <IconSymbol name="xmark" size={20} color={palette.text} />
            </TouchableOpacity>
          </View>
          {pdfUrl ? (
            <WebView
              source={{ uri: `https://docs.google.com/viewer?url=${encodeURIComponent(pdfUrl)}&embedded=true` }}
              style={styles.pdfViewer}
              startInLoadingState
              renderLoading={() => (
                <View style={styles.pdfLoading}>
                  <ActivityIndicator color={palette.primaryDark} size="large" />
                  <Text style={styles.pdfLoadingText}>Loading document…</Text>
                </View>
              )}
              onError={() => {
                Alert.alert(
                  "Can't preview",
                  "This document couldn't be loaded. Try downloading it instead.",
                );
                setShowPdfViewer(false);
              }}
            />
          ) : (
            <View style={styles.pdfLoading}>
              <Text style={styles.pdfLoadingText}>No document selected</Text>
            </View>
          )}
        </SafeAreaView>
      </Modal>

      {/* AI Chat Modal */}
      <VaultAIChatModal
        visible={showAIChat}
        onClose={() => setShowAIChat(false)}
        fileId={aiChatFileId}
        pdfUrl={aiChatPdfUrl}
        pdfTitle={aiChatPdfTitle}
        resources={resources}
      />
    </View>
  </KeyboardAvoidingView>
</SafeAreaView>
  );
}

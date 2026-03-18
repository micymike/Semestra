import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import BaasService from '@/lib/baas-service';
import { sendDocumentUploadNotification } from '@/lib/notification-service';
import { storage } from '@/lib/storage';
import { createClient } from '@supabase/supabase-js';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { vaultAIContext } from '../../lib/vault-ai-context.service';

interface ResourceItem {
  id: string;
  title: string;
  description?: string;
  category: 'NOTES' | 'CATS' | 'ASSIGNMENTS' | 'PAST_PAPERS' | 'REFERENCES' | 'OTHER';
  size: string;
  uploadDate: string;
  starred: boolean;
  star_type?: 'everyone' | 'me';
  pinned: boolean;
  pin_type?: 'everyone' | 'me';
  downloadUrl?: string;
  uploaderName: string;
  processingStatus?: string;
  public_id?: string;
  cached: boolean;
}

interface VaultTabProps {
  unitId: string;
}

// ─── Category config ──────────────────────────────────────────────────────────
const CATEGORY_CONFIG: Record<string, { label: string; icon: string }> = {
  NOTES:       { label: 'Notes',       icon: 'doc.text'         },
  CATS:        { label: 'CATs',        icon: 'pencil.and.list.clipboard' },
  ASSIGNMENTS: { label: 'Assignments', icon: 'tray.and.arrow.up' },
  PAST_PAPERS: { label: 'Past Papers', icon: 'clock'            },
  REFERENCES:  { label: 'References',  icon: 'books.vertical'   },
  OTHER:       { label: 'Other',       icon: 'folder'           },
};

const styles = StyleSheet.create({
  // ── Containers ──────────────────────────────────────────────────────────────
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 100,
    paddingTop: 8,
  },

  // ── Search & Filter ─────────────────────────────────────────────────────────
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0d0d0d',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1c2e27',
    paddingHorizontal: 12,
    marginBottom: 14,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 11,
    color: '#ffffff',
    fontSize: 13,
    fontFamily: 'System',
  },

  filterScroll: {
    marginBottom: 16,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingRight: 4,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#0d0d0d',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1c2e27',
  },
  filterChipActive: {
    backgroundColor: '#064e3b',
    borderColor: '#10b981',
  },
  filterChipText: {
    color: '#6b7280',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  filterChipTextActive: {
    color: '#10b981',
  },

  // ── Stats Row ───────────────────────────────────────────────────────────────
  statsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#0d0d0d',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1c2e27',
    gap: 4,
  },
  statIconWrapper: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#064e3b',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  statNumber: {
    color: '#10b981',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  statLabel: {
    color: '#4b5563',
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },

  // ── Starred Toggle ──────────────────────────────────────────────────────────
  starredToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: '#0d0d0d',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1c2e27',
    marginBottom: 16,
  },
  starredToggleActive: {
    backgroundColor: '#1a0a0a',
    borderColor: '#7f1d1d',
  },
  starredToggleText: {
    color: '#6b7280',
    fontSize: 12,
    fontWeight: '600',
  },
  starredToggleTextActive: {
    color: '#f87171',
  },

  // ── Section Header ──────────────────────────────────────────────────────────
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  sectionHeaderLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#1c2e27',
  },
  sectionHeaderText: {
    color: '#4b5563',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },

  // ── Resource Card ───────────────────────────────────────────────────────────
  resourceCard: {
    backgroundColor: '#080808',
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#161616',
    overflow: 'hidden',
  },
  cardAccentBar: {
    height: 2,
    backgroundColor: '#10b981',
    opacity: 0.6,
  },
  cardBody: {
    padding: 14,
  },
  resourceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  resourceTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginRight: 8,
  },
  categoryIconWrapper: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: '#0d1f18',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#1c2e27',
    flexShrink: 0,
  },
  resourceTitle: {
    color: '#f0fdf4',
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    lineHeight: 20,
  },
  resourceDescription: {
    color: '#6b7280',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
    marginLeft: 38,
  },

  // Card Actions
  actionButtons: {
    flexDirection: 'row',
    gap: 6,
    flexShrink: 0,
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  iconBtnDefault: {
    backgroundColor: '#0d0d0d',
    borderColor: '#1c2e27',
  },
  iconBtnDelete: {
    backgroundColor: '#1a0505',
    borderColor: '#3b0d0d',
  },
  iconBtnEdit: {
    backgroundColor: '#0d1f18',
    borderColor: '#1c2e27',
  },
  starButton: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    backgroundColor: '#0d0d0d',
    borderColor: '#1c2e27',
  },
  starEmoji: {
    fontSize: 13,
    lineHeight: 13,
  },

  // Card Footer
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginLeft: 38,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#111111',
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0d1f18',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#1c2e27',
  },
  categoryBadgeText: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  cardMetaGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#374151',
  },
  metaText: {
    color: '#4b5563',
    fontSize: 11,
  },

  // ── Processing Status ────────────────────────────────────────────────────────
  processingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
  },
  processingBadgePending: {
    backgroundColor: '#1a1a05',
    borderColor: '#3d3d00',
  },
  processingBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },

  // ── Empty / Loading ──────────────────────────────────────────────────────────
  loadingContainer: {
    paddingVertical: 60,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#4b5563',
    fontSize: 13,
  },
  emptyState: {
    paddingVertical: 60,
    alignItems: 'center',
    gap: 12,
  },
  emptyIconWrapper: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: '#0d0d0d',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#1c2e27',
    marginBottom: 4,
  },
  emptyTitle: {
    color: '#374151',
    fontSize: 15,
    fontWeight: '600',
  },
  emptyText: {
    color: '#4b5563',
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 32,
  },

  // ── FAB ──────────────────────────────────────────────────────────────────────
  fab: {
    position: 'absolute',
    bottom: 28,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 28,
    backgroundColor: '#10b981',
    elevation: 8,
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
  },
  fabText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  // ── Modal ────────────────────────────────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#080808',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    borderWidth: 1,
    borderColor: '#1c2e27',
    borderBottomWidth: 0,
    paddingBottom: 40,
  },
  modalHandle: {
    width: 36,
    height: 4,
    backgroundColor: '#1c2e27',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 20,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 20,
  },
  modalTitleIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#064e3b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },

  // File picker
  filePicker: {
    backgroundColor: '#0d0d0d',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#1c2e27',
    borderStyle: 'dashed',
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 14,
  },
  filePickerActive: {
    borderColor: '#10b981',
    backgroundColor: '#0d1f18',
  },
  filePickerText: {
    color: '#6b7280',
    fontSize: 13,
    fontWeight: '500',
  },
  filePickerName: {
    color: '#10b981',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  filePickerHint: {
    color: '#374151',
    fontSize: 11,
  },

  // Inputs
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0d0d0d',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#1c2e27',
    paddingHorizontal: 12,
    marginBottom: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    color: '#ffffff',
    fontSize: 14,
  },
  textAreaWrapper: {
    alignItems: 'flex-start',
    paddingTop: 12,
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },

  // Category picker
  fieldLabel: {
    color: '#4b5563',
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
    marginTop: 4,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#0d0d0d',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#1c2e27',
  },
  catChipActive: {
    backgroundColor: '#064e3b',
    borderColor: '#10b981',
  },
  catChipText: {
    color: '#6b7280',
    fontSize: 12,
    fontWeight: '600',
  },
  catChipTextActive: {
    color: '#10b981',
  },

  // Progress
  progressContainer: {
    marginBottom: 16,
    gap: 6,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: {
    color: '#6b7280',
    fontSize: 12,
    fontWeight: '600',
  },
  progressPercent: {
    color: '#10b981',
    fontSize: 12,
    fontWeight: '700',
  },
  progressTrack: {
    height: 6,
    backgroundColor: '#0d0d0d',
    borderRadius: 3,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#1c2e27',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#10b981',
    borderRadius: 3,
  },

  // Modal actions
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  cancelBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: '#0d0d0d',
    borderWidth: 1,
    borderColor: '#1c2e27',
  },
  cancelBtnText: {
    color: '#6b7280',
    fontSize: 14,
    fontWeight: '600',
  },
  submitBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: '#10b981',
  },
  submitBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },

  // ── Resource Menu ─────────────────────────────────────────────────────────────
  menuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuContainer: {
    backgroundColor: '#080808',
    borderRadius: 16,
    width: '90%',
    maxWidth: 320,
    borderWidth: 1,
    borderColor: '#1c2e27',
  },
  menuHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#1c2e27',
  },
  menuTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  menuContent: {
    paddingVertical: 8,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  menuItemText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '500',
  },

  // ── PDF Viewer ────────────────────────────────────────────────────────────────
  pdfViewerContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  pdfViewerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#080808',
    borderBottomWidth: 1,
    borderBottomColor: '#1c2e27',
  },
  pdfViewerTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  pdfViewer: {
    flex: 1,
  },
  pdfLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  pdfLoadingText: {
    color: '#6b7280',
    fontSize: 16,
  },
});

export function VaultTab({ unitId }: VaultTabProps) {
  const { user, role } = useAuth();
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showStarredOnly, setShowStarredOnly] = useState(false);

  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState<ResourceItem['category']>('NOTES');
  const [selectedFile, setSelectedFile] = useState<DocumentPicker.DocumentPickerResult | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [showResourceMenu, setShowResourceMenu] = useState(false);
  const [selectedResource, setSelectedResource] = useState<ResourceItem | null>(null);

  const filterCategories = [
    { key: 'all', label: 'All', icon: 'square.grid.2x2' },
    { key: 'NOTES', label: 'Notes', icon: 'doc.text' },
    { key: 'CATS', label: 'CATs', icon: 'pencil.and.list.clipboard' },
    { key: 'ASSIGNMENTS', label: 'Assignments', icon: 'tray.and.arrow.up' },
    { key: 'PAST_PAPERS', label: 'Past Papers', icon: 'clock' },
    { key: 'REFERENCES', label: 'References', icon: 'books.vertical' },
  ];

<<<<<<< HEAD
  const fetchResources = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      if (user?.id && unitId) {
        const result = await BaasService.getUnitFiles(unitId);
        
        const mapped: ResourceItem[] = result.files.map((f: any) => ({
          id: f.id,
          title: f.title,
          description: f.description || '',
          category: f.category as ResourceItem['category'],
          size: f.file_size ? `${(f.file_size / (1024 * 1024)).toFixed(1)} MB` : '0 KB',
          uploadDate: formatDate(f.created_at),
          starred: f.is_starred || false,
          cached: false,
          downloadUrl: f.file_url,
          uploaderName: f.uploader?.full_name || 'Class Rep',
          processingStatus: f.processing_status
        }));
        setResources(mapped);

        // Cache for offline access
        await storage.saveData(`VAULT_${unitId}`, mapped);

        // Check if class rep
        const { data: unitData } = await supabase
          .from('units')
          .select('course_id')
          .eq('id', unitId)
          .maybeSingle();
        
        if (unitData?.course_id) {
          const isRep = await ChannelService.isClassRep(user.id, unitData.course_id);
          setIsClassRep(isRep);
        }
      }
    } catch (error) {
      console.error('Error fetching resources:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id, unitId]);

  useEffect(() => {
    let isMounted = true;
    
    // Load from cache first
    const loadCache = async () => {
      try {
        const cached = await storage.getData<ResourceItem[]>(`VAULT_${unitId}`);
        if (cached && cached.length > 0 && isMounted) {
          setResources(cached);
          setLoading(false);
        }
      } catch (error) {
        console.error('Error loading cache:', error);
      }
    };
    
    loadCache();
    fetchResources();

    // Subscribe to changes
    const subscription = BaasService.subscribeToFiles(unitId, () => {
      if (isMounted) {
        fetchResources(true);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [fetchResources, unitId]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchResources(true);
  };

=======
>>>>>>> main
  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  const fetchResources = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    try {
      const result = await BaasService.getUnitFiles(unitId);
      if (!result.files || result.files.length === 0) {
        setResources([]);
        return;
      }
      const mapped: ResourceItem[] = result.files.map((f: any) => ({
        id: f.id,
        title: f.title,
        description: f.description || '',
        category: f.category as ResourceItem['category'],
        size: f.file_size ? `${(f.file_size / (1024 * 1024)).toFixed(1)} MB` : '0 KB',
        uploadDate: formatDate(f.created_at),
        starred: f.is_starred || false,
        cached: false,
        downloadUrl: f.file_url,
        uploaderName: f.uploader?.full_name || 'Class Rep',
        processingStatus: f.processing_status,
        public_id: f.public_id,
        pinned: f.is_pinned || false,
      }));
      setResources(mapped);
      await storage.saveData(`VAULT_${unitId}`, mapped);
    } catch (error) {
      console.error('[VaultTab] Error fetching resources:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [unitId]);

  useEffect(() => {
    const load = async () => {
      try {
        const cached = await storage.getData<ResourceItem[]>(`VAULT_${unitId}`);
        if (cached && cached.length > 0) {
          setResources(cached);
          setLoading(false);
        }
      } catch (err) {
        console.error('[VaultTab] Error loading cache:', err);
      }
    };
    if (unitId) {
      load();
      fetchResources();
    }
    const subscription = BaasService.subscribeToFiles(unitId, () => {
      fetchResources(true);
    });
    return () => { subscription.unsubscribe(); };
  }, [unitId, fetchResources]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchResources(true);
  };

  const filteredResources = useMemo(() => {
    return resources.filter(resource => {
      const matchesSearch =
        resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        resource.description?.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = selectedCategory === 'all' || resource.category === selectedCategory;
      const matchesStarred = !showStarredOnly || resource.starred;
      return matchesSearch && matchesCategory && matchesStarred;
    });
  }, [resources, searchQuery, selectedCategory, showStarredOnly]);

  const stats = useMemo(() => ({
    total: resources.length,
    starred: resources.filter(r => r.starred).length,
    cached: resources.filter(r => r.cached).length,
  }), [resources]);

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'text/plain',
          'image/*'
        ],
        copyToCacheDirectory: true,
      });
      if (!result.canceled) {
        setSelectedFile(result);
        if (!newTitle) setNewTitle(result.assets[0].name.split('.')[0]);
      }
    } catch (err) {
      console.error('Error picking document:', err);
      Alert.alert('Error', 'Failed to pick document');
    }
  };

  const selfContainedFastUpload = async (
    fileUri: string,
    options: { unitId: string; fileName: string; fileType?: string; fileSize?: number },
    onProgress?: (progress: number) => void
  ) => {
    try {
      onProgress?.(10);
      const tokenResponse = await fetch('https://xhwpzcqgjfhimxhozzxj.supabase.co/functions/v1/create-upload-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNDQwNzAsImV4cCI6MjA4NjcyMDA3MH0.U6S4n5XDPjh8n3dkWCBTTV6IwH_ttyZlEyQLLJ5sMSg`,
          ...(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY && { 'apikey': process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY }),
        },
        body: JSON.stringify({
          fileName: options.fileName,
          unitId: options.unitId,
          fileSize: options.fileSize,
          contentType: options.fileType || 'application/octet-stream',
        }),
      });
      if (!tokenResponse.ok) throw new Error(`Failed to get upload URL: ${tokenResponse.status}`);
      const { uploadUrl, path, publicUrl } = await tokenResponse.json();
      onProgress?.(30);

      const fileResponse = await fetch(fileUri);
      const blob = await fileResponse.blob();
      const uploadResponse = await fetch(uploadUrl, {
        method: 'PUT',
        body: blob,
        headers: { 'Content-Type': options.fileType || 'application/octet-stream' },
      });
      if (!uploadResponse.ok) throw new Error(`Upload failed: ${uploadResponse.status}`);
      onProgress?.(60);

      const insertData = {
        id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        unit_id: options.unitId,
        course_id: null,
        uploader_id: user!.id,
        title: options.fileName,
        description: newDescription,
        file_url: publicUrl,
        file_type: options.fileType?.toUpperCase() || 'PDF',
        file_size: options.fileSize,
        category: newCategory,
        tags: [],
        public_id: path,
        processing_status: 'completed',
        is_starred: false,
      };

      if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
        throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required');
      }
      const serviceRoleClient = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY
      );
      const { error } = await serviceRoleClient.from('files').insert(insertData);
      if (error) throw error;

      onProgress?.(90);

      sendDocumentUploadNotification(
        options.unitId,
        null,
        options.fileName,
        user!.user_metadata?.full_name || user!.email || 'A user'
      ).catch((error: Error) => {
        console.error('[VaultTab] Error sending notification:', error);
      });

      setResources(prev => {
        const newResources = [
          {
            id: insertData.id,
            title: options.fileName,
            description: newDescription || '',
            category: newCategory,
            size: `${((options.fileSize || 0) / (1024 * 1024)).toFixed(1)} MB`,
            uploadDate: 'Today',
            starred: false,
            star_type: 'everyone' as 'everyone' | 'me',
            pinned: false,
            pin_type: 'everyone' as 'everyone' | 'me',
            cached: false,
            downloadUrl: publicUrl,
            uploaderName: 'You',
            public_id: path,
            processingStatus: undefined,
          },
          ...prev,
        ];
        storage.saveData(`VAULT_${options.unitId}`, newResources);
        return newResources;
      });

      onProgress?.(100);
      return { path, publicUrl, error: undefined };
    } catch (err) {
      console.error('[VaultTab] Fast upload failed:', err);
      return { path: '', publicUrl: '', error: err instanceof Error ? err.message : 'Upload failed' };
    }
  };

  const handleAddResource = async () => {
    if (!selectedFile || selectedFile.canceled) {
      Alert.alert('Error', 'Please select a file first');
      return;
    }
    if (!newTitle.trim()) {
      Alert.alert('Error', 'Please provide a title');
      return;
    }
    setIsUploading(true);
    setUploadProgress(0);
    try {
      const fileAsset = selectedFile.assets[0];
      const uploadResult = await selfContainedFastUpload(
        fileAsset.uri,
        { unitId, fileName: newTitle.trim() || fileAsset.name, fileType: fileAsset.mimeType || 'application/pdf', fileSize: fileAsset.size },
        (progress) => setUploadProgress(progress)
      );
      if (uploadResult.error) throw new Error(uploadResult.error);
      setIsUploading(false);
      setUploadProgress(100);
      setShowAddModal(false);
      setNewTitle('');
      setNewDescription('');
      setSelectedFile(null);
      Alert.alert('Success', 'Resource uploaded successfully!');
    } catch (error) {
      try {
        const fileAsset = selectedFile.assets[0];
        const result = await BaasService.uploadFile(
          { uri: fileAsset.uri, name: newTitle.trim() || fileAsset.name, size: fileAsset.size, mimeType: fileAsset.mimeType || 'application/pdf' },
          { unitId, category: newCategory, metadata: { description: newDescription, tags: [] } }
        );
        setIsUploading(false);
        setUploadProgress(0);
        setShowAddModal(false);
        setNewTitle('');
        setNewDescription('');
        setSelectedFile(null);
        Alert.alert('Success', 'Resource uploaded successfully (using fallback method)');
        fetchResources(true);
      } catch (fallbackError) {
        console.error('[VaultTab] Fallback upload also failed:', fallbackError);
        setIsUploading(false);
        setUploadProgress(0);
        Alert.alert('Error', 'Upload failed. Please try again.');
      }
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDeleteResource = async (resource: ResourceItem) => {
    Alert.alert(
      'Delete Resource',
      `Are you sure you want to delete "${resource.title}"? This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
                throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required');
              }
              const serviceRoleClient = createClient(
                process.env.EXPO_PUBLIC_SUPABASE_URL!,
                process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY
              );
              const { error: dbError } = await serviceRoleClient.from('files').delete().eq('id', resource.id);
              if (dbError) throw dbError;
              const { error: storageError } = await serviceRoleClient.storage.from('files').remove([resource.public_id || '']);
              if (storageError) console.warn('[VaultTab] Storage file not found, but DB record deleted');
              setResources(prev => prev.filter(r => r.id !== resource.id));
              const newResources = resources.filter(r => r.id !== resource.id);
              storage.saveData(`VAULT_${unitId}`, newResources);
            } catch (error) {
              console.error('[VaultTab] Error deleting resource:', error);
              Alert.alert('Error', 'Could not delete this resource.');
            }
          },
        },
      ]
    );
  };

  const handleEditDescription = (resource: ResourceItem) => {
    Alert.prompt(
      'Edit Description',
      'Update the description for this resource:',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Save',
          onPress: async (newDescription?: string) => {
            try {
              if (newDescription === undefined) return;
              
              if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
                throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required');
              }
              const serviceRoleClient = createClient(
                process.env.EXPO_PUBLIC_SUPABASE_URL!,
                process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY
              );
              const { error } = await serviceRoleClient.from('files').update({ description: newDescription }).eq('id', resource.id);
              if (error) throw error;
              setResources(prev => prev.map(r => r.id === resource.id ? { ...r, description: newDescription } : r));
              const newResources = resources.map(r => r.id === resource.id ? { ...r, description: newDescription } : r);
              storage.saveData(`VAULT_${unitId}`, newResources);
            } catch (error) {
              console.error('[VaultTab] Error updating description:', error);
              Alert.alert('Error', 'Could not update description.');
            }
          },
        },
      ],
      'plain-text',
      resource.description || ''
    );
  };

  const handleOpenWith = async (resource: ResourceItem, safeUrl: string) => {
    try {
      const urlParts = safeUrl.split('/');
      let fileName = urlParts[urlParts.length - 1] || 'document';
      if (!fileName.includes('.')) fileName += '.pdf';
      const localUri = FileSystem.cacheDirectory + fileName;
      const fileInfo = await FileSystem.getInfoAsync(localUri);
      if (fileInfo.exists) {
        await Sharing.shareAsync(localUri, { dialogTitle: 'Open ' + resource.title });
        return;
      }
      const { uri } = await FileSystem.downloadAsync(safeUrl, localUri);
      await Sharing.shareAsync(uri, { dialogTitle: 'Open ' + resource.title });
    } catch (error) {
      console.error('Failed to open file:', error);
      Alert.alert('Error', 'Could not fetch and open this file.');
    }
  };

  const handleOpenFile = (resource: ResourceItem) => {
    if (!resource.downloadUrl) {
      Alert.alert('Error', 'File URL is not available.');
      return;
    }
    
    // Check if it's a PDF file
    const isPdf = resource.title.toLowerCase().endsWith('.pdf') || 
                  resource.downloadUrl.toLowerCase().includes('.pdf');
    
    if (isPdf) {
      // Open PDF in Google Docs viewer
      const googleViewerUrl = `https://docs.google.com/gview?embedded=true&url=${resource.downloadUrl}`;
      Linking.openURL(googleViewerUrl).catch(() => 
        Alert.alert('Error', 'Could not open PDF viewer.')
      );
    } else {
      // Open other files with external viewer
      handleOpenWith(resource, resource.downloadUrl);
    }
  };

  const handleResourceMenu = (resource: ResourceItem) => {
    setSelectedResource(resource);
    setShowResourceMenu(true);
  };

  const handleShareResource = async (resource: ResourceItem) => {
    if (!resource.downloadUrl) {
      Alert.alert('Error', 'File URL is not available.');
      return;
    }
    
    try {
      await Share.share({
        message: `${resource.title}\n${resource.downloadUrl}`,
        title: resource.title,
      });
    } catch (error) {
      console.error('Error sharing resource:', error);
    }
  };

  const handleLongPressResource = (resource: ResourceItem) => {
    Alert.alert(
      'Resource Options',
      `Choose an action for "${resource.title}":`,
      [
        {
          text: 'Star for Everyone',
          onPress: () => handleStarResource(resource, false),
        },
        {
          text: 'Star for Me Only', 
          onPress: () => handleStarResource(resource, true),
        },
        {
          text: 'Pin for Everyone',
          onPress: () => handlePinResource(resource, false),
        },
        {
          text: 'Pin for Me Only',
          onPress: () => handlePinResource(resource, true),
        },
        {
          text: 'Cancel',
          style: 'cancel',
        },
      ]
    );
  };

  const handleStarResource = async (resource: ResourceItem, forMeOnly: boolean) => {
    try {
      if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
        throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required');
      }
      
      const serviceRoleClient = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY
      );
      
      // Try to update with star_type first, fall back to just starred if column doesn't exist
      let updateData: any = { star_type: forMeOnly ? 'me' : 'everyone' };
      
      try {
        const { error } = await serviceRoleClient
          .from('files')
          .update({ 
            is_starred: !resource.starred,
            ...updateData
          })
          .eq('id', resource.id);
        
        if (error) throw error;
      } catch (updateError: any) {
        // If star_type column doesn't exist, try without it
        if (updateError.message?.includes('star_type')) {
          const { error } = await serviceRoleClient
            .from('files')
            .update({ 
              is_starred: !resource.starred
            })
            .eq('id', resource.id);
          
          if (error) throw error;
        } else {
          throw updateError;
        }
      }
      
      // Update local state
      setResources(prev => prev.map(r => 
        r.id === resource.id ? { 
          ...r, 
          starred: !resource.starred,
          star_type: forMeOnly ? 'me' : 'everyone'
        } : r
      ));
      
      // Update cache
      const newResources = resources.map(r => 
        r.id === resource.id ? { 
          ...r, 
          starred: !resource.starred,
          star_type: forMeOnly ? 'me' : 'everyone'
        } : r
      );
      storage.saveData(`VAULT_${unitId}`, newResources);
      
      console.log('[VaultTab] Resource starred successfully');
      
    } catch (error) {
      console.error('[VaultTab] Error starring resource:', error);
      Alert.alert('Error', 'Could not star this resource.');
    }
  };

  const handlePinResource = async (resource: ResourceItem, forMeOnly: boolean) => {
    try {
      if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
        throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required');
      }
      
      const serviceRoleClient = createClient(
        process.env.EXPO_PUBLIC_SUPABASE_URL!,
        process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY
      );
      
      // Note: is_pinned column will be added via migration, use correct column name
      try {
        const { error } = await serviceRoleClient
          .from('files')
          .update({ 
            is_pinned: !resource.pinned,
            pin_type: forMeOnly ? 'me' : 'everyone'
          })
          .eq('id', resource.id);
        
        if (error) throw error;
      } catch (updateError: any) {
        // If pin_type column doesn't exist, try without it
        if (updateError.message?.includes('pin_type')) {
          const { error } = await serviceRoleClient
            .from('files')
            .update({ 
              is_pinned: !resource.pinned
            })
            .eq('id', resource.id);
          
          if (error) throw error;
        } else {
          throw updateError;
        }
      }
      
      // Update local state
      setResources(prev => prev.map(r => 
        r.id === resource.id ? { 
          ...r, 
          pinned: !resource.pinned,
          pin_type: forMeOnly ? 'me' : 'everyone'
        } : r
      ));
      
      // Update cache
      const newResources = resources.map(r => 
        r.id === resource.id ? { 
          ...r, 
          pinned: !resource.pinned,
          pin_type: forMeOnly ? 'me' : 'everyone'
        } : r
      );
      storage.saveData(`VAULT_${unitId}`, newResources);
      
      console.log('[VaultTab] Resource pinned successfully');
      
    } catch (error) {
      console.error('[VaultTab] Error pinning resource:', error);
      Alert.alert('Error', 'Could not pin this resource.');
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
    const catConfig = CATEGORY_CONFIG[resource.category] || CATEGORY_CONFIG.OTHER;
    const hasPendingStatus = resource.processingStatus && resource.processingStatus !== 'completed';

    return (
      <TouchableOpacity
        style={styles.resourceCard}
        activeOpacity={0.75}
        onPress={() => handleOpenFile(resource)}
      >
        <View style={styles.cardAccentBar} />
        <View style={styles.cardBody}>
          {/* Header row */}
          <View style={styles.resourceHeader}>
            <View style={styles.resourceTitleRow}>
              <View style={styles.categoryIconWrapper}>
                <IconSymbol name={catConfig.icon as any} size={15} color="#10b981" />
              </View>
              <Text style={styles.resourceTitle} numberOfLines={2}>{resource.title}</Text>
            </View>

            <View style={styles.actionButtons}>
              <TouchableOpacity
                style={[styles.iconBtn, styles.iconBtnEdit]}
                onPress={() => handleEditDescription(resource)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <IconSymbol name="pencil" size={13} color="#10b981" />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.iconBtn, styles.iconBtnDelete]}
                onPress={() => handleDeleteResource(resource)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <IconSymbol name="trash" size={13} color="#ef4444" />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleStarResource(resource, false)}
                style={styles.starButton}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                {resource.starred ? (
                  <Text style={styles.starEmoji}>⭐</Text>
                ) : (
                  <IconSymbol
                    name="star"
                    size={13}
                    color="#374151"
                  />
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.iconBtn, styles.iconBtnDefault]}
                onPress={() => handleResourceMenu(resource)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              >
                <IconSymbol name="ellipsis" size={13} color="#374151" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Description */}
          {!!resource.description && (
            <Text style={styles.resourceDescription} numberOfLines={2}>
              {resource.description}
            </Text>
          )}

          {/* Footer */}
          <View style={styles.cardFooter}>
            <View style={styles.categoryBadge}>
              <IconSymbol name={catConfig.icon as any} size={10} color="#10b981" />
              <Text style={styles.categoryBadgeText}>{catConfig.label}</Text>
            </View>

            <View style={styles.cardMetaGroup}>
              {hasPendingStatus && (
                <>
                  <View style={[styles.processingBadge, styles.processingBadgePending]}>
                    <IconSymbol name="clock" size={10} color="#a3a300" />
                    <Text style={[styles.processingBadgeText, { color: '#a3a300' }]}>
                      {resource.processingStatus}
                    </Text>
                  </View>
                  <View style={styles.metaDot} />
                </>
              )}
              <IconSymbol name="doc" size={11} color="#374151" />
              <Text style={styles.metaText}>{resource.size}</Text>
              <View style={styles.metaDot} />
              <IconSymbol name="clock" size={11} color="#374151" />
              <Text style={styles.metaText}>{resource.uploadDate}</Text>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const ListHeader = (
    <View>
      {/* Search */}
      <View style={styles.searchWrapper}>
        <IconSymbol name="magnifyingglass" size={16} color="#4b5563" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search resources..."
          placeholderTextColor="#4b5563"
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <IconSymbol name="xmark.circle.fill" size={16} color="#4b5563" />
          </TouchableOpacity>
        )}
      </View>

      {/* Filter chips */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
        <View style={styles.filterRow}>
          {filterCategories.map(cat => (
            <TouchableOpacity
              key={cat.key}
              style={[styles.filterChip, selectedCategory === cat.key && styles.filterChipActive]}
              onPress={() => setSelectedCategory(cat.key)}
            >
              <IconSymbol
                name={cat.icon as any}
                size={12}
                color={selectedCategory === cat.key ? '#10b981' : '#4b5563'}
              />
              <Text style={[styles.filterChipText, selectedCategory === cat.key && styles.filterChipTextActive]}>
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
            <IconSymbol name="doc.on.doc" size={14} color="#10b981" />
          </View>
          <Text style={styles.statNumber}>{stats.total}</Text>
          <Text style={styles.statLabel}>Files</Text>
        </View>
        <View style={styles.statCard}>
          <View style={styles.statIconWrapper}>
            <IconSymbol name="star.fill" size={14} color="#10b981" />
          </View>
          <Text style={styles.statNumber}>{stats.starred}</Text>
          <Text style={styles.statLabel}>Starred</Text>
        </View>
        <View style={styles.statCard}>
          <View style={styles.statIconWrapper}>
            <IconSymbol name="arrow.down.circle" size={14} color="#10b981" />
          </View>
          <Text style={styles.statNumber}>{stats.cached}</Text>
          <Text style={styles.statLabel}>Cached</Text>
        </View>
      </View>

      {/* Starred toggle */}
      <TouchableOpacity
        style={[styles.starredToggle, showStarredOnly && styles.starredToggleActive]}
        onPress={() => setShowStarredOnly(!showStarredOnly)}
      >
        <IconSymbol
          name={showStarredOnly ? 'star.fill' : 'star'}
          size={12}
          color={showStarredOnly ? '#f87171' : '#6b7280'}
        />
        <Text style={[styles.starredToggleText, showStarredOnly && styles.starredToggleTextActive]}>
          {showStarredOnly ? 'Showing Starred' : 'Show Starred Only'}
        </Text>
      </TouchableOpacity>

      {/* Section label */}
      {filteredResources.length > 0 && (
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLine} />
          <Text style={styles.sectionHeaderText}>
            {filteredResources.length} {filteredResources.length === 1 ? 'resource' : 'resources'}
          </Text>
          <View style={styles.sectionHeaderLine} />
        </View>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      <LinearGradient
        colors={['#000000', '#021a10', '#000000']}
        locations={[0, 0.5, 1]}
        style={styles.gradient}
      >
        <FlatList
          data={filteredResources}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#10b981" />
          }
          ListHeaderComponent={ListHeader}
          renderItem={renderResource}
          ListEmptyComponent={
            loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator color="#10b981" size="large" />
                <Text style={styles.loadingText}>Loading resources…</Text>
              </View>
            ) : (
              <View style={styles.emptyState}>
                <View style={styles.emptyIconWrapper}>
                  <IconSymbol
                    name={searchQuery ? 'magnifyingglass' : 'tray'}
                    size={32}
                    color="#1c2e27"
                  />
                </View>
                <Text style={styles.emptyTitle}>
                  {searchQuery ? 'No results found' : 'No resources yet'}
                </Text>
                <Text style={styles.emptyText}>
                  {searchQuery
                    ? `Nothing matched "${searchQuery}". Try a different search term.`
                    : 'Resources uploaded by the class rep will appear here.'}
                </Text>
              </View>
            )
          }
        />
      </LinearGradient>

      {/* FAB */}
      {role === 'class_rep' && (
        <TouchableOpacity style={styles.fab} onPress={() => setShowAddModal(true)} activeOpacity={0.85}>
          <IconSymbol name="plus" size={18} color="#ffffff" />
          <Text style={styles.fabText}>Upload</Text>
        </TouchableOpacity>
      )}

      {/* ── Add Resource Modal ───────────────────────────────────────────────── */}
      <Modal visible={showAddModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHandle} />

            <View style={styles.modalTitleRow}>
              <View style={styles.modalTitleIcon}>
                <IconSymbol name="arrow.up.doc" size={18} color="#10b981" />
              </View>
              <Text style={styles.modalTitle}>Upload Resource</Text>
            </View>

            {/* File picker */}
            <TouchableOpacity
              style={[styles.filePicker, selectedFile && !selectedFile.canceled && styles.filePickerActive]}
              onPress={pickDocument}
              activeOpacity={0.7}
            >
              {selectedFile && !selectedFile.canceled ? (
                <>
                  <IconSymbol name="checkmark.circle.fill" size={28} color="#10b981" />
                  <Text style={styles.filePickerName} numberOfLines={1}>
                    {selectedFile.assets[0].name}
                  </Text>
                  <Text style={styles.filePickerHint}>Tap to change</Text>
                </>
              ) : (
                <>
                  <IconSymbol name="arrow.up.doc.on.clipboard" size={28} color="#374151" />
                  <Text style={styles.filePickerText}>Tap to select a file</Text>
                  <Text style={styles.filePickerHint}>PDF · DOCX · PPTX · TXT · Images</Text>
                </>
              )}
            </TouchableOpacity>

            {/* Title */}
            <View style={styles.inputWrapper}>
              <IconSymbol name="textformat" size={15} color="#4b5563" />
              <TextInput
                style={styles.input}
                placeholder="Resource title"
                placeholderTextColor="#4b5563"
                value={newTitle}
                onChangeText={setNewTitle}
                editable={!isUploading}
              />
            </View>

            {/* Description */}
            <View style={[styles.inputWrapper, styles.textAreaWrapper]}>
              <IconSymbol name="text.alignleft" size={15} color="#4b5563" style={{ marginTop: 1 }} />
              <TextInput
                style={[styles.input, styles.textArea]}
                placeholder="Description (optional)"
                placeholderTextColor="#4b5563"
                value={newDescription}
                onChangeText={setNewDescription}
                multiline
                editable={!isUploading}
              />
            </View>

            {/* Category */}
            <Text style={styles.fieldLabel}>Category</Text>
            <View style={styles.categoryGrid}>
              {(['NOTES', 'CATS', 'ASSIGNMENTS', 'PAST_PAPERS', 'REFERENCES'] as ResourceItem['category'][]).map(cat => (
                <TouchableOpacity
                  key={cat}
                  style={[styles.catChip, newCategory === cat && styles.catChipActive]}
                  onPress={() => setNewCategory(cat)}
                  disabled={isUploading}
                >
                  <IconSymbol
                    name={CATEGORY_CONFIG[cat]?.icon as any || 'folder'}
                    size={11}
                    color={newCategory === cat ? '#10b981' : '#4b5563'}
                  />
                  <Text style={[styles.catChipText, newCategory === cat && styles.catChipTextActive]}>
                    {CATEGORY_CONFIG[cat]?.label || cat}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Progress bar */}
            {isUploading && (
              <View style={styles.progressContainer}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressLabel}>Uploading…</Text>
                  <Text style={styles.progressPercent}>{uploadProgress}%</Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${uploadProgress}%` }]} />
                </View>
              </View>
            )}

            {/* Actions */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowAddModal(false)}
                disabled={isUploading}
              >
                <IconSymbol name="xmark" size={14} color="#6b7280" />
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.submitBtn, isUploading && { opacity: 0.7 }]}
                onPress={handleAddResource}
                disabled={isUploading}
              >
                {isUploading ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <>
                    <IconSymbol name="arrow.up.circle.fill" size={16} color="#ffffff" />
                    <Text style={styles.submitBtnText}>Upload</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Resource Options Menu Modal */}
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
          <View style={styles.menuContainer}>
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle}>Resource Options</Text>
              <TouchableOpacity onPress={() => setShowResourceMenu(false)}>
                <IconSymbol name="xmark" size={20} color="#6b7280" />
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
                  <IconSymbol name="pin" size={20} color="#10b981" />
                  <Text style={styles.menuItemText}>Pin for Everyone</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={styles.menuItem}
                  onPress={() => {
                    handlePinResource(selectedResource, true);
                    setShowResourceMenu(false);
                  }}
                >
                  <IconSymbol name="pin" size={20} color="#10b981" />
                  <Text style={styles.menuItemText}>Pin for Me Only</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={styles.menuItem}
                  onPress={() => {
                    handleShareResource(selectedResource);
                    setShowResourceMenu(false);
                  }}
                >
                  <IconSymbol name="square.and.arrow.up" size={20} color="#6b7280" />
                  <Text style={styles.menuItemText}>Share</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={styles.menuItem}
                  onPress={() => {
                    Linking.openURL(selectedResource.downloadUrl || '').catch(() => 
                      Alert.alert('Error', 'Could not open browser.')
                    );
                    setShowResourceMenu(false);
                  }}
                >
                  <IconSymbol name="safari" size={20} color="#6b7280" />
                  <Text style={styles.menuItemText}>Open in Browser</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}
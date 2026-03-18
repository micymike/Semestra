import { IconSymbol } from '@/components/ui/icon-symbol';
import { useAuth } from '@/contexts/auth-context';
import BaasService from '@/lib/baas-service';
import { ChannelService } from '@/lib/channel-service';
import { storage } from '@/lib/storage';
import { supabase } from '@/lib/supabase-client';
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
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';

interface ResourceItem {
  id: string;
  title: string;
  description: string;
  category: 'NOTES' | 'CATS' | 'ASSIGNMENTS' | 'PAST_PAPERS' | 'REFERENCES' | 'OTHER';
  size: string;
  uploadDate: string;
  starred: boolean;
  cached: boolean;
  downloadUrl?: string;
  uploaderName?: string;
  processingStatus?: 'pending' | 'processing' | 'completed' | 'failed';
}

interface VaultTabProps {
  unitId: string;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  gradient: { flex: 1 },
  content: {
    padding: 20,
  },
  searchSection: {
    marginBottom: 16,
  },
  searchInput: {
    backgroundColor: '#0a0a0f',
    borderRadius: 8,
    padding: 12,
    color: '#ffffff',
    fontSize: 13,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    marginBottom: 12,
  },
  filterContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  filterButton: {
    backgroundColor: '#0a0a0f',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  filterButtonActive: {
    backgroundColor: '#10b981',
    borderColor: '#10b981',
  },
  filterText: {
    color: '#6b7280',
    fontSize: 11,
    fontWeight: '600',
  },
  filterTextActive: {
    color: '#ffffff',
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  statCard: {
    backgroundColor: '#0a0a0f',
    borderRadius: 8,
    padding: 12,
    flex: 1,
    marginHorizontal: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  statNumber: {
    color: '#10b981',
    fontSize: 18,
    fontWeight: '700',
  },
  statLabel: {
    color: '#6b7280',
    fontSize: 11,
    marginTop: 4,
  },
  resourceCard: {
    backgroundColor: '#0a0a0f',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  resourceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  resourceTitle: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
    flex: 1,
    marginRight: 8,
  },
  resourceDescription: {
    color: '#8a8a8a',
    fontSize: 13,
    marginBottom: 12,
    lineHeight: 20,
  },
  resourceMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryBadge: {
    backgroundColor: '#050505',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  categoryText: {
    color: '#10b981',
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  resourceInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  infoText: {
    color: '#6b7280',
    fontSize: 11,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    padding: 8,
    borderRadius: 6,
    backgroundColor: '#050505',
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 16,
    fontSize: 13,
  },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#10b981',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#0a0a0f',
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: '#1e1e1e',
  },
  modalTitle: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 20,
  },
  input: {
    backgroundColor: '#050505',
    borderRadius: 8,
    padding: 12,
    color: '#ffffff',
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#1e1e1e',
    marginBottom: 16,
  },
  textArea: {
    height: 100,
    textAlignVertical: 'top',
  },
  categoryLabel: {
    color: '#6b7280',
    fontSize: 12,
    marginBottom: 8,
    fontWeight: '600',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
  },
  cancelButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  cancelButtonText: {
    color: '#6b7280',
    fontSize: 14,
    fontWeight: '600',
  },
  submitButton: {
    backgroundColor: '#10b981',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  submitButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
});

export function VaultTab({ unitId }: VaultTabProps) {
  const { user } = useAuth();
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isClassRep, setIsClassRep] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  
  // Search and Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showStarredOnly, setShowStarredOnly] = useState(false);

  // New Resource State
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCategory, setNewCategory] = useState<ResourceItem['category']>('NOTES');
  const [selectedFile, setSelectedFile] = useState<DocumentPicker.DocumentPickerResult | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  const categories = [
    { key: 'all', label: 'All' },
    { key: 'NOTES', label: 'Notes' },
    { key: 'CATS', label: 'CATs' },
    { key: 'ASSIGNMENTS', label: 'Assignments' },
    { key: 'PAST_PAPERS', label: 'Past Papers' },
    { key: 'REFERENCES', label: 'References' },
  ];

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

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    return date.toLocaleDateString();
  };


  const filteredResources = useMemo(() => {
    return resources.filter(resource => {
      const matchesSearch = resource.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                           resource.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = selectedCategory === 'all' || resource.category === selectedCategory;
      const matchesStarred = !showStarredOnly || resource.starred;
      
      return matchesSearch && matchesCategory && matchesStarred;
    });
  }, [resources, searchQuery, selectedCategory, showStarredOnly]);

  const stats = useMemo(() => {
    const total = resources.length;
    const starred = resources.filter(r => r.starred).length;
    const cached = resources.filter(r => r.cached).length;
    return { total, starred, cached };
  }, [resources]);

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
        copyToCacheDirectory: true
      });

      if (!result.canceled) {
        setSelectedFile(result);
        if (!newTitle) {
          setNewTitle(result.assets[0].name.split('.')[0]);
        }
      }
    } catch (err) {
      console.error('Error picking document:', err);
      Alert.alert('Error', 'Failed to pick document');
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
    try {
      const fileAsset = selectedFile.assets[0];
      
      // Prepare file data in the format expected by BaasService
      const fileData = {
        uri: fileAsset.uri,
        name: newTitle.trim() + '.' + (fileAsset.name.split('.').pop() || 'pdf'),
        size: fileAsset.size,
        mimeType: fileAsset.mimeType || 'application/octet-stream'
      };

      await BaasService.uploadFile(fileData, {
        unitId,
        category: newCategory,
        metadata: {
          description: newDescription,
          originalName: fileAsset.name
        }
      });

      setShowAddModal(false);
      setNewTitle('');
      setNewDescription('');
      setSelectedFile(null);
      Alert.alert('Success', 'Resource uploaded successfully');
      fetchResources(true);
    } catch (error) {
      console.error('Error adding resource:', error);
      Alert.alert('Error', error instanceof Error ? error.message : 'Failed to upload resource');
    } finally {
      setIsUploading(false);
    }
  };

  const handleOpenWith = async (resource: ResourceItem, safeUrl: string) => {
    try {
      const urlParts = safeUrl.split('/');
      let fileName = urlParts[urlParts.length - 1] || 'document';
      if (!fileName.includes('.')) {
        fileName += '.pdf'; 
      }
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

    const safeUrl = resource.downloadUrl;

    Alert.alert(
      'Open Document',
      'How would you like to open this file?',
      [
        {
          text: 'View in Browser',
          onPress: () => Linking.openURL(safeUrl).catch(() => Alert.alert('Error', 'Could not open browser.')),
        },
        {
          text: 'Open With...',
          onPress: () => handleOpenWith(resource, safeUrl),
        },
        {
          text: 'Cancel',
          style: 'cancel',
        }
      ]
    );
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'NOTES': return '#3b82f6';
      case 'CATS': return '#f59e0b';
      case 'ASSIGNMENTS': return '#10b981';
      case 'PAST_PAPERS': return '#8b5cf6';
      case 'REFERENCES': return '#ef4444';
      default: return '#6b7280';
    }
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#000000', '#064e3b', '#000000']} style={styles.gradient}>
        <FlatList
          data={filteredResources}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor="#10b981" />
          }
          ListHeaderComponent={
            <View>
              {/* Search Section */}
              <View style={styles.searchSection}>
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search resources..."
                  placeholderTextColor="#6b7280"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                
                {/* Category Filters */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View style={styles.filterContainer}>
                    {categories.map(category => (
                      <TouchableOpacity
                        key={category.key}
                        style={[
                          styles.filterButton,
                          selectedCategory === category.key && styles.filterButtonActive
                        ]}
                        onPress={() => setSelectedCategory(category.key)}
                      >
                        <Text style={[
                          styles.filterText,
                          selectedCategory === category.key && styles.filterTextActive
                        ]}>
                          {category.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>
              </View>

              {/* Stats Cards */}
              <View style={styles.statsContainer}>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{stats.total}</Text>
                  <Text style={styles.statLabel}>Total Files</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{stats.starred}</Text>
                  <Text style={styles.statLabel}>Starred</Text>
                </View>
                <View style={styles.statCard}>
                  <Text style={styles.statNumber}>{stats.cached}</Text>
                  <Text style={styles.statLabel}>Cached</Text>
                </View>
              </View>

              {/* Starred Toggle */}
              <TouchableOpacity
                style={[
                  styles.filterButton,
                  showStarredOnly && styles.filterButtonActive,
                  { marginBottom: 16 }
                ]}
                onPress={() => setShowStarredOnly(!showStarredOnly)}
              >
                <Text style={[
                  styles.filterText,
                  showStarredOnly && styles.filterTextActive
                ]}>
                  {showStarredOnly ? 'Show All' : 'Starred Only'}
                </Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item: resource }) => (
            <TouchableOpacity 
              key={resource.id} 
              style={styles.resourceCard} 
              activeOpacity={0.8}
              onPress={() => handleOpenFile(resource)}
            >
              <View style={styles.resourceHeader}>
                <Text style={styles.resourceTitle}>{resource.title}</Text>
                <View style={styles.actionButtons}>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => {}} // toggleStar logic
                  >
                    <IconSymbol 
                      name={resource.starred ? "star.fill" : "star"} 
                      size={16} 
                      color={resource.starred ? "#e94560" : "#6b7280"} 
                    />
                  </TouchableOpacity>
                </View>
              </View>
              
              <Text style={styles.resourceDescription}>{resource.description}</Text>
              
              <View style={styles.resourceMeta}>
                <View style={[styles.categoryBadge, { backgroundColor: getCategoryColor(resource.category) + '20' }]}>
                  <Text style={[styles.categoryText, { color: getCategoryColor(resource.category) }]}>
                    {resource.category}
                  </Text>
                </View>

                <View style={styles.resourceInfo}>
                  <Text style={styles.infoText}>{resource.size}</Text>
                  <Text style={styles.infoText}>•</Text>
                  <Text style={styles.infoText}>{resource.uploadDate}</Text>
                </View>
              </View>
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator color="#10b981" />
              </View>
            ) : (
              <View style={styles.emptyState}>
                <IconSymbol name="doc.text" size={48} color="#475569" />
                <Text style={styles.emptyText}>
                  {searchQuery ? 'No resources found matching your search.' : 'No resources available.'}
                </Text>
              </View>
            )
          }
        />
      </LinearGradient>

      {/* FAB for Class Rep */}
      {isClassRep && (
        <TouchableOpacity style={styles.fab} onPress={() => setShowAddModal(true)}>
          <IconSymbol name="plus" size={24} color="#ffffff" />
        </TouchableOpacity>
      )}

      {/* Add Resource Modal */}
      <Modal visible={showAddModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add Resource</Text>
            
            <TouchableOpacity 
              style={[styles.input, { alignItems: 'center', justifyContent: 'center', borderStyle: 'dotted' }]}
              onPress={pickDocument}
            >
              {selectedFile && !selectedFile.canceled ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <IconSymbol name="checkmark.circle.fill" size={20} color="#10b981" />
                  <Text style={{ color: '#ffffff', fontSize: 13 }}>{selectedFile.assets[0].name}</Text>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <IconSymbol name="plus" size={20} color="#6b7280" />
                  <Text style={{ color: '#6b7280', fontSize: 13 }}>Select File (PDF, DOCX, PPTX, TXT, Images)</Text>
                </View>
              )}
            </TouchableOpacity>

            <TextInput
              style={styles.input}
              placeholder="Resource Title (e.g. Unit Notes)"
              placeholderTextColor="#6b7280"
              value={newTitle}
              onChangeText={setNewTitle}
            />

            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Description..."
              placeholderTextColor="#6b7280"
              value={newDescription}
              onChangeText={setNewDescription}
              multiline
            />

            <Text style={styles.categoryLabel}>CATEGORY</Text>
            <View style={styles.categoryGrid}>
              {['NOTES', 'CATS', 'ASSIGNMENTS', 'PAST_PAPERS', 'REFERENCES'].map(cat => (
                <TouchableOpacity
                  key={cat}
                  style={[
                    styles.filterButton,
                    newCategory === cat && styles.filterButtonActive
                  ]}
                  onPress={() => setNewCategory(cat as any)}
                >
                  <Text style={[
                    styles.filterText,
                    newCategory === cat && styles.filterTextActive
                  ]}>
                    {cat}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowAddModal(false)}
                disabled={isUploading}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.submitButton}
                onPress={handleAddResource}
                disabled={isUploading}
              >
                {isUploading ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Text style={styles.submitButtonText}>Add Resource</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

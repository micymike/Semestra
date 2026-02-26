import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Modal, TextInput, StyleSheet, Dimensions } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography, spacing, borderRadius, shadows } from '../utils/styles';

const { width } = Dimensions.get('window');

interface FileAsset {
  uri: string;
  name: string;
  size?: number;
  mimeType?: string;
}

interface UploadedFile {
  id: number;
  name: string;
  category: string;
  year: string;
  tags: string[];
  size?: number;
  type?: string;
}

export default function RepDashboard() {
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<FileAsset[]>([]);
  const [category, setCategory] = useState('');
  const [year, setYear] = useState('');
  const [tags, setTags] = useState('');

  const pickFiles = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: true,
      });
      if (!result.canceled) {
        setSelectedFiles(result.assets);
        setModalVisible(true);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const uploadFiles = () => {
    if (category && year) {
      const newFiles: UploadedFile[] = selectedFiles.map((f) => ({
        id: Date.now() + Math.random(),
        name: f.name,
        category,
        year,
        tags: tags.split(',').map(t => t.trim()),
        size: f.size,
        type: f.mimeType,
      }));
      setFiles([...files, ...newFiles]);
      setModalVisible(false);
      setSelectedFiles([]);
      setCategory('');
      setYear('');
      setTags('');
    }
  };

  const formatFileSize = (bytes?: number): string => {
    if (!bytes || bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const getFileIcon = (type?: string): string => {
    if (type?.includes('pdf')) return '📄';
    if (type?.includes('image')) return '🖼️';
    if (type?.includes('video')) return '🎥';
    if (type?.includes('audio')) return '🎧';
    return '📁';
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.grid} pointerEvents="none">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} style={[styles.gridLine, { left: (width / 8) * i }]} />
        ))}
      </View>
      <View style={styles.glow} pointerEvents="none" />

      <LinearGradient colors={['#000000', '#050f05', '#000000']} style={styles.gradient}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View style={styles.header}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>◈ VAULT</Text>
            </View>
            <Text style={styles.title}>The{'\n'}Vault</Text>
            <View style={styles.titleLine} />
            <Text style={styles.subtitle}>Organize and share class resources</Text>
          </View>
          
          <TouchableOpacity style={styles.uploadCard} onPress={pickFiles} activeOpacity={0.8}>
            <View style={styles.uploadIcon}>
              <Text style={styles.uploadIconText}>📁</Text>
            </View>
            <Text style={styles.uploadTitle}>Upload Files</Text>
            <Text style={styles.uploadDescription}>Tap to select documents, images, or videos</Text>
          </TouchableOpacity>

          <View style={styles.statsRow}>
            <View style={styles.statCard}>
              <Text style={styles.statNumber}>{files.length}</Text>
              <Text style={styles.statLabel}>Files</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statNumber}>{new Set(files.map(f => f.category)).size}</Text>
              <Text style={styles.statLabel}>Categories</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statNumber}>{new Set(files.map(f => f.year)).size}</Text>
              <Text style={styles.statLabel}>Years</Text>
            </View>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Recent Files</Text>
            {files.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyIcon}>📁</Text>
                <Text style={styles.emptyTitle}>No files uploaded yet</Text>
                <Text style={styles.emptyDescription}>Upload your first file to get started</Text>
              </View>
            ) : (
              files.map((file) => (
                <View key={file.id} style={styles.fileCard}>
                  <View style={styles.fileHeader}>
                    <Text style={styles.fileIcon}>{getFileIcon(file.type)}</Text>
                    <View style={styles.fileInfo}>
                      <Text style={styles.fileName} numberOfLines={1}>{file.name}</Text>
                      <Text style={styles.fileSize}>{formatFileSize(file.size)}</Text>
                    </View>
                  </View>
                  <View style={styles.fileMeta}>
                    <View style={styles.categoryBadge}>
                      <Text style={styles.categoryText}>{file.category}</Text>
                    </View>
                    <Text style={styles.yearText}>{file.year}</Text>
                  </View>
                  {file.tags.length > 0 && (
                    <View style={styles.tagRow}>
                      {file.tags.map((tag, i) => (
                        <View key={i} style={styles.tag}>
                          <Text style={styles.tagText}>{tag}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ))
            )}
          </View>

          <View style={{ height: 48 }} />
        </ScrollView>
      </LinearGradient>

      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add File Details</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={styles.closeButton}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <Text style={styles.modalDescription}>
              {selectedFiles.length} file(s) selected
            </Text>
            
            <TextInput
              style={styles.modalInput}
              placeholder="Category (e.g., Lecture Notes, Assignments)"
              placeholderTextColor="#6b7280"
              value={category}
              onChangeText={setCategory}
            />
            
            <TextInput
              style={styles.modalInput}
              placeholder="Academic Year (e.g., 2024)"
              placeholderTextColor="#6b7280"
              value={year}
              onChangeText={setYear}
              keyboardType="numeric"
            />
            
            <TextInput
              style={styles.modalInput}
              placeholder="Tags (comma-separated)"
              placeholderTextColor="#6b7280"
              value={tags}
              onChangeText={setTags}
            />
            
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelButton} onPress={() => setModalVisible(false)}>
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.uploadButton} onPress={uploadFiles}>
                <Text style={styles.uploadButtonText}>Upload Files</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  gradient: { flex: 1 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glow: { position: 'absolute', top: -100, right: -60, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(16,185,129,0.06)', zIndex: 0 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  header: { paddingTop: 16, paddingBottom: 32 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(16,185,129,0.35)', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2, marginBottom: 20 },
  badgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5 },
  title: { fontSize: 48, fontWeight: '900', color: '#ffffff', letterSpacing: -1.5, lineHeight: 52, marginBottom: 14 },
  titleLine: { width: 48, height: 2, backgroundColor: '#10b981', marginBottom: 12 },
  subtitle: { fontSize: 12, color: '#4a4a4a', letterSpacing: 1, textTransform: 'uppercase' },
  uploadCard: { 
    backgroundColor: '#080808',
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#10b981',
    borderStyle: 'dashed',
    padding: 32,
    marginBottom: 20,
    alignItems: 'center',
  },
  uploadIcon: {
    width: 64,
    height: 64,
    backgroundColor: '#10b981',
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  uploadIconText: {
    fontSize: 32,
  },
  uploadTitle: { 
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 8,
  },
  uploadDescription: { 
    fontSize: 12,
    color: '#6b7280',
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    marginBottom: 20,
    gap: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#080808',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#141414',
    padding: 16,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '900',
    color: '#10b981',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 10,
    color: '#6b7280',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 16,
    letterSpacing: 1,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#6b7280',
    marginBottom: 8,
  },
  emptyDescription: {
    fontSize: 14,
    color: '#4a4a4a',
    textAlign: 'center',
  },
  fileCard: {
    backgroundColor: '#080808',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#141414',
    padding: 16,
    marginBottom: 12,
  },
  fileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  fileIcon: {
    fontSize: 24,
    marginRight: 12,
  },
  fileInfo: {
    flex: 1,
  },
  fileName: { 
    fontSize: 14,
    fontWeight: '600',
    color: '#ffffff',
  },
  fileSize: {
    fontSize: 11,
    color: '#6b7280',
    marginTop: 2,
  },
  fileMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  categoryBadge: {
    backgroundColor: '#10b981',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  categoryText: {
    fontSize: 10,
    color: '#000000',
    fontWeight: '600',
    letterSpacing: 1,
  },
  yearText: {
    fontSize: 11,
    color: '#6b7280',
  },
  tagRow: { 
    flexDirection: 'row', 
    flexWrap: 'wrap',
    gap: 4,
  },
  tag: { 
    backgroundColor: '#1e1e1e', 
    paddingHorizontal: 8, 
    paddingVertical: 4, 
    borderRadius: 4,
  },
  tagText: { 
    fontSize: 9,
    color: '#9ca3af',
  },
  modalOverlay: { 
    flex: 1, 
    justifyContent: 'flex-end', 
    backgroundColor: 'rgba(0,0,0,0.7)' 
  },
  modalContent: { 
    backgroundColor: '#080808',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 20,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: { 
    fontSize: 20,
    fontWeight: '700',
    color: '#ffffff',
  },
  closeButton: {
    fontSize: 20,
    color: '#6b7280',
  },
  modalDescription: {
    fontSize: 12,
    color: '#6b7280',
    marginBottom: 20,
  },
  modalInput: { 
    backgroundColor: '#1e1e1e', 
    color: '#ffffff', 
    padding: 16, 
    borderRadius: 8, 
    marginBottom: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#1e1e1e',
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  cancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#6b7280',
  },
  uploadButton: { 
    flex: 1,
    backgroundColor: '#10b981', 
    paddingVertical: 16, 
    borderRadius: 8,
    alignItems: 'center',
  },
  uploadButtonText: { 
    fontSize: 14,
    fontWeight: '700',
    color: '#000000',
  },
});

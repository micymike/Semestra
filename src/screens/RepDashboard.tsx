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

      <LinearGradient colors={['#FFFFFF', '#ECFDF5', '#FFFFFF']} style={styles.gradient}>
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
              placeholderTextColor="#4B5563"
              value={category}
              onChangeText={setCategory}
            />
            
            <TextInput
              style={styles.modalInput}
              placeholder="Academic Year (e.g., 2024)"
              placeholderTextColor="#4B5563"
              value={year}
              onChangeText={setYear}
              keyboardType="numeric"
            />
            
            <TextInput
              style={styles.modalInput}
              placeholder="Tags (comma-separated)"
              placeholderTextColor="#4B5563"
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
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  gradient: { flex: 1 },
  grid: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glow: { position: 'absolute', top: -100, right: -60, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(16,185,129,0.06)', zIndex: 0 },
  scroll: { paddingHorizontal: 20, paddingTop: 8 },
  header: { paddingTop: 16, paddingBottom: 32 },
  badge: { alignSelf: 'flex-start', borderWidth: 1, borderColor: '#D1FAE5', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 2, marginBottom: 20 },
  badgeText: { fontSize: 10, color: '#059669', fontWeight: '700', letterSpacing: 2.5 },
  title: { fontSize: 48, fontWeight: '900', color: '#11181C', letterSpacing: -1.5, lineHeight: 52, marginBottom: 14 },
  titleLine: { width: 48, height: 2, backgroundColor: '#10b981', marginBottom: 12 },
  subtitle: { fontSize: 12, color: '#4B5563', letterSpacing: 1, textTransform: 'uppercase' },
  uploadCard: { 
    backgroundColor: '#FFFFFF',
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
    color: '#11181C',
    marginBottom: 8,
  },
  uploadDescription: { 
    fontSize: 12,
    color: '#4B5563',
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    marginBottom: 20,
    gap: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 16,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '900',
    color: '#059669',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 10,
    color: '#4B5563',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#11181C',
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
    color: '#4B5563',
    marginBottom: 8,
  },
  emptyDescription: {
    fontSize: 14,
    color: '#4B5563',
    textAlign: 'center',
  },
  fileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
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
    color: '#11181C',
  },
  fileSize: {
    fontSize: 11,
    color: '#4B5563',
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
    color: '#11181C',
    fontWeight: '600',
    letterSpacing: 1,
  },
  yearText: {
    fontSize: 11,
    color: '#4B5563',
  },
  tagRow: { 
    flexDirection: 'row', 
    flexWrap: 'wrap',
    gap: 4,
  },
  tag: { 
    backgroundColor: '#FFFFFF', 
    paddingHorizontal: 8, 
    paddingVertical: 4, 
    borderRadius: 4,
  },
  tagText: { 
    fontSize: 9,
    color: '#4B5563',
  },
  modalOverlay: { 
    flex: 1, 
    justifyContent: 'flex-end', 
    backgroundColor: 'rgba(0,0,0,0.7)' 
  },
  modalContent: { 
    backgroundColor: '#FFFFFF',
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
    color: '#11181C',
  },
  closeButton: {
    fontSize: 20,
    color: '#4B5563',
  },
  modalDescription: {
    fontSize: 12,
    color: '#4B5563',
    marginBottom: 20,
  },
  modalInput: { 
    backgroundColor: '#FFFFFF', 
    color: '#11181C', 
    padding: 16, 
    borderRadius: 8, 
    marginBottom: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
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
    color: '#FFFFFF',
  },
});

import React, { useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Modal, TextInput, StyleSheet } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { colors, typography, spacing, borderRadius, shadows } from '../utils/styles';

export default function RepDashboard() {
  const [files, setFiles] = useState([]);
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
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
      const newFiles = selectedFiles.map(f => ({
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

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const getFileIcon = (type) => {
    if (type?.includes('pdf')) return '📄';
    if (type?.includes('image')) return '🖼️';
    if (type?.includes('video')) return '🎥';
    if (type?.includes('audio')) return '🎧';
    return '📁';
  };

  return (
    <View style={s.container}>
      <ScrollView style={s.scrollView} showsVerticalScrollIndicator={false}>
        <View style={s.header}>
          <Text style={s.title}>The Vault</Text>
          <Text style={s.subtitle}>Organize and share class resources</Text>
        </View>
        
        <TouchableOpacity style={s.uploadCard} onPress={pickFiles} activeOpacity={0.8}>
          <View style={s.uploadIcon}>
            <Text style={s.uploadIconText}>📁</Text>
          </View>
          <Text style={s.uploadTitle}>Upload Files</Text>
          <Text style={s.uploadDescription}>Tap to select documents, images, or videos</Text>
        </TouchableOpacity>

        <View style={s.statsRow}>
          <View style={s.statCard}>
            <Text style={s.statNumber}>{files.length}</Text>
            <Text style={s.statLabel}>Files</Text>
          </View>
          <View style={s.statCard}>
            <Text style={s.statNumber}>{new Set(files.map(f => f.category)).size}</Text>
            <Text style={s.statLabel}>Categories</Text>
          </View>
          <View style={s.statCard}>
            <Text style={s.statNumber}>{new Set(files.map(f => f.year)).size}</Text>
            <Text style={s.statLabel}>Years</Text>
          </View>
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>Recent Files</Text>
          {files.length === 0 ? (
            <View style={s.emptyState}>
              <Text style={s.emptyIcon}>📁</Text>
              <Text style={s.emptyTitle}>No files uploaded yet</Text>
              <Text style={s.emptyDescription}>Upload your first file to get started</Text>
            </View>
          ) : (
            files.map(file => (
              <View key={file.id} style={s.fileCard}>
                <View style={s.fileHeader}>
                  <Text style={s.fileIcon}>{getFileIcon(file.type)}</Text>
                  <View style={s.fileInfo}>
                    <Text style={s.fileName} numberOfLines={1}>{file.name}</Text>
                    <Text style={s.fileSize}>{formatFileSize(file.size || 0)}</Text>
                  </View>
                </View>
                <View style={s.fileMeta}>
                  <View style={s.categoryBadge}>
                    <Text style={s.categoryText}>{file.category}</Text>
                  </View>
                  <Text style={s.yearText}>{file.year}</Text>
                </View>
                {file.tags.length > 0 && (
                  <View style={s.tagRow}>
                    {file.tags.map((tag, i) => (
                      <View key={i} style={s.tag}>
                        <Text style={s.tagText}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ))
          )}
        </View>
      </ScrollView>

      <Modal visible={modalVisible} transparent animationType="slide">
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Add File Details</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Text style={s.closeButton}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <Text style={s.modalDescription}>
              {selectedFiles.length} file(s) selected
            </Text>
            
            <TextInput
              style={s.modalInput}
              placeholder="Category (e.g., Lecture Notes, Assignments)"
              placeholderTextColor={colors.gray}
              value={category}
              onChangeText={setCategory}
            />
            
            <TextInput
              style={s.modalInput}
              placeholder="Academic Year (e.g., 2024)"
              placeholderTextColor={colors.gray}
              value={year}
              onChangeText={setYear}
              keyboardType="numeric"
            />
            
            <TextInput
              style={s.modalInput}
              placeholder="Tags (comma-separated)"
              placeholderTextColor={colors.gray}
              value={tags}
              onChangeText={setTags}
            />
            
            <View style={s.modalActions}>
              <TouchableOpacity style={s.cancelButton} onPress={() => setModalVisible(false)}>
                <Text style={s.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.uploadButton} onPress={uploadFiles}>
                <Text style={s.uploadButtonText}>Upload Files</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: colors.background 
  },
  scrollView: { 
    flex: 1 
  },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  title: { 
    ...typography.h1, 
    color: colors.white,
    marginBottom: spacing.xs,
  },
  subtitle: {
    ...typography.bodySmall,
    color: colors.grayLight,
  },
  uploadCard: { 
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    padding: spacing.xl,
    marginHorizontal: spacing.md,
    marginBottom: spacing.lg,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    ...shadows.md,
  },
  uploadIcon: {
    width: 64,
    height: 64,
    backgroundColor: colors.primary,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  uploadIconText: {
    fontSize: 32,
  },
  uploadTitle: { 
    ...typography.h3,
    color: colors.white,
    marginBottom: spacing.sm,
  },
  uploadDescription: { 
    ...typography.bodySmall,
    color: colors.grayLight,
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    alignItems: 'center',
    ...shadows.sm,
  },
  statNumber: {
    ...typography.h2,
    color: colors.primary,
    marginBottom: spacing.xs,
  },
  statLabel: {
    ...typography.caption,
    color: colors.grayLight,
  },
  section: {
    paddingHorizontal: spacing.md,
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.white,
    marginBottom: spacing.md,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: spacing.md,
  },
  emptyTitle: {
    ...typography.h3,
    color: colors.grayLight,
    marginBottom: spacing.sm,
  },
  emptyDescription: {
    ...typography.bodySmall,
    color: colors.gray,
    textAlign: 'center',
  },
  fileCard: {
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadows.sm,
  },
  fileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  fileIcon: {
    fontSize: 24,
    marginRight: spacing.md,
  },
  fileInfo: {
    flex: 1,
  },
  fileName: { 
    ...typography.body,
    color: colors.white,
    fontWeight: '600',
  },
  fileSize: {
    ...typography.caption,
    color: colors.gray,
    marginTop: spacing.xs,
  },
  fileMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  categoryBadge: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.sm,
  },
  categoryText: {
    ...typography.caption,
    color: colors.white,
    fontWeight: '600',
  },
  yearText: {
    ...typography.bodySmall,
    color: colors.grayLight,
  },
  tagRow: { 
    flexDirection: 'row', 
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  tag: { 
    backgroundColor: colors.surfaceLight, 
    paddingHorizontal: spacing.sm, 
    paddingVertical: spacing.xs, 
    borderRadius: borderRadius.sm,
  },
  tagText: { 
    ...typography.caption,
    color: colors.grayLight,
  },
  modalOverlay: { 
    flex: 1, 
    justifyContent: 'flex-end', 
    backgroundColor: 'rgba(0,0,0,0.7)' 
  },
  modalContent: { 
    backgroundColor: colors.surface, 
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    padding: spacing.lg,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  modalTitle: { 
    ...typography.h2,
    color: colors.white,
  },
  closeButton: {
    ...typography.h3,
    color: colors.grayLight,
  },
  modalDescription: {
    ...typography.bodySmall,
    color: colors.grayLight,
    marginBottom: spacing.lg,
  },
  modalInput: { 
    backgroundColor: colors.surfaceLight, 
    color: colors.white, 
    padding: spacing.md, 
    borderRadius: borderRadius.md, 
    marginBottom: spacing.md,
    ...typography.body,
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: colors.surfaceLight,
    paddingVertical: spacing.md,
    borderRadius: borderRadius.md,
    alignItems: 'center',
  },
  cancelButtonText: {
    ...typography.button,
    color: colors.grayLight,
  },
  uploadButton: { 
    flex: 1,
    backgroundColor: colors.primary, 
    paddingVertical: spacing.md, 
    borderRadius: borderRadius.md,
    alignItems: 'center',
    ...shadows.sm,
  },
  uploadButtonText: { 
    ...typography.button,
    color: colors.white,
  },
});

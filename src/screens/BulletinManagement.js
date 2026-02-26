import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, Switch, StyleSheet } from 'react-native';
import { colors, typography, spacing, borderRadius, shadows } from '../utils/styles';

export default function BulletinManagement() {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [bulletins, setBulletins] = useState([]);

  const handlePost = () => {
    if (title && content) {
      setBulletins([{ id: Date.now(), title, content, isPinned, reads: 0 }, ...bulletins]);
      setTitle('');
      setContent('');
      setIsPinned(false);
    }
  };

  const togglePin = (id) => {
    setBulletins(bulletins.map(b => b.id === id ? { ...b, isPinned: !b.isPinned } : b));
  };

  return (
    <View style={s.container}>
      <ScrollView style={s.scrollView} showsVerticalScrollIndicator={false}>
        <View style={s.header}>
          <Text style={s.title}>Bulletin Board</Text>
          <Text style={s.subtitle}>Manage class announcements</Text>
        </View>
        
        <View style={s.createCard}>
          <View style={s.cardHeader}>
            <Text style={s.cardTitle}>Create Announcement</Text>
          </View>
          
          <TextInput
            style={s.input}
            placeholder="Announcement title"
            placeholderTextColor={colors.gray}
            value={title}
            onChangeText={setTitle}
          />
          
          <TextInput
            style={s.inputMulti}
            placeholder="Write your announcement here..."
            placeholderTextColor={colors.gray}
            multiline
            value={content}
            onChangeText={setContent}
          />
          
          <View style={s.switchRow}>
            <View>
              <Text style={s.switchLabel}>Pin to top</Text>
              <Text style={s.switchDescription}>Important announcements</Text>
            </View>
            <Switch
              value={isPinned}
              onValueChange={setIsPinned}
              trackColor={s.switchTrack}
              thumbColor={isPinned ? colors.white : colors.grayLight}
            />
          </View>
          
          <TouchableOpacity style={s.primaryButton} onPress={handlePost} activeOpacity={0.8}>
            <Text style={s.primaryButtonText}>Post Announcement</Text>
          </TouchableOpacity>
        </View>

        <View style={s.section}>
          <Text style={s.sectionTitle}>Recent Bulletins ({bulletins.length})</Text>
          {bulletins.length === 0 ? (
            <View style={s.emptyState}>
              <Text style={s.emptyIcon}>📢</Text>
              <Text style={s.emptyTitle}>No announcements yet</Text>
              <Text style={s.emptyDescription}>Create your first announcement above</Text>
            </View>
          ) : (
            bulletins.sort((a, b) => b.isPinned - a.isPinned).map(bulletin => (
              <View key={bulletin.id} style={s.bulletinCard}>
                {bulletin.isPinned && (
                  <View style={s.pinnedBadge}>
                    <Text style={s.pinnedText}>PINNED</Text>
                  </View>
                )}
                <Text style={s.bulletinTitle}>{bulletin.title}</Text>
                <Text style={s.bulletinContent}>{bulletin.content}</Text>
                <View style={s.bulletinFooter}>
                  <Text style={s.bulletinMeta}>0 reads</Text>
                  <TouchableOpacity 
                    style={s.secondaryButton} 
                    onPress={() => togglePin(bulletin.id)}
                    activeOpacity={0.7}
                  >
                    <Text style={s.secondaryButtonText}>
                      {bulletin.isPinned ? 'Unpin' : 'Pin'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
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
  createCard: { 
    backgroundColor: colors.surface, 
    borderRadius: borderRadius.lg, 
    padding: spacing.md,
    marginHorizontal: spacing.md,
    marginBottom: spacing.lg,
    ...shadows.md,
  },
  cardHeader: {
    marginBottom: spacing.md,
  },
  cardTitle: {
    ...typography.h3,
    color: colors.white,
  },
  input: { 
    backgroundColor: colors.surfaceLight, 
    color: colors.white, 
    padding: spacing.md, 
    borderRadius: borderRadius.md, 
    marginBottom: spacing.md,
    ...typography.body,
  },
  inputMulti: { 
    backgroundColor: colors.surfaceLight, 
    color: colors.white, 
    padding: spacing.md, 
    borderRadius: borderRadius.md, 
    marginBottom: spacing.md,
    height: 120, 
    textAlignVertical: 'top',
    ...typography.body,
  },
  switchRow: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    marginBottom: spacing.lg,
    paddingVertical: spacing.sm,
  },
  switchLabel: {
    ...typography.body,
    color: colors.white,
  },
  switchDescription: {
    ...typography.caption,
    color: colors.gray,
    marginTop: spacing.xs,
  },
  primaryButton: { 
    backgroundColor: colors.primary, 
    paddingVertical: spacing.md, 
    borderRadius: borderRadius.md,
    alignItems: 'center',
    ...shadows.sm,
  },
  primaryButtonText: { 
    ...typography.button,
    color: colors.white,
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
  bulletinCard: { 
    backgroundColor: colors.surface, 
    borderRadius: borderRadius.md, 
    padding: spacing.md, 
    marginBottom: spacing.md,
    ...shadows.sm,
  },
  pinnedBadge: { 
    backgroundColor: colors.primary, 
    paddingHorizontal: spacing.sm, 
    paddingVertical: spacing.xs, 
    borderRadius: borderRadius.sm, 
    alignSelf: 'flex-start', 
    marginBottom: spacing.sm,
  },
  pinnedText: { 
    ...typography.caption,
    color: colors.white, 
    fontWeight: '600',
  },
  bulletinTitle: { 
    ...typography.h3,
    color: colors.white, 
    marginBottom: spacing.sm,
  },
  bulletinContent: {
    ...typography.body,
    color: colors.grayLight,
    marginBottom: spacing.md,
    lineHeight: 22,
  },
  bulletinFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bulletinMeta: {
    ...typography.caption,
    color: colors.gray,
  },
  secondaryButton: {
    backgroundColor: colors.surfaceLight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.sm,
  },
  secondaryButtonText: {
    ...typography.bodySmall,
    color: colors.primary,
    fontWeight: '600',
  },
  switchTrack: { false: colors.grayDark, true: colors.primary },
});

/**
 * StudentCourseChangeModal
 *
 * Warning modal shown when a normal student initiates a course change.
 * Explains what will be archived and what is preserved before confirming.
 */

import React from 'react'
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'

interface Props {
  visible: boolean
  currentCourseName: string
  newCourseName: string
  isLoading: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function StudentCourseChangeModal({
  visible,
  currentCourseName,
  newCourseName,
  isLoading,
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={s.overlay}>
        <View style={s.card}>
          {/* Header */}
          <View style={s.header}>
            <View style={s.iconBadge}>
              <Text style={s.iconText}>⚠</Text>
            </View>
            <View style={s.headerText}>
              <Text style={s.title}>CHANGING COURSE</Text>
              <Text style={s.subtitle}>Review before proceeding</Text>
            </View>
          </View>

          {/* From → To */}
          <View style={s.routeRow}>
            <View style={s.routeItem}>
              <Text style={s.routeLabel}>FROM</Text>
              <Text style={s.routeValue} numberOfLines={2}>
                {currentCourseName || '—'}
              </Text>
            </View>
            <Text style={s.routeArrow}>→</Text>
            <View style={s.routeItem}>
              <Text style={s.routeLabel}>TO</Text>
              <Text style={[s.routeValue, s.routeValueAccent]} numberOfLines={2}>
                {newCourseName}
              </Text>
            </View>
          </View>

          {/* Will be archived */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>◈ WILL BE ARCHIVED</Text>
            {[
              'Your current academic stage (year & semester)',
              'Your group assignment',
              'Your active course enrollment',
            ].map((item) => (
              <View key={item} style={s.listRow}>
                <Text style={s.listDot}>▸</Text>
                <Text style={s.listText}>{item}</Text>
              </View>
            ))}
          </View>

          {/* Will be preserved */}
          <View style={s.section}>
            <Text style={s.sectionTitleSafe}>◇ WILL BE PRESERVED</Text>
            {[
              'Your account and profile',
              'Your shared uploads and contributions',
              'App preferences and notification settings',
            ].map((item) => (
              <View key={item} style={s.listRow}>
                <Text style={s.listDotSafe}>✓</Text>
                <Text style={s.listText}>{item}</Text>
              </View>
            ))}
          </View>

          <Text style={s.note}>
            After confirming, you will need to complete academic setup for your new course.
          </Text>

          {/* Actions */}
          <View style={s.actions}>
            <TouchableOpacity
              style={s.cancelBtn}
              onPress={onCancel}
              disabled={isLoading}
              activeOpacity={0.7}
            >
              <Text style={s.cancelBtnText}>CANCEL</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.confirmBtn, isLoading && s.btnDisabled]}
              onPress={onConfirm}
              disabled={isLoading}
              activeOpacity={0.7}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#11181C" />
              ) : (
                <Text style={s.confirmBtnText}>YES, CHANGE COURSE</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 2,
    backgroundColor: 'rgba(234,179,8,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(234,179,8,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconText: {
    fontSize: 18,
    color: '#eab308',
  },
  headerText: { flex: 1 },
  title: {
    fontSize: 13,
    fontWeight: '800',
    color: '#11181C',
    letterSpacing: 2,
  },
  subtitle: {
    fontSize: 10,
    color: '#4B5563',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    gap: 12,
    marginBottom: 20,
  },
  routeItem: { flex: 1 },
  routeLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#4B5563',
    letterSpacing: 2,
    marginBottom: 4,
  },
  routeValue: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
    lineHeight: 17,
  },
  routeValueAccent: { color: '#0F766E' },
  routeArrow: { fontSize: 16, color: '#4B5563', fontWeight: '300' },
  section: { marginBottom: 16 },
  sectionTitle: {
    fontSize: 9,
    fontWeight: '700',
    color: '#eab308',
    letterSpacing: 2,
    marginBottom: 10,
  },
  sectionTitleSafe: {
    fontSize: 9,
    fontWeight: '700',
    color: '#0F766E',
    letterSpacing: 2,
    marginBottom: 10,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 6,
  },
  listDot: { fontSize: 11, color: '#eab308', marginTop: 1, width: 10 },
  listDotSafe: { fontSize: 11, color: '#0F766E', marginTop: 1, width: 10 },
  listText: { fontSize: 12, color: '#4B5563', flex: 1, lineHeight: 18 },
  note: {
    fontSize: 11,
    color: '#4B5563',
    lineHeight: 16,
    marginBottom: 24,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 16,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
  },
  cancelBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4B5563',
    letterSpacing: 1.5,
  },
  confirmBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: 2,
    backgroundColor: '#14B8A6',
    alignItems: 'center',
  },
  confirmBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  btnDisabled: { opacity: 0.5 },
})

/**
 * ClassRepCourseChangeModal
 *
 * Warning modal shown when a class_rep initiates a course change.
 * Requires typed "I UNDERSTAND" confirmation before proceeding.
 * Explicitly explains role downgrade and file asset rules.
 */

import React, { useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ScrollView,
} from 'react-native'

const REQUIRED_PHRASE = 'I UNDERSTAND'

interface Props {
  visible: boolean
  currentCourseName: string
  newCourseName: string
  isLoading: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ClassRepCourseChangeModal({
  visible,
  currentCourseName,
  newCourseName,
  isLoading,
  onConfirm,
  onCancel,
}: Props) {
  const [phrase, setPhrase] = useState('')
  const confirmed = phrase.trim().toUpperCase() === REQUIRED_PHRASE

  const handleCancel = () => {
    setPhrase('')
    onCancel()
  }

  const handleConfirm = () => {
    if (!confirmed) return
    setPhrase('')
    onConfirm()
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleCancel}
    >
      <View style={s.overlay}>
        <View style={s.card}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* Header */}
            <View style={s.header}>
              <View style={s.iconBadge}>
                <Text style={s.iconText}>🔴</Text>
              </View>
              <View style={s.headerText}>
                <Text style={s.title}>CLASS REP ROLE CHANGE</Text>
                <Text style={s.subtitle}>Read carefully before proceeding</Text>
              </View>
            </View>

            {/* From → To */}
            <View style={s.routeRow}>
              <View style={s.routeItem}>
                <Text style={s.routeLabel}>LEAVING</Text>
                <Text style={s.routeValue} numberOfLines={2}>
                  {currentCourseName || '—'}
                </Text>
              </View>
              <Text style={s.routeArrow}>→</Text>
              <View style={s.routeItem}>
                <Text style={s.routeLabel}>JOINING</Text>
                <Text style={[s.routeValue, s.routeValueAccent]} numberOfLines={2}>
                  {newCourseName}
                </Text>
              </View>
            </View>

            {/* Role impact */}
            <View style={s.alertBox}>
              <Text style={s.alertTitle}>◈ ROLE IMPACT — IMMEDIATE</Text>
              {[
                'Your Class Rep status is revoked immediately',
                'You become a normal student in the new course',
                'You will NOT be Class Rep in the new course',
                'A fresh assignment process is required for any future Class Rep role',
                'All cohort management powers are removed instantly',
              ].map((item) => (
                <View key={item} style={s.listRow}>
                  <Text style={s.listDotDanger}>✕</Text>
                  <Text style={s.listText}>{item}</Text>
                </View>
              ))}
            </View>

            {/* File impact */}
            <View style={s.section}>
              <Text style={s.sectionTitleSafe}>◇ YOUR UPLOADS ARE PRESERVED</Text>
              {[
                'All files you uploaded remain visible to the course',
                'Your attribution as uploader is preserved',
                'You can no longer edit or delete those files after leaving',
                'Remaining Class Reps in the old course retain management rights',
              ].map((item) => (
                <View key={item} style={s.listRow}>
                  <Text style={s.listDotSafe}>✓</Text>
                  <Text style={s.listText}>{item}</Text>
                </View>
              ))}
            </View>

            {/* Confirmation input */}
            <View style={s.confirmSection}>
              <Text style={s.confirmLabel}>
                Type <Text style={s.confirmPhrase}>&quot;{REQUIRED_PHRASE}&quot;</Text> to confirm:
              </Text>
              <TextInput
                style={[s.confirmInput, confirmed && s.confirmInputValid]}
                value={phrase}
                onChangeText={setPhrase}
                placeholder={REQUIRED_PHRASE}
                placeholderTextColor="#4B5563"
                autoCapitalize="characters"
                autoCorrect={false}
              />
            </View>

            {/* Actions */}
            <View style={s.actions}>
              <TouchableOpacity
                style={s.cancelBtn}
                onPress={handleCancel}
                disabled={isLoading}
                activeOpacity={0.7}
              >
                <Text style={s.cancelBtnText}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  s.confirmBtn,
                  !confirmed && s.confirmBtnDisabled,
                  isLoading && s.btnDisabled,
                ]}
                onPress={handleConfirm}
                disabled={!confirmed || isLoading}
                activeOpacity={0.7}
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color="#11181C" />
                ) : (
                  <Text style={s.confirmBtnText}>CONFIRM COURSE CHANGE</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.25)',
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
    backgroundColor: 'rgba(239,68,68,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconText: { fontSize: 18 },
  headerText: { flex: 1 },
  title: {
    fontSize: 12,
    fontWeight: '800',
    color: '#ef4444',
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
  routeValue: { fontSize: 12, fontWeight: '600', color: '#4B5563', lineHeight: 17 },
  routeValueAccent: { color: '#0F766E' },
  routeArrow: { fontSize: 16, color: '#4B5563', fontWeight: '300' },
  alertBox: {
    backgroundColor: 'rgba(239,68,68,0.05)',
    borderRadius: 2,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.15)',
    padding: 14,
    marginBottom: 16,
  },
  alertTitle: {
    fontSize: 9,
    fontWeight: '700',
    color: '#ef4444',
    letterSpacing: 2,
    marginBottom: 10,
  },
  section: { marginBottom: 16 },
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
  listDotDanger: { fontSize: 10, color: '#ef4444', marginTop: 2, width: 10 },
  listDotSafe: { fontSize: 11, color: '#0F766E', marginTop: 1, width: 10 },
  listText: { fontSize: 12, color: '#4B5563', flex: 1, lineHeight: 18 },
  confirmSection: {
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingTop: 16,
    marginBottom: 20,
  },
  confirmLabel: { fontSize: 12, color: '#4B5563', marginBottom: 10, lineHeight: 18 },
  confirmPhrase: { color: '#ef4444', fontWeight: '700' },
  confirmInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#11181C',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 2,
  },
  confirmInputValid: {
    borderColor: '#99F6E4',
    backgroundColor: 'rgba(20,184,166,0.04)',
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
    backgroundColor: '#ef4444',
    alignItems: 'center',
  },
  confirmBtnDisabled: { backgroundColor: '#FFFFFF', opacity: 0.6 },
  confirmBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#11181C',
    letterSpacing: 0.8,
  },
  btnDisabled: { opacity: 0.5 },
})

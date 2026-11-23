/**
 * Semester Manager — class rep UI for fixing incorrect semesters.
 *
 * This is a destructive-operations console: edit (name, semester #, year,
 * dates), delete (with confirmation; refuses if real content is attached),
 * and set-current (recovery when the wrong "next semester" got activated).
 * All logic lives in SemesterArchiveService — this component only renders
 * state and relays decisions.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Alert } from '@/lib/alert';
import {
  SemesterArchiveService,
  type ManagedPeriodView,
} from '@/lib/semester-archive-service';

const EMERALD = '#14B8A6';
const RED = '#ef4444';
const AMBER = '#f59e0b';
const INK = '#111827';
const MUTED = '#4B5563';
const SURFACE = '#0b1220';
const CARD = '#111a2e';

interface ManageSemestersModalProps {
  visible: boolean;
  onClose: () => void;
  classId: string;
  /** Auth id of the user operating the console (required by the service). */
  userId: string;
  className?: string;
  /** Called after any successful change so the settings screen can refresh. */
  onChanged?: () => void;
}

type EditDraft = {
  name: string;
  sequence: string;
  currentYear: string;
  startDate: string;
  endDate: string;
};

function draftFromPeriod(period: ManagedPeriodView): EditDraft {
  return {
    name: period.name || '',
    sequence: period.sequence != null ? String(period.sequence) : '',
    currentYear: period.currentYear != null ? String(period.currentYear) : '',
    startDate: period.startDate || '',
    endDate: period.endDate || '',
  };
}

export function ManageSemestersModal({
  visible,
  onClose,
  classId,
  userId,
  className: classNameLabel,
  onChanged,
}: ManageSemestersModalProps) {
  const [periods, setPeriods] = useState<ManagedPeriodView[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadPeriods = useCallback(async () => {
    setLoading(true);
    try {
      const result = await SemesterArchiveService.getManagedPeriods(classId, userId);
      if (!result.success || !result.periods) {
        // Show inline error + allow retry
        setPeriods(null);
        setLoadError(result.error || 'Failed to load semesters.');
      } else {
        setPeriods(result.periods);
        setLoadError(null);
      }
    } finally {
      setLoading(false);
    }
  }, [classId, userId]);

  useEffect(() => {
    if (visible && classId && userId) {
      setEditingId(null);
      setDraft(null);
      void loadPeriods();
    }
  }, [visible, classId, userId, loadPeriods]);

  const startEdit = (period: ManagedPeriodView) => {
    setEditingId(period.id);
    setDraft(draftFromPeriod(period));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(null);
  };

  const saveEdit = async (period: ManagedPeriodView) => {
    if (!draft) return;
    if (draft.name.trim().length === 0) {
      Alert.alert('Missing Name', 'Give the semester a name first.');
      return;
    }
    const patch: Record<string, unknown> = {
      name: draft.name.trim(),
    };
    if (draft.sequence.trim()) patch.sequence = draft.sequence.trim();
    if (draft.currentYear.trim()) patch.currentYear = draft.currentYear.trim();
    // Empty string clears; untouched older value keeps working via empty->null.
    if (draft.startDate.trim() !== period.startDate) {
      patch.startDate = draft.startDate.trim() || null;
    }
    if (draft.endDate.trim() !== period.endDate) {
      patch.endDate = draft.endDate.trim() || null;
    }

    setBusyKey(period.id);
    try {
      const result = await SemesterArchiveService.updatePeriod(classId, period.id, userId, patch);
      if (!result.success) {
        Alert.alert('Could Not Save', result.error || 'Please try again.');
        return;
      }
      cancelEdit();
      await loadPeriods();
      onChanged?.();
      Alert.alert('Saved', `${result.period?.name || 'Semester'} updated.`);
    } finally {
      setBusyKey(null);
    }
  };

  const confirmDelete = (period: ManagedPeriodView) => {
    Alert.alert(
      'Delete Semester?',
      `"${period.name}" will be permanently deleted.\n\nThis is refused automatically if it has real units, announcements or channels. If this was the current semester, the latest remaining one becomes current automatically.\n\n${period.isArchived ? 'Note: this semester is archived — deleting it removes it from history.' : ''}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusyKey(period.id);
            try {
              const result = await SemesterArchiveService.deletePeriod(classId, period.id, userId);
              if (!result.success) {
                const msg = result.error || 'Please try again.';
                const needsUpdate = /out of date|latest version|refresh the app keys/i.test(msg);
                Alert.alert(needsUpdate ? 'Update Needed' : 'Deletion Refused', msg);
                return;
              }
              const restored = result.restoredActivePeriodName
                ? `\n\n"${result.restoredActivePeriodName}" is now the current semester.`
                : '';
              await loadPeriods();
              onChanged?.();
              Alert.alert(
                'Deleted',
                `${result.deletedPeriodName || 'The semester'} was removed${result.removedGeneralUnits ? ' (scaffold General unit included)' : ''}.${restored}`,
              );
            } finally {
              setBusyKey(null);
            }
          },
        },
      ],
    );
  };

  const confirmSetCurrent = (period: ManagedPeriodView) => {
    Alert.alert(
      'Make Current Semester?',
      `"${period.name}" will become the class's current semester. Students' dashboards follow this choice — use it to undo a wrong "${periods?.find(p => p.isActive)?.name || 'next semester'}" that got created by mistake.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Make Current',
          onPress: async () => {
            setBusyKey(period.id);
            try {
              const result = await SemesterArchiveService.setActivePeriod(classId, period.id, userId);
              if (!result.success) {
                Alert.alert('Could Not Switch', result.error || 'Please try again.');
                return;
              }
              await loadPeriods();
              onChanged?.();
              Alert.alert('Switched', `${result.periodName} is now the current semester.`);
            } finally {
              setBusyKey(null);
            }
          },
        },
      ],
    );
  };

  const grouped = useMemo(() => {
    const active = periods?.find((p) => p.isActive) || null;
    const rest = (periods || []).filter((p) => p.id !== active?.id);
    return { active, rest };
  }, [periods]);

  const renderPeriodRow = (period: ManagedPeriodView) => {
    const editing = editingId === period.id && draft;
    const busy = busyKey === period.id;
    const meta = [
      period.currentYear ? `Year ${period.currentYear}` : null,
      `Semester #${period.sequence}`,
      period.startDate ? `from ${period.startDate}` : null,
      period.endDate ? `to ${period.endDate}` : null,
    ]
      .filter(Boolean)
      .join(' · ');

    return (
      <View key={period.id} style={s.periodRow}>
        <View style={s.periodHeader}>
          <View style={s.periodInfo}>
            <Text style={s.periodName} numberOfLines={2}>
              {period.name}
            </Text>
            <Text style={s.periodMeta}>{meta}</Text>
          </View>
          <View style={[s.badge, period.isActive ? s.badgeActive : period.isArchived ? s.badgeArchived : s.badgeIdle]}>
            <Text style={s.badgeText}>{period.isActive ? 'CURRENT' : period.isArchived ? 'ARCHIVED' : 'IDLE'}</Text>
          </View>
        </View>

        {editing ? (
          <View style={s.editPanel}>
            <Text style={s.inputLabel}>Name</Text>
            <TextInput
              style={s.input}
              value={draft.name}
              onChangeText={(text) => setDraft({ ...draft, name: text })}
              placeholder="Year 1 Semester 1"
              placeholderTextColor={MUTED}
            />
            <View style={s.inputRow}>
              <View style={s.inputCol}>
                <Text style={s.inputLabel}>Semester #</Text>
                <TextInput
                  style={s.input}
                  value={draft.sequence}
                  onChangeText={(text) => setDraft({ ...draft, sequence: text })}
                  keyboardType="number-pad"
                  placeholder="1"
                  placeholderTextColor={MUTED}
                />
              </View>
              <View style={s.inputCol}>
                <Text style={s.inputLabel}>Year of study</Text>
                <TextInput
                  style={s.input}
                  value={draft.currentYear}
                  onChangeText={(text) => setDraft({ ...draft, currentYear: text })}
                  keyboardType="number-pad"
                  placeholder="1"
                  placeholderTextColor={MUTED}
                />
              </View>
            </View>
            <View style={s.inputRow}>
              <View style={s.inputCol}>
                <Text style={s.inputLabel}>Starts (YYYY-MM-DD)</Text>
                <TextInput
                  style={s.input}
                  value={draft.startDate}
                  onChangeText={(text) => setDraft({ ...draft, startDate: text })}
                  placeholder="2026-09-14"
                  autoCapitalize="none"
                  placeholderTextColor={MUTED}
                />
              </View>
              <View style={s.inputCol}>
                <Text style={s.inputLabel}>Ends (YYYY-MM-DD)</Text>
                <TextInput
                  style={s.input}
                  value={draft.endDate}
                  onChangeText={(text) => setDraft({ ...draft, endDate: text })}
                  placeholder="2026-12-04"
                  autoCapitalize="none"
                  placeholderTextColor={MUTED}
                />
              </View>
            </View>
            <View style={s.actionsRow}>
              <Pressable style={[s.btn, s.btnGhost]} onPress={cancelEdit} disabled={busy}>
                <Text style={s.btnGhostText}>Cancel</Text>
              </Pressable>
              <Pressable style={[s.btn, s.btnPrimary, busy && s.btnDisabled]} onPress={() => void saveEdit(period)} disabled={busy}>
                {busy ? <ActivityIndicator size="small" color="#0F766E" /> : <Text style={s.btnPrimaryText}>Save changes</Text>}
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={s.actionsRow}>
            <Pressable style={[s.btn, s.btnSmall, busy && s.btnDisabled]} onPress={() => startEdit(period)} disabled={busy}>
              <Text style={s.btnSmallText}>Edit</Text>
            </Pressable>
            {!period.isActive && (
              <Pressable style={[s.btn, s.btnSmall, s.btnWarn, busy && s.btnDisabled]} onPress={() => confirmSetCurrent(period)} disabled={busy}>
                <Text style={[s.btnSmallText, s.btnWarnText]}>Make current</Text>
              </Pressable>
            )}
            <Pressable style={[s.btn, s.btnSmall, s.btnDanger, busy && s.btnDisabled]} onPress={() => confirmDelete(period)} disabled={busy}>
              {busy ? <ActivityIndicator size="small" color={RED} /> : <Text style={[s.btnSmallText, s.btnDangerText]}>Delete</Text>}
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.sheetHeader}>
            <View>
              <Text style={s.sheetTitle}>Manage Semesters</Text>
              <Text style={s.sheetSubtitle}>{classNameLabel ? classNameLabel : 'Fix, rename or remove semesters'}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={s.closeText}>Close</Text>
            </Pressable>
          </View>

          <Text style={s.explainer}>
            Tap a semester to rename it, fix its year, or delete extras that were created by
            mistake. Deleting is blocked while a semester still has units or announcements.
          </Text>

          <ScrollView style={s.list} contentContainerStyle={s.listContent}>
            {loading && !periods ? (
              <View style={s.center}>
                <ActivityIndicator size="large" color={EMERALD} />
                <Text style={s.loadingText}>Loading semesters…</Text>
              </View>
            ) : loadError ? (
              <View style={s.errorCard}>
                <Text style={s.errorTitle}>Couldn&apos;t load semesters</Text>
                <Text style={s.errorText}>{loadError}</Text>
                <View style={s.errorBtns}>
                  <Pressable
                    style={[s.btn, s.btnPrimary]}
                    onPress={() => {
                      setLoadError(null);
                      void loadPeriods();
                    }}
                  >
                    <Text style={s.btnPrimaryText}>Try again</Text>
                  </Pressable>
                  <Pressable style={[s.btn, s.btnGhost]} onPress={onClose}>
                    <Text style={s.btnGhostText}>Close</Text>
                  </Pressable>
                </View>
              </View>
            ) : !periods || periods.length === 0 ? (
              <View style={s.center}>
                <Text style={s.emptyText}>This class has no semesters yet.</Text>
                <Text style={s.emptySub}>Ask your class rep to create the first semester.</Text>
              </View>
            ) : (
              <>
                {grouped.active ? renderPeriodRow(grouped.active) : null}
                {grouped.rest.map((period) => renderPeriodRow(period))}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 18, 0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: SURFACE,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '88%',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: Platform.OS === 'ios' ? 30 : 18,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  sheetTitle: {
    color: '#11181C',
    fontSize: 18,
    fontWeight: '700',
  },
  sheetSubtitle: {
    color: MUTED,
    fontSize: 12.5,
    marginTop: 3,
  },
  closeText: {
    color: EMERALD,
    fontSize: 14,
    fontWeight: '600',
    padding: 4,
  },
  explainer: {
    color: '#8b99b3',
    fontSize: 12.5,
    lineHeight: 18,
    marginBottom: 12,
  },
  list: {},
  listContent: { paddingBottom: 24 },
  center: { paddingVertical: 40, alignItems: 'center' },
  loadingText: { color: MUTED, marginTop: 10, fontSize: 13 },
  emptyText: { color: '#11181C', textAlign: 'center', fontSize: 14, fontWeight: '600' },
  emptySub: { color: MUTED, textAlign: 'center', fontSize: 12.5, marginTop: 6 },
  errorCard: {
    backgroundColor: 'rgba(239,68,68,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.3)',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
  },
  errorTitle: { color: '#fca5a5', fontSize: 15, fontWeight: '700', marginBottom: 6 },
  errorText: { color: '#4B5563', fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 14 },
  errorBtns: { flexDirection: 'row', gap: 10 },

  periodRow: {
    backgroundColor: CARD,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
  },
  periodHeader: { flexDirection: 'row', alignItems: 'center' },
  periodInfo: { flex: 1, marginRight: 8 },
  periodName: { color: '#11181C', fontSize: 15, fontWeight: '600' },
  periodMeta: { color: MUTED, fontSize: 12, marginTop: 3 },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeActive: { backgroundColor: 'rgba(20,184,166,0.16)' },
  badgeArchived: { backgroundColor: 'rgba(148,163,184,0.16)' },
  badgeIdle: { backgroundColor: 'rgba(245,158,11,0.18)' },
  badgeText: { color: '#11181C', fontSize: 10.5, fontWeight: '700', letterSpacing: 0.6 },

  editPanel: { marginTop: 10 },
  inputLabel: { color: MUTED, fontSize: 11.5, marginBottom: 4, marginTop: 6 },
  input: {
    backgroundColor: '#FFFFFF',
    color: '#11181C',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  inputRow: { flexDirection: 'row', gap: 10 },
  inputCol: { flex: 1 },

  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    flexWrap: 'wrap',
  },
  btn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnSmall: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  btnPrimary: { backgroundColor: EMERALD, flex: 1 },
  btnGhost: { flex: 1 },
  btnDisabled: { opacity: 0.5 },
  btnPrimaryText: { color: '#0F766E', fontWeight: '700', fontSize: 13.5 },
  btnGhostText: { color: '#9fb0cc', fontWeight: '600', fontSize: 13.5 },
  btnSmallText: { color: '#4B5563', fontWeight: '600', fontSize: 12.5 },
  btnDanger: { borderColor: 'rgba(239,68,68,0.45)' },
  btnDangerText: { color: RED },
  btnWarn: { borderColor: 'rgba(245,158,11,0.45)' },
  btnWarnText: { color: AMBER },
});

export default ManageSemestersModal;

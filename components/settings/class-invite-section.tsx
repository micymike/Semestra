import { ClassMembersModal } from '@/components/class-members-modal';
import { FadeIn } from '@/components/settings/setting-ui';
import { ACard } from '@/components/settings/account-ui';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { useTheme } from '@/contexts/theme-context';
import { Alert } from '@/lib/alert';
import * as Clipboard from 'expo-clipboard';
import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface ClassInviteSectionProps {
  classes: any[];
  activeClassId: string | null;
  setActiveClass: (id: string) => void;
  counts: Record<string, number>;
  userRole: string | null;
  isGuest: boolean;
  delay?: number;
}

/**
 * Class invite codes — lives on the Account screen so members can find
 * the code without digging through App Settings.
 */
export function ClassInviteSection({
  classes,
  activeClassId,
  setActiveClass,
  counts,
  userRole,
  isGuest,
  delay = 0,
}: ClassInviteSectionProps) {
  const { palette } = useTheme();
  const [showClassMembers, setShowClassMembers] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedClassName, setSelectedClassName] = useState('');

  if (!classes || classes.length === 0) return null;

  const handleOpenClassMembers = (classId: string, className: string) => {
    setSelectedClassId(classId);
    setSelectedClassName(className);
    setShowClassMembers(true);
  };

  return (
    <>
      <FadeIn delay={delay}>
        <View style={s.section}>
          <Text style={[s.sectionTitle, { color: palette.muted }]}>Invite class members</Text>
          <View style={s.classCodesContainer}>
            {classes.map((classItem: any) => (
              <ACard key={classItem.id}>
                <View style={s.classCodeCard}>
                  <View style={s.classCodeHeader}>
                    <Text style={[s.classCodeLabel, { color: palette.muted }]}>Invite code</Text>
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                      {activeClassId === classItem.id ? (
                        <View style={[s.activePill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                          <Text style={[s.activePillText, { color: palette.primary }]}>Active</Text>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={[s.iconBtn, { backgroundColor: palette.primarySoft }]}
                          onPress={() => setActiveClass(classItem.id)}
                          activeOpacity={0.7}
                          accessibilityLabel={`Switch to ${classItem.name}`}
                        >
                          <IconSymbol name="check" size={15} color={palette.primary} />
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={[s.iconBtn, { backgroundColor: palette.primarySoft }]}
                        onPress={async () => {
                          try {
                            await Clipboard.setStringAsync(classItem.code);
                            Alert.alert('Copied!', `Invite code "${classItem.code}" copied to clipboard`);
                          } catch {
                            Alert.alert('Error', 'Failed to copy code to clipboard');
                          }
                        }}
                        activeOpacity={0.7}
                        accessibilityLabel="Copy invite code"
                      >
                        <IconSymbol name="copy" size={15} color={palette.primary} />
                      </TouchableOpacity>
                    </View>
                  </View>
                  <Text style={[s.classCodeValue, { color: palette.text }]}>{classItem.code}</Text>
                  <View style={[s.permanentPill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                    <Text style={[s.permanentPillText, { color: palette.primary }]}>Permanent — never expires</Text>
                  </View>
                  <Text style={[s.className, { color: palette.text }]}>{classItem.name}</Text>
                  <Text style={[s.classCourse, { color: palette.muted }]}>{classItem.course_name}</Text>
                  {counts[classItem.id] !== undefined && (
                    <Text style={[s.enrollmentCount, { color: palette.primary }]}>
                      {counts[classItem.id]} member{counts[classItem.id] !== 1 ? 's' : ''} enrolled
                    </Text>
                  )}
                  {!isGuest && userRole === 'class_rep' && (
                    <TouchableOpacity
                      style={[s.membersBtn, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
                      onPress={() => handleOpenClassMembers(classItem.id, classItem.name)}
                      activeOpacity={0.7}
                    >
                      <Text style={[s.membersBtnText, { color: palette.primary }]}>View members</Text>
                    </TouchableOpacity>
                  )}
                  <Text style={[s.classCodeHint, { color: palette.muted }]}>
                    This is the ONLY code — share it with your class members to join.{'\n'}
                    Download the app: https://play.google.com/store/apps/details?id=com.semestra.app&pcampaignid=web_share
                  </Text>
                </View>
              </ACard>
            ))}
          </View>
        </View>
      </FadeIn>

      <ClassMembersModal
        visible={showClassMembers}
        onClose={() => setShowClassMembers(false)}
        classId={selectedClassId}
        className={selectedClassName}
      />
    </>
  );
}

const s = StyleSheet.create({
  section: { marginBottom: 18 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  classCodesContainer: { gap: 12 },
  classCodeCard: { padding: 16 },
  classCodeHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 10,
  },
  classCodeLabel: { fontSize: 12, fontWeight: '700' },
  iconBtn: {
    borderRadius: 10, padding: 8,
    alignItems: 'center', justifyContent: 'center',
    minWidth: 34, minHeight: 34,
  },
  activePill: {
    borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 10, paddingVertical: 4,
  },
  activePillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  classCodeValue: {
    fontSize: 26, fontWeight: '800',
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    letterSpacing: 3, marginBottom: 8, textAlign: 'center',
  },
  permanentPill: {
    alignSelf: 'center', borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 5, marginBottom: 10,
  },
  permanentPillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  className: { fontSize: 16, fontWeight: '700', textAlign: 'center', marginBottom: 4 },
  classCourse: { fontSize: 13, textAlign: 'center' },
  enrollmentCount: { fontSize: 12, textAlign: 'center', marginTop: 8, fontWeight: '700' },
  membersBtn: {
    alignSelf: 'center', borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 16, paddingVertical: 7, marginTop: 10,
  },
  membersBtnText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  classCodeHint: { fontSize: 11, textAlign: 'center', marginTop: 8, fontStyle: 'italic' },
});

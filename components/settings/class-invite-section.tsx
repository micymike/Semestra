import { ClassMembersModal } from '@/components/class-members-modal';
import { Card, FadeIn, SectionLabel } from '@/components/settings/setting-ui';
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
  const { palette, isDark } = useTheme();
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
          <SectionLabel text="🎫 INVITE CLASS MEMBERS" />
          <View style={s.classCodesContainer}>
            {classes.map((classItem: any, index: number) => (
              <Card key={classItem.id}>
                <View style={[s.classCodeCard, { backgroundColor: palette.card, borderColor: activeClassId === classItem.id ? palette.tintBorder : palette.border }, index === classes.length - 1 && s.classCodeCardLast]}>
                  <View style={s.classCodeHeader}>
                    <Text style={[s.classCodeLabel, { color: isDark ? palette.primary : '#0F766E' }]}>INVITE CODE</Text>
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                      {activeClassId === classItem.id ? (
                        <View style={[s.permanentPill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft, marginBottom: 0 }]}>
                          <Text style={[s.permanentPillText, { color: isDark ? palette.primary : '#0F766E' }]}>ACTIVE</Text>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={[s.copyButton, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}
                          onPress={() => setActiveClass(classItem.id)}
                        >
                          <Text style={[s.copyButtonText, { color: palette.primary }]}>⇄</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={[s.copyButton, { borderColor: palette.border, backgroundColor: palette.card }]}
                        onPress={async () => {
                          try {
                            await Clipboard.setStringAsync(classItem.code);
                            Alert.alert('Copied!', `Invite code "${classItem.code}" copied to clipboard`);
                          } catch {
                            Alert.alert('Error', 'Failed to copy code to clipboard');
                          }
                        }}
                      >
                        <Text style={s.copyButtonText}>📋</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  <Text style={[s.classCodeValue, { color: palette.text }]}>{classItem.code}</Text>
                  <View style={[s.permanentPill, { borderColor: palette.tintBorder, backgroundColor: palette.primarySoft }]}>
                    <Text style={[s.permanentPillText, { color: isDark ? palette.primary : '#0F766E' }]}>PERMANENT — NEVER EXPIRES</Text>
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
                    >
                      <Text style={[s.membersBtnText, { color: palette.primary }]}>View members</Text>
                    </TouchableOpacity>
                  )}
                  <Text style={[s.classCodeHint, { color: palette.muted }]}>
                    This is the ONLY code — share it with your class members to join.{'\n'}
                    Download the app: https://play.google.com/store/apps/details?id=com.semestra.app&pcampaignid=web_share
                  </Text>
                </View>
              </Card>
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
  section: { marginBottom: 20 },
  classCodesContainer: { gap: 12 },
  classCodeCard: {
    borderRadius: 12, borderWidth: 1, padding: 16,
  },
  classCodeCardLast: { marginBottom: 0 },
  classCodeHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 10,
  },
  classCodeLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 2 },
  copyButton: {
    borderWidth: 1, borderRadius: 6, padding: 6,
    alignItems: 'center', justifyContent: 'center',
    minWidth: 32, minHeight: 32,
  },
  copyButtonText: { fontSize: 14 },
  classCodeValue: {
    fontSize: 24, fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Courier New' : 'monospace',
    letterSpacing: 2, marginBottom: 6, textAlign: 'center',
  },
  permanentPill: {
    alignSelf: 'center', borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 12, paddingVertical: 5, marginBottom: 8,
  },
  permanentPillText: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  className: { fontSize: 16, fontWeight: '600', textAlign: 'center', marginBottom: 4 },
  classCourse: { fontSize: 13, textAlign: 'center' },
  enrollmentCount: { fontSize: 12, textAlign: 'center', marginTop: 8, fontWeight: '600' },
  membersBtn: {
    alignSelf: 'center', borderWidth: 1, borderRadius: 20,
    paddingHorizontal: 16, paddingVertical: 7, marginTop: 10,
  },
  membersBtnText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  classCodeHint: { fontSize: 11, textAlign: 'center', marginTop: 8, fontStyle: 'italic' },
});

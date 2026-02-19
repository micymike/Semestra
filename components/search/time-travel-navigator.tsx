import { IconSymbol } from '@/components/ui/icon-symbol';
import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface TimeTravelNavigatorProps {
  isVisible: boolean;
  onClose: () => void;
  onSemesterSelect: (semesterId: string) => void;
  currentSemester: string;
}

interface SemesterTimeline {
  id: string;
  name: string;
  year: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isArchived: boolean;
  units: number;
  completedUnits: number;
  highlights: string[];
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1a1a2e',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#16213e',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#f8fafc',
    fontFamily: 'Georgia',
  },
  closeButton: {
    padding: 8,
  },
  timelineContainer: {
    flex: 1,
    padding: 20,
  },
  timelineHeader: {
    marginBottom: 20,
  },
  timelineTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#f8fafc',
    marginBottom: 8,
  },
  timelineSubtitle: {
    fontSize: 14,
    color: '#a0a0a0',
  },
  timelineItem: {
    marginBottom: 24,
    position: 'relative',
  },
  timelineLine: {
    position: 'absolute',
    left: 20,
    top: 40,
    bottom: -24,
    width: 2,
    backgroundColor: '#16213e',
  },
  timelineDot: {
    position: 'absolute',
    left: 14,
    top: 24,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#e94560',
    borderWidth: 2,
    borderColor: '#1a1a2e',
  },
  timelineDotCurrent: {
    backgroundColor: '#10b981',
    width: 16,
    height: 16,
    left: 12,
    top: 22,
  },
  timelineDotArchived: {
    backgroundColor: '#6b7280',
  },
  semesterCard: {
    backgroundColor: '#16213e',
    borderRadius: 12,
    padding: 16,
    marginLeft: 40,
    borderWidth: 1,
    borderColor: '#16213e',
  },
  semesterCardCurrent: {
    borderColor: '#10b981',
    backgroundColor: '#10b98120',
  },
  semesterCardArchived: {
    borderColor: '#4b5563',
    backgroundColor: '#374151',
  },
  semesterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  semesterName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#f8fafc',
  },
  semesterNameArchived: {
    color: '#9ca3af',
  },
  semesterYear: {
    fontSize: 12,
    color: '#a0a0a0',
  },
  semesterMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  semesterDate: {
    fontSize: 12,
    color: '#6b7280',
  },
  semesterProgress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressText: {
    fontSize: 12,
    color: '#a0a0a0',
  },
  progressBar: {
    width: 60,
    height: 4,
    backgroundColor: '#0a0a0f',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#10b981',
    borderRadius: 2,
  },
  progressFillArchived: {
    backgroundColor: '#6b7280',
  },
  highlightsSection: {
    marginTop: 12,
  },
  highlightsTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#a0a0a0',
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  highlightItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  highlightDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#e94560',
    marginRight: 8,
  },
  highlightDotArchived: {
    backgroundColor: '#6b7280',
  },
  highlightText: {
    fontSize: 12,
    color: '#a0a0a0',
    flex: 1,
  },
  highlightTextArchived: {
    color: '#9ca3af',
  },
  actionButton: {
    backgroundColor: '#e94560',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginTop: 12,
  },
  actionButtonArchived: {
    backgroundColor: '#4b5563',
  },
  actionButtonText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  actionButtonTextArchived: {
    color: '#9ca3af',
  },
  archivedIndicator: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#374151',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  archivedIndicatorText: {
    color: '#9ca3af',
    fontSize: 10,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },
  currentIndicator: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#10b981',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  currentIndicatorText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: 'bold',
    textTransform: 'uppercase',
  },
});

export function TimeTravelNavigator({ 
  isVisible, 
  onClose, 
  onSemesterSelect, 
  currentSemester 
}: TimeTravelNavigatorProps) {
  // Mock timeline data
  const timelineData: SemesterTimeline[] = [
    {
      id: 'current',
      name: 'Fall 2024',
      year: '2024',
      startDate: '2024-09-01',
      endDate: '2024-12-15',
      isCurrent: true,
      isArchived: false,
      units: 6,
      completedUnits: 4,
      highlights: [
        'Advanced Mathematics - 85% complete',
        'Physics II - Midterm next week',
        'Study group formed for Chemistry',
      ],
    },
    {
      id: 'summer2024',
      name: 'Summer 2024',
      year: '2024',
      startDate: '2024-06-01',
      endDate: '2024-08-15',
      isCurrent: false,
      isArchived: false,
      units: 4,
      completedUnits: 4,
      highlights: [
        'Research Methods - Completed',
        'Statistics - A grade achieved',
        'Lab work completed successfully',
      ],
    },
    {
      id: 'spring2024',
      name: 'Spring 2024',
      year: '2024',
      startDate: '2024-01-15',
      endDate: '2024-05-15',
      isCurrent: false,
      isArchived: true,
      units: 5,
      completedUnits: 5,
      highlights: [
        'Calculus I - Final grade: A-',
        'Biology Fundamentals - Completed',
        'English Composition - Strong performance',
      ],
    },
    {
      id: 'fall2023',
      name: 'Fall 2023',
      year: '2023',
      startDate: '2023-09-01',
      endDate: '2023-12-15',
      isCurrent: false,
      isArchived: true,
      units: 6,
      completedUnits: 6,
      highlights: [
        'Introduction to Programming - B+',
        'General Chemistry - Completed',
        'First semester GPA: 3.4',
      ],
    },
  ];

  const handleSemesterSelect = (semesterId: string, isArchived: boolean) => {
    if (isArchived) {
      // Show confirmation for archived semester
      onSemesterSelect(semesterId);
      onClose();
    } else {
      onSemesterSelect(semesterId);
      onClose();
    }
  };

  if (!isVisible) return null;

  return (
    <Modal
      visible={isVisible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Time Travel Navigator</Text>
            <TouchableOpacity style={styles.closeButton} onPress={onClose}>
              <IconSymbol name="xmark" size={20} color="#a0a0a0" />
            </TouchableOpacity>
          </View>

          {/* Timeline */}
          <ScrollView style={styles.timelineContainer} showsVerticalScrollIndicator={false}>
            <View style={styles.timelineHeader}>
              <Text style={styles.timelineTitle}>Academic Timeline</Text>
              <Text style={styles.timelineSubtitle}>
                Navigate through your academic history
              </Text>
            </View>

            {timelineData.map((semester, index) => (
              <View key={semester.id} style={styles.timelineItem}>
                {/* Timeline Line */}
                {index < timelineData.length - 1 && (
                  <View style={styles.timelineLine} />
                )}

                {/* Timeline Dot */}
                <View style={[
                  styles.timelineDot,
                  semester.isCurrent && styles.timelineDotCurrent,
                  semester.isArchived && styles.timelineDotArchived
                ]} />

                {/* Semester Card */}
                <TouchableOpacity
                  style={[
                    styles.semesterCard,
                    semester.isCurrent && styles.semesterCardCurrent,
                    semester.isArchived && styles.semesterCardArchived
                  ]}
                  onPress={() => handleSemesterSelect(semester.id, semester.isArchived)}
                >
                  {/* Status Indicators */}
                  {semester.isCurrent && (
                    <View style={styles.currentIndicator}>
                      <Text style={styles.currentIndicatorText}>Current</Text>
                    </View>
                  )}
                  {semester.isArchived && (
                    <View style={styles.archivedIndicator}>
                      <Text style={styles.archivedIndicatorText}>Archived</Text>
                    </View>
                  )}

                  {/* Semester Header */}
                  <View style={styles.semesterHeader}>
                    <Text style={[
                      styles.semesterName,
                      semester.isArchived && styles.semesterNameArchived
                    ]}>
                      {semester.name}
                    </Text>
                    <Text style={styles.semesterYear}>{semester.year}</Text>
                  </View>

                  {/* Semester Meta */}
                  <View style={styles.semesterMeta}>
                    <Text style={styles.semesterDate}>
                      {semester.startDate} - {semester.endDate}
                    </Text>
                    <View style={styles.semesterProgress}>
                      <Text style={styles.progressText}>
                        {semester.completedUnits}/{semester.units}
                      </Text>
                      <View style={styles.progressBar}>
                        <View style={[
                          styles.progressFill,
                          semester.isArchived && styles.progressFillArchived,
                          { width: `${(semester.completedUnits / semester.units) * 100}%` }
                        ]} />
                      </View>
                    </View>
                  </View>

                  {/* Highlights */}
                  <View style={styles.highlightsSection}>
                    <Text style={styles.highlightsTitle}>Key Highlights</Text>
                    {semester.highlights.map((highlight, highlightIndex) => (
                      <View key={highlightIndex} style={styles.highlightItem}>
                        <View style={[
                          styles.highlightDot,
                          semester.isArchived && styles.highlightDotArchived
                        ]} />
                        <Text style={[
                          styles.highlightText,
                          semester.isArchived && styles.highlightTextArchived
                        ]}>
                          {highlight}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {/* Action Button */}
                  <TouchableOpacity
                    style={[
                      styles.actionButton,
                      semester.isArchived && styles.actionButtonArchived
                    ]}
                  >
                    <Text style={[
                      styles.actionButtonText,
                      semester.isArchived && styles.actionButtonTextArchived
                    ]}>
                      {semester.isCurrent ? 'Continue Learning' : 
                       semester.isArchived ? 'View Archive (Read-Only)' : 'Review Semester'}
                    </Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

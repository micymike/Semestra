import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { colors } from '../utils/styles';

export default function AnnouncementAnalytics() {
  const [announcements] = useState([
    { id: 1, title: 'Midterm Exam Schedule', postedAt: '2024-01-20', totalMembers: 45, readCount: 38, unreadCount: 7 },
    { id: 2, title: 'Assignment Deadline Extended', postedAt: '2024-01-22', totalMembers: 45, readCount: 42, unreadCount: 3 },
    { id: 3, title: 'Guest Lecture Tomorrow', postedAt: '2024-01-25', totalMembers: 45, readCount: 15, unreadCount: 30 },
  ]);

  const getReadPercentage = (read, total) => ((read / total) * 100).toFixed(0);

  return (
    <ScrollView style={s.container}>
      <View style={s.padding}>
        <Text style={s.title}>Analytics Dashboard</Text>
        
        <View style={s.card}>
          <Text style={s.subtitle}>Overview</Text>
          <View style={s.statsRow}>
            <View style={s.statBox}>
              <Text style={s.statNumber}>{announcements.length}</Text>
              <Text style={s.textGray}>Total Posts</Text>
            </View>
            <View style={s.statBox}>
              <Text style={s.statNumber}>45</Text>
              <Text style={s.textGray}>Members</Text>
            </View>
            <View style={s.statBox}>
              <Text style={s.statNumber}>
                {getReadPercentage(
                  announcements.reduce((sum, a) => sum + a.readCount, 0),
                  announcements.reduce((sum, a) => sum + a.totalMembers, 0)
                )}%
              </Text>
              <Text style={s.textGray}>Avg. Reach</Text>
            </View>
          </View>
        </View>

        <Text style={s.subtitle}>Announcement Reach</Text>
        {announcements.map(announcement => {
          const readPercent = getReadPercentage(announcement.readCount, announcement.totalMembers);
          return (
            <View key={announcement.id} style={s.card}>
              <Text style={s.announcementTitle}>{announcement.title}</Text>
              <Text style={s.textGray}>Posted: {announcement.postedAt}</Text>
              
              <View style={s.progressBg}>
                <View style={[s.progressBar, s.progressWidth(readPercent)]} />
              </View>
              
              <View style={s.metricsRow}>
                <View>
                  <Text style={s.metricNumber}>{announcement.readCount}</Text>
                  <Text style={s.textGraySmall}>Read</Text>
                </View>
                <View>
                  <Text style={s.metricNumberGray}>{announcement.unreadCount}</Text>
                  <Text style={s.textGraySmall}>Unread</Text>
                </View>
                <View>
                  <Text style={s.metricNumberWhite}>{readPercent}%</Text>
                  <Text style={s.textGraySmall}>Reach</Text>
                </View>
              </View>
              
              <TouchableOpacity style={s.button}>
                <Text style={s.buttonText}>View Details</Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.secondary },
  padding: { padding: 16 },
  title: { fontSize: 30, fontWeight: 'bold', color: colors.primary, marginBottom: 24 },
  subtitle: { fontSize: 20, color: colors.white, marginBottom: 12 },
  card: { backgroundColor: colors.dark, borderRadius: 8, padding: 16, marginBottom: 12 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 },
  statBox: { alignItems: 'center' },
  statNumber: { fontSize: 30, fontWeight: 'bold', color: colors.primary },
  textGray: { color: '#999', fontSize: 12 },
  textGraySmall: { color: '#999', fontSize: 10 },
  announcementTitle: { color: colors.white, fontWeight: 'bold', fontSize: 18, marginBottom: 4 },
  progressBg: { backgroundColor: colors.secondary, borderRadius: 4, height: 12, marginVertical: 12, overflow: 'hidden' },
  progressBar: { backgroundColor: colors.primary, height: '100%' },
  metricsRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  metricNumber: { fontSize: 20, fontWeight: 'bold', color: colors.primary },
  metricNumberGray: { fontSize: 20, fontWeight: 'bold', color: '#666' },
  metricNumberWhite: { fontSize: 20, fontWeight: 'bold', color: colors.white },
  button: { backgroundColor: colors.accent, paddingVertical: 8, borderRadius: 8 },
  buttonText: { color: colors.secondary, fontWeight: 'bold', textAlign: 'center' },
  progressWidth: (percent) => ({ width: `${percent}%` }),
});

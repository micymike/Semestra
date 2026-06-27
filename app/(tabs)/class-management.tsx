import { AIChartsInterface } from '@/components/ai/ai-charts-interface';
import { AITutorFab } from '@/components/ai/ai-tutor-fab';
import { AITutorModal } from '@/components/ai/ai-tutor-modal';
import { BulletinTab } from '@/components/tabs/bulletin-tab';
import { CommonsTab } from '@/components/tabs/commons-tab';
import { VaultTab } from '@/components/tabs/vault-tab';
import { useAuth } from '@/contexts/auth-context';
import { ArchiveModeService } from '@/lib/archive-mode-service';
import HomeDataService from '@/lib/home-data-service';
import { InviteCodeService } from '@/lib/invite-code-service';
import { supabase } from '@/lib/supabase-client';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const { width } = Dimensions.get('window');
const Tab = createMaterialTopTabNavigator();

function FadeInView({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(18)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 500, delay, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 500, delay, useNativeDriver: true }),
    ]).start();
  }, []);
  return <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

const TAB_CONFIG = [
  { key: 'Bulletin', label: 'Bulletin', component: BulletinTab },
  { key: 'Vault', label: 'Vault', component: () => <VaultTab unitId="default" /> },
  { key: 'Commons', label: 'Commons', component: CommonsTab },
  { key: 'AICharts', label: 'AI Analytics', component: AIChartsInterface },
];

export default function ClassManagementScreen() {
  const { user, role } = useAuth();
  const [selectedCourse, setSelectedCourse] = useState<any>(null);
  const [units, setUnits] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showAITutor, setShowAITutor] = useState(false);
  const [enrollmentCount, setEnrollmentCount] = useState(0);

  const loadData = useCallback(async () => {
    if (!user?.id) return;
    try {
      const isClassRep = role === 'class_rep';
      let courseInfo = null;
      if (isClassRep) {
        const { data: enrollmentData } = await supabase
          .from('class_enrollments')
          .select('class_id')
          .eq('user_id', user.id)
          .eq('is_active', true);
        if (enrollmentData?.length) {
          const { data: classesData } = await supabase
            .from('classes')
            .select('id, course_name, name, code, faculty')
            .in('id', enrollmentData.map(e => e.class_id));
          if (classesData?.length) {
            const cls = classesData[0];
            courseInfo = { id: cls.id, name: cls.course_name, faculty: cls.faculty, code: cls.code, displayName: cls.name };
            const { count } = await supabase
              .from('class_enrollments')
              .select('*', { count: 'exact', head: true })
              .eq('class_id', cls.id)
              .eq('is_active', true);
            setEnrollmentCount(count || 0);
          }
        }
      } else {
        const enrolledClass = await InviteCodeService.getUserClassEnrollments(user.id);
        if (enrolledClass) {
          courseInfo = { id: enrolledClass.id, name: enrolledClass.course_name, faculty: enrolledClass.course_name };
          const { count } = await supabase
            .from('class_enrollments')
            .select('*', { count: 'exact', head: true })
            .eq('class_id', enrolledClass.id)
            .eq('is_active', true);
          setEnrollmentCount(count || 0);
        }
      }
      if (courseInfo) setSelectedCourse(courseInfo);
    } catch (e) {
      console.error('[ClassManagement] loadData error:', e);
    }
  }, [user?.id, role]);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#10b981" />}
      >
        {/* Header */}
        <FadeInView delay={0} style={styles.header}>
          <Text style={styles.eyebrow}>SEMESTRA</Text>
          <Text style={styles.title}>Class Management</Text>
          <Text style={styles.subtitle}>Unified hub for your class, units, and academic tools</Text>
        </FadeInView>

        {/* Course Card */}
        {selectedCourse ? (
          <FadeInView delay={80} style={styles.courseCard}>
            <LinearGradient colors={['rgba(16,185,129,0.08)', 'rgba(16,185,129,0.02)']} style={styles.courseGradient}>
              <View style={styles.courseBadge}>
                <Text style={styles.courseBadgeText}>◈ {role === 'class_rep' ? 'CLASS REP' : 'ENROLLED'}</Text>
              </View>
              <Text style={styles.courseName}>{selectedCourse.name || 'My Class'}</Text>
              <View style={styles.courseDivider} />
              <Text style={styles.courseFaculty}>{selectedCourse.faculty || 'Faculty'}</Text>
              {selectedCourse.code && <Text style={styles.courseCode}>{selectedCourse.code}</Text>}
              <View style={styles.courseStats}>
                <View style={styles.courseStat}>
                  <Text style={styles.courseStatNum}>{enrollmentCount}</Text>
                  <Text style={styles.courseStatLabel}>Members</Text>
                </View>
                <View style={styles.courseStatDivider} />
                <View style={styles.courseStat}>
                  <Text style={styles.courseStatNum}>{units.length}</Text>
                  <Text style={styles.courseStatLabel}>Units</Text>
                </View>
              </View>
            </LinearGradient>
          </FadeInView>
        ) : (
          <FadeInView delay={80} style={styles.noCourseCard}>
            <Text style={styles.noCourseGlyph}>◎</Text>
            <Text style={styles.noCourseTitle}>No Class Linked</Text>
            <Text style={styles.noCourseSubtitle}>
              Enroll in a class or create one to access class management tools.
            </Text>
          </FadeInView>
        )}

        {/* Tabbed Content */}
        <FadeInView delay={140} style={styles.tabsSection}>
          <View style={styles.tabBar}>
            {TAB_CONFIG.map((tab, i) => (
              <TouchableOpacity
                key={tab.key}
                style={styles.tab}
                onPress={() => {}}
                activeOpacity={0.7}
              >
                <Text style={styles.tabText}>{tab.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.tabContent}>
            <BulletinTab />
          </View>
        </FadeInView>
      </ScrollView>

      <AITutorFab isVisible onPress={() => setShowAITutor(true)} />
      <AITutorModal isVisible={showAITutor} onClose={() => setShowAITutor(false)} unitName="Class Management" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000000' },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 40 },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20 },
  eyebrow: { fontSize: 10, color: '#10b981', letterSpacing: 3, fontWeight: '700', marginBottom: 4 },
  title: { fontSize: 36, fontWeight: '900', color: '#ffffff', letterSpacing: -1, lineHeight: 42 },
  subtitle: { fontSize: 13, color: '#4a4a4a', letterSpacing: 0.5, fontWeight: '500', marginTop: 4 },
  courseCard: { marginHorizontal: 20, marginBottom: 20, borderWidth: 1, borderColor: 'rgba(16,185,129,0.3)', overflow: 'hidden' },
  courseGradient: { padding: 20 },
  courseBadge: { marginBottom: 12 },
  courseBadgeText: { fontSize: 9, color: '#10b981', fontWeight: '800', letterSpacing: 2 },
  courseName: { fontSize: 24, fontWeight: '800', color: '#ffffff', letterSpacing: -0.5, marginBottom: 10 },
  courseDivider: { height: 1, backgroundColor: 'rgba(16,185,129,0.15)', marginBottom: 10 },
  courseFaculty: { fontSize: 12, color: '#6a6a6a', letterSpacing: 1, textTransform: 'uppercase' },
  courseCode: { fontSize: 11, color: '#5a5a5a', letterSpacing: 0.5, marginTop: 2 },
  courseStats: { flexDirection: 'row', marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(16,185,129,0.1)' },
  courseStat: { flex: 1, alignItems: 'center' },
  courseStatNum: { fontSize: 22, fontWeight: '900', color: '#ffffff' },
  courseStatLabel: { fontSize: 9, color: '#4a4a4a', letterSpacing: 1.5, textTransform: 'uppercase', marginTop: 2 },
  courseStatDivider: { width: 1, backgroundColor: 'rgba(16,185,129,0.1)' },
  noCourseCard: { marginHorizontal: 20, padding: 32, alignItems: 'center', borderWidth: 1, borderColor: '#1e1e1e', borderStyle: 'dashed', backgroundColor: '#080808', marginBottom: 20 },
  noCourseGlyph: { fontSize: 40, color: '#2a2a2a', marginBottom: 16 },
  noCourseTitle: { fontSize: 18, fontWeight: '800', color: '#ffffff', marginBottom: 8 },
  noCourseSubtitle: { fontSize: 13, color: '#5a5a5a', textAlign: 'center', lineHeight: 20 },
  tabsSection: { marginHorizontal: 20 },
  tabBar: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: 'rgba(16,185,129,0.15)', marginBottom: 16, gap: 0 },
  tab: { paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 2, borderBottomColor: '#10b981' },
  tabText: { fontSize: 11, color: '#10b981', fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  tabContent: { minHeight: 300 },
});

import { simpleFreeAI } from '@/lib/simple-free-ai';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Alert } from '@/lib/alert';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

interface CoursePick {
  title: string;
  provider: string;
  level: string;
  link: string;
  description: string;
  tags: string[];
}

// Instant, hand-picked open courses — shown before any search so the screen is
// never empty and works fully offline.
const POPULAR: CoursePick[] = [
  {
    title: 'Introduction to Computer Science and Programming in Python',
    provider: 'MIT OpenCourseWare',
    level: 'Beginner',
    link: 'https://ocw.mit.edu/courses/6-0001-introduction-to-computer-science-and-programming-in-python-fall-2016/',
    description: 'MIT 6.0001: computational thinking, algorithms, and Python — the classic first CS course.',
    tags: ['Computer Science', 'Python'],
  },
  {
    title: 'CS50x: Introduction to Computer Science',
    provider: 'Harvard via edX',
    level: 'Beginner',
    link: 'https://cs50.harvard.edu/x/',
    description: 'Harvard’s famous intro to CS: C, Python, SQL, algorithms, and web development.',
    tags: ['Computer Science', 'Programming'],
  },
  {
    title: 'Linear Algebra',
    provider: 'MIT OpenCourseWare',
    level: 'Intermediate',
    link: 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/',
    description: 'MIT 18.06 with Gilbert Strang — matrices, vector spaces, and eigenvalues done right.',
    tags: ['Mathematics', 'Algebra'],
  },
  {
    title: 'Machine Learning Specialization',
    provider: 'Coursera',
    level: 'Intermediate',
    link: 'https://www.coursera.org/specializations/machine-learning-introduction',
    description: 'Andrew Ng’s modern ML course: supervised learning, advanced algorithms, and practice.',
    tags: ['AI', 'Machine Learning'],
  },
  {
    title: 'Calculus 1',
    provider: 'Khan Academy',
    level: 'Beginner',
    link: 'https://www.khanacademy.org/math/calculus-1',
    description: 'Limits, derivatives, and integrals explained step by step with practice exercises.',
    tags: ['Mathematics', 'Calculus'],
  },
  {
    title: 'Python for Everybody',
    provider: 'Coursera',
    level: 'Beginner',
    link: 'https://www.coursera.org/specializations/python',
    description: 'Learn to program and analyze data with Python — University of Michigan’s popular track.',
    tags: ['Python', 'Data'],
  },
  {
    title: 'Responsive Web Design',
    provider: 'freeCodeCamp',
    level: 'Beginner',
    link: 'https://www.freecodecamp.org/learn/2022/responsive-web-design/',
    description: 'HTML and CSS hands-on with real certification projects — 100% free.',
    tags: ['Web', 'Design'],
  },
  {
    title: 'Introduction to Biology',
    provider: 'MIT OpenCourseWare',
    level: 'Intermediate',
    link: 'https://ocw.mit.edu/courses/7-016-introductory-biology-fall-2018/',
    description: 'MIT 7.016 — the cellular and molecular foundations of life, with recitations.',
    tags: ['Biology', 'Science'],
  },
];

const PROVIDER_COLORS: Record<string, { bg: string; fg: string }> = {
  'MIT OpenCourseWare': { bg: 'rgba(139,92,246,0.14)', fg: '#a78bfa' },
  Coursera: { bg: 'rgba(37,99,235,0.15)', fg: '#60a5fa' },
  'Harvard via edX': { bg: 'rgba(220,38,38,0.14)', fg: '#f87171' },
  'Khan Academy': { bg: 'rgba(245,158,11,0.14)', fg: '#fbbf24' },
  freeCodeCamp: { bg: 'rgba(14,165,233,0.14)', fg: '#38bdf8' },
};

const DISCOVER_SYSTEM =
  'You are a course discovery engine. Recommend real, publicly available open courses that match the student\'s request. ' +
  'Prefer providers: MIT OpenCourseWare (ocw.mit.edu), Coursera, edX, Khan Academy, freeCodeCamp, OpenLearn. ' +
  'Only include courses you are confident actually exist — real names, real providers, real URLs (use provider homepages/course pages, never fabricated deep links). ' +
  'Return ONLY a valid JSON array, no markdown, shaped as: ' +
  '[{"title":"","provider":"","level":"Beginner|Intermediate|Advanced","link":"","description":"under 160 chars","tags":["",""]}]';

function extractJsonArray(text: string): CoursePick[] | null {
  try {
    const cleaned = text.replace(/```(?:json)?\s*/g, '').replace(/```/g, '').trim();
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start === -1 || end === -1) return null;
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((c) => c && c.title && c.link)
      .map((c) => ({
        title: String(c.title),
        provider: String(c.provider || 'Open Learning'),
        level: String(c.level || 'Beginner'),
        link: String(c.link),
        description: String(c.description || ''),
        tags: Array.isArray(c.tags) ? c.tags.map(String).slice(0, 3) : [],
      }))
      .slice(0, 10);
  } catch {
    return null;
  }
}

export default function ExploreCoursesScreen() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CoursePick[]>(POPULAR);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [notice, setNotice] = useState('');

  const discover = async (rawQuery?: string) => {
    const q = (rawQuery ?? query).trim();
    if (!q) return;
    setSearching(true);
    setNotice('');
    try {
      const response = await simpleFreeAI.chatCompletion(
        [
          { role: 'system', content: DISCOVER_SYSTEM },
          { role: 'user', content: `Find me open courses about: ${q}. Include the most well-known option first.` },
        ],
        'general',
        { temperature: 0.2, maxTokens: 1200 },
      );
      const content: string = response?.choices?.[0]?.message?.content ?? '';
      const picks = extractJsonArray(content);
      if (picks && picks.length > 0) {
        setResults(picks);
        setSearched(true);
      } else {
        setNotice('No strong matches found — showing popular open courses instead.');
      }
    } catch (e) {
      setNotice('Discovery is busy right now. Showing popular open courses instead.');
      console.warn('[ExploreCourses] AI discovery failed:', e);
    } finally {
      setSearching(false);
    }
  };

  const openCourse = (course: CoursePick) => {
    router.push({
      pathname: '/course-viewer',
      params: { url: course.link, title: course.title },
    } as any);
  };

  const requestCourse = (course: CoursePick) => {
    Alert.alert(
      'Thanks for the signal',
      `"${course.title}" noted. We track requests like yours to decide which programs to bring fully into Semestra.`,
      [{ text: 'Got it' }],
    );
  };

  const providerStyle = (provider: string) =>
    PROVIDER_COLORS[provider] || { bg: 'rgba(20,184,166,0.12)', fg: '#34d399' };

  return (
    <SafeAreaView style={styles.container}>
      <LinearGradient colors={['#FFFFFF', '#F0FDFA', '#FFFFFF']} style={styles.gradient}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backBtn} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)/ai-tools'); }} hitSlop={10}>
            <Text style={styles.backBtnText}>← BACK</Text>
          </TouchableOpacity>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>COURSE DISCOVERY</Text>
            <Text style={styles.title}>Explore courses</Text>
          </View>
        </View>

        <View style={styles.searchRow}>
          <TextInput
            style={styles.searchInput}
            placeholder="Try 'data science', 'nursing', 'accounting'..."
            placeholderTextColor="#4B5563"
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            onSubmitEditing={() => discover()}
            autoCorrect={false}
          />
          <TouchableOpacity
            style={[styles.searchBtn, searching && { opacity: 0.6 }]}
            onPress={() => discover()}
            disabled={searching}
          >
            {searching ? (
              <ActivityIndicator size="small" color="#0F766E" />
            ) : (
              <Text style={styles.searchBtnText}>Search</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.hint}>
          Typing any subject or program — even ones not in our catalog — pulls real open courses you can start today.
        </Text>

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent} showsVerticalScrollIndicator={false}>
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          <Text style={styles.sectionLabel}>
            {searched ? 'MATCHES' : 'POPULAR OPEN COURSES'}
          </Text>

          {results.map((course, i) => {
            const c = providerStyle(course.provider);
            return (
              <View key={`${course.title}-${i}`} style={styles.card}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle} numberOfLines={2}>
                    {course.title}
                  </Text>
                  <View style={[styles.providerBadge, { backgroundColor: c.bg }]}>
                    <Text style={[styles.providerText, { color: c.fg }]}>{course.provider}</Text>
                  </View>
                </View>
                <Text style={styles.cardDesc}>{course.description}</Text>
                <View style={styles.cardMeta}>
                  <Text style={styles.cardLevel}>{course.level}</Text>
                  {course.tags.slice(0, 3).map((t) => (
                    <Text key={t} style={styles.tag}>
                      {t}
                    </Text>
                  ))}
                </View>
                <View style={styles.cardActions}>
                  <TouchableOpacity style={styles.openBtn} onPress={() => openCourse(course)}>
                    <Text style={styles.openBtnText}>Open course</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.requestBtn} onPress={() => requestCourse(course)}>
                    <Text style={styles.requestBtnText}>Request on Semestra</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  gradient: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backBtn: { paddingVertical: 4, paddingRight: 4 },
  backBtnText: { color: '#0F766E', fontSize: 13, fontWeight: '800' },
  headerText: { flex: 1 },
  eyebrow: { fontSize: 9, color: '#0F766E', letterSpacing: 2, fontWeight: '700' },
  title: { fontSize: 22, fontWeight: '900', color: '#11181C', marginTop: 2 },
  searchRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#11181C',
    fontSize: 14,
  },
  searchBtn: {
    backgroundColor: '#14B8A6',
    borderRadius: 12,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900' },
  hint: { color: '#4B5563', fontSize: 11, lineHeight: 16, paddingHorizontal: 20, paddingTop: 8 },
  list: { flex: 1, marginTop: 6 },
  listContent: { paddingHorizontal: 20, paddingBottom: 40 },
  notice: { color: '#fbbf24', fontSize: 12, marginBottom: 10 },
  sectionLabel: {
    color: '#4B5563',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.6,
    marginTop: 14,
    marginBottom: 10,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  cardTop: { gap: 6, marginBottom: 6 },
  cardTitle: { color: '#11181C', fontSize: 15, fontWeight: '800', lineHeight: 20 },
  providerBadge: {
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 2,
  },
  providerText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  cardDesc: { color: '#4B5563', fontSize: 12, lineHeight: 17, marginBottom: 10 },
  cardMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 12 },
  cardLevel: { color: '#0F766E', fontSize: 10, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.6 },
  tag: {
    color: '#4B5563',
    fontSize: 10,
    fontWeight: '600',
    backgroundColor: '#FFFFFF',
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  cardActions: { flexDirection: 'row', gap: 10 },
  openBtn: {
    flex: 1,
    backgroundColor: 'rgba(20,184,166,0.14)',
    borderWidth: 1,
    borderColor: '#99F6E4',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  openBtnText: { color: '#0F766E', fontSize: 12, fontWeight: '800' },
  requestBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  requestBtnText: { color: '#4B5563', fontSize: 12, fontWeight: '700' },
});

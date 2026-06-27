import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useWindowsAuth } from '../contexts/AuthContext'
import { colors, typography } from '../theme'
import HomeDataService, { HomeData } from '@/lib/home-data-service'
import { InviteCodeService } from '@/lib/invite-code-service'
import { supabase } from '@/lib/supabase-client'
import { windowsStorage } from '../services/electron-storage'

const { innerWidth: width } = window

interface Props { onNavigate?: (view: string) => void }

function FadeIn({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: React.CSSProperties }) {
  const [visible, setVisible] = useState(false)
  const [tx, setTx] = useState(18)
  useEffect(() => {
    const t1 = setTimeout(() => setVisible(true), delay)
    const t2 = setTimeout(() => setTx(0), delay + 50)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [delay])
  return (
    <div style={{ ...style, opacity: visible ? 1 : 0, transform: `translateY(${tx}px)`, transition: 'opacity 0.6s, transform 0.6s' }}>
      {children}
    </div>
  )
}

export default function HomeScreen({ onNavigate }: Props) {
  const { user, isClassRep } = useWindowsAuth()
  const [homeData, setHomeData] = useState<HomeData | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedCourse, setSelectedCourse] = useState<any>(null)
  const [availableCourses, setAvailableCourses] = useState<any[]>([])
  const [enrollmentCounts, setEnrollmentCounts] = useState<Record<string, number>>({})
  const [showCourseSwitcher, setShowCourseSwitcher] = useState(false)

  const loadData = useCallback(async () => {
    try {
      const data = await HomeDataService.getHomeData(false)
      setHomeData(data)
    } catch (err) { console.error('[Home] loadData error:', err) }
    finally { setLoading(false) }
  }, [])

  const loadCourseInfo = useCallback(async () => {
    if (!user?.id) return
    try {
      const { data: userData } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle()
      const isRep = userData?.role === 'class_rep'
      let courseInfo: any = null
      if (isRep) {
        const { data: enrollmentData } = await supabase.from('class_enrollments').select('class_id').eq('user_id', user.id).eq('is_active', true)
        if (enrollmentData && enrollmentData.length > 0) {
          const classIds = enrollmentData.map(e => e.class_id)
          const { data: classesData } = await supabase.from('classes').select('id, course_name, name, code, faculty').in('id', classIds)
          if (classesData && classesData.length > 0) {
            const counts: Record<string, number> = {}
            for (const c of classesData) {
              const { count } = await supabase.from('class_enrollments').select('*', { count: 'exact', head: true }).eq('class_id', c.id).eq('is_active', true)
              if (count !== null) counts[c.id] = count
            }
            setEnrollmentCounts(counts)
            const allCourses = classesData.map(c => ({ id: c.id, name: c.course_name, faculty: c.faculty || c.course_name, department: c.course_name, code: c.code }))
            setAvailableCourses(allCourses)
            const cached = await windowsStorage.getSelectedCourse<{ id: string }>()
            const defaultCourse = cached && allCourses.find((c: any) => c.id === cached.id) ? cached : allCourses[0]
            courseInfo = defaultCourse
          }
        }
      } else {
        try {
          const enrolledClass = await InviteCodeService.getUserClassEnrollments(user.id)
          if (enrolledClass) {
            courseInfo = { id: enrolledClass.id, name: enrolledClass.course_name, faculty: enrolledClass.course_name || 'General Studies', department: enrolledClass.course_name || 'General Studies' }
          }
        } catch {}
      }
      if (courseInfo) { setSelectedCourse(courseInfo); await windowsStorage.setSelectedCourse(courseInfo) }
    } catch (err) { console.error('[Home] loadCourseInfo error:', err) }
  }, [user?.id])

  useEffect(() => { loadData(); loadCourseInfo() }, [loadData, loadCourseInfo])

  useEffect(() => {
    if (!user?.id) return
    const unsub = HomeDataService.subscribeToHomeUpdates(user.id, () => loadData())
    return () => { unsub() }
  }, [user?.id, loadData])

  const switchCourse = async (course: any) => {
    setSelectedCourse(course); await windowsStorage.setSelectedCourse(course); setShowCourseSwitcher(false)
  }

  const stats = [
    { number: (homeData?.stats.activeUnits ?? 0).toString(), label: 'Active\nUnits', icon: '◈' },
    { number: (homeData?.stats.totalMaterials ?? 0).toString(), label: 'Study\nMaterials', icon: '◉' },
    { number: (homeData?.stats.dueSoon ?? 0).toString(), label: 'Due\nSoon', icon: '!' },
  ]

  const activities = homeData?.activities.slice(0, 5) || []
  const gridLines = Array.from({ length: 8 }).map((_, i) => i)

  if (loading) {
    return (
      <div style={styles.loadingCard}>
        <span className="spinner spinner-lg" />
      </div>
    )
  }

  return (
    <div style={styles.container}>
      <div style={styles.gridOverlay}>
        {gridLines.map(i => (
          <div key={i} style={{ position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: colors.overlayTertiary, left: (width / 8) * i }} />
        ))}
      </div>

      <div style={{ overflow: 'auto', flex: 1 }}>
        <div style={styles.scrollContent}>
          <FadeIn delay={0}>
            <div style={styles.header}>
              <div style={styles.greeting}>Hello,{'\n'}{user?.user_metadata?.full_name?.split(' ')[0] || 'Student'}</div>
              <div style={styles.greetingLine} />
              <div style={styles.subtitle}>{isClassRep ? 'CLASS REPRESENTATIVE' : 'STUDENT DASHBOARD'}</div>
            </div>
          </FadeIn>

          {selectedCourse && (
            <FadeIn delay={100}>
              <div style={styles.courseCard}>
                <div style={styles.courseGradient}>
                  <div style={styles.courseTopRow}>
                    <div style={{ ...typography.micro, color: colors.textDisabled }}>CURRENT COURSE</div>
                    {availableCourses.length > 1 && (
                      <button style={styles.changeBtn} onClick={() => setShowCourseSwitcher(true)}>
                        <span style={styles.changeBtnText}>CHANGE</span>
                      </button>
                    )}
                  </div>
                  <div style={styles.courseName}>{selectedCourse.name || 'Course'}</div>
                  <div style={styles.courseMeta}>{selectedCourse.faculty || selectedCourse.department}</div>
                  <div style={styles.courseMeta}>{selectedCourse.code}</div>
                  {selectedCourse.id && enrollmentCounts[selectedCourse.id] !== undefined && (
                    <div style={styles.courseFooter}>
                      <div style={styles.courseFooterText}>{enrollmentCounts[selectedCourse.id]} Enrolled</div>
                    </div>
                  )}
                </div>
              </div>
            </FadeIn>
          )}

          <FadeIn delay={200}>
            <div style={styles.statsRow}>
              {stats.map((s, i) => (
                <div key={i} style={styles.statCard}>
                  <div style={styles.statIcon}>{s.icon}</div>
                  <div style={styles.statNumber}>{s.number}</div>
                  <div style={styles.statLabel}>{s.label}</div>
                </div>
              ))}
            </div>
          </FadeIn>

          <FadeIn delay={300}>
            <div style={gStyles.sectionHeader}>
              <span style={gStyles.sectionLabel}>RECENT ACTIVITY</span>
              <div style={gStyles.sectionLine} />
            </div>
            {activities.length === 0 ? (
              <div style={styles.emptyText}>No recent activity</div>
            ) : (
              activities.map((a: any, i: number) => (
                <div key={i} style={styles.activityItem}>
                  <div style={styles.activityIconWrap}>
                    <span style={styles.activityIcon}>{a.type === 'announcement' ? '!' : a.type === 'assignment' ? '✓' : '+'}</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={styles.activityTitle}>{a.title}</div>
                    <div style={styles.activityTime}>{a.time || new Date(a.created_at).toLocaleDateString()}</div>
                  </div>
                </div>
              ))
            )}
          </FadeIn>
        </div>
      </div>

      {showCourseSwitcher && (
        <div style={gStyles.modalOverlay} onClick={() => setShowCourseSwitcher(false)}>
          <div style={gStyles.modalContent} onClick={e => e.stopPropagation()}>
            <div style={gStyles.modalTitle}>Switch Course</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {availableCourses.map((c: any) => (
                <button key={c.id} onClick={() => switchCourse(c)}
                  style={{
                    ...styles.courseOption,
                    borderColor: selectedCourse?.id === c.id ? colors.primary : colors.borderLighter,
                    background: selectedCourse?.id === c.id ? colors.overlaySecondary : colors.backgroundSecondary,
                  }}>
                  <div style={styles.courseOptionText}>{c.name}</div>
                  <div style={styles.courseOptionSub}>{c.faculty || c.department}</div>
                </button>
              ))}
            </div>
            <div style={{ marginTop: 16 }}>
              <button style={{ ...gStyles.secondaryBtn, width: '100%' }} onClick={() => setShowCourseSwitcher(false)}>
                <span style={gStyles.secondaryBtnText}>Cancel</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const gStyles = {
  sectionHeader: { display: 'flex', flexDirection: 'row' as const, alignItems: 'center', marginBottom: 16, gap: 12 },
  sectionLabel: { ...typography.micro, color: colors.primary },
  sectionLine: { flex: 1, height: 1, backgroundColor: colors.borderTertiary },
  modalOverlay: { position: 'fixed' as const, inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 } as React.CSSProperties,
  modalContent: { background: colors.backgroundTertiary, border: `1px solid ${colors.borderSecondary}`, padding: 24, width: '90%', maxWidth: 480 } as React.CSSProperties,
  modalTitle: { fontSize: 18, fontWeight: 700, color: colors.textPrimary, marginBottom: 16, textAlign: 'center' as const } as React.CSSProperties,
  secondaryBtn: { background: 'transparent', border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' } as React.CSSProperties,
  secondaryBtnText: { ...typography.button, color: colors.textSecondary } as React.CSSProperties,
}

const styles: Record<string, React.CSSProperties> = {
  container: { flex: 1, background: colors.background, position: 'relative' },
  gridOverlay: { position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 0 },
  scrollContent: { padding: 20, paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 14, position: 'relative', zIndex: 1 },
  header: { paddingTop: 16, paddingBottom: 24 },
  greeting: { fontSize: 42, fontWeight: 900, color: colors.textPrimary, letterSpacing: -1.2, lineHeight: '46px', whiteSpace: 'pre-line' as const },
  greetingLine: { width: 48, height: 2, background: colors.primary, marginTop: 12, marginBottom: 8 },
  subtitle: { fontSize: 13, color: colors.textMuted, letterSpacing: 1, textTransform: 'uppercase' as const },
  courseCard: { border: `1px solid ${colors.borderSecondary}`, borderRadius: 2, overflow: 'hidden' },
  courseGradient: { padding: 20, background: colors.overlaySecondary },
  courseTopRow: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  changeBtn: { padding: '6px 12px', background: 'none', border: 'none', cursor: 'pointer' },
  changeBtnText: { color: colors.primary, fontSize: 10, fontWeight: 700, letterSpacing: 1.5 },
  courseName: { fontSize: 24, fontWeight: 800, color: colors.textPrimary, letterSpacing: -0.5, marginBottom: 12 },
  courseMeta: { fontSize: 12, color: colors.textMuted, letterSpacing: 0.5, textTransform: 'uppercase' as const, marginBottom: 2 },
  courseFooter: { marginTop: 12, paddingTop: 12, borderTop: `1px solid ${colors.borderTertiary}` },
  courseFooterText: { fontSize: 11, color: colors.primary, fontWeight: 600, letterSpacing: 1, textTransform: 'uppercase' as const },
  loadingCard: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderLighter}`, borderRadius: 2, padding: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: 20 },
  statsRow: { display: 'flex', gap: 8 },
  statCard: { flex: 1, background: colors.backgroundSecondary, borderRadius: 2, padding: 18, display: 'flex', flexDirection: 'column' as const, alignItems: 'center', border: `1px solid ${colors.borderLight}` },
  statIcon: { fontSize: 16, color: colors.primary, marginBottom: 10 },
  statNumber: { fontSize: 30, fontWeight: 900, color: colors.textPrimary, letterSpacing: -1, marginBottom: 6 },
  statLabel: { fontSize: 10, color: colors.textDisabled, textAlign: 'center' as const, lineHeight: '14px', textTransform: 'uppercase' as const, whiteSpace: 'pre-line' as const },
  activityItem: { display: 'flex', alignItems: 'center', background: colors.backgroundSecondary, borderRadius: 2, padding: 14, border: `1px solid ${colors.borderLighter}`, gap: 12 },
  activityIconWrap: { width: 32, height: 32, borderRadius: 2, border: `1px solid ${colors.borderSecondary}`, background: colors.overlaySecondary, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  activityIcon: { fontSize: 13, color: colors.primary, fontWeight: 700 },
  activityTitle: { fontSize: 13, fontWeight: 600, color: colors.textSecondary, marginBottom: 2 },
  activityTime: { fontSize: 11, color: colors.textDisabled, textTransform: 'uppercase' as const },
  emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' as const, paddingTop: 18, paddingBottom: 18 },
  courseOption: { background: colors.backgroundSecondary, borderRadius: 2, padding: 12, borderWidth: 1, borderStyle: 'solid' as const, cursor: 'pointer', textAlign: 'left' as const },
  courseOptionText: { fontSize: 14, fontWeight: 600, color: colors.textPrimary, marginBottom: 2 },
  courseOptionSub: { fontSize: 12, color: colors.textMuted },
}

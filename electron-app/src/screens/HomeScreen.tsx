import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useWindowsAuth } from '../contexts/AuthContext'
import { colors, typography } from '../theme'
import HomeDataService, { HomeData } from '@/lib/home-data-service'
import { InviteCodeService } from '@/lib/invite-code-service'
import { supabase } from '@/lib/supabase-client'
import { windowsStorage } from '../services/electron-storage'
import { ArchiveModeService, ArchiveMode } from '../services/archive-mode-service'
import { extractDocumentContext, queryVaultAI } from '@/lib/vault-ai-service-streaming'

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
  const [archiveMode, setArchiveMode] = useState<ArchiveMode | null>(null)
  const [publicNotes, setPublicNotes] = useState<any[]>([])
  const [publicNotesLoading, setPublicNotesLoading] = useState(false)
  const [publicNotesPage, setPublicNotesPage] = useState(0)
  const [publicNotesSearch, setPublicNotesSearch] = useState('')
  const [hasMoreNotes, setHasMoreNotes] = useState(true)
  const [selectedNote, setSelectedNote] = useState<any>(null)
  const [showNoteDetail, setShowNoteDetail] = useState(false)
  const [showAIChat, setShowAIChat] = useState(false)
  const [aiChatMessages, setAiChatMessages] = useState<Array<{ sender: 'user' | 'ai'; text: string }>>([])
  const [aiChatInput, setAiChatInput] = useState('')
  const [aiChatLoading, setAiChatLoading] = useState(false)
  const [aiChatPersona, setAiChatPersona] = useState('')
  const [aiChatMemory, setAiChatMemory] = useState('')

  const loadData = useCallback(async () => {
    try {
      // Cache-first: load cached data immediately
      const cached = await windowsStorage.getData<HomeData>('home_data_cache')
      if (cached) { setHomeData(cached); setLoading(false) }
      // Then fetch fresh data
      const data = await HomeDataService.getHomeData(false)
      setHomeData(data)
      windowsStorage.saveData('home_data_cache', data).catch(() => {})
    } catch (err) { console.error('[Home] loadData error:', err) }
    finally { setLoading(false) }
  }, [])

  const loadArchiveMode = useCallback(async () => {
    const mode = await ArchiveModeService.get()
    setArchiveMode(mode)
  }, [])

  const exitArchiveMode = useCallback(async () => {
    await ArchiveModeService.exit()
    setArchiveMode(null)
    windowsStorage.clearCache().catch(() => {})
    loadData()
  }, [loadData])

  const loadPublicNotes = useCallback(async (page = 0, search = '') => {
    try {
      setPublicNotesLoading(true)
      const pageSize = 12
      let query = supabase
        .from('files')
        .select('id, title, description, category, file_url, file_type, created_at, unit:units(id, name, code), class:classes(id, course_name), ownership_scope')
        .eq('ownership_scope', 'community')
        .neq('category', 'OTHER')
        .order('created_at', { ascending: false })
        .range(page * pageSize, (page + 1) * pageSize - 1)

      if (search) {
        query = query.or(`title.ilike.%${search}%,description.ilike.%${search}%`)
      }

      const { data } = await query
      if (data) {
        if (page === 0) setPublicNotes(data)
        else setPublicNotes(prev => [...prev, ...data])
        setHasMoreNotes(data.length === pageSize)
      }
    } catch (err) {
      console.error('[Home] loadPublicNotes error:', err)
    } finally {
      setPublicNotesLoading(false)
    }
  }, [])

  useEffect(() => { loadPublicNotes(0, publicNotesSearch) }, [loadPublicNotes, publicNotesSearch])

  // Load AI persona/memory for chat
  useEffect(() => {
    windowsStorage.getAIPersona().then(setAiChatPersona)
    windowsStorage.getAIMemoryImport().then(setAiChatMemory)
  }, [])

  const openNoteDetail = (note: any) => {
    setSelectedNote(note)
    setShowNoteDetail(true)
  }

  const openAIChat = async (note?: any) => {
    const n = note || selectedNote
    if (!n) return
    setSelectedNote(n)
    setShowNoteDetail(true)
    setShowAIChat(true)
    setAiChatMessages([])
    setAiChatLoading(true)

    try {
      const context = await extractDocumentContext({
        id: n.id,
        title: n.title,
        description: n.description || '',
        downloadUrl: n.file_url || '',
        category: n.category || 'document',
      })
      setSelectedNote((prev: any) => ({ ...prev, _context: context }))
    } catch (err) {
      console.error('[Home] Failed to extract document context:', err)
    } finally {
      setAiChatLoading(false)
    }
  }

  const sendAIChatMessage = async () => {
    if (!aiChatInput.trim() || aiChatLoading) return
    const userMessage = aiChatInput.trim()
    setAiChatInput('')
    setAiChatLoading(true)
    setAiChatMessages(prev => [...prev, { sender: 'user', text: userMessage }])

    try {
      const conversationHistory = aiChatMessages.map(m => ({
        role: m.sender === 'user' ? 'user' as const : 'assistant' as const,
        content: m.text,
      }))
      const ctx = selectedNote?._context || {
        title: selectedNote?.title || 'General',
        content: selectedNote?.description || 'No content available.',
        type: 'document',
      }
      const aiResponse = await queryVaultAI(userMessage, ctx, conversationHistory, selectedNote?.id, {
        persona: aiChatPersona,
        memory: aiChatMemory,
      })
      setAiChatMessages(prev => [...prev, { sender: 'ai', text: aiResponse }])
    } catch (err) {
      console.error('[Home] AI chat error:', err)
      setAiChatMessages(prev => [...prev, { sender: 'ai', text: 'Sorry, something went wrong. Please try again.' }])
    }
    setAiChatLoading(false)
  }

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

  useEffect(() => { loadData(); loadCourseInfo(); loadArchiveMode() }, [loadData, loadCourseInfo, loadArchiveMode])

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

  // Quick action tiles — mirror the mobile Home launch pad.
  const quickLinks = [
    { label: 'Class', icon: '◈', view: 'units' },
    { label: 'Notes', icon: '✎', view: 'notes' },
    { label: 'Flashcards', icon: '▣', view: 'flashcards' },
    { label: 'Explore courses', icon: '◎', href: 'https://ocw.mit.edu/search/' },
  ]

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

          {/* Archive Mode Banner */}
          {archiveMode && (
            <FadeIn delay={120}>
              <div style={{ ...styles.courseCard, borderColor: colors.warning }}>
                <div style={{ padding: 16, background: 'rgba(245, 158, 11, 0.08)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontSize: 10, color: colors.warning, letterSpacing: 2, fontWeight: 700 }}>ARCHIVE MODE</div>
                      <div style={{ fontSize: 14, color: colors.textPrimary, marginTop: 4 }}>{archiveMode.periodName}</div>
                      <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 2 }}>Read-only view of archived content</div>
                    </div>
                    <button onClick={exitArchiveMode} style={{ ...gStyles.primaryBtn, padding: '8px 16px' }}>
                      <span style={gStyles.primaryBtnText}>EXIT</span>
                    </button>
                  </div>
                </div>
              </div>
            </FadeIn>
          )}

          {/* Holiday / Semester Ended State */}
          {!archiveMode && !loading && selectedCourse && (homeData?.stats.activeUnits ?? 0) === 0 && (
            <FadeIn delay={120}>
              <div style={{ ...styles.courseCard, borderColor: colors.borderSecondary }}>
                <div style={{ padding: 20, textAlign: 'center' }}>
                  <div style={{ fontSize: 16, color: colors.textPrimary, fontWeight: 700 }}>SEMESTER ENDED</div>
                  <div style={{ fontSize: 13, color: colors.textDisabled, marginTop: 8, lineHeight: 1.6 }}>
                    No active units. You're in holiday mode until a new semester begins.
                  </div>
                </div>
              </div>
            </FadeIn>
          )}

          <FadeIn delay={150}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
              {quickLinks.map(q => (
                <button key={q.label}
                  onClick={() => (q.href ? window.open(q.href, '_blank') : onNavigate?.(q.view as string))}
                  style={{
                    background: colors.backgroundSecondary,
                    border: `1px solid ${colors.borderSecondary}`,
                    borderRadius: 2,
                    padding: '16px 10px',
                    cursor: 'pointer',
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
                  }}>
                  <span style={{ fontSize: 20, color: colors.primary }}>{q.icon}</span>
                  <span style={{ fontSize: 10, fontWeight: 700, color: colors.textPrimary, textTransform: 'uppercase' as const, letterSpacing: 1, textAlign: 'center' as const }}>{q.label}</span>
                </button>
              ))}
            </div>
          </FadeIn>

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

          {/* Public Notes Feed */}
          <FadeIn delay={250}>
            <div style={gStyles.sectionHeader}>
              <span style={gStyles.sectionLabel}>PUBLIC NOTES</span>
              <div style={gStyles.sectionLine} />
            </div>
            <input
              value={publicNotesSearch}
              onChange={e => { setPublicNotesSearch(e.target.value); setPublicNotesPage(0) }}
              placeholder="Search community notes..."
              style={{
                width: '100%', background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`,
                borderRadius: 2, padding: '10px 14px', color: colors.textPrimary, fontSize: 13, outline: 'none',
                marginBottom: 12, boxSizing: 'border-box',
              }}
            />
            {publicNotesLoading && publicNotes.length === 0 ? (
              <div style={{ display: 'flex', justifyContent: 'center', padding: 20 }}><span className="spinner" /></div>
            ) : publicNotes.length === 0 ? (
              <div style={styles.emptyText}>No community notes yet</div>
            ) : (
              <>
                <div style={{ display: 'grid', gap: 8 }}>
                  {publicNotes.map((note: any) => (
                    <button
                      key={note.id}
                      onClick={() => openNoteDetail(note)}
                      style={{
                        ...styles.noteCard,
                        cursor: 'pointer',
                        textAlign: 'left',
                        width: '100%',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                        {note.class?.course_name && (
                          <span style={{ fontSize: 9, color: colors.primary, letterSpacing: 1, fontWeight: 700 }}>
                            {note.class.course_name}
                          </span>
                        )}
                        {note.unit?.code && (
                          <span style={{ fontSize: 9, color: colors.textDisabled, letterSpacing: 1 }}>
                            {note.unit.code}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: colors.textPrimary, marginBottom: 4 }}>
                        {note.title}
                      </div>
                      {note.description && (
                        <div style={{ fontSize: 12, color: colors.textMuted, lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                          {note.description}
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                        <div style={{ fontSize: 10, color: colors.textDisabled }}>
                          {new Date(note.created_at).toLocaleDateString()}
                        </div>
                        <div
                          onClick={e => { e.stopPropagation(); openAIChat(note) }}
                          style={{
                            padding: '4px 10px', background: colors.overlaySecondary, border: `1px solid ${colors.borderSecondary}`,
                            borderRadius: 2, cursor: 'pointer', fontSize: 10, color: colors.primary, fontWeight: 700, letterSpacing: 0.5,
                          }}
                        >
                          CHAT WITH AI
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
                {hasMoreNotes && (
                  <button
                    onClick={() => { const next = publicNotesPage + 1; setPublicNotesPage(next); loadPublicNotes(next, publicNotesSearch) }}
                    disabled={publicNotesLoading}
                    style={{ ...gStyles.secondaryBtn, width: '100%', marginTop: 8 }}
                  >
                    <span style={gStyles.secondaryBtnText}>{publicNotesLoading ? 'Loading...' : 'Load more notes'}</span>
                  </button>
                )}
              </>
            )}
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

      {/* Split Pane: Note Detail (left) + AI Chat (right) */}
      {(showNoteDetail || showAIChat) && selectedNote && (
        <div style={gStyles.splitOverlay}>
          <div style={gStyles.splitContainer} onClick={e => e.stopPropagation()}>
            {/* LEFT: Note Detail */}
            <div style={gStyles.splitLeft}>
              <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.borderTertiary}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ fontSize: 11, color: colors.textDisabled, letterSpacing: 1.5, fontWeight: 700 }}>NOTE</div>
                <button onClick={() => { setShowNoteDetail(false); setShowAIChat(false) }} style={{ background: 'none', border: 'none', color: colors.textMuted, cursor: 'pointer', fontSize: 18 }}>×</button>
              </div>
              <div style={{ flex: 1, overflow: 'auto', padding: 20 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  {selectedNote.class?.course_name && (
                    <span style={{ fontSize: 10, color: colors.primary, letterSpacing: 1, fontWeight: 700 }}>
                      {selectedNote.class.course_name}
                    </span>
                  )}
                  {selectedNote.unit?.code && (
                    <span style={{ fontSize: 10, color: colors.textDisabled, letterSpacing: 1 }}>
                      {selectedNote.unit.code}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 20, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>
                  {selectedNote.title}
                </div>
                {selectedNote.description && (
                  <div style={{ fontSize: 14, color: colors.textSecondary, lineHeight: 1.7, whiteSpace: 'pre-wrap' }}>
                    {selectedNote.description}
                  </div>
                )}
                {selectedNote.file_url ? (
                  <div style={{ marginTop: selectedNote.description ? 18 : 0, height: 'calc(100% - 90px)', minHeight: 360, border: `1px solid ${colors.borderTertiary}`, background: '#050505' }}>
                    <iframe
                      title={`Preview of ${selectedNote.title}`}
                      src={selectedNote.file_url}
                      style={{ width: '100%', height: '100%', border: 'none' }}
                    />
                  </div>
                ) : !selectedNote.description && (
                  <div style={{ marginTop: 28, padding: 24, border: `1px dashed ${colors.borderSecondary}`, color: colors.textMuted, fontSize: 13, lineHeight: 1.6 }}>
                    This note has no readable preview yet. Its file link was not included in the public-note result.
                  </div>
                )}
                <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 16 }}>
                  {new Date(selectedNote.created_at).toLocaleDateString()}
                </div>
              </div>
              <div style={{ padding: '12px 20px', borderTop: `1px solid ${colors.borderTertiary}` }}>
                <button
                  onClick={openAIChat}
                  style={{ ...gStyles.primaryBtn, width: '100%' }}
                >
                  <span style={gStyles.primaryBtnText}>CHAT WITH AI</span>
                </button>
              </div>
            </div>

            {/* RIGHT: AI Chat */}
            <div style={gStyles.splitRight}>
              <div style={{ padding: '14px 20px', borderBottom: `1px solid ${colors.borderTertiary}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 11, color: colors.textDisabled, letterSpacing: 1.5, fontWeight: 700 }}>AI TUTOR</div>
                  <div style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>{selectedNote.title}</div>
                </div>
              </div>
              <div style={{ flex: 1, overflow: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                {aiChatMessages.length === 0 && !aiChatLoading && (
                  <div style={{ textAlign: 'center', padding: 40, color: colors.textMuted, fontSize: 13 }}>
                    Ask anything about this note...
                  </div>
                )}
                {aiChatMessages.map((msg, i) => (
                  <div key={i} style={{
                    alignSelf: msg.sender === 'user' ? 'flex-end' : 'flex-start',
                    maxWidth: '85%',
                    padding: '10px 14px',
                    borderRadius: 2,
                    background: msg.sender === 'user' ? colors.primary : colors.backgroundSecondary,
                    color: msg.sender === 'user' ? '#000' : colors.textPrimary,
                    fontSize: 13, lineHeight: 1.5,
                    border: msg.sender === 'user' ? 'none' : `1px solid ${colors.borderLighter}`,
                  }}>
                    {msg.text}
                  </div>
                ))}
                {aiChatLoading && (
                  <div style={{ alignSelf: 'flex-start', padding: '10px 14px', background: colors.backgroundSecondary, borderRadius: 2, border: `1px solid ${colors.borderLighter}` }}>
                    <span className="spinner" />
                  </div>
                )}
              </div>
              <div style={{ padding: '12px 16px', borderTop: `1px solid ${colors.borderTertiary}`, display: 'flex', gap: 8 }}>
                <input
                  value={aiChatInput}
                  onChange={e => setAiChatInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAIChatMessage() } }}
                  placeholder="Ask about this note..."
                  style={{
                    flex: 1, background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`,
                    borderRadius: 2, padding: '10px 14px', color: colors.textPrimary, fontSize: 13, outline: 'none',
                  }}
                />
                <button
                  onClick={sendAIChatMessage}
                  disabled={!aiChatInput.trim() || aiChatLoading}
                  style={{
                    ...gStyles.primaryBtn,
                    padding: '10px 16px',
                    opacity: !aiChatInput.trim() || aiChatLoading ? 0.5 : 1,
                  }}
                >
                  <span style={gStyles.primaryBtnText}>SEND</span>
                </button>
              </div>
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
  // This is a workspace, not a modal: it owns the whole app viewport while a
  // public note is being studied alongside its AI conversation.
  splitOverlay: { position: 'fixed' as const, inset: 0, background: colors.background, display: 'flex', zIndex: 1000 } as React.CSSProperties,
  splitContainer: { display: 'flex', width: '100%', height: '100%', background: colors.backgroundTertiary, overflow: 'hidden' } as React.CSSProperties,
  splitLeft: { flex: 1, display: 'flex', flexDirection: 'column' as const, borderRight: `1px solid ${colors.borderTertiary}`, minWidth: 0 } as React.CSSProperties,
  splitRight: { flex: 1, display: 'flex', flexDirection: 'column' as const, minWidth: 0 } as React.CSSProperties,
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' } as React.CSSProperties,
  primaryBtnText: { ...typography.button, color: '#000000' } as React.CSSProperties,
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
  noteCard: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderLighter}`, borderRadius: 2, padding: 14 },
}

import React, { useCallback, useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { InviteCodeService } from '@/lib/invite-code-service'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

interface Announcement {
  id: string
  title: string
  content: string
  author_id: string
  created_at: string
  pinned: boolean
  priority: number
  author?: { full_name: string }
}

interface Props { unitId?: string; readOnly?: boolean }

interface SelectedCourse {
  id: string
  name?: string
  course_name?: string
  code?: string
}

const PRIORITY_COLORS: Record<string, string> = { 2: '#ef4444', 1: '#f59e0b', 0: colors.textDisabled, high: '#ef4444', medium: '#f59e0b', low: colors.textDisabled }

export default function BulletinScreen({ unitId, readOnly = false }: Props) {
  const { user, isClassRep } = useWindowsAuth()
  const [announcements, setAnnouncements] = useState<Announcement[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newContent, setNewContent] = useState('')
  const [newPinned, setNewPinned] = useState(false)
  const [newPriority, setNewPriority] = useState<'low' | 'medium' | 'high'>('medium')
  const [currentCourseId, setCurrentCourseId] = useState<string | null>(null)
  const [currentCourseName, setCurrentCourseName] = useState<string>('')

  const load = useCallback(async () => {
    try {
      setLoading(true)

      const cachedCourse = await windowsStorage.getSelectedCourse<SelectedCourse>()
      let courseId = cachedCourse?.id || null
      let courseName = cachedCourse?.name || cachedCourse?.course_name || ''

      if (!courseId && user?.id) {
        const enrolledClass = await InviteCodeService.getUserClassEnrollments(user.id)
        if (enrolledClass) {
          courseId = enrolledClass.id
          courseName = enrolledClass.course_name || enrolledClass.name || ''
          await windowsStorage.setSelectedCourse({
            id: enrolledClass.id,
            name: enrolledClass.course_name || enrolledClass.name,
            code: enrolledClass.code,
            course_name: enrolledClass.course_name,
          })
        }
      }

      setCurrentCourseId(courseId)
      setCurrentCourseName(courseName)

      let q = supabase.from('announcements').select('*, author:users(full_name)').order('created_at', { ascending: false })
      if (unitId) q = q.eq('unit_id', unitId)
      else if (courseId) q = q.eq('course_id', courseId)
      const { data } = await q
      if (data) {
        setAnnouncements(
          data.map((item: any) => ({
            id: item.id,
            title: item.title,
            content: item.content,
            author_id: item.author_id,
            created_at: item.created_at,
            pinned: !!item.is_pinned,
            priority: item.priority ?? 0,
            author: item.author || item.users || undefined,
          }))
        )
      }
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }, [unitId, user?.id])

  useEffect(() => { load() }, [load])

  const handleCreate = async () => {
    if (!newTitle.trim()) return
    try {
      const { error } = await supabase.from('announcements').insert({
        unit_id: unitId || null,
        course_id: unitId ? null : currentCourseId,
        class_id: unitId ? null : currentCourseId,
        title: newTitle.trim(), content: newContent.trim(),
        is_pinned: newPinned, priority: newPriority === 'high' ? 2 : newPriority === 'medium' ? 1 : 0, author_id: user?.id,
      })
      if (error) throw error
      setShowCreate(false); setNewTitle(''); setNewContent(''); setNewPinned(false)
      load()
    } catch (err: any) { alert(err?.message) }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this announcement?')) return
    await supabase.from('announcements').delete().eq('id', id)
    load()
  }

  const sorted = [...announcements].sort((a, b) => (a.pinned === b.pinned ? 0 : a.pinned ? -1 : 1))

  return (
    <div style={{ flex: 1, background: colors.background }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px' }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, color: colors.textPrimary }}>Bulletin</div>
          <div style={{ fontSize: 11, color: colors.textDisabled, letterSpacing: 0.8, fontWeight: 600, marginTop: 4 }}>
            {currentCourseName ? `${currentCourseName.toUpperCase()} · ` : ''}{announcements.length} ANNOUNCEMENTS
          </div>
        </div>
              {isClassRep && !readOnly && (
          <button onClick={() => setShowCreate(true)}
            style={{ background: colors.primary, border: 'none', borderRadius: 2, padding: '8px 16px', cursor: 'pointer', color: '#000', fontSize: 11, fontWeight: 800, letterSpacing: 1 }}>
            + NEW
          </button>
        )}
      </div>
      <div style={{ overflow: 'auto', flex: 1, padding: '0 20px 20px' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><span className="spinner spinner-lg" /></div>
        ) : sorted.length === 0 ? (
          <div style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', padding: 20 }}>No announcements</div>
        ) : sorted.map(a => (
          <div key={a.id} style={{
            ...gStyles.card,
            borderColor: a.pinned ? colors.borderPrimary : colors.borderLighter,
            marginBottom: 8,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              {a.pinned && <span style={{ fontSize: 9, color: colors.primary, fontWeight: 700, letterSpacing: 2 }}>📌 PINNED</span>}
              <span style={{ width: 8, height: 8, borderRadius: 4, background: PRIORITY_COLORS[a.priority] || colors.textDisabled }} />
        {isClassRep && !readOnly && (
                <button onClick={() => handleDelete(a.id)} style={{ marginLeft: 'auto', background: 'none', border: 'none', color: colors.error, cursor: 'pointer', fontSize: 11 }}>
                  DELETE
                </button>
              )}
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: colors.textPrimary, marginBottom: 6 }}>{a.title}</div>
            <div style={{ fontSize: 13, color: colors.textSecondary, lineHeight: '20px', whiteSpace: 'pre-wrap' }}>{a.content}</div>
            <div style={{ display: 'flex', gap: 12, marginTop: 8, fontSize: 11, color: colors.textDisabled }}>
              <span>{a.author?.full_name || 'Unknown'}</span>
              <span>{new Date(a.created_at).toLocaleDateString()}</span>
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div style={gStyles.modalOverlay} onClick={() => setShowCreate(false)}>
          <div style={gStyles.modalContent} onClick={e => e.stopPropagation()}>
            <div style={gStyles.modalTitle}>New Announcement</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input style={gStyles.input} value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Title" />
              <textarea style={{ ...gStyles.input, minHeight: 100, resize: 'vertical' }} value={newContent} onChange={e => setNewContent(e.target.value)} placeholder="Content" />
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: colors.textSecondary, fontSize: 13 }}>
                <input type="checkbox" checked={newPinned} onChange={e => setNewPinned(e.target.checked)} />
                Pin to top
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['low', 'medium', 'high'] as const).map(p => (
                  <button key={p} onClick={() => setNewPriority(p)}
                    style={{
                      flex: 1, padding: '8px', border: `1px solid ${newPriority === p ? colors.borderPrimary : colors.borderDefault}`,
                      background: newPriority === p ? colors.overlaySecondary : 'transparent', borderRadius: 2,
                      color: colors.textPrimary, cursor: 'pointer', fontSize: 11, fontWeight: 700,
                    }}>
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>
              <button style={gStyles.primaryBtn} onClick={handleCreate}>
                <span style={gStyles.primaryBtnText}>POST</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  card: { background: colors.backgroundSecondary, border: '1px solid', borderRadius: 2, padding: 16 },
  modalOverlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  modalContent: { background: colors.backgroundTertiary, border: `1px solid ${colors.borderSecondary}`, padding: 24, width: '90%', maxWidth: 480 },
  modalTitle: { fontSize: 18, fontWeight: 700, color: colors.textPrimary, marginBottom: 16, textAlign: 'center' },
  input: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
}

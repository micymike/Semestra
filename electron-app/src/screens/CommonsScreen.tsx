import React, { useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'
import { InviteCodeService } from '@/lib/invite-code-service'
import { windowsStorage } from '../services/electron-storage'

interface Thread { id: string; title: string; content: string; type: 'discussion' | 'study_group'; created_by: string; created_at: string; users?: { full_name: string } }

const FILTERS = ['ALL', 'DISCUSSIONS', 'STUDY GROUPS'] as const

export default function CommonsScreen() {
  const { user } = useWindowsAuth()
  const [threads, setThreads] = useState<Thread[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'ALL' | 'DISCUSSIONS' | 'STUDY GROUPS'>('ALL')
  const [showCreate, setShowCreate] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newContent, setNewContent] = useState('')
  const [newType, setNewType] = useState<'discussion' | 'study_group'>('discussion')
  const [currentCourseName, setCurrentCourseName] = useState('')

  useEffect(() => {
    const load = async () => {
      const cached = await windowsStorage.getSelectedCourse<{ id: string; name?: string; course_name?: string }>()
      let courseId = cached?.id || null
      let courseName = cached?.name || cached?.course_name || ''

      if (!courseId && user?.id) {
        const enrolled = await InviteCodeService.getUserClassEnrollments(user.id)
        if (enrolled) {
          courseId = enrolled.id
          courseName = enrolled.course_name || enrolled.name || ''
        }
      }

      setCurrentCourseName(courseName)
      let query = supabase.from('discussions').select('*, users(full_name)').order('created_at', { ascending: false })
      if (courseId) query = query.eq('course_id', courseId)
      const { data } = await query
      if (data) setThreads(data as any)
      setLoading(false)
    }
    load()
  }, [])

  const handleCreate = async () => {
    if (!newTitle.trim()) return
    try {
      const cachedCourse = await windowsStorage.getSelectedCourse<{ id: string }>()
      await supabase.from('discussions').insert({
        title: newTitle.trim(),
        content: newContent.trim(),
        type: newType,
        created_by: user?.id,
        course_id: cachedCourse?.id || null,
      })
      setShowCreate(false); setNewTitle(''); setNewContent('')
      let query = supabase.from('discussions').select('*, users(full_name)').order('created_at', { ascending: false })
      if (cachedCourse?.id) query = query.eq('course_id', cachedCourse.id)
      const { data } = await query
      if (data) setThreads(data as any)
    } catch (err: any) { alert(err?.message) }
  }

  const filtered = filter === 'ALL' ? threads : threads.filter(t => t.type === (filter === 'DISCUSSIONS' ? 'discussion' : 'study_group'))

  return (
    <div style={{ flex: 1, background: colors.background }}>
      <div style={{ padding: '16px 20px', borderBottom: `1px solid ${colors.borderTertiary}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>Commons</div>
            <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 4 }}>
              {currentCourseName ? `${currentCourseName.toUpperCase()} · ` : ''}DISCUSSIONS
            </div>
          </div>
          <button onClick={() => setShowCreate(true)}
            style={{ background: colors.primary, border: 'none', borderRadius: 2, padding: '8px 16px', cursor: 'pointer', color: '#000', fontSize: 11, fontWeight: 800, letterSpacing: 1 }}>
            + NEW
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {FILTERS.map(f => (
            <button key={f} onClick={() => setFilter(f)}
              style={{
                padding: '6px 14px', borderRadius: 2, border: `1px solid ${filter === f ? colors.borderPrimary : colors.borderDefault}`,
                background: filter === f ? colors.overlaySecondary : 'transparent', cursor: 'pointer',
                color: filter === f ? colors.primary : colors.textMuted, fontSize: 10, fontWeight: 700, letterSpacing: 1,
              }}>
              {f}
            </button>
          ))}
        </div>
      </div>
      <div style={{ overflow: 'auto', flex: 1, padding: 20 }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><span className="spinner spinner-lg" /></div>
        ) : filtered.length === 0 ? (
          <div style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', padding: 20 }}>No discussions yet</div>
        ) : filtered.map(t => (
          <div key={t.id} style={{ background: colors.backgroundSecondary, border: `1px solid ${colors.borderLighter}`, borderRadius: 2, padding: 16, marginBottom: 8 }}>
            <div style={{ fontSize: 11, color: colors.primary, letterSpacing: 1, marginBottom: 4 }}>{t.type === 'discussion' ? 'DISCUSSION' : 'STUDY GROUP'}</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: colors.textPrimary, marginBottom: 6, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{t.title}</div>
            <div style={{ fontSize: 13, color: colors.textSecondary, lineHeight: '20px', marginBottom: 8, textOverflow: 'ellipsis', overflow: 'hidden', maxHeight: 40 }}>{t.content}</div>
            <div style={{ fontSize: 11, color: colors.textDisabled }}>
              {t.users?.full_name || 'Unknown'} · {new Date(t.created_at).toLocaleDateString()}
            </div>
          </div>
        ))}
      </div>

      {showCreate && (
        <div style={gStyles.modalOverlay} onClick={() => setShowCreate(false)}>
          <div style={gStyles.modalContent} onClick={e => e.stopPropagation()}>
            <div style={gStyles.modalTitle}>Create Post</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['discussion', 'study_group'] as const).map(t => (
                  <button key={t} onClick={() => setNewType(t)}
                    style={{ flex: 1, padding: '8px', border: `1px solid ${newType === t ? colors.borderPrimary : colors.borderDefault}`, background: newType === t ? colors.overlaySecondary : 'transparent', borderRadius: 2, cursor: 'pointer', color: colors.textPrimary, fontSize: 10, fontWeight: 700 }}>
                    {t === 'discussion' ? 'DISCUSSION' : 'STUDY GROUP'}
                  </button>
                ))}
              </div>
              <input style={gStyles.input} value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Title" />
              <textarea style={{ ...gStyles.input, minHeight: 100, resize: 'vertical' }} value={newContent} onChange={e => setNewContent(e.target.value)} placeholder="Content" />
              <button style={gStyles.primaryBtn} onClick={handleCreate}><span style={gStyles.primaryBtnText}>POST</span></button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
  modalOverlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  modalContent: { background: colors.backgroundTertiary, border: `1px solid ${colors.borderSecondary}`, padding: 24, width: '90%', maxWidth: 480 },
  modalTitle: { fontSize: 18, fontWeight: 700, color: colors.textPrimary, marginBottom: 16, textAlign: 'center' },
}

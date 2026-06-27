import React, { useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { InviteCodeService } from '@/lib/invite-code-service'
import { windowsStorage } from '../services/electron-storage'

export default function SearchScreen() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<any[]>([])
  const [searching, setSearching] = useState(false)
  const [currentCourseName, setCurrentCourseName] = useState('')
  const [currentCourseId, setCurrentCourseId] = useState<string | null>(null)

  useEffect(() => {
    const loadCourse = async () => {
      const cached = await windowsStorage.getSelectedCourse<{ id: string; name?: string; course_name?: string }>()
      let courseId = cached?.id || null
      let courseName = cached?.name || cached?.course_name || ''

      if (!courseId) {
        const enrolledClass = await InviteCodeService.getUserClassEnrollments((await supabase.auth.getUser()).data.user?.id || '')
        if (enrolledClass) {
          courseId = enrolledClass.id
          courseName = enrolledClass.course_name || enrolledClass.name || ''
        }
      }

      setCurrentCourseId(courseId)
      setCurrentCourseName(courseName)
    }

    loadCourse()
  }, [])

  const handleSearch = async () => {
    if (!query.trim()) return
    setSearching(true)
    try {
      const [announcements, files, units] = await Promise.all([
        currentCourseId
          ? supabase.from('announcements').select('id, title, created_at, unit_id, course_id').eq('course_id', currentCourseId).or(`title.ilike.%${query}%,content.ilike.%${query}%`).limit(10)
          : supabase.from('announcements').select('id, title, created_at, unit_id, course_id').or(`title.ilike.%${query}%,content.ilike.%${query}%`).limit(10),
        currentCourseId
          ? supabase.from('files').select('id, title, created_at, unit_id, course_id, category').or(`title.ilike.%${query}%,description.ilike.%${query}%`).or(`course_id.eq.${currentCourseId},class_id.eq.${currentCourseId}`).limit(10)
          : supabase.from('files').select('id, title, created_at, unit_id, course_id, category').or(`title.ilike.%${query}%,description.ilike.%${query}%`).limit(10),
        currentCourseId
          ? supabase.from('units').select('id, name, code, class_id, course_id').or(`name.ilike.%${query}%,code.ilike.%${query}%`).or(`class_id.eq.${currentCourseId},course_id.eq.${currentCourseId}`).limit(10)
          : supabase.from('units').select('id, name, code, class_id, course_id').or(`name.ilike.%${query}%,code.ilike.%${query}%`).limit(10),
      ])
      const all = [
        ...(announcements.data || []).map((a: any) => ({ ...a, _type: 'announcement' })),
        ...(files.data || []).map((f: any) => ({ ...f, _type: 'file' })),
        ...(units.data || []).map((u: any) => ({ ...u, _type: 'unit' })),
      ]
      setResults(all)
    } finally { setSearching(false) }
  }

  return (
    <div style={{ flex: 1, background: colors.background }}>
      <div style={{ padding: 20 }}>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: colors.textPrimary }}>Search</div>
          <div style={{ fontSize: 11, color: colors.textDisabled, letterSpacing: 0.8, fontWeight: 600, marginTop: 4 }}>
            {currentCourseName ? `${currentCourseName.toUpperCase()} · ` : ''}ANNOUNCEMENTS, FILES, UNITS
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input style={gStyles.input} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleSearch() }} placeholder="Search announcements, files, units..." />
          <button style={gStyles.primaryBtn} onClick={handleSearch} disabled={searching}>
            <span style={gStyles.primaryBtnText}>{searching ? '...' : 'SEARCH'}</span>
          </button>
        </div>
      </div>
      <div style={{ overflow: 'auto', flex: 1, padding: '0 20px 20px' }}>
        {results.length === 0 && !searching && (
          <div style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', padding: 40 }}>Search across announcements, files, and units</div>
        )}
        {searching && <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><span className="spinner spinner-lg" /></div>}
        {results.map(r => (
          <div key={`${r._type}-${r.id}`} style={{ background: colors.backgroundSecondary, border: `1px solid ${colors.borderLighter}`, borderRadius: 2, padding: 14, marginBottom: 8 }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1.5, color: colors.primary, marginBottom: 4 }}>{r._type.toUpperCase()}</div>
            <div style={{ fontSize: 14, fontWeight: 600, color: colors.textPrimary }}>{r.title || r.name}</div>
            {r.code && <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>{r.code}</div>}
            {r.category && <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 2 }}>{r.category}</div>}
          </div>
        ))}
      </div>
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { flex: 1, background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
}

import React, { useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

export default function CourseChangeScreen() {
  const { user, isClassRep } = useWindowsAuth()
  const [courses, setCourses] = useState<any[]>([])
  const [selectedCourse, setSelectedCourse] = useState<string>('')
  const [joiningYear, setJoiningYear] = useState(new Date().getFullYear().toString())
  const [loading, setLoading] = useState(true)
  const [confirmText, setConfirmText] = useState('')

  useEffect(() => {
    supabase.from('classes').select('id, name, course_name, code').then(({ data }) => {
      if (data) setCourses(data)
      setLoading(false)
    })
  }, [])

  const handleChange = async () => {
    if (!selectedCourse) { alert('Select a course'); return }
    if (isClassRep && confirmText !== 'CONFIRM') { alert('Type CONFIRM to proceed'); return }
    try {
      if (!user?.id) throw new Error('Not signed in')
      const selected = courses.find(c => c.id === selectedCourse)
      if (!selected) throw new Error('Selected class not found')

      await supabase
        .from('class_enrollments')
        .update({ is_active: false })
        .eq('user_id', user.id)
        .eq('is_active', true)

      const { error: enrollError } = await supabase
        .from('class_enrollments')
        .insert({
          user_id: user.id,
          class_id: selectedCourse,
          role: 'student',
          is_active: true,
          joined_at: new Date().toISOString(),
        })

      if (enrollError) throw enrollError

      if (isClassRep) {
        await supabase.from('users').update({ role: 'student' }).eq('id', user.id)
      }

      const academicInfo = {
        user_id: user.id,
        course_id: selectedCourse,
        course_code: selected.code || '',
        course_name: selected.course_name || selected.name || 'Course',
        joining_year: parseInt(joiningYear),
        current_year: 1,
        current_period_id: null,
        group_name: 'General Class',
        is_archived: false,
      }

      const { data: existingInfo } = await supabase
        .from('student_academic_info')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle()

      if (existingInfo?.id) {
        await supabase.from('student_academic_info').update(academicInfo).eq('id', existingInfo.id)
      } else {
        await supabase.from('student_academic_info').insert(academicInfo)
      }

      if (selected) {
        await windowsStorage.setSelectedCourse({
          id: selected.id,
          name: selected.name || selected.course_name,
          code: selected.code,
          course_name: selected.course_name || selected.name,
        })
      }
      alert('Course changed successfully')
    } catch (err: any) { alert(err?.message) }
  }

  return (
    <div style={{ flex: 1, background: colors.background, padding: 20 }}>
      <div style={{ fontSize: 22, fontWeight: 700, color: colors.textPrimary, marginBottom: 20 }}>Change Course</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 480 }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center' }}><span className="spinner" /></div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ ...typography.micro, color: colors.primary }}>SELECT COURSE</div>
            {courses.map(c => (
              <button key={c.id} onClick={() => setSelectedCourse(c.id)}
                style={{
                  padding: 12, border: `1px solid ${selectedCourse === c.id ? colors.borderPrimary : colors.borderDefault}`,
                  background: selectedCourse === c.id ? colors.overlaySecondary : colors.backgroundSecondary,
                  borderRadius: 2, cursor: 'pointer', textAlign: 'left',
                }}>
                <div style={{ fontSize: 14, fontWeight: 600, color: colors.textPrimary }}>{c.name || c.course_name}</div>
                <div style={{ fontSize: 12, color: colors.textMuted }}>{c.code}</div>
              </button>
            ))}
          </div>
        )}
        <input style={gStyles.input} type="number" value={joiningYear} onChange={e => setJoiningYear(e.target.value)} placeholder="Joining year" />

        {isClassRep && (
          <div style={{ background: colors.errorBg, border: `1px solid ${colors.errorBorder}`, borderRadius: 2, padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: colors.error, marginBottom: 8 }}>⚠ You are a class rep. Changing course will downgrade you to student.</div>
            <input style={gStyles.input} value={confirmText} onChange={e => setConfirmText(e.target.value)} placeholder='Type "CONFIRM" to proceed' />
          </div>
        )}

        <button style={gStyles.primaryBtn} onClick={handleChange}>
          <span style={gStyles.primaryBtnText}>CHANGE COURSE</span>
        </button>
      </div>
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
}

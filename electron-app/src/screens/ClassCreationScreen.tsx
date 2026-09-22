import React, { useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'

interface Props { onComplete: () => void }

const STEPS = ['ROLE', 'COURSE', 'CLASS SETUP'] as const

export default function ClassCreationScreen({ onComplete }: Props) {
  const { user } = useWindowsAuth()
  const [step, setStep] = useState(0)
  const [role, setRole] = useState<'student' | 'class_rep'>('student')
  const [inviteCode, setInviteCode] = useState('')
  const [courseName, setCourseName] = useState('')
  const [courseCode, setCourseCode] = useState('')
  const [className, setClassName] = useState('')
  const [year, setYear] = useState(1)
  const [semester, setSemester] = useState(1)
  const [intakeMonth, setIntakeMonth] = useState('September')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [courses, setCourses] = useState<any[]>([])
  const [searchingCourses, setSearchingCourses] = useState(false)

  const searchCourses = async (q: string) => {
    if (q.length < 2) { setCourses([]); return }
    setSearchingCourses(true)
    const { data } = await supabase.from('courses').select('id, name, code, faculty, department').ilike('name', `%${q}%`).limit(10)
    setCourses(data || [])
    setSearchingCourses(false)
  }

  const handleJoinWithCode = async () => {
    if (!inviteCode.trim()) return
    setLoading(true); setError('')
    try {
      const { data: enrollment, error: joinErr } = await supabase.rpc('join_class_with_invite_code', {
        p_code: inviteCode.trim().toUpperCase(),
        p_user_id: user!.id,
      })
      if (joinErr) throw joinErr
      alert('Joined class successfully!')
      onComplete()
    } catch (err: any) { setError(err.message || 'Failed to join') }
    finally { setLoading(false) }
  }

  const handleCreateClass = async () => {
    if (!courseName.trim()) { setError('Select or enter a course'); return }
    setLoading(true); setError('')
    try {
      // Find or create course
      let courseId = courses.find(c => c.name === courseName)?.id
      if (!courseId) {
        const { data: newCourse, error: courseErr } = await supabase.from('courses').insert({
          name: courseName.trim(),
          code: courseCode.trim().toUpperCase() || courseName.trim().substring(0, 6).toUpperCase(),
        }).select('id').single()
        if (courseErr) throw courseErr
        courseId = newCourse.id
      }

      // Create class
      const periodName = `${intakeMonth} Intake - Year ${year} - Semester ${semester}`
      const { data: newClass, error: classErr } = await supabase.from('classes').insert({
        name: className.trim() || `${courseName} - ${periodName}`,
        course_name: courseName.trim(),
        course_id: courseId,
        invite_code: generateCode(),
        created_by: user!.id,
      }).select('id').single()
      if (classErr) throw classErr

      // Create enrollment for the class rep
      await supabase.from('class_enrollments').insert({
        user_id: user!.id,
        class_id: newClass.id,
        role: 'class_rep',
      })

      // Create initial academic period
      const { data: period } = await supabase.from('academic_periods').insert({
        class_id: newClass.id,
        name: periodName,
        year,
        semester,
        intake_month: intakeMonth,
        is_active: true,
      }).select('id').single()

      if (period) {
        await supabase.from('class_enrollments').update({ period_id: period.id }).eq('id', user!.id)
      }

      alert('Class created! Add units from the Units screen.')
      onComplete()
    } catch (err: any) { setError(err.message || 'Failed to create class') }
    finally { setLoading(false) }
  }

  const renderStep = () => {
    switch (step) {
      case 0: // Role Selection
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={typography.subtitle}>How are you joining?</div>
            <div style={{ display: 'flex', gap: 12 }}>
              {[
                { value: 'student' as const, label: 'STUDENT', desc: 'Join an existing class with a code', icon: '◈' },
                { value: 'class_rep' as const, label: 'CLASS REP', desc: 'Create a new class and manage it', icon: '◆' },
              ].map(opt => (
                <button key={opt.value} onClick={() => setRole(opt.value)}
                  style={{
                    flex: 1, padding: 24, borderRadius: 2, cursor: 'pointer', textAlign: 'center' as const,
                    background: role === opt.value ? colors.overlaySecondary : colors.backgroundSecondary,
                    border: `1px solid ${role === opt.value ? colors.borderPrimary : colors.borderDefault}`,
                    color: role === opt.value ? colors.primary : colors.textMuted,
                  }}>
                  <div style={{ fontSize: 28, marginBottom: 8 }}>{opt.icon}</div>
                  <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 1.5 }}>{opt.label}</div>
                  <div style={{ fontSize: 11, marginTop: 6, color: colors.textDisabled }}>{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )
      case 1: // Course
        if (role === 'student') {
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={typography.subtitle}>Enter invite code</div>
              <input style={gStyles.input} value={inviteCode} onChange={e => setInviteCode(e.target.value.toUpperCase())}
                placeholder="e.g. ABC123" autoFocus />
              <button style={gStyles.primaryBtn} onClick={handleJoinWithCode} disabled={loading || !inviteCode.trim()}>
                <span style={gStyles.primaryBtnText}>{loading ? 'JOINING...' : 'JOIN CLASS'}</span>
              </button>
            </div>
          )
        }
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={typography.subtitle}>Select your course</div>
            <input style={gStyles.input} placeholder="Search courses..."
              onChange={e => searchCourses(e.target.value)} />
            {searchingCourses && <div style={{ fontSize: 12, color: colors.textMuted }}>Searching...</div>}
            <div style={{ maxHeight: 200, overflow: 'auto' }}>
              {courses.map(c => (
                <button key={c.id} onClick={() => { setCourseName(c.name); setCourseCode(c.code || ''); }}
                  style={{
                    width: '100%', padding: '12px 16px', textAlign: 'left' as const, cursor: 'pointer',
                    background: courseName === c.name ? colors.overlaySecondary : 'transparent',
                    border: `1px solid ${courseName === c.name ? colors.borderPrimary : 'transparent'}`,
                    borderRadius: 2, marginBottom: 4, color: colors.textSecondary, fontSize: 13,
                  }}>
                  <div style={{ fontWeight: 600 }}>{c.name}</div>
                  <div style={{ fontSize: 11, color: colors.textMuted }}>{c.code} · {c.faculty || ''}</div>
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: colors.textMuted, textAlign: 'center' as const }}>— or enter manually —</div>
            <input style={gStyles.input} value={courseName} onChange={e => setCourseName(e.target.value)} placeholder="Course name" />
            <input style={gStyles.input} value={courseCode} onChange={e => setCourseCode(e.target.value)} placeholder="Course code (e.g. MCS)" />
          </div>
        )
      case 2: // Class Setup
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={typography.subtitle}>Class details</div>
            <input style={gStyles.input} value={className} onChange={e => setClassName(e.target.value)}
              placeholder={`Class name (optional, defaults to "${courseName}")`} />
            <div style={{ display: 'flex', gap: 12 }}>
              <div style={{ flex: 1 }}>
                <div style={gStyles.label}>YEAR</div>
                <select style={gStyles.select} value={year} onChange={e => setYear(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5, 6].map(y => <option key={y} value={y}>Year {y}</option>)}
                </select>
              </div>
              <div style={{ flex: 1 }}>
                <div style={gStyles.label}>SEMESTER</div>
                <select style={gStyles.select} value={semester} onChange={e => setSemester(Number(e.target.value))}>
                  {[1, 2, 3].map(s => <option key={s} value={s}>Semester {s}</option>)}
                </select>
              </div>
            </div>
            <div>
              <div style={gStyles.label}>INTAKE MONTH</div>
              <select style={gStyles.select} value={intakeMonth} onChange={e => setIntakeMonth(e.target.value)}>
                {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <button style={gStyles.primaryBtn} onClick={handleCreateClass} disabled={loading || !courseName.trim()}>
              <span style={gStyles.primaryBtnText}>{loading ? 'CREATING...' : 'CREATE CLASS'}</span>
            </button>
          </div>
        )
    }
  }

  return (
    <div style={{ flex: 1, background: colors.background, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ width: '100%', maxWidth: 520, padding: 32 }}>
        <div style={{ marginBottom: 32, textAlign: 'center' as const }}>
          <div style={{ fontSize: 24, fontWeight: 900, color: colors.primary, letterSpacing: 3 }}>SEMESTRA</div>
          <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 4 }}>Get started in a few steps</div>
        </div>
        {/* Progress */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 32 }}>
          {STEPS.map((s, i) => (
            <div key={s} style={{ flex: 1, height: 3, borderRadius: 2, background: i <= step ? colors.primary : colors.borderDefault }} />
          ))}
        </div>
        {error && <div style={{ padding: '12px 16px', background: colors.errorBg, border: `1px solid ${colors.errorBorder}`, borderRadius: 2, color: '#fca5a5', fontSize: 12, marginBottom: 16 }}>{error}</div>}
        {renderStep()}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24 }}>
          {step > 0 && <button onClick={() => setStep(s => s - 1)} style={gStyles.secondaryBtn}><span style={gStyles.secondaryBtnText}>BACK</span></button>}
          <div style={{ flex: 1 }} />
          {step < STEPS.length - 1 && !(step === 1 && role === 'student') && (
            <button onClick={() => setStep(s => s + 1)} style={gStyles.primaryBtn}><span style={gStyles.primaryBtnText}>NEXT</span></button>
          )}
        </div>
        {step === 0 && (
          <div style={{ textAlign: 'center' as const, marginTop: 16 }}>
            <button onClick={onComplete} style={{ background: 'none', border: 'none', color: colors.textMuted, cursor: 'pointer', fontSize: 12 }}>
              Skip for now
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function generateCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { width: '100%', background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none', boxSizing: 'border-box' as const },
  select: { width: '100%', background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none', boxSizing: 'border-box' as const },
  label: { fontSize: 10, fontWeight: 700, letterSpacing: 2.5, textTransform: 'uppercase' as const, color: colors.primary, marginBottom: 6 },
  primaryBtn: { width: '100%', background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
  secondaryBtn: { background: 'transparent', border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 20px', cursor: 'pointer' },
  secondaryBtnText: { ...typography.button, color: colors.textSecondary },
}

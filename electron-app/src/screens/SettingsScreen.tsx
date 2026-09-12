import React, { useEffect, useState, useCallback } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'
import { ArchiveModeService } from '../services/archive-mode-service'
import { SemesterArchiveService } from '../services/semester-archive-service'

interface Props { onNavigate?: (view: string) => void }

export default function SettingsScreen({ onNavigate }: Props) {
  const { user, signOut } = useWindowsAuth()
  const [inviteCode, setInviteCode] = useState('')
  const [aiPersona, setAiPersona] = useState('')
  const [aiMemoryImport, setAiMemoryImport] = useState('')
  const [role, setRole] = useState<string>('student')
  const [className, setClassName] = useState('')
  const [periodName, setPeriodName] = useState('')
  const [periodActive, setPeriodActive] = useState(true)
  const [periods, setPeriods] = useState<any[]>([])
  const [inviteCodeDisplay, setInviteCodeDisplay] = useState('')
  const [classMembers, setClassMembers] = useState<any[]>([])
  const [showMembers, setShowMembers] = useState(false)
  const [semesterLoading, setSemesterLoading] = useState(false)
  const [currentClassId, setCurrentClassId] = useState<string | null>(null)
  const [archivedPeriods, setArchivedPeriods] = useState<any[]>([])

  const loadAcademicInfo = useCallback(async () => {
    if (!user?.id) return
    try {
      // Get enrollment
      const { data: enrollment } = await supabase
        .from('class_enrollments')
        .select('class_id, role, period_id, classes(name, invite_code)')
        .eq('user_id', user.id)
        .single()
      if (!enrollment) return
      setRole(enrollment.role || 'student')
      setCurrentClassId(enrollment.class_id)
      const cls = (enrollment.classes as any)
      setClassName(cls?.name || '')
      setInviteCodeDisplay(cls?.invite_code || '')

      // Get semester status via service
      const status = await SemesterArchiveService.getSemesterStatus(enrollment.class_id)
      if (status.activePeriod) {
        setPeriodName(status.activePeriod.name)
        setPeriodActive(true)
      } else {
        setPeriodName('')
        setPeriodActive(false)
      }
      setArchivedPeriods(status.archivedPeriods)

      // Also get all periods for display
      const { data: allPeriods } = await supabase
        .from('academic_periods')
        .select('*')
        .eq('class_id', enrollment.class_id)
        .order('created_at', { ascending: false })
      setPeriods(allPeriods || [])
    } catch (err) {
      console.error('[Settings] loadAcademicInfo error:', err)
    }
  }, [user?.id])

  useEffect(() => { loadAcademicInfo() }, [loadAcademicInfo])

  const handleEndSemester = async () => {
    if (!confirm('End the current semester? Units will be archived.')) return
    if (!currentClassId || !user?.id) return
    setSemesterLoading(true)
    try {
      const result = await SemesterArchiveService.archiveCurrentSemester(currentClassId, user.id)
      if (result.success) {
        alert(`Semester ended: ${result.archivedPeriodName}`)
      } else {
        alert(result.error || 'Failed to end semester')
      }
      loadAcademicInfo()
    } catch (err: any) { alert(err.message) }
    finally { setSemesterLoading(false) }
  }

  const handleCreateSemester = async () => {
    if (!confirm('Create a new semester? Current semester will be archived.')) return
    if (!currentClassId || !user?.id) return
    setSemesterLoading(true)
    try {
      const result = await SemesterArchiveService.createNextSemester(currentClassId, user.id)
      if (result.success) {
        alert(`New semester created: ${result.period?.name}`)
      } else {
        alert(result.error || 'Failed to create semester')
      }
      loadAcademicInfo()
    } catch (err: any) { alert(err.message) }
    finally { setSemesterLoading(false) }
  }

  const handleEnterArchiveMode = async (period: any) => {
    if (!currentClassId) return
    await ArchiveModeService.enter({
      periodId: period.id,
      periodName: period.name,
      classId: currentClassId,
    })
    alert(`Entered archive mode: ${period.name}`)
    // Navigate to units to see archived content
    onNavigate?.('units')
  }

  const loadMembers = async () => {
    if (!currentClassId) return
    const { data: members } = await supabase
      .from('class_enrollments')
      .select('role, created_at, users(full_name, email)')
      .eq('class_id', currentClassId)
    setClassMembers(members || [])
    setShowMembers(true)
  }

  const copyInviteCode = async () => {
    if (inviteCodeDisplay) { await navigator.clipboard.writeText(inviteCodeDisplay); alert('Invite code copied!') }
  }

  const handleJoinCourse = async () => {
    if (!inviteCode.trim()) { alert('Enter invite code'); return }
    try {
      const { InviteCodeService } = await import('@/lib/invite-code-service')
      if (user?.id) {
        await InviteCodeService.joinWithCode(inviteCode.trim(), user.id)
        const enrolled = await InviteCodeService.getUserClassEnrollments(user.id)
        if (enrolled) {
          await windowsStorage.setSelectedCourse({ id: enrolled.id, name: enrolled.course_name || enrolled.name, code: enrolled.code, course_name: enrolled.course_name })
        }
      }
      alert('Joined course!')
      loadAcademicInfo()
    } catch (err: any) { alert(err?.message) }
  }

  const handleClearCache = async () => { await windowsStorage.clearCache(); alert('Cache cleared') }
  const handleSaveAIPersona = async () => { await windowsStorage.setAIPersona(aiPersona.trim()); alert('AI personality saved') }
  const handleSaveAIMemory = async () => { await windowsStorage.setAIMemoryImport(aiMemoryImport.trim()); alert('Imported memory saved') }
  const copyMemoryPrompt = async () => {
    const prompt = 'Summarize the stable preferences, tone, study habits, goals, and important facts you should remember about me. Return as concise bullet points grouped by: personality, goals, preferences, study habits, and reminders.'
    await navigator.clipboard.writeText(prompt); alert('Memory export prompt copied')
  }

  useEffect(() => { windowsStorage.getAIPersona().then(setAiPersona); windowsStorage.getAIMemoryImport().then(setAiMemoryImport) }, [])

  return (
    <div style={{ flex: 1, background: colors.background, overflow: 'auto' }}>
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 600 }}>
        <div style={{ fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>Settings</div>

        {/* Profile */}
        <div style={gStyles.panel}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 2, background: colors.overlaySecondary, border: `1px solid ${colors.borderSecondary}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, color: colors.primary }}>
              {user?.user_metadata?.full_name?.[0] || user?.email?.[0]?.toUpperCase() || '?'}
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary }}>{user?.user_metadata?.full_name || 'User'}</div>
              <div style={{ fontSize: 12, color: colors.textMuted }}>{user?.email}</div>
              <div style={{ fontSize: 10, color: colors.primary, letterSpacing: 1, marginTop: 2 }}>{role === 'class_rep' ? 'CLASS REP' : 'STUDENT'}</div>
            </div>
          </div>
        </div>

        {/* Class Info */}
        {className && (
          <div style={gStyles.panel}>
            <div style={gStyles.sectionTitle}>CLASS INFO</div>
            <div style={{ fontSize: 13, color: colors.textSecondary, marginBottom: 8 }}>{className}</div>
            {periodName && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <div style={{ width: 8, height: 8, borderRadius: 4, background: periodActive ? colors.success : colors.warning }} />
                <span style={{ fontSize: 12, color: colors.textMuted }}>{periodName}</span>
              </div>
            )}
            {!periodName && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <div style={{ width: 8, height: 8, borderRadius: 4, background: colors.warning }} />
                <span style={{ fontSize: 12, color: colors.textMuted }}>No active semester</span>
              </div>
            )}
            {inviteCodeDisplay && role === 'class_rep' && (
              <button onClick={copyInviteCode} style={{ ...gStyles.secondaryBtn, width: '100%', marginTop: 8 }}>
                <span style={gStyles.secondaryBtnText}>COPY INVITE CODE: {inviteCodeDisplay}</span>
              </button>
            )}
          </div>
        )}

        {/* Semester Lifecycle (Class Reps only) */}
        {role === 'class_rep' && (
          <div style={gStyles.panel}>
            <div style={gStyles.sectionTitle}>SEMESTER MANAGEMENT</div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={handleCreateSemester} disabled={semesterLoading} style={{ ...gStyles.primaryBtn, flex: 1 }}>
                <span style={gStyles.primaryBtnText}>{semesterLoading ? '...' : 'NEW SEMESTER'}</span>
              </button>
              <button onClick={handleEndSemester} disabled={semesterLoading} style={{ ...gStyles.dangerBtn, flex: 1 }}>
                <span style={gStyles.dangerBtnText}>{semesterLoading ? '...' : 'END SEMESTER'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Archived Semesters — visible to ALL users (like mobile) */}
        {archivedPeriods.length > 0 && (
          <div style={gStyles.panel}>
            <div style={gStyles.sectionTitle}>ARCHIVED SEMESTERS</div>
            {archivedPeriods.map(p => (
              <button
                key={p.id}
                onClick={() => handleEnterArchiveMode(p)}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  background: colors.overlayQuaternary,
                  border: `1px solid ${colors.borderLighter}`,
                  borderRadius: 2,
                  marginBottom: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <div style={{ width: 6, height: 6, borderRadius: 3, background: colors.textDisabled }} />
                <span style={{ fontSize: 13, color: colors.textSecondary, flex: 1 }}>{p.name}</span>
                <span style={{ fontSize: 9, color: colors.textDisabled, letterSpacing: 1 }}>VIEW</span>
              </button>
            ))}
          </div>
        )}

        {/* Class Members (Class Reps only) */}
        {role === 'class_rep' && (
          <div style={gStyles.panel}>
            <div style={gStyles.sectionTitle}>CLASS MEMBERS</div>
            {!showMembers ? (
              <button onClick={loadMembers} style={gStyles.secondaryBtn}><span style={gStyles.secondaryBtnText}>VIEW MEMBERS</span></button>
            ) : (
              <div>
                <div style={{ fontSize: 12, color: colors.textMuted, marginBottom: 8 }}>{classMembers.length} members</div>
                {classMembers.map((m, i) => (
                  <div key={i} style={{ padding: '8px 12px', background: colors.overlayQuaternary, borderRadius: 2, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 12, color: colors.textSecondary }}>{(m.users as any)?.full_name || 'Unknown'}</span>
                    <span style={{ fontSize: 9, color: m.role === 'class_rep' ? colors.primary : colors.textDisabled, letterSpacing: 1 }}>{m.role?.toUpperCase()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Join Course */}
        <div style={gStyles.panel}>
          <div style={gStyles.sectionTitle}>JOIN COURSE</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input style={{ ...gStyles.input, flex: 1 }} value={inviteCode} onChange={e => setInviteCode(e.target.value)} placeholder="Enter invite code" />
            <button style={gStyles.primaryBtn} onClick={handleJoinCourse}><span style={gStyles.primaryBtnText}>JOIN</span></button>
          </div>
        </div>

        {/* AI Personality */}
        <div style={gStyles.panel}>
          <div style={gStyles.sectionTitle}>AI PERSONALITY</div>
          <textarea style={{ ...gStyles.input, height: 80, resize: 'vertical' as const }} value={aiPersona} onChange={e => setAiPersona(e.target.value)} placeholder="Describe the AI personality..." />
          <button onClick={handleSaveAIPersona} style={{ ...gStyles.secondaryBtn, marginTop: 8 }}><span style={gStyles.secondaryBtnText}>SAVE PERSONALITY</span></button>
        </div>

        {/* AI Memory */}
        <div style={gStyles.panel}>
          <div style={gStyles.sectionTitle}>IMPORT AI MEMORY</div>
          <textarea style={{ ...gStyles.input, height: 100, resize: 'vertical' as const }} value={aiMemoryImport} onChange={e => setAiMemoryImport(e.target.value)} placeholder="Paste memory summary from another AI..." />
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button onClick={copyMemoryPrompt} style={gStyles.secondaryBtn}><span style={gStyles.secondaryBtnText}>COPY EXPORT PROMPT</span></button>
            <button onClick={handleSaveAIMemory} style={gStyles.primaryBtn}><span style={gStyles.primaryBtnText}>SAVE MEMORY</span></button>
          </div>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button onClick={handleClearCache} style={gStyles.secondaryBtn}><span style={gStyles.secondaryBtnText}>CLEAR CACHE</span></button>
          {onNavigate && <button onClick={() => onNavigate('course-change')} style={gStyles.secondaryBtn}><span style={gStyles.secondaryBtnText}>CHANGE COURSE</span></button>}
          <button onClick={signOut} style={gStyles.dangerBtn}><span style={gStyles.dangerBtnText}>SIGN OUT</span></button>
        </div>
      </div>
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { width: '100%', background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none', boxSizing: 'border-box' as const },
  panel: { display: 'flex', flexDirection: 'column', gap: 10, padding: 16, border: `1px solid ${colors.borderLighter}`, background: colors.backgroundSecondary, borderRadius: 2 },
  sectionTitle: { fontSize: 10, fontWeight: 700, letterSpacing: 2.5, textTransform: 'uppercase' as const, color: colors.primary },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
  secondaryBtn: { background: 'transparent', border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { ...typography.button, color: colors.textSecondary },
  dangerBtn: { background: colors.errorBg, border: `1px solid ${colors.errorBorder}`, borderRadius: 2, padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  dangerBtnText: { ...typography.button, color: '#fca5a5' },
}

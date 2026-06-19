import React, { useCallback, useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { InviteCodeService } from '@/lib/invite-code-service'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

interface Unit {
  id: string
  name: string
  code: string
  description?: string
  created_at: string
  class_id?: string | null
  course_id?: string | null
}

interface SelectedCourse {
  id: string
  name?: string
  code?: string
  course_name?: string
}

interface Props { onUnitPress: (id: string) => void }

export default function UnitsScreen({ onUnitPress }: Props) {
  const { user, isClassRep } = useWindowsAuth()
  const [units, setUnits] = useState<Unit[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newCode, setNewCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [currentClassId, setCurrentClassId] = useState<string | null>(null)
  const [currentClassName, setCurrentClassName] = useState<string>('')

  const loadUnits = useCallback(async () => {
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

      setCurrentClassId(courseId)
      setCurrentClassName(courseName)

      if (!courseId) {
        setUnits([])
        return
      }

      const { data } = await supabase
        .from('units')
        .select('*')
        .or(`class_id.eq.${courseId},course_id.eq.${courseId}`)
        .order('created_at', { ascending: false })

      if (data) setUnits(data as Unit[])
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }, [user?.id])

  useEffect(() => { loadUnits() }, [loadUnits])

  const handleCreate = async () => {
    if (!newName.trim() || !newCode.trim()) { alert('Name and code required'); return }
    if (!currentClassId) { alert('No active class found for this course'); return }
    setSubmitting(true)
    try {
      const { error } = await supabase.from('units').insert({
        name: newName.trim(),
        code: newCode.trim(),
        created_by: user?.id,
        class_id: currentClassId,
        course_id: currentClassId,
      })
      if (error) throw error
      setShowCreate(false); setNewName(''); setNewCode('')
      loadUnits()
    } catch (err: any) { alert(err?.message || 'Failed to create unit') }
    finally { setSubmitting(false) }
  }

  return (
    <div style={{ flex: 1, background: colors.background }}>
      <div style={{ padding: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>Units</div>
          <div style={{ fontSize: 11, color: colors.textDisabled, letterSpacing: 0.8, fontWeight: 600, marginTop: 4 }}>
            {currentClassName ? `${currentClassName.toUpperCase()} · ` : ''}{units.length} UNITS
          </div>
        </div>
        {isClassRep && (
          <button onClick={() => setShowCreate(true)}
            style={{ width: 40, height: 40, borderRadius: 20, background: colors.primary, border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, color: '#000', fontWeight: 700 }}>
            +
          </button>
        )}
      </div>
      <div style={{ overflow: 'auto', flex: 1, padding: '0 20px 20px' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><span className="spinner spinner-lg" /></div>
        ) : units.length === 0 ? (
          <div style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', padding: 20 }}>No units yet</div>
        ) : units.map(unit => (
          <button key={unit.id} onClick={() => onUnitPress(unit.id)}
            style={{
              display: 'flex', alignItems: 'center', width: '100%', border: `1px solid ${colors.borderSecondary}`, borderRadius: 2,
              marginBottom: 8, background: colors.overlayQuaternary, cursor: 'pointer', textAlign: 'left', padding: 0,
            }}>
            <div style={{ width: 56, height: 56, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderRight: `1px solid ${colors.borderTertiary}`, gap: 3 }}>
              <div style={{ fontSize: 8, color: colors.textFaint, fontWeight: 700, letterSpacing: 1.5 }}>CODE</div>
              <div style={{ fontSize: 10, fontWeight: 700, color: colors.primary, letterSpacing: 0.5 }}>{unit.code}</div>
            </div>
            <div style={{ flex: 1, padding: '0 14px' }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: colors.textPrimary }}>{unit.name}</div>
              <div style={{ fontSize: 11, color: colors.textDisabled }}>{unit.code}</div>
            </div>
            <div style={{ fontSize: 20, color: colors.textFaint, fontWeight: 300, paddingRight: 16 }}>→</div>
          </button>
        ))}
      </div>

      {showCreate && (
        <div style={gStyles.modalOverlay} onClick={() => setShowCreate(false)}>
          <div style={gStyles.modalContent} onClick={e => e.stopPropagation()}>
            <div style={gStyles.modalTitle}>Create Unit</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input style={gStyles.input} value={newName} onChange={e => setNewName(e.target.value)} placeholder="Unit name" />
              <input style={gStyles.input} value={newCode} onChange={e => setNewCode(e.target.value)} placeholder="Unit code (e.g. CS101)" />
              <button style={gStyles.primaryBtn} onClick={handleCreate} disabled={submitting}>
                {submitting ? <span className="spinner" /> : <span style={gStyles.primaryBtnText}>CREATE</span>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  modalOverlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  modalContent: { background: colors.backgroundTertiary, border: `1px solid ${colors.borderSecondary}`, padding: 24, width: '90%', maxWidth: 480 },
  modalTitle: { fontSize: 18, fontWeight: 700, color: colors.textPrimary, marginBottom: 16, textAlign: 'center' },
  input: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
}

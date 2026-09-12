import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { InviteCodeService } from '@/lib/invite-code-service'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'
import { ArchiveModeService, ArchiveMode } from '../services/archive-mode-service'

interface Unit {
  id: string
  name: string
  code: string
  description?: string
  created_at: string
  class_id?: string | null
  course_id?: string | null
}

interface CourseOption {
  id: string
  name?: string
  course_name?: string
  code?: string
}

interface SelectedCourse {
  id: string
  name?: string
  code?: string
  course_name?: string
}

interface Props { onUnitPress: (id: string) => void; onNavigate?: (view: string) => void }

const panelCard: React.CSSProperties = {
  border: `1px solid ${colors.borderSecondary}`,
  borderRadius: 16,
  padding: '14px 16px',
  background: 'rgba(255,255,255,0.03)',
}

const panelLabel: React.CSSProperties = {
  fontSize: 10,
  color: colors.textDisabled,
  letterSpacing: 1.4,
  textTransform: 'uppercase',
  fontWeight: 700,
  marginBottom: 6,
}

const panelValue: React.CSSProperties = {
  fontSize: 14,
  color: colors.textPrimary,
  fontWeight: 700,
  lineHeight: 1.35,
}

export default function UnitsScreen({ onUnitPress, onNavigate }: Props) {
  const { user, isClassRep } = useWindowsAuth()
  const [units, setUnits] = useState<Unit[]>([])
  const [courses, setCourses] = useState<CourseOption[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingCourses, setLoadingCourses] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newCode, setNewCode] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [currentClassId, setCurrentClassId] = useState<string | null>(null)
  const [currentClassName, setCurrentClassName] = useState<string>('')
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all')
  const [archiveMode, setArchiveMode] = useState<ArchiveMode | null>(null)

  const loadArchiveMode = useCallback(async () => {
    const mode = await ArchiveModeService.get()
    setArchiveMode(mode)
  }, [])

  useEffect(() => { loadArchiveMode() }, [loadArchiveMode])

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
      setSelectedCourseId(courseId || 'all')

      if (!courseId) {
        setUnits([])
        return
      }

      // Check archive mode
      const mode = await ArchiveModeService.get()

      let query = supabase.from('units').select('*')

      if (mode) {
        // In archive mode: show units from the archived period
        query = query.eq('period_id', mode.periodId)
      } else {
        // Normal mode: show units for this class
        query = query.or(`class_id.eq.${courseId},course_id.eq.${courseId}`)
      }

      const { data } = await query.order('created_at', { ascending: false })

      if (data) setUnits(data as Unit[])
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  const exitArchiveMode = useCallback(async () => {
    await ArchiveModeService.exit()
    setArchiveMode(null)
    windowsStorage.clearCache().catch(() => {})
    loadUnits()
  }, [loadUnits])

  const loadCourses = useCallback(async () => {
    try {
      setLoadingCourses(true)
      const { data } = await supabase
        .from('classes')
        .select('id, name, course_name, code')
        .order('course_name', { ascending: true })

      if (data) setCourses(data as CourseOption[])
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingCourses(false)
    }
  }, [])

  useEffect(() => {
    loadCourses()
    loadUnits()
  }, [loadCourses, loadUnits])

  useEffect(() => {
    if (!selectedCourseId || selectedCourseId === 'all') {
      loadUnits()
      return
    }

    const activeCourse = courses.find(course => course.id === selectedCourseId)
    if (!activeCourse) return

    setCurrentClassId(activeCourse.id)
    setCurrentClassName(activeCourse.course_name || activeCourse.name || 'Selected course')

    let alive = true
    ;(async () => {
      try {
        setLoading(true)
        const { data } = await supabase
          .from('units')
          .select('*')
          .or(`class_id.eq.${activeCourse.id},course_id.eq.${activeCourse.id}`)
          .order('created_at', { ascending: false })

        if (alive && data) setUnits(data as Unit[])
      } catch (err) {
        console.error(err)
      } finally {
        if (alive) setLoading(false)
      }
    })()

    return () => { alive = false }
  }, [courses, loadUnits, selectedCourseId])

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
      setShowCreate(false)
      setNewName('')
      setNewCode('')
      loadUnits()
    } catch (err: any) {
      alert(err?.message || 'Failed to create unit')
    } finally {
      setSubmitting(false)
    }
  }

  const summary = useMemo(() => {
    return [
      { label: 'Current class', value: currentClassName || 'None selected' },
      { label: 'Units', value: units.length === 1 ? '1 unit' : `${units.length} units` },
    ]
  }, [currentClassName, units.length])

  const filteredUnits = useMemo(() => {
    if (selectedCourseId === 'all') return units
    return units.filter(unit => unit.course_id === selectedCourseId || unit.class_id === selectedCourseId)
  }, [selectedCourseId, units])

  return (
    <div style={{
      flex: 1,
      background: `linear-gradient(180deg, ${colors.background} 0%, ${colors.backgroundTertiary} 100%)`,
      display: 'flex',
      flexDirection: 'column',
    }}>
      <div style={{
        padding: '24px 20px 16px',
        borderBottom: `1px solid ${colors.borderTertiary}`,
        background: 'rgba(0,0,0,0.18)',
        backdropFilter: 'blur(14px)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, color: colors.textDisabled, letterSpacing: 1.8, fontWeight: 700, textTransform: 'uppercase' }}>
              Academic Units
            </div>
            <div style={{ fontSize: 28, fontWeight: 800, color: colors.textPrimary, marginTop: 6, lineHeight: 1.1 }}>
              Units
            </div>
            <div style={{ fontSize: 12, color: colors.textDisabled, marginTop: 8, lineHeight: 1.55, maxWidth: 560 }}>
              {archiveMode
                ? `${archiveMode.periodName} — Read-only archive`
                : currentClassName
                  ? `${currentClassName} is loaded. Open a unit to view content, announcements, and study material.`
                  : 'Select a class to view its units.'}
            </div>
          </div>

          {archiveMode ? (
            <button
              onClick={exitArchiveMode}
              style={{
                padding: '8px 16px',
                background: colors.warning,
                border: 'none',
                borderRadius: 2,
                cursor: 'pointer',
                fontSize: 10,
                fontWeight: 800,
                color: '#000',
                letterSpacing: 1.5,
              }}
            >
              EXIT ARCHIVE
            </button>
          ) : isClassRep ? (
            <button
              onClick={() => setShowCreate(true)}
              style={{
                minWidth: 44,
                height: 44,
                borderRadius: 14,
                background: colors.primary,
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 22,
                color: '#000',
                fontWeight: 800,
                boxShadow: '0 10px 24px rgba(0,0,0,0.28)',
              }}
            >
              +
            </button>
          ) : null}
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: 12,
          marginTop: 18,
        }}>
          {summary.map((item) => (
            <div key={item.label} style={panelCard}>
              <div style={panelLabel}>{item.label}</div>
              <div style={panelValue}>{item.value}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12, marginTop: 16 }}>
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 10, color: colors.textDisabled, letterSpacing: 1.4, fontWeight: 700, textTransform: 'uppercase' }}>
              Course filter
            </div>
            <select
              value={selectedCourseId}
              onChange={e => setSelectedCourseId(e.target.value)}
              style={{
                width: '100%',
                background: colors.backgroundSecondary,
                color: colors.textPrimary,
                border: `1px solid ${colors.borderDefault}`,
                borderRadius: 12,
                padding: '12px 14px',
                outline: 'none',
                fontSize: 14,
              }}
            >
              <option value="all">All courses</option>
              {courses.map(course => (
                <option key={course.id} value={course.id}>
                  {course.course_name || course.name || 'Course'}{course.code ? ` • ${course.code}` : ''}
                </option>
              ))}
            </select>
          </div>
          {loadingCourses && (
            <div style={{ fontSize: 12, color: colors.textDisabled }}>
              Loading course options...
            </div>
          )}
        </div>
      </div>

      <div style={{ overflow: 'auto', flex: 1, padding: 20 }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}>
            <span className="spinner spinner-lg" />
          </div>
        ) : filteredUnits.length === 0 ? (
          <div style={{
            border: `1px dashed ${colors.borderSecondary}`,
            borderRadius: 18,
            padding: 28,
            textAlign: 'center',
            color: colors.textMuted,
            background: colors.overlayQuaternary,
          }}>
            <div style={{ fontSize: 16, color: colors.textPrimary, fontWeight: 700, marginBottom: 8 }}>
              No units yet
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.6, maxWidth: 420, margin: '0 auto' }}>
              {isClassRep
                ? 'Create the first unit to start organizing announcements, materials, and student access.'
                : 'Your class has no active units yet. They will appear here once added.'}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {filteredUnits.map(unit => (
              <button
                key={unit.id}
                onClick={() => onUnitPress(unit.id)}
                style={{
                  display: 'flex',
                  alignItems: 'stretch',
                  width: '100%',
                  border: `1px solid ${colors.borderSecondary}`,
                  borderRadius: 18,
                  background: colors.overlayQuaternary,
                  cursor: 'pointer',
                  textAlign: 'left',
                  padding: 0,
                  overflow: 'hidden',
                  minHeight: 86,
                  boxShadow: '0 8px 20px rgba(0,0,0,0.12)',
                }}
              >
                <div style={{
                  width: 82,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRight: `1px solid ${colors.borderTertiary}`,
                  gap: 4,
                  background: 'rgba(16,185,129,0.05)',
                }}>
                  <div style={{ fontSize: 8, color: colors.textFaint, fontWeight: 700, letterSpacing: 1.5 }}>UNIT</div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: colors.primary, letterSpacing: 0.8, padding: '0 8px', textAlign: 'center' }}>
                    {unit.code}
                  </div>
                </div>

                <div style={{ flex: 1, padding: '16px 16px 14px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary, lineHeight: 1.25 }}>
                    {unit.name}
                  </div>
                  <div style={{ fontSize: 11, color: colors.textDisabled }}>
                    Tap to open the unit workspace
                  </div>
                </div>

                <div style={{
                  fontSize: 20,
                  color: colors.textFaint,
                  fontWeight: 300,
                  padding: '0 16px',
                  display: 'flex',
                  alignItems: 'center',
                }}>
                  {'->'}
                </div>
              </button>
            ))}
          </div>
        )}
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


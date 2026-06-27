import React, { useCallback, useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { ExamPrepService } from '@/lib/exam-prep-service'
import { useWindowsAuth } from '../contexts/AuthContext'
import { InviteCodeService } from '@/lib/invite-code-service'
import { windowsStorage } from '../services/electron-storage'

interface Exam { id: string; unit_id: string; title: string; description?: string; exam_type: string; duration_minutes?: number; total_marks?: number; }
interface PracticeQuestion { id: string; question: string; options: string[]; correct_answer: string }

export default function ExamPrepScreen() {
  const { user } = useWindowsAuth()
  const [exams, setExams] = useState<Exam[]>([])
  const [units, setUnits] = useState<{ id: string; name: string; code: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [selectedUnitId, setSelectedUnitId] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newType, setNewType] = useState<'midterm' | 'final' | 'cat' | 'quiz'>('quiz')
  const [newDuration, setNewDuration] = useState('30')
  const [submitting, setSubmitting] = useState(false)

  const [questions, setQuestions] = useState<PracticeQuestion[]>([])
  const [currentQ, setCurrentQ] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const [showResult, setShowResult] = useState(false)
  const [practiceMode, setPracticeMode] = useState<{ examId: string; title: string } | null>(null)
  const [timeLeft, setTimeLeft] = useState(0)
  const [currentCourseName, setCurrentCourseName] = useState('')
  const [currentCourseId, setCurrentCourseId] = useState<string | null>(null)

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

      setCurrentCourseId(courseId)
      setCurrentCourseName(courseName)

      let examsQuery = supabase.from('exams').select('*').order('created_at', { ascending: false })
      let unitsQuery = supabase.from('units').select('id, name, code').order('code')

      if (courseId) {
        examsQuery = examsQuery.or(`course_id.eq.${courseId},class_id.eq.${courseId}`)
        unitsQuery = unitsQuery.or(`course_id.eq.${courseId},class_id.eq.${courseId}`)
      }

      const [{ data: examData }, { data: unitData }] = await Promise.all([examsQuery, unitsQuery])
      if (examData) setExams(examData as Exam[])
      if (unitData) setUnits(unitData as any)
      setLoading(false)
    }

    load()
  }, [])

  useEffect(() => {
    if (!practiceMode || timeLeft <= 0) return
    const t = setInterval(() => setTimeLeft(p => p - 1), 1000)
    return () => clearInterval(t)
  }, [practiceMode, timeLeft])

  useEffect(() => {
    if (timeLeft <= 0 && practiceMode && questions.length > 0) {
      setShowResult(true)
    }
  }, [timeLeft, practiceMode, questions.length])

  const handleCreate = async () => {
    if (!newTitle.trim() || !selectedUnitId) { alert('Title and unit required'); return }
    setSubmitting(true)
    try {
      await supabase.from('exams').insert({
        unit_id: selectedUnitId,
        course_id: currentCourseId,
        title: newTitle.trim(), description: newDescription.trim(),
        exam_type: newType, duration_minutes: parseInt(newDuration) || 30, created_by: user?.id,
      })
      setShowCreate(false); setNewTitle(''); setSelectedUnitId('')
      let refreshQuery = supabase.from('exams').select('*').order('created_at', { ascending: false })
      if (currentCourseId) refreshQuery = refreshQuery.or(`course_id.eq.${currentCourseId},class_id.eq.${currentCourseId}`)
      const { data } = await refreshQuery
      if (data) setExams(data as Exam[])
    } catch (err: any) { alert(err?.message) }
    finally { setSubmitting(false) }
  }

  const startPractice = async (exam: Exam) => {
    try {
      await ExamPrepService.generatePracticeQuestionsFromFiles(exam.unit_id, exam.id, user?.id || '', {})
      const { data: qs } = await supabase.from('practice_questions').select('*').eq('exam_id', exam.id)
      if (qs && qs.length > 0) {
        setQuestions(qs as PracticeQuestion[]); setCurrentQ(0); setScore(0); setShowResult(false)
        setSelectedAnswer(null); setTimeLeft((exam.duration_minutes || 30) * 60)
        setPracticeMode({ examId: exam.id, title: exam.title })
      } else { alert('No questions generated') }
    } catch (err: any) { alert(err?.message) }
  }

  const handleAnswer = () => {
    if (!selectedAnswer) return
    if (selectedAnswer === questions[currentQ].correct_answer) setScore(s => s + 1)
    if (currentQ < questions.length - 1) { setCurrentQ(i => i + 1); setSelectedAnswer(null) }
    else setShowResult(true)
  }

  if (practiceMode) {
    const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`

    if (showResult) {
      const pct = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0
      return (
        <div style={{ flex: 1, background: colors.background, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 24, fontWeight: 900, color: colors.textPrimary }}>Results</div>
            <div style={{ fontSize: 48, fontWeight: 900, color: colors.primary, marginTop: 16, marginBottom: 16 }}>{score}/{questions.length}</div>
            <div style={{ fontSize: 14, color: colors.textMuted }}>{pct}% correct</div>
            <button style={gStyles.primaryBtn} onClick={() => setPracticeMode(null)}><span style={gStyles.primaryBtnText}>DONE</span></button>
          </div>
        </div>
      )
    }

    const q = questions[currentQ]
    return (
      <div style={{ flex: 1, background: colors.background, display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${colors.borderTertiary}` }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: colors.textPrimary }}>{practiceMode.title}</span>
          <span style={{ fontSize: 13, color: timeLeft < 60 ? colors.error : colors.textMuted }}>{formatTime(timeLeft)}</span>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 600 }}>
            <div style={{ ...typography.micro, color: colors.primary, marginBottom: 8 }}>QUESTION {currentQ + 1} OF {questions.length}</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: colors.textPrimary, marginBottom: 20, lineHeight: '26px' }}>{q?.question}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {q?.options?.map((opt, i) => (
                <button key={i} onClick={() => setSelectedAnswer(opt)}
                  style={{
                    padding: '14px 16px', border: `1px solid ${selectedAnswer === opt ? colors.borderPrimary : colors.borderDefault}`,
                    background: selectedAnswer === opt ? colors.overlaySecondary : colors.backgroundSecondary,
                    borderRadius: 2, cursor: 'pointer', textAlign: 'left', color: colors.textPrimary, fontSize: 14,
                  }}>
                  {opt}
                </button>
              ))}
            </div>
            <button style={{ ...gStyles.primaryBtn, marginTop: 20, width: '100%' }} onClick={handleAnswer} disabled={!selectedAnswer}>
              <span style={gStyles.primaryBtnText}>{currentQ < questions.length - 1 ? 'NEXT' : 'FINISH'}</span>
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ flex: 1, background: colors.background }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px' }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>Exam Prep</div>
          <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 4 }}>
            {currentCourseName ? `${currentCourseName.toUpperCase()} · ` : ''}{exams.length} EXAMS
          </div>
        </div>
        <button onClick={() => setShowCreate(true)}
          style={{ background: colors.primary, border: 'none', borderRadius: 2, padding: '8px 16px', cursor: 'pointer', color: '#000', fontSize: 11, fontWeight: 800, letterSpacing: 1 }}>
          + NEW
        </button>
      </div>
      <div style={{ overflow: 'auto', flex: 1, padding: '0 20px 20px' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><span className="spinner spinner-lg" /></div>
        ) : exams.length === 0 ? (
          <div style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', padding: 20 }}>No exams yet</div>
        ) : exams.map(exam => (
          <div key={exam.id} style={{ background: colors.backgroundSecondary, border: `1px solid ${colors.borderLighter}`, borderRadius: 2, padding: 16, marginBottom: 8 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: colors.textPrimary }}>{exam.title}</div>
            <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 4 }}>{exam.exam_type} · {exam.duration_minutes}min</div>
            <button onClick={() => startPractice(exam)} style={{ ...gStyles.primaryBtn, marginTop: 12 }}>
              <span style={gStyles.primaryBtnText}>START</span>
            </button>
          </div>
        ))}
      </div>

      {showCreate && (
        <div style={gStyles.modalOverlay} onClick={() => setShowCreate(false)}>
          <div style={gStyles.modalContent} onClick={e => e.stopPropagation()}>
            <div style={gStyles.modalTitle}>Create Exam</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input style={gStyles.input} value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Exam title" />
              <input style={gStyles.input} value={newDescription} onChange={e => setNewDescription(e.target.value)} placeholder="Description" />
              <select style={gStyles.input} value={selectedUnitId} onChange={e => setSelectedUnitId(e.target.value)}>
                <option value="">Select unit</option>
                {units.map(u => <option key={u.id} value={u.id}>{u.name} ({u.code})</option>)}
              </select>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['quiz', 'cat', 'midterm', 'final'] as const).map(t => (
                  <button key={t} onClick={() => setNewType(t)}
                    style={{ flex: 1, padding: '8px', border: `1px solid ${newType === t ? colors.borderPrimary : colors.borderDefault}`, background: newType === t ? colors.overlaySecondary : 'transparent', borderRadius: 2, cursor: 'pointer', color: colors.textPrimary, fontSize: 10, fontWeight: 700 }}>
                    {t.toUpperCase()}
                  </button>
                ))}
              </div>
              <input style={gStyles.input} type="number" value={newDuration} onChange={e => setNewDuration(e.target.value)} placeholder="Duration (minutes)" />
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
  input: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
  modalOverlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  modalContent: { background: colors.backgroundTertiary, border: `1px solid ${colors.borderSecondary}`, padding: 24, width: '90%', maxWidth: 480 },
  modalTitle: { fontSize: 18, fontWeight: 700, color: colors.textPrimary, marginBottom: 16, textAlign: 'center' },
}

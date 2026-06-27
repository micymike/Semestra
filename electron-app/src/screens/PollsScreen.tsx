import React, { useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'
import { InviteCodeService } from '@/lib/invite-code-service'
import { windowsStorage } from '../services/electron-storage'

interface Poll { id: string; question: string; options: string[]; created_by: string; created_at: string; }
export default function PollsScreen() {
  const { user } = useWindowsAuth()
  const [polls, setPolls] = useState<Poll[]>([])
  const [votes, setVotes] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [newQuestion, setNewQuestion] = useState('')
  const [newOptions, setNewOptions] = useState<string[]>(['', ''])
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

      let pollQuery = supabase.from('polls').select('*').order('created_at', { ascending: false })
      if (courseId) pollQuery = pollQuery.eq('course_id', courseId)
      const [{ data: pollData }, { data: voteData }] = await Promise.all([
        pollQuery,
        supabase.from('poll_votes').select('poll_id, option').eq('user_id', user?.id || ''),
      ])
      if (pollData) setPolls(pollData as Poll[])
      if (voteData) setVotes(Object.fromEntries(voteData.map((v: any) => [v.poll_id, v.option])))
      setLoading(false)
    }
    load()
  }, [user?.id])

  const handleVote = async (pollId: string, option: string) => {
    if (votes[pollId]) return
    await supabase.from('poll_votes').insert({ poll_id: pollId, option, user_id: user?.id })
    setVotes(v => ({ ...v, [pollId]: option }))
  }

  const handleCreate = async () => {
    if (!newQuestion.trim() || newOptions.filter(o => o.trim()).length < 2) { alert('Question and at least 2 options required'); return }
    try {
      await supabase.from('polls').insert({
        question: newQuestion.trim(),
        options: newOptions.filter(o => o.trim()),
        created_by: user?.id,
        course_id: currentCourseId,
      })
      setShowCreate(false); setNewQuestion(''); setNewOptions(['', ''])
      let refreshQuery = supabase.from('polls').select('*').order('created_at', { ascending: false })
      if (currentCourseId) refreshQuery = refreshQuery.eq('course_id', currentCourseId)
      const { data } = await refreshQuery
      if (data) setPolls(data as Poll[])
    } catch (err: any) { alert(err?.message) }
  }

  const addOption = () => setNewOptions(o => [...o, ''])

  const getVoteCount = (pollId: string) => {
    const count = Object.entries(votes).filter(([pid]) => pid === pollId).length
    return count
  }

  return (
    <div style={{ flex: 1, background: colors.background }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px' }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>Polls</div>
          <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 4 }}>
            {currentCourseName ? `${currentCourseName.toUpperCase()} · ` : ''}{polls.length} POLLS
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
        ) : polls.length === 0 ? (
          <div style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', padding: 20 }}>No polls yet</div>
        ) : polls.map(poll => {
          const voted = votes[poll.id]
          return (
            <div key={poll.id} style={{ background: colors.backgroundSecondary, border: `1px solid ${colors.borderLighter}`, borderRadius: 2, padding: 16, marginBottom: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>{poll.question}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {poll.options.map((opt, i) => {
                  const selected = voted === opt
                  return (
                    <button key={i} onClick={() => handleVote(poll.id, opt)}
                      style={{
                        padding: '12px 14px', border: `1px solid ${selected ? colors.borderPrimary : colors.borderDefault}`,
                        background: selected ? colors.overlaySecondary : colors.background,
                        borderRadius: 2, cursor: voted ? 'default' : 'pointer', textAlign: 'left' as const,
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      }}>
                      <span style={{ fontSize: 13, color: selected ? colors.primary : colors.textSecondary }}>{opt}</span>
                      {selected && <span style={{ fontSize: 11, color: colors.primary }}>✓</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      {showCreate && (
        <div style={gStyles.modalOverlay} onClick={() => setShowCreate(false)}>
          <div style={gStyles.modalContent} onClick={e => e.stopPropagation()}>
            <div style={gStyles.modalTitle}>Create Poll</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input style={gStyles.input} value={newQuestion} onChange={e => setNewQuestion(e.target.value)} placeholder="Question" />
              {newOptions.map((opt, i) => (
                <input key={i} style={gStyles.input} value={opt} onChange={e => {
                  const copy = [...newOptions]; copy[i] = e.target.value; setNewOptions(copy)
                }} placeholder={`Option ${i + 1}`} />
              ))}
              <button style={gStyles.secondaryBtn} onClick={addOption}><span style={gStyles.secondaryBtnText}>+ ADD OPTION</span></button>
              <button style={gStyles.primaryBtn} onClick={handleCreate}><span style={gStyles.primaryBtnText}>CREATE</span></button>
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
  secondaryBtn: { background: 'transparent', border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { ...typography.button, color: colors.textSecondary },
  modalOverlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  modalContent: { background: colors.backgroundTertiary, border: `1px solid ${colors.borderSecondary}`, padding: 24, width: '90%', maxWidth: 480 },
  modalTitle: { fontSize: 18, fontWeight: 700, color: colors.textPrimary, marginBottom: 16, textAlign: 'center' },
}

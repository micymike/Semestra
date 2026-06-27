import React, { useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

interface Props { onNavigate?: (view: string) => void }

export default function SettingsScreen({ onNavigate }: Props) {
  const { user, signOut } = useWindowsAuth()
  const [inviteCode, setInviteCode] = useState('')
  const [aiPersona, setAiPersona] = useState('')
  const [aiMemoryImport, setAiMemoryImport] = useState('')

  useEffect(() => {
    windowsStorage.getAIPersona().then(setAiPersona)
    windowsStorage.getAIMemoryImport().then(setAiMemoryImport)
  }, [])

  const handleJoinCourse = async () => {
    if (!inviteCode.trim()) { alert('Enter invite code'); return }
    try {
      const { InviteCodeService } = await import('@/lib/invite-code-service')
      if (user?.id) {
        await InviteCodeService.joinWithCode(inviteCode.trim(), user.id)
        const enrolled = await InviteCodeService.getUserClassEnrollments(user.id)
        if (enrolled) {
          await windowsStorage.setSelectedCourse({
            id: enrolled.id,
            name: enrolled.course_name || enrolled.name,
            code: enrolled.code,
            course_name: enrolled.course_name,
          })
        }
      }
      alert('Joined course!')
    } catch (err: any) { alert(err?.message) }
  }

  const handleClearCache = async () => {
    await windowsStorage.clearCache()
    alert('Cache cleared')
  }

  const handleSaveAIPersona = async () => {
    await windowsStorage.setAIPersona(aiPersona.trim())
    alert('AI personality saved')
  }

  const handleSaveAIMemory = async () => {
    await windowsStorage.setAIMemoryImport(aiMemoryImport.trim())
    alert('Imported memory saved')
  }

  const copyMemoryPrompt = async () => {
    const prompt = [
      'Copy the block below into your current AI so it can summarize the memory back into Semestra.',
      '',
      'SEMESTRA AI MEMORY EXPORT PROMPT:',
      'Summarize the stable preferences, tone, study habits, goals, and important facts you should remember about me.',
      'Return the result as concise bullet points grouped by: personality, goals, preferences, study habits, and reminders.',
      'Do not include sensitive private data unless it is clearly useful for long-term assistance.',
      '',
      'Then paste that summary back into Semestra in the import box.',
    ].join('\n')
    await navigator.clipboard.writeText(prompt)
    alert('Memory export prompt copied')
  }

  return (
    <div style={{ flex: 1, background: colors.background }}>
      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>Settings</div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: colors.backgroundSecondary, border: `1px solid ${colors.borderLighter}`, borderRadius: 2, padding: 16 }}>
          <div style={{ width: 44, height: 44, borderRadius: 2, background: colors.overlaySecondary, border: `1px solid ${colors.borderSecondary}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, color: colors.primary }}>
            {user?.user_metadata?.full_name?.[0] || user?.email?.[0]?.toUpperCase() || '?'}
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: colors.textPrimary }}>{user?.user_metadata?.full_name || 'User'}</div>
            <div style={{ fontSize: 12, color: colors.textMuted }}>{user?.email}</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ ...typography.micro, color: colors.primary }}>JOIN COURSE</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input style={gStyles.input} value={inviteCode} onChange={e => setInviteCode(e.target.value)} placeholder="Enter invite code" />
            <button style={gStyles.primaryBtn} onClick={handleJoinCourse}>
              <span style={gStyles.primaryBtnText}>JOIN</span>
            </button>
          </div>
        </div>

        <div style={gStyles.panel}>
          <div style={{ ...typography.micro, color: colors.primary, marginBottom: 10 }}>AI PERSONALITY</div>
          <div style={{ fontSize: 12, color: colors.textMuted, lineHeight: '18px', marginBottom: 10 }}>
            Tell Semestra how you want the assistant to behave. Example: “Be concise, friendly, and explain things like a patient tutor.”
          </div>
          <textarea
            style={{ ...gStyles.textArea, height: 96 }}
            value={aiPersona}
            onChange={e => setAiPersona(e.target.value)}
            placeholder="Describe the AI personality, tone, and behavior..."
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button style={gStyles.secondaryBtn} onClick={handleSaveAIPersona}>
              <span style={gStyles.secondaryBtnText}>SAVE PERSONALITY</span>
            </button>
          </div>
        </div>

        <div style={gStyles.panel}>
          <div style={{ ...typography.micro, color: colors.primary, marginBottom: 10 }}>IMPORT AI MEMORY</div>
          <div style={{ fontSize: 12, color: colors.textMuted, lineHeight: '18px', marginBottom: 10 }}>
            Paste a summary exported from another AI chat. We’ll store it as a memory hint for Semestra AI.
          </div>
          <textarea
            style={{ ...gStyles.textArea, height: 120 }}
            value={aiMemoryImport}
            onChange={e => setAiMemoryImport(e.target.value)}
            placeholder="Paste memory summary from another AI here..."
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button style={gStyles.secondaryBtn} onClick={copyMemoryPrompt}>
              <span style={gStyles.secondaryBtnText}>COPY EXPORT PROMPT</span>
            </button>
            <button style={gStyles.primaryBtn} onClick={handleSaveAIMemory}>
              <span style={gStyles.primaryBtnText}>SAVE MEMORY</span>
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button style={gStyles.secondaryBtn} onClick={handleClearCache}>
            <span style={gStyles.secondaryBtnText}>CLEAR CACHE</span>
          </button>
          {onNavigate && (
            <button style={gStyles.secondaryBtn} onClick={() => onNavigate('course-change')}>
              <span style={gStyles.secondaryBtnText}>CHANGE COURSE</span>
            </button>
          )}
          <button style={gStyles.dangerBtn} onClick={signOut}>
            <span style={gStyles.dangerBtnText}>SIGN OUT</span>
          </button>
        </div>
      </div>
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { flex: 1, background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  textArea: { width: '100%', background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none', resize: 'vertical' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
  secondaryBtn: { background: 'transparent', border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  secondaryBtnText: { ...typography.button, color: colors.textSecondary },
  dangerBtn: { background: colors.errorBg, border: `1px solid ${colors.errorBorder}`, borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  dangerBtnText: { ...typography.button, color: '#fca5a5' },
  panel: { display: 'flex', flexDirection: 'column', gap: 8, padding: 16, border: `1px solid ${colors.borderLighter}`, background: colors.backgroundSecondary, borderRadius: 2 },
}

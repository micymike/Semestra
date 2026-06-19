import React, { useCallback, useEffect, useRef, useState } from 'react'
import { colors, typography } from '../theme'
import { queryAI } from '@/lib/simple-free-ai'
import { aiTutorTools } from '@/lib/ai-tutor-tools'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

interface ChatMessage { id: string; role: 'user' | 'assistant'; content: string; timestamp: Date }

export default function AITutorScreen() {
  const { user } = useWindowsAuth()
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: '0', role: 'assistant', content: "Hello! I'm your AI tutor. Ask me anything about your studies, or use /thinking, /agents, or /human for specialized modes.", timestamp: new Date() },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState<'general' | 'thinking' | 'agents' | 'human'>('general')
  const [currentCourseName, setCurrentCourseName] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [messages])

  useEffect(() => {
    const loadState = async () => {
      const cachedCourse = await windowsStorage.getSelectedCourse<{ name?: string; course_name?: string }>()
      setCurrentCourseName(cachedCourse?.name || cachedCourse?.course_name || '')

      if (user?.id) {
        const cachedMessages = await windowsStorage.getData<ChatMessage[]>(`ai_tutor_messages_${user.id}`)
        if (cachedMessages && Array.isArray(cachedMessages)) {
          setMessages(
            cachedMessages.map((msg) => ({
              ...msg,
              timestamp: new Date(msg.timestamp),
            })),
          )
        }
      }
    }

    loadState()
  }, [user?.id])

  useEffect(() => {
    if (!user?.id || messages.length === 0) return
    windowsStorage.saveData(`ai_tutor_messages_${user.id}`, messages).catch(() => {})
  }, [messages, user?.id])

  const handleSend = useCallback(async () => {
    if (!input.trim() || loading) return
    const userMsg: ChatMessage = { id: Date.now().toString(), role: 'user', content: input.trim(), timestamp: new Date() }
    setMessages(prev => [...prev, userMsg])
    setInput('')
    setLoading(true)
    try {
      let response = ''
      if (input.startsWith('/thinking')) {
        response = await aiTutorTools.handleThinking(input.replace('/thinking', '').trim(), {})
      } else if (input.startsWith('/agents')) {
        response = await aiTutorTools.handleAgents(input.replace('/agents', '').trim(), {})
      } else if (input.startsWith('/human')) {
        response = await aiTutorTools.handleHuman(input.replace('/human', '').trim(), {})
      } else {
        response = await queryAI(input.trim())
      }
      setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'assistant', content: response || 'No response generated.', timestamp: new Date() }])
    } catch (err: any) {
      setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'assistant', content: `Error: ${err?.message || 'Failed to get response'}`, timestamp: new Date() }])
    } finally { setLoading(false) }
  }, [input, loading])

  const setModeAndInput = (m: typeof mode) => {
    setMode(m)
    if (m === 'thinking') setInput('/thinking ')
    else if (m === 'agents') setInput('/agents ')
    else if (m === 'human') setInput('/human ')
  }

  const quickPrompts = ['Generate flashcards for this topic', 'Deep analysis of my notes', 'Multi-agent report']

  return (
    <div style={{ flex: 1, minHeight: 0, background: colors.background, display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px 20px', borderBottom: `1px solid ${colors.borderTertiary}` }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: colors.textPrimary }}>AI Tutor</div>
        <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 4 }}>
          {currentCourseName ? `${currentCourseName.toUpperCase()} · ` : ''}ASK, THINK, OR SUMMARIZE
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          {(['general', 'thinking', 'agents', 'human'] as const).map(m => (
            <button key={m} onClick={() => setModeAndInput(m)}
              style={{
                padding: '6px 14px', borderRadius: 2, border: `1px solid ${mode === m ? colors.borderPrimary : colors.borderDefault}`,
                background: mode === m ? colors.overlaySecondary : 'transparent', cursor: 'pointer',
                color: mode === m ? colors.primary : colors.textMuted, fontSize: 10, fontWeight: 700, letterSpacing: 1,
              }}>
              /{m.toUpperCase()}
            </button>
          ))}
        </div>
      </div>
      <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {messages.map(m => (
          <div key={m.id} style={{
            alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
            maxWidth: '80%', padding: '12px 16px', borderRadius: 2,
            background: m.role === 'user' ? colors.primary : colors.backgroundSecondary,
            border: m.role === 'user' ? 'none' : `1px solid ${colors.borderLighter}`,
          }}>
            <div style={{ fontSize: 13, color: m.role === 'user' ? '#000' : colors.textSecondary, lineHeight: '20px', whiteSpace: 'pre-wrap' }}>{m.content}</div>
            <div style={{ fontSize: 10, color: m.role === 'user' ? 'rgba(0,0,0,0.6)' : colors.textFaint, marginTop: 4 }}>{m.timestamp.toLocaleTimeString()}</div>
          </div>
        ))}
        {loading && <div style={{ alignSelf: 'flex-start' }}><span className="spinner" /></div>}
      </div>
      {messages.length <= 2 && (
        <div style={{ padding: '0 20px', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {quickPrompts.map((q, i) => (
            <button key={i} onClick={() => setInput(q)}
              style={{ padding: '8px 14px', border: `1px solid ${colors.borderLight}`, borderRadius: 2, background: colors.backgroundSecondary, cursor: 'pointer', color: colors.textMuted, fontSize: 11 }}>
              {q}
            </button>
          ))}
        </div>
      )}
      <div style={{ padding: 12, borderTop: `1px solid ${colors.borderTertiary}`, display: 'flex', gap: 8 }}>
        <input style={{ flex: 1, ...gStyles.input }} value={input} onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
          placeholder="Ask anything..." />
        <button style={gStyles.primaryBtn} onClick={handleSend} disabled={loading}>
          <span style={gStyles.primaryBtnText}>SEND</span>
        </button>
      </div>
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
}

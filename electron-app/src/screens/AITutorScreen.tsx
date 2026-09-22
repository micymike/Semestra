import React, { useCallback, useEffect, useRef, useState } from 'react'
import { colors, typography } from '../theme'
import { queryAI } from '@/lib/simple-free-ai'
import { aiTutorTools } from '@/lib/ai-tutor-tools'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'
import { supabase } from '@/lib/supabase-client'
import { fileExtractionService } from '@/lib/ai-enhancement-service'
import { markdownToHtml } from '../utils/markdown-to-html'

interface ChatMessage {
  id: string; role: 'user' | 'assistant'; content: string; timestamp: Date
  attachment?: { name: string; type: string }
}

interface FileRef { id: string; title: string; file_url: string }

export default function AITutorScreen() {
  const { user } = useWindowsAuth()
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: '0', role: 'assistant', content: "Hello! I'm your AI tutor. Ask me anything about your studies.\n\nTips:\n• Type @ to search and attach files from your vault\n• Drag-drop images or PDFs into the chat\n• Use /thinking, /agents, or /human for specialized modes", timestamp: new Date() },
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [mode, setMode] = useState<'general' | 'thinking' | 'agents' | 'human'>('general')
  const [currentCourseName, setCurrentCourseName] = useState('')
  const [academicContext, setAcademicContext] = useState('')
  const [fileSearch, setFileSearch] = useState('')
  const [fileResults, setFileResults] = useState<FileRef[]>([])
  const [showFileSearch, setShowFileSearch] = useState(false)
  const [attachedFiles, setAttachedFiles] = useState<FileRef[]>([])
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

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
          setMessages(cachedMessages.map(msg => ({ ...msg, timestamp: new Date(msg.timestamp) })))
        }
      }
    }
    loadState()
  }, [user?.id])

  useEffect(() => {
    if (!user?.id || messages.length === 0) return
    windowsStorage.saveData(`ai_tutor_messages_${user.id}`, messages).catch(() => {})
  }, [messages, user?.id])

  // Load academic context
  useEffect(() => {
    const loadContext = async () => {
      try {
        const { data: enrollment } = await supabase
          .from('class_enrollments').select('class_id, period_id').eq('user_id', user!.id).single()
        if (!enrollment) return
        const ctxParts: string[] = []
        // Current period
        const { data: period } = await supabase.from('academic_periods').select('name').eq('id', enrollment.period_id).maybeSingle()
        if (period) ctxParts.push(`Period: ${period.name}`)
        // Enrolled units
        const { data: units } = await supabase.from('units').select('code, name').eq('class_id', enrollment.class_id).eq('is_active', true)
        if (units?.length) ctxParts.push(`Units: ${units.map(u => `${u.code} - ${u.name}`).join(', ')}`)
        // Recent announcements
        const { data: announcements } = await supabase.from('announcements').select('title, content').eq('class_id', enrollment.class_id).order('created_at', { ascending: false }).limit(3)
        if (announcements?.length) ctxParts.push(`Recent announcements: ${announcements.map(a => a.title).join('; ')}`)
        setAcademicContext(ctxParts.join('\n'))
      } catch {}
    }
    loadContext()
  }, [user?.id])

  // File search for @mentions
  const searchFiles = async (query: string) => {
    if (query.length < 1) { setFileResults([]); return }
    try {
      const { data: enrollment } = await supabase.from('class_enrollments').select('class_id').eq('user_id', user!.id).single()
      if (!enrollment) return
      const { data: files } = await supabase.from('files').select('id, title, file_url')
        .eq('class_id', enrollment.class_id).ilike('title', `%${query}%`).limit(8)
      setFileResults(files || [])
    } catch {}
  }

  const handleInputChange = (value: string) => {
    setInput(value)
    // Detect @ mention
    const lastAt = value.lastIndexOf('@')
    if (lastAt >= 0 && lastAt === value.length - 1) {
      setShowFileSearch(true)
      setFileSearch('')
      searchFiles('')
    } else if (lastAt >= 0 && !value.substring(lastAt).includes(' ')) {
      setShowFileSearch(true)
      setFileSearch(value.substring(lastAt + 1))
      searchFiles(value.substring(lastAt + 1))
    } else {
      setShowFileSearch(false)
    }
  }

  const selectFile = (file: FileRef) => {
    const lastAt = input.lastIndexOf('@')
    const newInput = input.substring(0, lastAt) + `@${file.title} `
    setInput(newInput)
    setAttachedFiles(prev => [...prev, file])
    setShowFileSearch(false)
  }

  // Load file content for context
  const loadFileContent = async (file: FileRef): Promise<string> => {
    try {
      const { data: fileData } = await supabase.from('files').select('extracted_text').eq('id', file.id).single()
      if (fileData?.extracted_text) return `[File: ${file.title}]\n${fileData.extracted_text.substring(0, 3000)}`
      // Try extraction service
      const result = await fileExtractionService.processFile({
        fileId: file.id, fileName: file.title, fileUrl: file.file_url,
        unitId: '', mimeType: 'application/pdf',
      })
      if (result.success && result.data?.extractedText) return `[File: ${file.title}]\n${result.data.extractedText.substring(0, 3000)}`
    } catch {}
    return `[File: ${file.title} — content not available]`
  }

  // Handle drag-drop
  const handleDragOver = (e: React.DragEvent) => e.preventDefault()
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault()
    const files = Array.from(e.dataTransfer.files)
    for (const file of files) {
      if (file.type.startsWith('image/') || file.type === 'application/pdf') {
        const reader = new FileReader()
        reader.onloadend = () => {
          const base64 = (reader.result as string).split(',')[1]
          setMessages(prev => [...prev, {
            id: Date.now().toString(), role: 'user',
            content: `Attached: ${file.name}`,
            timestamp: new Date(),
            attachment: { name: file.name, type: file.type },
          }])
        }
        reader.readAsDataURL(file)
      }
    }
  }

  const handleSend = useCallback(async () => {
    if (!input.trim() && attachedFiles.length === 0 || loading) return
    const userMsg: ChatMessage = {
      id: Date.now().toString(), role: 'user', content: input.trim() || 'Analyze attached files',
      timestamp: new Date(),
      attachment: attachedFiles.length > 0 ? { name: attachedFiles.map(f => f.title).join(', '), type: 'files' } : undefined,
    }
    setMessages(prev => [...prev, userMsg])
    const prompt = input.trim()
    setInput('')
    setLoading(true)

    try {
      // Build context
      let contextParts: string[] = []
      if (academicContext) contextParts.push(academicContext)
      if (attachedFiles.length > 0) {
        const fileContents = await Promise.all(attachedFiles.map(loadFileContent))
        contextParts.push(...fileContents)
        setAttachedFiles([])
      }
      const fullPrompt = contextParts.length > 0
        ? `Context:\n${contextParts.join('\n\n')}\n\nUser question: ${prompt}`
        : prompt

      let response = ''
      if (prompt.startsWith('/thinking')) {
        response = await aiTutorTools.handleThinking(fullPrompt.replace('/thinking', '').trim(), {})
      } else if (prompt.startsWith('/agents')) {
        response = await aiTutorTools.handleAgents(fullPrompt.replace('/agents', '').trim(), {})
      } else if (prompt.startsWith('/human')) {
        response = await aiTutorTools.handleHuman(fullPrompt.replace('/human', '').trim(), {})
      } else {
        response = await queryAI(fullPrompt)
      }
      setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'assistant', content: response || 'No response generated.', timestamp: new Date() }])
    } catch (err: any) {
      setMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'assistant', content: `Error: ${err?.message || 'Failed to get response'}`, timestamp: new Date() }])
    } finally { setLoading(false) }
  }, [input, loading, attachedFiles, academicContext])

  const setModeAndInput = (m: typeof mode) => {
    setMode(m)
    setInput(m === 'general' ? '' : `/${m} `)
    inputRef.current?.focus()
  }

  const quickPrompts = [
    'Explain my current topics', 'Generate flashcards', 'Quiz me on this week\'s material',
    'Deadlines coming up', 'Summarise my notes', 'Exam prep tips',
  ]

  return (
    <div style={{ flex: 1, minHeight: 0, background: colors.background, display: 'flex', flexDirection: 'column' }}
      onDragOver={handleDragOver} onDrop={handleDrop}>
      {/* Header */}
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

      {/* Messages */}
      <div ref={scrollRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {messages.map(m => (
          <div key={m.id} style={{
            alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
            maxWidth: '80%', padding: '12px 16px', borderRadius: 2,
            background: m.role === 'user' ? colors.primary : colors.backgroundSecondary,
            border: m.role === 'user' ? 'none' : `1px solid ${colors.borderLighter}`,
          }}>
            {m.attachment && (
              <div style={{ fontSize: 11, color: m.role === 'user' ? 'rgba(0,0,0,0.7)' : colors.primary, marginBottom: 6, fontStyle: 'italic' }}>
                📎 {m.attachment.name}
              </div>
            )}
            <div style={{ fontSize: 13, color: m.role === 'user' ? '#000' : colors.textSecondary, lineHeight: '20px' }} dangerouslySetInnerHTML={{ __html: m.role === 'user' ? m.content : markdownToHtml(m.content) }} />
            <div style={{ fontSize: 10, color: m.role === 'user' ? 'rgba(0,0,0,0.6)' : colors.textFaint, marginTop: 4 }}>{m.timestamp.toLocaleTimeString()}</div>
          </div>
        ))}
        {loading && <div style={{ alignSelf: 'flex-start' }}><span className="spinner" /></div>}
      </div>

      {/* Quick prompts */}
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

      {/* File search dropdown */}
      {showFileSearch && fileResults.length > 0 && (
        <div style={{ margin: '0 20px', background: colors.backgroundTertiary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, maxHeight: 200, overflow: 'auto' }}>
          {fileResults.map(f => (
            <button key={f.id} onClick={() => selectFile(f)}
              style={{ width: '100%', padding: '10px 14px', textAlign: 'left' as const, background: 'transparent', border: 'none', cursor: 'pointer', color: colors.textSecondary, fontSize: 12, borderBottom: `1px solid ${colors.borderLighter}` }}>
              📄 {f.title}
            </button>
          ))}
        </div>
      )}

      {/* Attached files */}
      {attachedFiles.length > 0 && (
        <div style={{ padding: '8px 20px', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {attachedFiles.map((f, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', background: colors.overlaySecondary, border: `1px solid ${colors.borderPrimary}`, borderRadius: 2, fontSize: 11, color: colors.primary }}>
              📎 {f.title}
              <button onClick={() => setAttachedFiles(prev => prev.filter((_, idx) => idx !== i))} style={{ background: 'none', border: 'none', color: colors.error, cursor: 'pointer', fontSize: 14 }}>×</button>
            </div>
          ))}
        </div>
      )}

      {/* Input */}
      <div style={{ padding: 12, borderTop: `1px solid ${colors.borderTertiary}`, display: 'flex', gap: 8 }}>
        <input ref={inputRef} style={gStyles.input} value={input} onChange={e => handleInputChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
          placeholder="Ask anything... (type @ to attach files)" />
        <button style={gStyles.primaryBtn} onClick={handleSend} disabled={loading}>
          <span style={gStyles.primaryBtnText}>SEND</span>
        </button>
      </div>
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { flex: 1, background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
}

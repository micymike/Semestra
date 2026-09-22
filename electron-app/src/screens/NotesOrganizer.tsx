// Notes Organizer — desktop, wired to the same shared service + cloud store as mobile.
import React, { useState, useEffect } from 'react'
import { colors, typography } from '../theme'
import { NoteOrganizerService, OrganizedNote } from '@/lib/note-organizer-service'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'
import { queryAI } from '@/lib/simple-free-ai'
import { markdownToHtml } from '../utils/markdown-to-html'

interface Note {
  id: string
  title: string
  content: string
  createdAt: string
  updatedAt: string
  tags: string[]
  folder: string
  label: string
}

interface NoteChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

const toOrg = (n: Note, source: 'cloud' | 'device'): OrganizedNote => ({
  id: n.id,
  title: n.title,
  body: n.content,
  folder: n.folder || 'General',
  tags: n.tags || [],
  label: n.label || 'Study',
  uploadedAt: n.createdAt,
  source,
  unitId: null,
  classId: null,
  uploadType: 'text',
})

const fromOrg = (o: OrganizedNote): Note => ({
  id: o.id,
  title: o.title,
  content: o.body,
  createdAt: o.uploadedAt,
  updatedAt: o.uploadedAt,
  tags: o.tags || [],
  folder: o.folder || 'General',
  label: o.label || 'Study',
})

export default function NotesOrganizer() {
  const { user } = useWindowsAuth()
  const [notes, setNotes] = useState<Note[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [editingContent, setEditingContent] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [chatOpen, setChatOpen] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [chatMessages, setChatMessages] = useState<NoteChatMessage[]>([])
  const [chatLoading, setChatLoading] = useState(false)

  useEffect(() => { loadNotes() }, [user?.id])

  const loadNotes = async () => {
    const orgs = await NoteOrganizerService.getLocalNotes()
    setNotes(orgs.map(fromOrg))
  }

  const saveNotes = async (updated: Note[]) => {
    setNotes(updated)
    const source: 'cloud' | 'device' = user ? 'cloud' : 'device'
    await NoteOrganizerService.replaceLocalNotes(updated.map((n) => toOrg(n, source)))
  }

  const syncCloudCreate = async (note: Note) => {
    if (!user) return
    const org = toOrg(note, 'cloud')
    try {
      await supabase.from('organized_notes').insert({
        id: org.id,
        user_id: user.id,
        title: org.title,
        body: org.body,
        folder: org.folder,
        tags: org.tags,
        label: org.label,
        source: 'cloud',
        upload_type: 'text',
        created_at: org.uploadedAt,
      })
    } catch (e) {
      console.warn('[Notes] cloud create failed', e)
    }
  }

  const syncCloudDelete = async (noteId: string) => {
    if (!user) return
    try {
      await supabase.from('organized_notes').delete().eq('id', noteId).eq('user_id', user.id)
    } catch (e) {
      console.warn('[Notes] cloud delete failed', e)
    }
  }

  const createNote = async () => {
    const now = new Date().toISOString()
    const note: Note = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      title: 'Untitled Note',
      content: '',
      createdAt: now,
      updatedAt: now,
      tags: [],
      folder: 'General',
      label: 'Study',
    }
    await saveNotes([note, ...notes])
    await syncCloudCreate(note)
    setSelectedId(note.id)
    setEditingTitle(note.title)
    setEditingContent(note.content)
  }

  const updateNote = async (title = editingTitle, content = editingContent) => {
    if (!selectedId) return
    const updated = notes.map(n => n.id === selectedId
      ? { ...n, title, content, updatedAt: new Date().toISOString() }
      : n)
    await saveNotes(updated)
  }

  const deleteNote = async (id: string) => {
    await saveNotes(notes.filter(n => n.id !== id))
    await syncCloudDelete(id)
    if (selectedId === id) { setSelectedId(null); setEditingTitle(''); setEditingContent('') }
  }

  const selectNote = (note: Note) => {
    setSelectedId(note.id)
    setEditingTitle(note.title)
    setEditingContent(note.content)
  }

  const openChat = async () => {
    if (!selectedId) return
    const saved = await windowsStorage.getData<NoteChatMessage[]>(`note_ai_chat_${selectedId}`)
    setChatMessages(saved?.length ? saved : [{
      id: 'welcome', role: 'assistant',
      content: `I have your note “${editingTitle || 'Untitled Note'}” open beside me. What would you like to understand, improve, or practise?`,
    }])
    setChatOpen(true)
  }

  const sendChat = async () => {
    const question = chatInput.trim()
    if (!question || chatLoading || !selectedId) return
    const userMessage: NoteChatMessage = { id: `${Date.now()}-user`, role: 'user', content: question }
    const nextMessages = [...chatMessages, userMessage]
    setChatMessages(nextMessages)
    setChatInput('')
    setChatLoading(true)
    try {
      const response = await queryAI(
        `You are a helpful study tutor. Answer using the note below as the primary context. ` +
        `If the note does not contain the answer, say so clearly.\n\n` +
        `NOTE TITLE: ${editingTitle || 'Untitled Note'}\nNOTE:\n${editingContent || '(This note is empty.)'}\n\n` +
        `STUDENT QUESTION: ${question}`,
      )
      const messages = [...nextMessages, { id: `${Date.now()}-assistant`, role: 'assistant' as const, content: response || 'I could not generate a response. Please try again.' }]
      setChatMessages(messages)
      await windowsStorage.saveData(`note_ai_chat_${selectedId}`, messages)
    } catch (error: any) {
      const messages = [...nextMessages, { id: `${Date.now()}-error`, role: 'assistant' as const, content: `I could not answer that: ${error?.message || 'Unknown error'}` }]
      setChatMessages(messages)
      await windowsStorage.saveData(`note_ai_chat_${selectedId}`, messages)
    } finally {
      setChatLoading(false)
    }
  }

  const filtered = notes.filter(n =>
    n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    n.content.toLowerCase().includes(searchQuery.toLowerCase())
  )

  if (chatOpen && selectedId) {
    return (
      <div style={{ flex: 1, minHeight: 0, background: colors.background, display: 'flex', overflow: 'hidden' }}>
        {/* The note stays visible while the AI works with it — no modal. */}
        <section style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', borderRight: `1px solid ${colors.borderTertiary}` }}>
          <div style={{ padding: '14px 18px', borderBottom: `1px solid ${colors.borderTertiary}`, display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" onClick={() => setChatOpen(false)} style={gStyles.backButton}>← Notes</button>
            <input
              style={{ flex: 1, background: 'transparent', border: 'none', color: colors.textPrimary, fontSize: 18, fontWeight: 700, outline: 'none' }}
              value={editingTitle}
              onChange={e => { setEditingTitle(e.target.value); updateNote(e.target.value, editingContent) }}
              placeholder="Note title"
            />
          </div>
          <textarea
            style={gStyles.noteEditor}
            value={editingContent}
            onChange={e => { setEditingContent(e.target.value); updateNote(editingTitle, e.target.value) }}
            placeholder="Start writing..."
          />
        </section>
        <section style={{ flex: 1, minWidth: 360, display: 'flex', flexDirection: 'column', background: colors.backgroundSecondary }}>
          <div style={{ padding: '16px 18px', borderBottom: `1px solid ${colors.borderTertiary}` }}>
            <div style={{ color: colors.primary, fontSize: 10, fontWeight: 800, letterSpacing: 1.6 }}>AI NOTE CHAT</div>
            <div style={{ color: colors.textPrimary, fontSize: 16, fontWeight: 700, marginTop: 4 }}>Ask about this note</div>
          </div>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {chatMessages.map(message => (
              <div key={message.id} style={{
                alignSelf: message.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%', padding: '11px 13px', borderRadius: 10,
                background: message.role === 'user' ? colors.primary : colors.backgroundTertiary,
                border: message.role === 'user' ? 'none' : `1px solid ${colors.borderLighter}`,
                color: message.role === 'user' ? '#001d12' : colors.textSecondary, fontSize: 13, lineHeight: 1.55,
              }} dangerouslySetInnerHTML={{ __html: message.role === 'user' ? message.content : markdownToHtml(message.content) }} />
            ))}
            {chatLoading && <div style={{ color: colors.primary, fontSize: 12 }}>Thinking…</div>}
          </div>
          <div style={{ padding: 14, borderTop: `1px solid ${colors.borderTertiary}`, display: 'flex', gap: 8 }}>
            <textarea
              style={{ ...gStyles.input, flex: 1, minHeight: 42, resize: 'none' }} value={chatInput}
              onChange={e => setChatInput(e.target.value)} placeholder="Ask about this note…"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendChat() } }}
            />
            <button type="button" onClick={sendChat} disabled={chatLoading} style={gStyles.primaryBtn}><span style={gStyles.primaryBtnText}>SEND</span></button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div style={{ flex: 1, background: colors.background, display: 'flex' }}>
      {/* Sidebar — note list */}
      <div style={{ width: 280, borderRight: `1px solid ${colors.borderTertiary}`, display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '16px', borderBottom: `1px solid ${colors.borderTertiary}` }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: colors.textPrimary, marginBottom: 12 }}>Notes</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input style={{ flex: 1, ...gStyles.input, padding: '8px 12px', fontSize: 12 }} value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search notes..." />
            <button onClick={createNote} style={{ ...gStyles.primaryBtn, padding: '8px 14px' }}><span style={gStyles.primaryBtnText}>+</span></button>
          </div>
        </div>
        <div style={{ flex: 1, overflow: 'auto' }}>
          {filtered.map(note => (
            <div key={note.id} onClick={() => selectNote(note)}
              style={{
                padding: '12px 16px', cursor: 'pointer',
                background: selectedId === note.id ? colors.overlaySecondary : 'transparent',
                borderLeft: selectedId === note.id ? `2px solid ${colors.primary}` : '2px solid transparent',
                borderBottom: `1px solid ${colors.borderLighter}`,
              }}>
              <div style={{ fontSize: 13, color: colors.textPrimary, fontWeight: 500, whiteSpace: 'nowrap' as const, overflow: 'hidden', textOverflow: 'ellipsis' }}>{note.title}</div>
              <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 4, whiteSpace: 'nowrap' as const, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {note.content.substring(0, 60) || 'Empty note'}
              </div>
              <div style={{ fontSize: 10, color: colors.textDisabled, marginTop: 4 }}>{new Date(note.updatedAt).toLocaleDateString()}</div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div style={{ padding: 24, textAlign: 'center' as const, color: colors.textMuted, fontSize: 12 }}>
              {searchQuery ? 'No matching notes' : 'No notes yet. Click + to create one.'}
            </div>
          )}
        </div>
      </div>

      {/* Editor */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {selectedId ? (
          <>
            <div style={{ padding: '12px 20px', borderBottom: `1px solid ${colors.borderTertiary}`, display: 'flex', alignItems: 'center', gap: 12 }}>
              <input style={{ flex: 1, background: 'transparent', border: 'none', color: colors.textPrimary, fontSize: 18, fontWeight: 700, outline: 'none' }}
                value={editingTitle} onChange={e => { setEditingTitle(e.target.value); updateNote(e.target.value, editingContent) }} placeholder="Note title" />
              <button type="button" onClick={openChat} style={gStyles.chatButton}>Chat with AI</button>
              <button onClick={() => deleteNote(selectedId)} style={{ background: 'none', border: 'none', color: colors.error, cursor: 'pointer', fontSize: 12 }}>Delete</button>
            </div>
            <textarea style={{ flex: 1, padding: 20, background: 'transparent', border: 'none', color: colors.textSecondary, fontSize: 14, lineHeight: '22px', outline: 'none', resize: 'none' as const }}
              value={editingContent} onChange={e => { setEditingContent(e.target.value); updateNote(editingTitle, e.target.value) }} placeholder="Start writing..." />
          </>
        ) : (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.textMuted, fontSize: 13 }}>
            Select a note or create a new one
          </div>
        )}
      </div>
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '10px 12px', color: colors.textPrimary, fontSize: 13, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '12px 20px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
  chatButton: { background: colors.overlaySecondary, border: `1px solid ${colors.borderPrimary}`, borderRadius: 7, padding: '8px 12px', color: colors.primary, cursor: 'pointer', fontSize: 11, fontWeight: 800, whiteSpace: 'nowrap' as const },
  backButton: { background: 'transparent', border: 'none', padding: 0, color: colors.primary, cursor: 'pointer', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' as const },
  noteEditor: { flex: 1, padding: 20, background: 'transparent', border: 'none', color: colors.textSecondary, fontSize: 14, lineHeight: '22px', outline: 'none', resize: 'none' as const },
}

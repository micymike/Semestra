// Global search modal — Ctrl+K to open
import React, { useState, useEffect, useRef } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'

interface SearchResult {
  id: string
  type: 'unit' | 'announcement' | 'file'
  title: string
  subtitle: string
  view: string
}

interface Props {
  open: boolean
  onClose: () => void
  onNavigate: (view: string) => void
}

export default function GlobalSearchModal({ open, onClose, onNavigate }: Props) {
  const { user } = useWindowsAuth()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedIdx, setSelectedIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setResults([])
      setSelectedIdx(0)
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [open])

  useEffect(() => {
    if (!open || query.length < 1) { setResults([]); return }
    const timer = setTimeout(() => search(query), 200)
    return () => clearTimeout(timer)
  }, [query, open])

  const search = async (q: string) => {
    setLoading(true)
    try {
      const { data: enrollment } = await supabase
        .from('class_enrollments').select('class_id').eq('user_id', user!.id).single()
      if (!enrollment) { setLoading(false); return }
      const classId = enrollment.class_id
      const like = `%${q}%`

      const [unitsRes, announcementsRes, filesRes] = await Promise.all([
        supabase.from('units').select('id, name, code').eq('class_id', classId).or(`name.ilike.${like},code.ilike.${like}`).limit(5),
        supabase.from('announcements').select('id, title, content').eq('class_id', classId).or(`title.ilike.${like},content.ilike.${like}`).limit(5),
        supabase.from('files').select('id, title, description').eq('class_id', classId).or(`title.ilike.${like},description.ilike.${like}`).limit(5),
      ])

      const items: SearchResult[] = [
        ...(unitsRes.data || []).map(u => ({ id: u.id, type: 'unit' as const, title: `${u.code} — ${u.name}`, subtitle: 'Unit', view: 'units' })),
        ...(announcementsRes.data || []).map(a => ({ id: a.id, type: 'announcement' as const, title: a.title, subtitle: a.content?.substring(0, 80) || 'Announcement', view: 'bulletin' })),
        ...(filesRes.data || []).map(f => ({ id: f.id, type: 'file' as const, title: f.title, subtitle: f.description?.substring(0, 80) || 'File', view: 'vault' })),
      ]
      setResults(items)
      setSelectedIdx(0)
    } catch {}
    setLoading(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedIdx(i => Math.min(i + 1, results.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelectedIdx(i => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' && results[selectedIdx]) {
      onNavigate(results[selectedIdx].view)
      onClose()
    }
    else if (e.key === 'Escape') onClose()
  }

  if (!open) return null

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={e => e.stopPropagation()}>
        <div style={styles.inputRow}>
          <span style={styles.searchIcon}>⌕</span>
          <input ref={inputRef} style={styles.input} value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKeyDown} placeholder="Search units, announcements, files..." autoFocus />
          <span style={styles.shortcut}>ESC</span>
        </div>
        {results.length > 0 && (
          <div style={styles.results}>
            {results.map((r, i) => (
              <button key={r.id} style={{ ...styles.resultItem, background: i === selectedIdx ? colors.overlaySecondary : 'transparent' }}
                onClick={() => { onNavigate(r.view); onClose() }}
                onMouseEnter={() => setSelectedIdx(i)}>
                <span style={styles.resultIcon}>{r.type === 'unit' ? '◈' : r.type === 'announcement' ? '!' : '◉'}</span>
                <div style={{ flex: 1, textAlign: 'left' as const }}>
                  <div style={styles.resultTitle}>{r.title}</div>
                  <div style={styles.resultSubtitle}>{r.subtitle}</div>
                </div>
                <span style={styles.resultType}>{r.type}</span>
              </button>
            ))}
          </div>
        )}
        {query.length > 0 && results.length === 0 && !loading && (
          <div style={styles.empty}>No results for "{query}"</div>
        )}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', justifyContent: 'center', paddingTop: 120, zIndex: 2000 },
  modal: { width: '100%', maxWidth: 520, background: colors.backgroundTertiary, border: `1px solid ${colors.borderSecondary}`, borderRadius: 4, overflow: 'hidden', maxHeight: 400 },
  inputRow: { display: 'flex', alignItems: 'center', padding: '12px 16px', borderBottom: `1px solid ${colors.borderTertiary}`, gap: 10 },
  searchIcon: { fontSize: 16, color: colors.textMuted },
  input: { flex: 1, background: 'transparent', border: 'none', color: colors.textPrimary, fontSize: 15, outline: 'none' },
  shortcut: { fontSize: 10, color: colors.textDisabled, border: `1px solid ${colors.borderDefault}`, borderRadius: 3, padding: '2px 6px', letterSpacing: 1 },
  results: { maxHeight: 300, overflow: 'auto' },
  resultItem: { display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '12px 16px', border: 'none', cursor: 'pointer', color: colors.textSecondary, fontSize: 13, borderBottom: `1px solid ${colors.borderLighter}` },
  resultIcon: { fontSize: 14, color: colors.primary, width: 20, textAlign: 'center' as const },
  resultTitle: { fontSize: 13, color: colors.textPrimary, fontWeight: 500 },
  resultSubtitle: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  resultType: { fontSize: 9, color: colors.textDisabled, letterSpacing: 1, textTransform: 'uppercase' as const },
  empty: { padding: 24, textAlign: 'center' as const, color: colors.textMuted, fontSize: 13 },
}

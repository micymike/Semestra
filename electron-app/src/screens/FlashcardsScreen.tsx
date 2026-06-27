import React, { useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { FlashcardService } from '../services/flashcard.service'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

interface Flashcard { id: string; front: string; back: string; confidence?: number }

export default function FlashcardsScreen() {
  const { user } = useWindowsAuth()
  const [currentCourseName, setCurrentCourseName] = useState('')
  const [cards, setCards] = useState<Flashcard[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [sessionComplete, setSessionComplete] = useState(false)
  const [score, setScore] = useState(0)
  const [total, setTotal] = useState(0)
  const [showGenerate, setShowGenerate] = useState(true)
  const [sourceText, setSourceText] = useState('')
  const [deckName, setDeckName] = useState('')
  const [generating, setGenerating] = useState(false)

  React.useEffect(() => {
    windowsStorage.getSelectedCourse<{ name?: string; course_name?: string }>().then((course) => {
      setCurrentCourseName(course?.name || course?.course_name || '')
    })
  }, [])

  const handleGenerate = async () => {
    if (!sourceText.trim() || !deckName.trim()) return
    setGenerating(true)
    try {
      const response = await FlashcardService.generateFlashcards(sourceText.trim(), '')
      const parsed = FlashcardService.parseFlashcardResponse(response)
      if (parsed && parsed.length > 0) {
        setCards(parsed.map((c: any, i: number) => ({ id: String(i), front: c.front || c.question || '', back: c.back || c.answer || '' })))
        setShowGenerate(false)
        setCurrentIndex(0)
        setFlipped(false)
        setSessionComplete(false)
        setScore(0)
        setTotal(parsed.length)
      } else {
        alert('Could not parse flashcards from response')
      }
    } catch (err: any) { alert(err?.message || 'Generation failed') }
    finally { setGenerating(false) }
  }

  const handleCorrect = () => {
    if (currentIndex < cards.length - 1) {
      setScore(s => s + 1)
      setCurrentIndex(i => i + 1)
      setFlipped(false)
    } else {
      setScore(s => s + 1)
      setSessionComplete(true)
    }
  }

  const handleIncorrect = () => {
    if (currentIndex < cards.length - 1) {
      setCurrentIndex(i => i + 1)
      setFlipped(false)
    } else {
      setSessionComplete(true)
    }
  }

  if (showGenerate) {
    return (
      <div style={{ flex: 1, background: colors.background, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ background: colors.backgroundTertiary, border: `1px solid ${colors.borderSecondary}`, padding: 24, width: '100%', maxWidth: 480, borderRadius: 2 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: colors.textPrimary, textAlign: 'center', marginBottom: 16 }}>
            {currentCourseName ? `${currentCourseName.toUpperCase()} · ` : ''}Generate Flashcards
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input style={gStyles.input} value={deckName} onChange={e => setDeckName(e.target.value)} placeholder="Deck name" />
            <textarea style={{ ...gStyles.input, minHeight: 150, resize: 'vertical' }} value={sourceText} onChange={e => setSourceText(e.target.value)} placeholder="Paste your notes or topic here..." />
            <button style={gStyles.primaryBtn} onClick={handleGenerate} disabled={generating}>
              {generating ? <span className="spinner" /> : <span style={gStyles.primaryBtnText}>GENERATE</span>}
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (sessionComplete) {
    const pct = total > 0 ? Math.round((score / total) * 100) : 0
    return (
      <div style={{ flex: 1, background: colors.background, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 24, fontWeight: 900, color: colors.textPrimary, marginBottom: 8 }}>Session Complete!</div>
          <div style={{ fontSize: 48, fontWeight: 900, color: pct >= 80 ? colors.success : pct >= 50 ? colors.warning : colors.error }}>{pct}%</div>
          <div style={{ fontSize: 14, color: colors.textMuted, marginTop: 8 }}>{score}/{total} correct</div>
          <button style={{ ...gStyles.primaryBtn, marginTop: 24 }} onClick={() => setShowGenerate(true)}>
            <span style={gStyles.primaryBtnText}>NEW DECK</span>
          </button>
        </div>
      </div>
    )
  }

  const card = cards[currentIndex]

  return (
    <div style={{ flex: 1, background: colors.background, display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ ...typography.micro, color: colors.primary }}>{currentCourseName ? `${currentCourseName.toUpperCase()} · ` : ''}{currentIndex + 1} / {cards.length}</span>
        <button onClick={() => setShowGenerate(true)} style={{ background: 'none', border: 'none', color: colors.textMuted, cursor: 'pointer', fontSize: 12 }}>EXIT</button>
      </div>
      <div style={{ padding: '0 20px' }}>
        <div style={{ height: 4, background: colors.borderTertiary, borderRadius: 2 }}>
          <div style={{ height: '100%', width: `${((currentIndex + 1) / cards.length) * 100}%`, background: colors.primary, borderRadius: 2, transition: 'width 0.3s' }} />
        </div>
      </div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <div onClick={() => setFlipped(!flipped)} style={{
          width: '100%', maxWidth: 500, minHeight: 280,
          background: colors.backgroundSecondary, border: `1px solid ${colors.borderSecondary}`,
          borderRadius: 2, padding: 32, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          transition: 'all 0.3s',
        }}>
          <div style={{ ...typography.micro, color: colors.primary, marginBottom: 16 }}>{flipped ? 'ANSWER' : 'QUESTION'}</div>
          <div style={{ fontSize: 18, fontWeight: 600, color: colors.textPrimary, textAlign: 'center', lineHeight: '26px' }}>
            {flipped ? card?.back : card?.front}
          </div>
          <div style={{ ...typography.caption, color: colors.textFaint, marginTop: 24 }}>Tap to flip</div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 16, padding: 20, justifyContent: 'center' }}>
        <button onClick={handleIncorrect}
          style={{ flex: 1, maxWidth: 200, padding: '16px', border: `1px solid ${colors.errorBorder}`, borderRadius: 2, background: colors.errorBg, cursor: 'pointer', color: '#fca5a5', fontSize: 13, fontWeight: 700 }}>
          INCORRECT
        </button>
        <button onClick={handleCorrect}
          style={{ flex: 1, maxWidth: 200, padding: '16px', border: 'none', borderRadius: 2, background: colors.primary, cursor: 'pointer', color: '#000', fontSize: 13, fontWeight: 700 }}>
          CORRECT
        </button>
      </div>
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
}

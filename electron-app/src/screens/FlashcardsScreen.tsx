import React, { useState } from 'react'
import { colors, typography } from '../theme'
import { FlashcardService, Flashcard, FlashcardDeck } from '@/lib/flashcard-service'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

export default function FlashcardsScreen() {
  const { user } = useWindowsAuth()
  const [currentCourseName, setCurrentCourseName] = useState('')
  const [cards, setCards] = useState<Flashcard[]>([])
  const [deckId, setDeckId] = useState<string | null>(null)
  const [startedAt, setStartedAt] = useState<number>(Date.now())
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
      // Shared mobile logic: cloud AI generation with rule-based fallback,
      // same deck model + keys as the mobile Study Hub.
      const count = Math.min(10, 40)
      const generated = await FlashcardService.generateFromText(sourceText.trim(), deckName.trim(), count)
      if (!generated || generated.length === 0) {
        alert('Could not generate flashcards from that text.')
        return
      }
      const deck: FlashcardDeck = {
        id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: deckName.trim(),
        description: 'Generated from pasted notes',
        cards: generated,
        createdAt: new Date().toISOString(),
        totalReviews: 0,
        averageScore: 0,
      }
      await FlashcardService.saveDeck(deck)
      await FlashcardService.incrementTodayDeckCount()

      setCards(generated)
      setDeckId(deck.id)
      setStartedAt(Date.now())
      setShowGenerate(false)
      setCurrentIndex(0)
      setFlipped(false)
      setSessionComplete(false)
      setScore(0)
      setTotal(generated.length)
    } catch (err: any) { alert(err?.message || 'Generation failed') }
    finally { setGenerating(false) }
  }

  const finishSession = async (finalCorrect: number) => {
    const pct = total > 0 ? Math.round((finalCorrect / total) * 100) : 0
    if (deckId) {
      try {
        await FlashcardService.saveStudySession({
          id: `session-${Date.now()}`,
          deckId,
          startTime: new Date(startedAt).toISOString(),
          endTime: new Date().toISOString(),
          cardsStudied: total,
          correctAnswers: finalCorrect,
          score: pct,
        })
        const decks = await FlashcardService.getDecks()
        const target = decks.find((d) => d.id === deckId)
        if (target) {
          target.lastStudied = new Date().toISOString()
          target.totalReviews = (target.totalReviews || 0) + total
          target.averageScore = pct / 100
          await FlashcardService.saveDeck(target)
        }
      } catch (e) {
        console.warn('[Flashcards] session save failed', e)
      }
    }
    setSessionComplete(true)
  }

  const handleCorrect = async () => {
    const card = cards[currentIndex]
    if (card && deckId) {
      await FlashcardService.reviewCard(deckId, card.id, true).catch(() => {})
    }
    const newScore = score + 1
    if (currentIndex < cards.length - 1) {
      setScore(newScore)
      setCurrentIndex(i => i + 1)
      setFlipped(false)
    } else {
      setScore(newScore)
      await finishSession(newScore)
    }
  }

  const handleIncorrect = async () => {
    const card = cards[currentIndex]
    if (card && deckId) {
      await FlashcardService.reviewCard(deckId, card.id, false).catch(() => {})
    }
    if (currentIndex < cards.length - 1) {
      setCurrentIndex(i => i + 1)
      setFlipped(false)
    } else {
      await finishSession(score)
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

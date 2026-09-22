// Onboarding tour — shown on first launch
import React, { useState } from 'react'
import { colors, typography } from '../theme'
import { windowsStorage } from '../services/electron-storage'

const TOUR_STEPS = [
  { icon: '◆', title: 'Welcome to Semestra', desc: 'Your AI-powered study companion, now on Windows.' },
  { icon: '◈', title: 'Units & Classes', desc: 'Join a class with an invite code, or create one if you\'re a class rep.' },
  { icon: '◉', title: 'Document Vault', desc: 'Upload lecture notes, past papers, and assignments. AI indexes them for smart search.' },
  { icon: '✦', title: 'AI Tutor', desc: 'Ask questions about your notes, generate flashcards, or get exam prep tips.' },
  { icon: '⌘', title: 'Keyboard Shortcuts', desc: 'Press Ctrl+K to search, Ctrl+N for new unit, Ctrl+/ for AI Tutor.' },
]

interface Props { onComplete: () => void }

export default function OnboardingTour({ onComplete }: Props) {
  const [step, setStep] = useState(0)
  const current = TOUR_STEPS[step]
  const isLast = step === TOUR_STEPS.length - 1

  const handleComplete = async () => {
    await windowsStorage.saveData('onboarding_complete', true)
    onComplete()
  }

  const handleSkip = async () => {
    await windowsStorage.saveData('onboarding_complete', true)
    onComplete()
  }

  return (
    <div style={styles.overlay}>
      <div style={styles.card}>
        <div style={styles.progress}>
          {TOUR_STEPS.map((_, i) => (
            <div key={i} style={{ ...styles.dot, background: i <= step ? colors.primary : colors.borderDefault }} />
          ))}
        </div>
        <div style={styles.icon}>{current.icon}</div>
        <div style={styles.title}>{current.title}</div>
        <div style={styles.desc}>{current.desc}</div>
        <div style={styles.stepCounter}>{step + 1} / {TOUR_STEPS.length}</div>
        <div style={styles.actions}>
          <button onClick={handleSkip} style={styles.skipBtn}>Skip Tour</button>
          <div style={{ flex: 1 }} />
          {step > 0 && <button onClick={() => setStep(s => s - 1)} style={styles.backBtn}>Back</button>}
          {isLast ? (
            <button onClick={handleComplete} style={styles.primaryBtn}><span style={styles.primaryBtnText}>GET STARTED</span></button>
          ) : (
            <button onClick={() => setStep(s => s + 1)} style={styles.primaryBtn}><span style={styles.primaryBtnText}>NEXT</span></button>
          )}
        </div>
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  overlay: { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 3000 },
  card: { width: 420, padding: 40, textAlign: 'center' as const, background: colors.backgroundTertiary, border: `1px solid ${colors.borderSecondary}`, borderRadius: 4 },
  progress: { display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 32 },
  dot: { width: 24, height: 3, borderRadius: 2, transition: 'background 0.3s' },
  icon: { fontSize: 48, marginBottom: 20, color: colors.primary },
  title: { fontSize: 22, fontWeight: 800, color: colors.textPrimary, marginBottom: 12 },
  desc: { fontSize: 14, color: colors.textSecondary, lineHeight: '22px', marginBottom: 8 },
  stepCounter: { fontSize: 11, color: colors.textDisabled, marginBottom: 24 },
  actions: { display: 'flex', alignItems: 'center', gap: 8 },
  skipBtn: { background: 'none', border: 'none', color: colors.textMuted, cursor: 'pointer', fontSize: 12, padding: '8px 12px' },
  backBtn: { background: 'transparent', border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '10px 20px', cursor: 'pointer', color: colors.textSecondary, fontSize: 11, fontWeight: 700, letterSpacing: 1 },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '12px 24px', cursor: 'pointer' },
  primaryBtnText: { ...typography.button, color: '#000000' },
}

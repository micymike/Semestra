import React, { useState } from 'react'
import { colors } from '../theme'
import NotesOrganizer from './NotesOrganizer'
import FlashcardsScreen from './FlashcardsScreen'

type StudySection = 'notes' | 'flashcards'

interface Props {
  initialSection?: StudySection
}

const sections: { id: StudySection; label: string; icon: string }[] = [
  { id: 'notes', label: 'Notes', icon: '✎' },
  { id: 'flashcards', label: 'Flashcards', icon: '▣' },
]

/**
 * Desktop counterpart of mobile's `ai-tools` tab.  Notes and Flashcards are
 * tools within Study Hub rather than separate top-level destinations.
 */
export default function StudyHubScreen({ initialSection = 'notes' }: Props) {
  const [activeSection, setActiveSection] = useState<StudySection>(initialSection)

  return (
    <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: colors.background }}>
      <header style={{ padding: '22px 24px 14px', borderBottom: `1px solid ${colors.borderTertiary}` }}>
        <div style={{ fontSize: 10, color: colors.primary, fontWeight: 800, letterSpacing: 2 }}>STUDY HUB</div>
        <h1 style={{ margin: '5px 0 0', color: colors.textPrimary, fontSize: 26, lineHeight: 1.1 }}> 
          {activeSection === 'notes' ? 'Notes' : 'Flashcards'}
        </h1>
        <nav aria-label="Study Hub tools" style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          {sections.map(section => {
            const active = activeSection === section.id
            return (
              <button
                key={section.id}
                type="button"
                onClick={() => setActiveSection(section.id)}
                aria-current={active ? 'page' : undefined}
                style={{
                  display: 'flex', alignItems: 'center', gap: 7, padding: '9px 13px', borderRadius: 9,
                  border: `1px solid ${active ? 'rgba(16,185,129,0.38)' : colors.borderSecondary}`,
                  background: active ? 'rgba(16,185,129,0.10)' : colors.backgroundSecondary,
                  color: active ? colors.primary : colors.textMuted, cursor: 'pointer', fontSize: 11,
                  fontWeight: 800, letterSpacing: 0.5,
                }}
              >
                <span aria-hidden="true">{section.icon}</span>{section.label}
              </button>
            )
          })}
        </nav>
      </header>
      <main style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {activeSection === 'notes' ? <NotesOrganizer /> : <FlashcardsScreen />}
      </main>
    </div>
  )
}

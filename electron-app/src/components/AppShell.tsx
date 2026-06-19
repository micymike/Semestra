import React, { useState } from 'react'
import { useWindowsAuth } from '../contexts/AuthContext'
import { colors, typography } from '../theme'

const NAV_ITEMS = [
  { id: 'home', label: 'HOME', icon: '◆' },
  { id: 'units', label: 'UNITS', icon: '◈' },
  { id: 'bulletin', label: 'BULLETIN', icon: '!' },
  { id: 'vault', label: 'VAULT', icon: '◉' },
  { id: 'ai-tutor', label: 'AI TUTOR', icon: '✦' },
  { id: 'flashcards', label: 'FLASHCARDS', icon: '▣' },
  { id: 'exam-prep', label: 'EXAM PREP', icon: '◎' },
  { id: 'commons', label: 'COMMONS', icon: '♦' },
  { id: 'explore', label: 'EXPLORE', icon: '●' },
  { id: 'search', label: 'SEARCH', icon: '⌕' },
  { id: 'polls', label: 'POLLS', icon: '▤' },
  { id: 'settings', label: 'SETTINGS', icon: '⚙' },
  { id: 'admin', label: 'ADMIN', icon: '▲' },
  { id: 'course-change', label: 'CHANGE COURSE', icon: '⇄' },
]

interface Props { currentView: string; onNavigate: (view: string) => void }

export default function AppShell({ currentView, onNavigate }: Props) {
  const [collapsed, setCollapsed] = useState(false)
  const { user, isClassRep, isAdmin, signOut } = useWindowsAuth()

  const visibleItems = NAV_ITEMS.filter(item => {
    if (item.id === 'admin' && !isAdmin && !isClassRep) return false
    return true
  })

  if (collapsed) {
    return (
      <div style={{ width: 56, background: '#000', borderRight: '1px solid #141414', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 12, gap: 2 }}>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 900, color: colors.primary, letterSpacing: 2 }}>S</div>
        </div>
        <button onClick={() => setCollapsed(false)} style={miniNavBtnCss}>&gt;</button>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, marginTop: 8 }}>
          {visibleItems.map(item => (
            <button key={item.id} onClick={() => onNavigate(item.id)}
              style={{
                ...miniNavBtnCss,
                color: currentView === item.id ? colors.primary : colors.textMuted,
                background: currentView === item.id ? colors.overlaySecondary : 'transparent',
              }}
              title={item.label}>
              {item.icon}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div style={{ width: 200, background: '#000', borderRight: '1px solid #141414', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
      <div style={{ padding: '16px 18px', borderBottom: '1px solid #141414' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 16, fontWeight: 900, color: colors.primary, letterSpacing: 3 }}>SEMESTRA</div>
          <button onClick={() => setCollapsed(true)} style={{ background: 'none', border: 'none', color: colors.textMuted, cursor: 'pointer', fontSize: 16, padding: '2px 6px' }}>&lt;</button>
        </div>
        <div style={{ fontSize: 10, color: colors.textDisabled, letterSpacing: 2, marginTop: 2 }}>WINDOWS</div>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '8px 0' }}>
        {visibleItems.map(item => (
          <button key={item.id} onClick={() => onNavigate(item.id)}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '10px 18px',
              background: currentView === item.id ? colors.overlaySecondary : 'transparent',
              border: 'none', color: currentView === item.id ? colors.primary : colors.textMuted,
              cursor: 'pointer', fontSize: 11, fontWeight: 600, letterSpacing: 1.5, textTransform: 'uppercase' as const,
              borderLeft: currentView === item.id ? `2px solid ${colors.primary}` : '2px solid transparent',
            }}>
            <span style={{ fontSize: 14, width: 20, textAlign: 'center' as const }}>{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      <div style={{ padding: '12px 18px', borderTop: '1px solid #141414' }}>
        <div style={{ fontSize: 11, color: colors.textDisabled, letterSpacing: 0.5 }}>{user?.user_metadata?.full_name || user?.email}</div>
        <div style={{ fontSize: 9, color: colors.primary, letterSpacing: 1, marginTop: 2 }}>{isAdmin ? 'ADMIN' : isClassRep ? 'CLASS REP' : 'STUDENT'}</div>
      </div>
    </div>
  )
}

const miniNavBtnCss: React.CSSProperties = {
  width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: 'none', border: 'none', cursor: 'pointer', borderRadius: 2, fontSize: 16,
  transition: 'all 0.15s',
}

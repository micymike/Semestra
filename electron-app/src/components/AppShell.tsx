// ═══════════════════════════════════════════════════════════════════════════
// AppShell — Desktop sidebar navigation
// Mirrors mobile's 4 tabs: Home · Class Mgmt · Study Hub · Account
// ═══════════════════════════════════════════════════════════════════════════

import React, { useState } from 'react'
import { useWindowsAuth } from '../contexts/AuthContext'
import { colors } from '../theme'

type NavItem = { id: string; label: string; icon: string; repOnly?: boolean; adminOnly?: boolean }

const SECTIONS: { key: string; title: string; items: NavItem[] }[] = [
  {
    key: 'home',
    title: 'HOME',
    items: [{ id: 'home', label: 'Home', icon: '◆' }],
  },
  {
    key: 'class',
    title: 'CLASS',
    items: [
      { id: 'units', label: 'Units', icon: '◈' },
      { id: 'explore', label: 'Class members', icon: '●' },
      { id: 'create-unit', label: 'New unit', icon: '+', repOnly: true },
      { id: 'import-units', label: 'Import units', icon: '↑', repOnly: true },
    ],
  },
  {
    key: 'study-hub',
    title: 'STUDY HUB',
    items: [
      { id: 'study-hub', label: 'Study Hub', icon: '✦' },
    ],
  },
  {
    key: 'account',
    title: 'ACCOUNT',
    items: [
      { id: 'settings', label: 'Account', icon: '⚙' },
    ],
  },
]

// Desktop-only tools that exist in code but NOT in mobile tabs
// These are kept accessible via keyboard shortcuts but hidden from sidebar
const DESKTOP_ONLY_IDS = new Set(['ai-tutor', 'exam-prep', 'search', 'admin', 'commons', 'polls'])

const COLLAPSED_IDS = ['home', 'units', 'study-hub', 'settings']

interface Props { currentView: string; onNavigate: (view: string) => void }

function navButtonStyle(currentView: string, id: string): React.CSSProperties {
  const active = currentView === id
  return {
    display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: '8px 18px',
    background: active ? colors.overlaySecondary : 'transparent',
    border: 'none', color: active ? colors.primary : colors.textMuted,
    cursor: 'pointer', fontSize: 11, fontWeight: 600, letterSpacing: 1.2,
    borderLeft: active ? `2px solid ${colors.primary}` : '2px solid transparent',
  }
}

export default function AppShell({ currentView, onNavigate }: Props) {
  const [collapsed, setCollapsed] = useState(false)
  const { user, isClassRep, isAdmin } = useWindowsAuth()

  const visibleFor = (item: NavItem) => {
    if (item.repOnly && !isClassRep) return false
    if (item.adminOnly && !isAdmin && !isClassRep) return false
    return true
  }

  const renderRow = (item: NavItem) => (
    <button key={item.id} onClick={() => onNavigate(item.id)} style={navButtonStyle(currentView, item.id)}>
      <span style={{ fontSize: 13, width: 18, textAlign: 'center' as const }}>{item.icon}</span>
      <span style={item.repOnly ? { color: colors.primary, fontSize: 10 } : undefined}>{item.label}</span>
    </button>
  )

  const renderSectionTitle = (title: string) => (
    <div style={{ padding: '10px 18px 2px', fontSize: 9, color: colors.textDisabled, letterSpacing: 2 }}>
      {title}
    </div>
  )

  if (collapsed) {
    const miniItems: NavItem[] = SECTIONS.flatMap((s) => s.items).filter((it) => COLLAPSED_IDS.includes(it.id))
    return (
      <div style={{ width: 56, background: '#000', borderRight: '1px solid #141414', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 12, gap: 2 }}>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 900, color: colors.primary, letterSpacing: 2 }}>S</div>
        </div>
        <button onClick={() => setCollapsed(false)} style={{ ...miniNavBtnCss }}>&gt;</button>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, marginTop: 8 }}>
          {miniItems.map((item) => (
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
    <div style={{ width: 210, background: '#000', borderRight: '1px solid #141414', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
      <div style={{ padding: '16px 18px', borderBottom: '1px solid #141414' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 16, fontWeight: 900, color: colors.primary, letterSpacing: 3 }}>SEMESTRA</div>
          <button onClick={() => setCollapsed(true)} style={{ background: 'none', border: 'none', color: colors.textMuted, cursor: 'pointer', fontSize: 16, padding: '2px 6px' }}>&lt;</button>
        </div>
        <div style={{ fontSize: 10, color: colors.textDisabled, letterSpacing: 2, marginTop: 2 }}>WINDOWS</div>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '6px 0' }}>
        {SECTIONS.map((section) => {
          const items = section.items.filter(visibleFor)
          if (items.length === 0) return null
          return (
            <div key={section.key}>
              {renderSectionTitle(section.title)}
              {items.map(renderRow)}
            </div>
          )
        })}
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

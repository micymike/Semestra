import React, { useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { useWindowsAuth } from '../contexts/AuthContext'
import { AdCampaign, AdService, resolveAdTarget } from '@/lib/ads-service'

// Views where an ad would sit on top of active work. Desktop parity with the
// mobile suppression list.
const FOCUSED_VIEWS = [
  'ai-tutor',
  'exam-prep',
  'study-hub',
  'notes',
  'flashcards',
  'search',
  'admin',
  'unit-detail',
  'vault',
  'create-unit',
  'import-units',
  'class-creation',
]

// In-app routes from a campaign CTA, mapped to the desktop view names.
const INTERNAL_ROUTES: Record<string, string> = {
  '/home': 'home',
  '/ai-tools': 'study-hub',
  '/settings': 'settings',
}

interface Props {
  currentView: string
  onNavigate: (view: string) => void
}

export default function AdBanner({ currentView, onNavigate }: Props) {
  const { user, isAdmin, isClassRep } = useWindowsAuth()
  const [campaign, setCampaign] = useState<AdCampaign | null>(null)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    let alive = true
    const role = isAdmin ? 'admin' : isClassRep ? 'class_rep' : 'student'
    AdService.getCampaignForPlacement('global_banner', { role })
      .then(async (served) => {
        if (!alive || !served) return
        const dismissed = await AdService.isDismissed(served.id)
        if (!alive) return
        setCampaign(served)
        setHidden(dismissed)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const suppressed = FOCUSED_VIEWS.includes(currentView)

  useEffect(() => {
    if (campaign && !hidden && !suppressed) {
      AdService.logImpression(campaign, 'desktop', user?.id)
    }
  }, [campaign?.id, hidden, suppressed])

  if (!campaign || hidden || suppressed) return null

  const target = resolveAdTarget(campaign.cta_url)

  const handleClick = () => {
    AdService.logClick(campaign, 'desktop', user?.id)
    if (target.kind === 'internal') {
      const view = INTERNAL_ROUTES[target.path]
      if (view) onNavigate(view)
    } else if (target.kind === 'external') {
      window.open(target.url, '_blank', 'noopener,noreferrer')
    }
  }

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation()
    setHidden(true)
    AdService.dismiss(campaign.id)
  }

  const accent = campaign.accent_color || colors.primary

  return (
    <div
      onClick={handleClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        margin: '8px 12px 0',
        padding: '10px 12px',
        backgroundColor: colors.backgroundSecondary,
        border: `1px solid ${colors.borderTertiary}`,
        borderLeft: `3px solid ${accent}`,
        borderRadius: 2,
        cursor: 'pointer',
      }}
    >
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ ...typography.micro, color: colors.textFaint }}>SPONSORED</span>
        <span style={{ fontSize: 13, fontWeight: 700, color: colors.textPrimary }}>{campaign.title}</span>
        {campaign.body && (
          <span
            style={{
              fontSize: 11,
              color: colors.textMuted,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {campaign.body}
          </span>
        )}
      </div>

      {campaign.cta_label && (
        <div
          style={{
            padding: '6px 12px',
            borderRadius: 999,
            backgroundColor: colors.overlayPrimary,
            border: `1px solid ${colors.borderSecondary}`,
            color: colors.primary,
            ...typography.button,
            fontSize: 10,
            whiteSpace: 'nowrap',
          }}
        >
          {campaign.cta_label}
        </div>
      )}

      <button
        onClick={handleDismiss}
        aria-label="Dismiss ad"
        style={{
          background: 'transparent',
          border: 'none',
          color: colors.textMuted,
          cursor: 'pointer',
          fontSize: 14,
          lineHeight: 1,
          padding: 4,
        }}
      >
        ×
      </button>
    </div>
  )
}

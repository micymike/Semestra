import React, { useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import BulletinScreen from './BulletinScreen'
import VaultScreen from './VaultScreen'
import { ArchiveModeService, ArchiveMode } from '../services/archive-mode-service'

const TABS = ['BULLETIN', 'VAULT'] as const

interface Props { unitId: string; onBack: () => void }

export default function UnitDetailScreen({ unitId, onBack }: Props) {
  const [tab, setTab] = useState<'BULLETIN' | 'VAULT'>('BULLETIN')
  const [unit, setUnit] = useState<any>(null)
  const [archiveMode, setArchiveMode] = useState<ArchiveMode | null>(null)

  useEffect(() => {
    supabase.from('units').select('*').eq('id', unitId).maybeSingle().then(({ data }) => setUnit(data))
  }, [unitId])

  useEffect(() => {
    ArchiveModeService.get().then(setArchiveMode)
  }, [])

  const readOnly = !!archiveMode || !!unit?.is_archived

  return (
    <div style={{ flex: 1, background: colors.background, display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 20px', borderBottom: `1px solid ${colors.borderTertiary}` }}>
        <button onClick={onBack} style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.primary, fontSize: 20 }}>←</button>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, color: colors.textPrimary }}>{unit?.name || 'Unit'}</div>
          {unit?.code && <div style={{ fontSize: 11, color: colors.primary, letterSpacing: 1 }}>{unit.code}</div>}
        </div>
        {readOnly && (
          <div style={{ marginLeft: 'auto', padding: '4px 10px', background: 'rgba(245,158,11,0.15)', borderRadius: 2 }}>
            <span style={{ fontSize: 9, color: colors.warning, letterSpacing: 1.5, fontWeight: 700 }}>READ-ONLY</span>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', borderBottom: `1px solid ${colors.borderTertiary}` }}>
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)}
            style={{
              flex: 1, padding: '12px 0', border: 'none', background: 'none', cursor: 'pointer',
              color: tab === t ? colors.primary : colors.textMuted,
              borderBottom: tab === t ? `2px solid ${colors.primary}` : '2px solid transparent',
              fontSize: 11, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase' as const,
            }}>
            {t}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, overflow: 'auto' }}>
        {tab === 'BULLETIN' ? <BulletinScreen unitId={unitId} readOnly={readOnly} /> : <VaultScreen unitId={unitId} readOnly={readOnly} />}
      </div>
    </div>
  )
}

import React, { useState, useEffect } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

interface Props { onBack: () => void; onCreated?: () => void }

export default function CreateUnitScreen({ onBack, onCreated }: Props) {
  const { user } = useWindowsAuth()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [activePeriod, setActivePeriod] = useState<any>(null)

  useEffect(() => {
    loadActivePeriod()
  }, [])

  const loadActivePeriod = async () => {
    const course = await windowsStorage.getSelectedCourse<{ id?: string }>()
    if (!course?.id) return
    // Get user's enrollment to find class_id
    const { data: enrollment } = await supabase
      .from('class_enrollments')
      .select('class_id, role')
      .eq('user_id', user!.id)
      .single()
    if (!enrollment) return
    // Get active period
    const { data: period } = await supabase
      .from('academic_periods')
      .select('*')
      .eq('class_id', enrollment.class_id)
      .eq('is_active', true)
      .eq('is_archived', false)
      .single()
    setActivePeriod(period)
  }

  const handleCreate = async () => {
    if (!code.trim() || !name.trim()) { setError('Both code and name are required'); return }
    if (!activePeriod) { setError('No active period found. Create a semester first.'); return }
    setLoading(true); setError('')
    try {
      // Check for duplicate code in same period
      const { data: existing } = await supabase
        .from('units')
        .select('id')
        .eq('code', code.trim().toUpperCase())
        .eq('period_id', activePeriod.id)
        .maybeSingle()
      if (existing) { setError('A unit with this code already exists in this period'); setLoading(false); return }

      const { error: insertErr } = await supabase.from('units').insert({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        period_id: activePeriod.id,
        class_id: activePeriod.class_id,
      })
      if (insertErr) throw insertErr
      alert(`Unit ${code.trim().toUpperCase()} created!`)
      onCreated?.()
      onBack()
    } catch (err: any) { setError(err.message || 'Failed to create unit') }
    finally { setLoading(false) }
  }

  return (
    <div style={{ flex: 1, background: colors.background, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 480, padding: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <button onClick={onBack} style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.primary, fontSize: 20 }}>←</button>
          <div style={typography.subtitle}>Create Unit</div>
        </div>
        {activePeriod && (
          <div style={{ ...gStyles.badge, marginBottom: 16 }}>
            <span style={gStyles.badgeText}>{activePeriod.name}</span>
          </div>
        )}
        {error && <div style={{ padding: '12px 16px', background: colors.errorBg, border: `1px solid ${colors.errorBorder}`, borderRadius: 2, color: '#fca5a5', fontSize: 12, marginBottom: 16 }}>{error}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <div style={gStyles.label}>UNIT CODE</div>
            <input style={gStyles.input} value={code} onChange={e => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. SMA 2301" autoFocus />
          </div>
          <div>
            <div style={gStyles.label}>UNIT NAME</div>
            <input style={gStyles.input} value={name} onChange={e => setName(e.target.value)}
              placeholder="e.g. Real Analysis I" />
          </div>
          <button style={gStyles.primaryBtn} onClick={handleCreate} disabled={loading || !code.trim() || !name.trim()}>
            <span style={gStyles.primaryBtnText}>{loading ? 'CREATING...' : 'CREATE UNIT'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { width: '100%', background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 14px', color: colors.textPrimary, fontSize: 14, outline: 'none', boxSizing: 'border-box' as const },
  label: { fontSize: 10, fontWeight: 700, letterSpacing: 2.5, textTransform: 'uppercase' as const, color: colors.primary, marginBottom: 6 },
  primaryBtn: { width: '100%', background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer' },
  primaryBtnText: { ...typography.button, color: '#000000' },
  badge: { borderWidth: 1, borderColor: colors.borderPrimary, padding: '4px 10px', borderRadius: 2, alignSelf: 'flex-start' as const },
  badgeText: { fontSize: 9, color: colors.primary, fontWeight: 700, letterSpacing: 2 },
}

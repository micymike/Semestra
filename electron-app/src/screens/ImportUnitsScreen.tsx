import React, { useState, useCallback } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { extractUnitsFromTimetable } from '@/lib/timetable-ai-service'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

interface ExtractedUnit { code: string; name: string }
interface Props { onBack: () => void; onCreated?: () => void }

export default function ImportUnitsScreen({ onBack, onCreated }: Props) {
  const { user } = useWindowsAuth()
  const [step, setStep] = useState<'upload' | 'review'>('upload')
  const [units, setUnits] = useState<ExtractedUnit[]>([])
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [activePeriod, setActivePeriod] = useState<any>(null)

  const processImage = async (file: File) => {
    setLoading(true); setError('')
    try {
      const base64 = await fileToBase64(file)
      const result = await extractUnitsFromTimetable(base64, file.type || 'image/jpeg')
      if (result.error) { setError(result.error); setLoading(false); return }
      if (!result.units.length) { setError('No units found. Try a clearer photo.'); setLoading(false); return }
      setUnits(result.units)
      // Load active period
      const { data: enrollment } = await supabase.from('class_enrollments').select('class_id').eq('user_id', user!.id).single()
      if (enrollment) {
        const { data: period } = await supabase.from('academic_periods').select('*').eq('class_id', enrollment.class_id).eq('is_active', true).eq('is_archived', false).single()
        setActivePeriod(period)
      }
      setStep('review')
    } catch (err: any) { setError(err.message || 'Failed to analyze image') }
    finally { setLoading(false) }
  }

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file && (file.type.startsWith('image/') || file.name.endsWith('.pdf'))) processImage(file)
  }, [])

  const handleFileSelect = async () => {
    // @ts-ignore
    const filePaths: string[] | null = await window.semastra?.openFileDialog()
    if (filePaths && filePaths.length > 0) {
      const path = filePaths[0]
      const blob = await fetch(`file://${path}`).then(r => r.blob())
      const file = new File([blob], path.split(/[/\\]/).pop() || 'timetable.jpg', { type: 'image/jpeg' })
      processImage(file)
    }
  }

  const handleCreateAll = async () => {
    if (!activePeriod) { setError('No active period found'); return }
    setCreating(true); setError('')
    try {
      let created = 0
      for (const unit of units) {
        const { error: insertErr } = await supabase.from('units').upsert({
          code: unit.code.toUpperCase(),
          name: unit.name,
          period_id: activePeriod.id,
          class_id: activePeriod.class_id,
        }, { onConflict: 'code,period_id', ignoreDuplicates: true })
        if (!insertErr) created++
      }
      alert(`Created ${created} units!`)
      onCreated?.()
      onBack()
    } catch (err: any) { setError(err.message || 'Failed to create units') }
    finally { setCreating(false) }
  }

  const updateUnit = (idx: number, field: keyof ExtractedUnit, value: string) => {
    setUnits(prev => prev.map((u, i) => i === idx ? { ...u, [field]: value } : u))
  }
  const removeUnit = (idx: number) => setUnits(prev => prev.filter((_, i) => i !== idx))

  if (step === 'upload') {
    return (
      <div style={{ flex: 1, background: colors.background, display: 'flex', justifyContent: 'center' }}>
        <div style={{ width: '100%', maxWidth: 520, padding: 32 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
            <button onClick={onBack} style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.primary, fontSize: 20 }}>←</button>
            <div>
              <div style={typography.subtitle}>Import Units from Timetable</div>
              <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>AI will extract unit codes and names from your timetable image</div>
            </div>
          </div>
          {error && <div style={{ padding: '12px 16px', background: colors.errorBg, border: `1px solid ${colors.errorBorder}`, borderRadius: 2, color: '#fca5a5', fontSize: 12, marginBottom: 16 }}>{error}</div>}
          <div
            onDragOver={e => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={handleFileSelect}
            style={{
              border: `2px dashed ${dragOver ? colors.primary : colors.borderDefault}`,
              borderRadius: 4, padding: 60, textAlign: 'center' as const, cursor: 'pointer',
              background: dragOver ? colors.overlaySecondary : colors.backgroundSecondary,
              transition: 'all 0.2s',
            }}>
            {loading ? (
              <div><span className="spinner" /><div style={{ marginTop: 12, fontSize: 13, color: colors.textMuted }}>Analyzing timetable...</div></div>
            ) : (
              <div>
                <div style={{ fontSize: 40, marginBottom: 12, opacity: 0.5 }}>📄</div>
                <div style={{ fontSize: 14, color: colors.textSecondary }}>Drop a timetable image here</div>
                <div style={{ fontSize: 12, color: colors.textMuted, marginTop: 8 }}>or click to browse</div>
                <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 12 }}>Supports: PNG, JPG, JPEG, WebP</div>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ flex: 1, background: colors.background, display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: 600, padding: 32 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <button onClick={() => setStep('upload')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.primary, fontSize: 20 }}>←</button>
          <div>
            <div style={typography.subtitle}>Review Extracted Units</div>
            <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>{units.length} units found — edit or remove before creating</div>
          </div>
        </div>
        {error && <div style={{ padding: '12px 16px', background: colors.errorBg, border: `1px solid ${colors.errorBorder}`, borderRadius: 2, color: '#fca5a5', fontSize: 12, marginBottom: 16 }}>{error}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 400, overflow: 'auto', marginBottom: 20 }}>
          {units.map((unit, idx) => (
            <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '10px 14px', background: colors.backgroundSecondary, border: `1px solid ${colors.borderLighter}`, borderRadius: 2 }}>
              <input style={{ ...gStyles.input, width: 100, flex: 'none' }} value={unit.code} onChange={e => updateUnit(idx, 'code', e.target.value)} />
              <input style={{ ...gStyles.input, flex: 1 }} value={unit.name} onChange={e => updateUnit(idx, 'name', e.target.value)} />
              <button onClick={() => removeUnit(idx)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.error, fontSize: 16 }}>×</button>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          <button onClick={() => setStep('upload')} style={gStyles.secondaryBtn}><span style={gStyles.secondaryBtnText}>REDO</span></button>
          <button onClick={handleCreateAll} disabled={creating || units.length === 0} style={{ ...gStyles.primaryBtn, flex: 1 }}>
            <span style={gStyles.primaryBtnText}>{creating ? 'CREATING...' : `CREATE ${units.length} UNITS`}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = reader.result as string
      resolve(result.split(',')[1] || result)
    }
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
}

const gStyles: Record<string, React.CSSProperties> = {
  input: { background: colors.backgroundSecondary, border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '10px 12px', color: colors.textPrimary, fontSize: 13, outline: 'none' },
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  primaryBtnText: { ...typography.button, color: '#000000' },
  secondaryBtn: { background: 'transparent', border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '12px 20px', cursor: 'pointer' },
  secondaryBtnText: { ...typography.button, color: colors.textSecondary },
}

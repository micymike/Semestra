import React, { useEffect, useState } from 'react'
import { colors } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { useWindowsAuth } from '../contexts/AuthContext'
import { windowsStorage } from '../services/electron-storage'

type AdminTab = 'members' | 'codes'
type MemberRole = 'student' | 'class_rep'

export default function AdminScreen() {
  const { user } = useWindowsAuth()
  const [members, setMembers] = useState<any[]>([])
  const [inviteCodes, setInviteCodes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<AdminTab>('members')
  const [currentClassId, setCurrentClassId] = useState<string | null>(null)
  const [currentClassName, setCurrentClassName] = useState('')

  const loadAdminData = async () => {
    setLoading(true)
    try {
      const selectedCourse = await windowsStorage.getSelectedCourse<{ id: string; name?: string; course_name?: string }>()
      const classId = selectedCourse?.id || null
      setCurrentClassId(classId)
      setCurrentClassName(selectedCourse?.name || selectedCourse?.course_name || '')

      if (!classId) {
        setMembers([])
        setInviteCodes([])
        return
      }

      const [enrollments, codes] = await Promise.all([
        supabase
          .from('class_enrollments')
          .select('id, user_id, role, joined_at, users(id, full_name, email, role)')
          .eq('class_id', classId)
          .eq('is_active', true)
          .order('joined_at', { ascending: false }),
        supabase
          .from('invite_codes')
          .select('*')
          .eq('class_id', classId)
          .order('created_at', { ascending: false }),
      ])

      if (enrollments.data) {
        setMembers(enrollments.data.map((row: any) => ({
          enrollmentId: row.id,
          id: row.user_id,
          full_name: row.users?.full_name || 'Unknown',
          email: row.users?.email || '',
          role: row.role || row.users?.role || 'student',
        })))
      }
      if (codes.data) setInviteCodes(codes.data)
    } catch (error) {
      console.error('[Admin] loadAdminData error:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadAdminData() }, [user?.id])

  const removeMember = async (id: string) => {
    if (!currentClassId || !confirm('Remove this member from the class?')) return
    await supabase
      .from('class_enrollments')
      .update({ is_active: false })
      .eq('user_id', id)
      .eq('class_id', currentClassId)
    setMembers(m => m.filter(x => x.id !== id))
  }

  const updateRole = async (id: string, role: MemberRole) => {
    if (!currentClassId) return
    await supabase
      .from('class_enrollments')
      .update({ role })
      .eq('user_id', id)
      .eq('class_id', currentClassId)
    setMembers(m => m.map(x => x.id === id ? { ...x, role } : x))
  }

  const generateCode = async () => {
    if (!currentClassId) { alert('Select a class first'); return }
    const code = Math.random().toString(36).substring(2, 8).toUpperCase()
    const { error } = await supabase.from('invite_codes').insert({
      code,
      class_id: currentClassId,
      created_by: user?.id,
      max_uses: 100,
      uses_count: 0,
      is_active: true,
    })
    if (error) { alert(error.message); return }
    loadAdminData()
  }

  const revokeCode = async (id: string) => {
    await supabase.from('invite_codes').update({ is_active: false }).eq('id', id)
    setInviteCodes(codes => codes.map(c => c.id === id ? { ...c, is_active: false } : c))
  }

  return (
    <div style={{ flex: 1, background: colors.background }}>
      <div style={{ padding: '16px 20px', borderBottom: `1px solid ${colors.borderTertiary}` }}>
        <div style={{ fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>Admin</div>
        <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 4, letterSpacing: 1 }}>
          {currentClassName ? `${currentClassName.toUpperCase()} · ` : ''}CLASS MANAGEMENT
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          {(['members', 'codes'] as const).map(t => (
            <button key={t} onClick={() => setTab(t)}
              style={{
                padding: '6px 14px', borderRadius: 2, border: `1px solid ${tab === t ? colors.borderPrimary : colors.borderDefault}`,
                background: tab === t ? colors.overlaySecondary : 'transparent', cursor: 'pointer',
                color: tab === t ? colors.primary : colors.textMuted, fontSize: 10, fontWeight: 700, letterSpacing: 1,
              }}>
              {t.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div style={{ overflow: 'auto', flex: 1, padding: 20 }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><span className="spinner spinner-lg" /></div>
        ) : tab === 'members' ? (
          members.length === 0 ? (
            <div style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center' }}>No class members</div>
          ) : members.map(m => (
            <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, borderBottom: `1px solid ${colors.borderTertiary}` }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: colors.textPrimary }}>{m.full_name}</div>
                <div style={{ fontSize: 11, color: colors.textMuted }}>{m.email} · {m.role}</div>
              </div>
              <button onClick={() => updateRole(m.id, m.role === 'class_rep' ? 'student' : 'class_rep')} style={styles.actionButton}>
                {m.role === 'class_rep' ? 'MAKE STUDENT' : 'MAKE REP'}
              </button>
              <button onClick={() => removeMember(m.id)} style={{ ...styles.actionButton, borderColor: colors.errorBorder, color: colors.error }}>REMOVE</button>
            </div>
          ))
        ) : (
          <div>
            <button onClick={generateCode} style={styles.primaryButton}>GENERATE CODE</button>
            {inviteCodes.length === 0 ? (
              <div style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', padding: 20 }}>No invite codes yet</div>
            ) : inviteCodes.map(c => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, borderBottom: `1px solid ${colors.borderTertiary}` }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: 'monospace', fontSize: 14, fontWeight: 700, color: c.is_active ? colors.primary : colors.textDisabled }}>{c.code}</div>
                  <div style={{ fontSize: 11, color: colors.textMuted }}>{c.uses_count || 0} / {c.max_uses || 100} uses</div>
                </div>
                {c.is_active && <button onClick={() => revokeCode(c.id)} style={{ ...styles.actionButton, borderColor: colors.errorBorder, color: colors.error }}>REVOKE</button>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  actionButton: { background: 'none', border: `1px solid ${colors.borderDefault}`, borderRadius: 2, padding: '4px 10px', cursor: 'pointer', color: colors.primary, fontSize: 10 },
  primaryButton: { background: colors.primary, border: 'none', borderRadius: 2, padding: '10px 20px', cursor: 'pointer', color: '#000', fontSize: 11, fontWeight: 800, letterSpacing: 1, marginBottom: 16 },
}

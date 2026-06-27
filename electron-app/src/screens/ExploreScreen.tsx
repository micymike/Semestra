import React, { useEffect, useState } from 'react'
import { colors, typography } from '../theme'
import { supabase } from '@/lib/supabase-client'
import { InviteCodeService } from '@/lib/invite-code-service'
import { windowsStorage } from '../services/electron-storage'

export default function ExploreScreen() {
  const [loading, setLoading] = useState(true)
  const [members, setMembers] = useState<any[]>([])
  const [currentCourseName, setCurrentCourseName] = useState('')

  useEffect(() => {
    const load = async () => {
      const cached = await windowsStorage.getSelectedCourse<{ id: string; name?: string; course_name?: string }>()
      let courseId = cached?.id || null
      let courseName = cached?.name || cached?.course_name || ''

      if (!courseId) {
        const { data: authData } = await supabase.auth.getUser()
        const enrolled = authData.user?.id ? await InviteCodeService.getUserClassEnrollments(authData.user.id) : null
        if (enrolled) {
          courseId = enrolled.id
          courseName = enrolled.course_name || enrolled.name || ''
        }
      }

      setCurrentCourseName(courseName)

      if (courseId) {
        const { data } = await supabase
          .from('class_enrollments')
          .select('user_id, role, users(id, full_name, email)')
          .eq('class_id', courseId)
          .eq('is_active', true)

        if (data) {
          setMembers(data.map((row: any) => ({
            id: row.user_id,
            full_name: row.users?.full_name || 'Unknown',
            email: row.users?.email || '',
            role: row.role || 'student',
          })))
        }
      }

      setLoading(false)
    }

    load()
  }, [])

  return (
    <div style={{ flex: 1, background: colors.background }}>
      <div style={{ padding: '16px 20px' }}>
        <div style={{ fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>Explore</div>
        <div style={{ fontSize: 11, color: colors.textDisabled, marginTop: 4 }}>
          {currentCourseName ? `${currentCourseName.toUpperCase()} · ` : ''}CLASS MEMBERS
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '0 20px 16px' }}>
        <div style={{ flex: 1, background: colors.backgroundSecondary, borderRadius: 2, padding: 14, border: `1px solid ${colors.borderLight}`, textAlign: 'center' }}>
          <div style={{ fontSize: 24, fontWeight: 900, color: colors.primary }}>{members.length}</div>
          <div style={styles.statLab}>Members</div>
        </div>
        <div style={{ flex: 1, background: colors.backgroundSecondary, borderRadius: 2, padding: 14, border: `1px solid ${colors.borderLight}`, textAlign: 'center' }}>
          <div style={{ fontSize: 24, fontWeight: 900, color: colors.primary }}>{members.filter(m => m.role === 'class_rep').length}</div>
          <div style={styles.statLab}>Reps</div>
        </div>
      </div>
      <div style={{ overflow: 'auto', flex: 1, padding: '0 20px 20px' }}>
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 40 }}><span className="spinner spinner-lg" /></div>
        ) : members.map(m => (
          <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: `1px solid ${colors.borderTertiary}` }}>
            <div style={{ width: 36, height: 36, borderRadius: 2, background: colors.overlaySecondary, border: `1px solid ${colors.borderSecondary}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: colors.primary }}>
              {m.full_name?.[0] || '?'}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: colors.textPrimary }}>{m.full_name || 'Unknown'}</div>
              <div style={{ fontSize: 11, color: colors.primary }}>{m.role?.toUpperCase()?.replace('_', ' ') || 'STUDENT'}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  statLab: { fontSize: 10, color: colors.textDisabled, textTransform: 'uppercase', letterSpacing: 1, marginTop: 4 },
}

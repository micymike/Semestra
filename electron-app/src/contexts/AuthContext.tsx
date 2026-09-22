import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase-client'
import { Session, User } from '@supabase/supabase-js'

interface AuthContextType {
  user: User | null
  session: Session | null
  loading: boolean
  isClassRep: boolean
  isAdmin: boolean
  hasClass: boolean
  signIn: (email: string, password: string) => Promise<{ success: boolean; error?: string }>
  signUp: (email: string, password: string, fullName: string) => Promise<{ success: boolean; error?: string }>
  signInWithGoogle: () => Promise<{ success: boolean; error?: string }>
  sendOTP: (email: string) => Promise<{ success: boolean; error?: string }>
  verifyOTP: (email: string, token: string) => Promise<{ success: boolean; error?: string }>
  updateRole: (role: 'student' | 'class_rep') => Promise<{ success: boolean; error?: string }>
  signOut: () => Promise<void>
  refreshSession: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | null>(null)

export function useWindowsAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useWindowsAuth must be used within AuthProvider')
  return ctx
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [userRole, setUserRole] = useState<string | null>(null)
  const [hasClass, setHasClass] = useState(false)

  const isClassRep = userRole === 'class_rep'
  const isAdmin = userRole === 'admin'

  const fetchRole = useCallback(async (userId: string) => {
    try {
      const { data } = await supabase.from('users').select('role').eq('id', userId).maybeSingle()
      if (data) setUserRole(data.role)
      // Check class enrollment
      const { data: enrollment } = await supabase.from('class_enrollments').select('id').eq('user_id', userId).limit(1)
      setHasClass(!!enrollment?.length)
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s)
      setUser(s?.user ?? null)
      if (s?.user) fetchRole(s.user.id)
      setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
      setUser(s?.user ?? null)
      if (s?.user) fetchRole(s.user.id)
    })

    return () => subscription.unsubscribe()
  }, [fetchRole])

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      return error ? { success: false, error: error.message } : { success: true }
    } catch (e: any) { return { success: false, error: e?.message || 'Sign in failed' } }
  }

  const signUp = async (email: string, password: string, fullName: string) => {
    try {
      const { error } = await supabase.auth.signUp({
        email, password,
        options: { data: { full_name: fullName } },
      })
      return error ? { success: false, error: error.message } : { success: true }
    } catch (e: any) { return { success: false, error: e?.message || 'Sign up failed' } }
  }

  const signInWithGoogle = async () => {
    try {
      const redirectTo = window.semastra?.isElectron ? 'semestra://auth/callback' : `${window.location.origin}/auth/callback`
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true },
      })
      if (error) return { success: false, error: error.message }
      if (!data?.url) return { success: false, error: 'No OAuth URL' }
      window.open(data.url, '_blank')

      if (window.semastra?.onDeepLink) {
        return new Promise<{ success: boolean; error?: string }>((resolve) => {
          window.semastra!.onDeepLink!((url: string) => {
            const params = new URLSearchParams(url.split('#')[1])
            const accessToken = params.get('access_token')
            const refreshToken = params.get('refresh_token')
            if (accessToken && refreshToken) {
              supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
            }
            resolve({ success: true })
          })
        })
      }
      return { success: true }
    } catch (e: any) { return { success: false, error: e?.message || 'Google sign in failed' } }
  }

  const sendOTP = async (email: string) => {
    try {
      const { error } = await supabase.auth.signInWithOtp({ email })
      return error ? { success: false, error: error.message } : { success: true }
    } catch (e: any) { return { success: false, error: e?.message || 'Failed to send OTP' } }
  }

  const verifyOTP = async (email: string, token: string) => {
    try {
      const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })
      return error ? { success: false, error: error.message } : { success: true }
    } catch (e: any) { return { success: false, error: e?.message || 'Invalid OTP' } }
  }

  const updateRole = async (role: 'student' | 'class_rep') => {
    try {
      if (!user?.id) return { success: false, error: 'Not authenticated' }
      const { error } = await supabase.from('users').upsert({ id: user.id, role }, { onConflict: 'id' })
      if (error) return { success: false, error: error.message }
      setUserRole(role)
      return { success: true }
    } catch (e: any) { return { success: false, error: e?.message || 'Failed to update role' } }
  }

  const signOut = async () => {
    await supabase.auth.signOut()
    setUser(null)
    setSession(null)
    setUserRole(null)
    setHasClass(false)
  }

  const refreshSession = async () => {
    const { data: { session: s } } = await supabase.auth.getSession()
    setSession(s)
    setUser(s?.user ?? null)
    if (s?.user) fetchRole(s.user.id)
  }

  return (
    <AuthContext.Provider value={{ user, session, loading, isClassRep, isAdmin, hasClass, signIn, signUp, signInWithGoogle, sendOTP, verifyOTP, updateRole, signOut, refreshSession }}>
      {children}
    </AuthContext.Provider>
  )
}

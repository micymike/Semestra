import React, { useEffect, useState } from 'react'
import { useWindowsAuth } from '../contexts/AuthContext'
import { colors, typography } from '../theme'

type AuthMode = 'signin' | 'signup' | 'otp' | 'role-select' | 'class-create' | 'invite-code'

export default function LoginScreen() {
  const { signIn, signUp, signInWithGoogle, sendOTP, verifyOTP, updateRole } = useWindowsAuth()
  const [mode, setMode] = useState<AuthMode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [otpCode, setOtpCode] = useState('')
  const [otpTimer, setOtpTimer] = useState(0)
  const [selectedRole, setSelectedRole] = useState<'student' | 'class_rep' | null>(null)
  const [pwVisible, setPwVisible] = useState(false)
  const [pwConfirmVisible, setPwConfirmVisible] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [focusedField, setFocusedField] = useState<string | null>(null)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const t1 = setTimeout(() => setVisible(true), 50)
    return () => clearTimeout(t1)
  }, [])

  useEffect(() => {
    if (otpTimer <= 0) return
    const t = setInterval(() => setOtpTimer(p => p - 1), 1000)
    return () => clearInterval(t)
  }, [otpTimer])

  const handleSignIn = async () => {
    if (!email.trim() || !password.trim()) { alert('Please enter both email and password.'); return }
    setBusy(true)
    const result = await signIn(email, password)
    setBusy(false)
    if (!result.success) alert(result.error || 'Sign in failed')
  }

  const handleSignUp = async () => {
    if (!email.trim() || !password.trim() || !fullName.trim()) { alert('Please fill in all fields.'); return }
    if (confirmEmail !== email) { alert('Email addresses do not match.'); return }
    if (confirmPassword !== password) { alert('Passwords do not match.'); return }
    if (password.length < 6) { alert('Password must be at least 6 characters.'); return }
    setBusy(true)
    const result = await signUp(email, password, fullName)
    setBusy(false)
    if (result.success) alert('Account created! Please check your email to confirm your account before signing in.')
    else alert(result.error || 'Registration failed')
  }

  const handleSendOTP = async () => {
    if (!email.trim()) { alert('Enter email.'); return }
    setBusy(true)
    const result = await sendOTP(email)
    setBusy(false)
    if (result.success) { setOtpTimer(600); setMode('otp') }
    else alert(result.error || 'Failed to send OTP')
  }

  const handleVerifyOTP = async () => {
    if (!otpCode.trim()) { alert('Enter OTP code.'); return }
    setBusy(true)
    const result = await verifyOTP(email, otpCode)
    setBusy(false)
    if (result.success) { alert('Verified'); setMode('role-select') }
    else alert(result.error || 'Invalid OTP')
  }

  const handleRoleSelect = async () => {
    if (!selectedRole) return
    if (selectedRole === 'class_rep') setMode('class-create')
    else { await updateRole('student'); setMode('invite-code') }
  }

  const handleGoogle = async () => {
    if (googleLoading) return
    setGoogleLoading(true)
    const result = await signInWithGoogle()
    setGoogleLoading(false)
    if (!result.success) alert(result.error || 'Google sign in failed')
  }

  const isSignUp = mode === 'signup'

  const toggleMode = () => {
    setMode(mode === 'signin' ? 'signup' : 'signin')
  }

  const w = typeof window !== 'undefined' ? window.innerWidth : 0

  return (
    <div style={styles.container}>
      <div style={styles.gradient} />

      {/* Grid lines */}
      <div style={styles.grid}>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} style={{ ...styles.gridLine, left: `${(w / 8) * i}px` }} />
        ))}
      </div>

      {/* Glow orbs */}
      <div style={styles.glowTop} />
      <div style={styles.glowBottom} />

      <div style={styles.scroll}>
        <div style={styles.centerWrap}>

          {/* ── Wordmark ── */}
          <div style={{ ...styles.header, opacity: visible ? 1 : 0, transform: visible ? 'translateY(0)' : 'translateY(16px)', transition: 'opacity 0.56s, transform 0.56s' }}>
            <div style={styles.badge}>
              <span style={styles.badgeText}>◷ {isSignUp ? 'CREATE ACCOUNT' : 'SIGN IN'}</span>
            </div>
            <div style={styles.wordmark}>Semestra.</div>
            <div style={styles.wordmarkLine} />
            <div style={styles.tagline}>
              {isSignUp ? 'Start your academic journey' : 'Welcome back'}
            </div>
          </div>

          {/* ── Sign In / Sign Up ── */}
          {mode === 'signin' || mode === 'signup' ? (
            <div style={{ ...styles.form, opacity: visible ? 1 : 0, transform: visible ? 'translateY(0)' : 'translateY(16px)', transition: 'opacity 0.56s 0.14s, transform 0.56s 0.14s' }}>
              {isSignUp && (
                <div style={styles.inputGroup}>
                  <div style={styles.inputLabel}>◐ FULL NAME</div>
                  <div style={{ ...styles.inputWrap, ...(focusedField === 'fullName' ? styles.inputWrapFocused : {}) }}>
                    <span style={{ ...styles.inputGlyph, ...(focusedField === 'fullName' ? styles.inputGlyphFocused : {}) }}>◑</span>
                    <input style={styles.input} value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Your full name" onFocus={() => setFocusedField('fullName')} onBlur={() => setFocusedField(null)} autoCapitalize="words" />
                  </div>
                </div>
              )}

              <div style={styles.inputGroup}>
                <div style={styles.inputLabel}>◍ EMAIL</div>
                <div style={{ ...styles.inputWrap, ...(focusedField === 'email' ? styles.inputWrapFocused : {}) }}>
                  <span style={{ ...styles.inputGlyph, ...(focusedField === 'email' ? styles.inputGlyphFocused : {}) }}>@</span>
                  <input style={styles.input} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@university.ac" onFocus={() => setFocusedField('email')} onBlur={() => setFocusedField(null)} />
                </div>
              </div>

              {isSignUp && (
                <div style={styles.inputGroup}>
                  <div style={styles.inputLabel}>◍ CONFIRM EMAIL</div>
                  <div style={{ ...styles.inputWrap, ...(focusedField === 'confirmEmail' ? styles.inputWrapFocused : {}) }}>
                    <span style={{ ...styles.inputGlyph, ...(focusedField === 'confirmEmail' ? styles.inputGlyphFocused : {}) }}>@</span>
                    <input style={styles.input} type="email" value={confirmEmail} onChange={e => setConfirmEmail(e.target.value)} placeholder="Confirm your email" onFocus={() => setFocusedField('confirmEmail')} onBlur={() => setFocusedField(null)} />
                  </div>
                </div>
              )}

              <div style={styles.inputGroup}>
                <div style={styles.inputLabel}>◐ PASSWORD</div>
                <div style={{ ...styles.inputWrap, ...(focusedField === 'password' ? styles.inputWrapFocused : {}) }}>
                  <span style={{ ...styles.inputGlyph, ...(focusedField === 'password' ? styles.inputGlyphFocused : {}) }}>◐</span>
                  <input style={styles.input} type={pwVisible ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder="Min. 6 characters" onFocus={() => setFocusedField('password')} onBlur={() => setFocusedField(null)} />
                  <button style={styles.eyeBtn} onClick={() => setPwVisible(v => !v)}>
                    <span style={{ ...styles.eyeText, ...(pwVisible ? styles.eyeTextVisible : {}) }}>{pwVisible ? '◓' : '◒'}</span>
                  </button>
                </div>
              </div>

              {isSignUp && (
                <div style={styles.inputGroup}>
                  <div style={styles.inputLabel}>◐ CONFIRM PASSWORD</div>
                  <div style={{ ...styles.inputWrap, ...(focusedField === 'confirmPassword' ? styles.inputWrapFocused : {}) }}>
                    <span style={{ ...styles.inputGlyph, ...(focusedField === 'confirmPassword' ? styles.inputGlyphFocused : {}) }}>◐</span>
                    <input style={styles.input} type={pwConfirmVisible ? 'text' : 'password'} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Repeat your password" onFocus={() => setFocusedField('confirmPassword')} onBlur={() => setFocusedField(null)} />
                    <button style={styles.eyeBtn} onClick={() => setPwConfirmVisible(v => !v)}>
                      <span style={{ ...styles.eyeText, ...(pwConfirmVisible ? styles.eyeTextVisible : {}) }}>{pwConfirmVisible ? '◓' : '◒'}</span>
                    </button>
                  </div>
                </div>
              )}

              <button style={{ ...styles.submitBtn, ...(busy ? styles.submitBtnDisabled : {}), background: busy ? '#141414' : 'linear-gradient(90deg, #10b981, #059669)' }} onClick={isSignUp ? handleSignUp : handleSignIn} disabled={busy}>
                <span style={{ ...styles.submitText, ...(busy ? styles.submitTextDisabled : {}) }}>
                  {busy ? 'PLEASE WAIT...' : isSignUp ? 'CREATE ACCOUNT →' : 'SIGN IN →'}
                </span>
              </button>

              {mode === 'signin' && (
                <button style={styles.otpBtn} onClick={handleSendOTP}>
                  <span style={styles.otpBtnText}>SIGN IN WITH OTP</span>
                </button>
              )}

              {/* ── Divider ── */}
              <div style={styles.dividerRow}>
                <div style={styles.divider} />
                <span style={styles.dividerText}>OR</span>
                <div style={styles.divider} />
              </div>

              {/* ── Google ── */}
              <button style={{ ...styles.googleBtn, ...((busy || googleLoading) ? styles.googleBtnDisabled : {}) }} onClick={handleGoogle} disabled={busy || googleLoading}>
                <div style={styles.googleBtnContent}>
                  <div style={styles.googleIconContainer}>
                    <span style={styles.googleIconSymbol}>G</span>
                  </div>
                  <span style={{ ...styles.googleText, ...((busy || googleLoading) ? styles.googleTextDisabled : {}) }}>
                    {(busy || googleLoading) ? 'CONNECTING...' : 'CONTINUE WITH GOOGLE'}
                  </span>
                </div>
              </button>

              {/* ── Toggle ── */}
              <div style={styles.toggleRow}>
                <span style={styles.toggleText}>
                  {isSignUp ? 'Already have an account?' : "Don't have an account?"}
                </span>
                <button onClick={toggleMode} style={styles.toggleLink}>{isSignUp ? 'Sign In' : 'Sign Up'}</button>
              </div>

              {/* ── Footer ── */}
              <div style={styles.footer}>
                <span style={styles.footnote}>By continuing you agree to Semestra's </span>
                <a style={styles.footnoteLink} href="https://semestra.onrender.com/terms" target="_blank">Terms of Service</a>
                <span style={styles.footnote}> and </span>
                <a style={styles.footnoteLink} href="https://semestra.onrender.com/privacy" target="_blank">Privacy Policy</a>
                <span style={styles.footnote}>.</span>
              </div>
            </div>
          ) : null}

          {/* ── OTP ── */}
          {mode === 'otp' && (
            <div style={styles.form}>
              <div style={styles.inputGroup}>
                <div style={styles.inputLabel}>ENTER OTP</div>
                <div style={styles.inputWrap}>
                  <input style={{ ...styles.input, fontSize: 24, textAlign: 'center', letterSpacing: 8 }} value={otpCode} onChange={e => setOtpCode(e.target.value)} placeholder="000000" maxLength={6} />
                </div>
                <div style={styles.timerText}>{otpTimer > 0 ? `Code expires in ${Math.floor(otpTimer / 60)}:${(otpTimer % 60).toString().padStart(2, '0')}` : 'Code expired'}</div>
              </div>
              <button style={gStyles.primaryBtn} onClick={handleVerifyOTP} disabled={busy}>
                {busy ? <span className="spinner" /> : <span style={gStyles.primaryBtnText}>VERIFY</span>}
              </button>
              <button style={gStyles.secondaryBtn} onClick={() => setMode('signin')}>
                <span style={gStyles.secondaryBtnText}>BACK</span>
              </button>
            </div>
          )}

          {/* ── Role Select ── */}
          {mode === 'role-select' && (
            <div style={styles.form}>
              <div style={{ ...typography.caption, marginBottom: 12 }}>What best describes you?</div>
              {(['student', 'class_rep'] as const).map(role => (
                <button key={role} onClick={() => setSelectedRole(role)}
                  style={{
                    ...styles.roleCard,
                    borderColor: selectedRole === role ? colors.borderPrimary : colors.borderDefault,
                    background: selectedRole === role ? colors.overlaySecondary : colors.background,
                  }}>
                  <div style={{ flex: 1, textAlign: 'left' as const }}>
                    <div style={styles.roleTitle}>{role === 'student' ? 'Student' : 'Class Representative'}</div>
                    <div style={styles.roleDesc}>{role === 'student' ? 'Join a class using invite code' : 'Create and manage your class'}</div>
                  </div>
                  <div style={{ ...styles.radio, borderColor: selectedRole === role ? colors.primary : colors.borderDefault }}>
                    {selectedRole === role && <div style={styles.radioDot} />}
                  </div>
                </button>
              ))}
              <button style={gStyles.primaryBtn} onClick={handleRoleSelect}>
                <span style={gStyles.primaryBtnText}>CONTINUE</span>
              </button>
            </div>
          )}

          {/* ── Invite Code ── */}
          {mode === 'invite-code' && (
            <div style={styles.form}>
              <div style={{ ...typography.caption, marginBottom: 8 }}>Enter the invite code from your class representative.</div>
              <div style={styles.inputGroup}>
                <div style={styles.inputLabel}>INVITE CODE</div>
                <div style={styles.inputWrap}>
                  <input style={{ ...styles.input, fontSize: 24, textAlign: 'center', letterSpacing: 8 }} value={email} onChange={e => setEmail(e.target.value)} placeholder="XXXXXX" />
                </div>
              </div>
              <button style={gStyles.primaryBtn} onClick={() => {}} disabled={busy}>
                <span style={gStyles.primaryBtnText}>JOIN</span>
              </button>
            </div>
          )}

          {/* ── Class Create ── */}
          {mode === 'class-create' && (
            <div style={styles.form}>
              <div style={{ ...typography.caption, marginBottom: 8 }}>Create your class to get started.</div>
              <button style={gStyles.primaryBtn} onClick={() => { alert('Class creation not yet wired'); updateRole('class_rep') }}>
                <span style={gStyles.primaryBtnText}>CREATE CLASS</span>
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}

const gStyles = {
  primaryBtn: { background: colors.primary, border: 'none', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' } as React.CSSProperties,
  primaryBtnText: { ...typography.button, color: '#000000' } as React.CSSProperties,
  secondaryBtn: { background: 'transparent', border: '1px solid #222', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' } as React.CSSProperties,
  secondaryBtnText: { ...typography.button, color: colors.textSecondary } as React.CSSProperties,
}

const styles: Record<string, React.CSSProperties> = {
  container: { flex: 1, minHeight: '100vh', background: '#000000', position: 'relative', overflow: 'auto' },
  gradient: { position: 'fixed', inset: 0, background: 'linear-gradient(180deg, #000000 0%, #050f05 50%, #000000 100%)', zIndex: 0 },
  grid: { position: 'fixed', inset: 0, zIndex: 1, pointerEvents: 'none' },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(16,185,129,0.03)' },
  glowTop: { position: 'fixed', top: -100, right: -60, width: 280, height: 280, borderRadius: '50%', background: 'rgba(16,185,129,0.07)', zIndex: 1, pointerEvents: 'none' },
  glowBottom: { position: 'fixed', bottom: -80, left: -60, width: 240, height: 240, borderRadius: '50%', background: 'rgba(16,185,129,0.04)', zIndex: 1, pointerEvents: 'none' },
  scroll: { position: 'relative', zIndex: 2, minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 24px' },
  centerWrap: { width: '100%', maxWidth: 440 },

  // Header
  header: { marginBottom: 52 },
  badge: { display: 'inline-block', border: '1px solid rgba(16,185,129,0.35)', padding: '5px 12px', borderRadius: 2, marginBottom: 24 },
  badgeText: { fontSize: 10, color: '#10b981', fontWeight: '700', letterSpacing: 2.5 },
  wordmark: { fontSize: 52, fontWeight: '900', color: '#ffffff', letterSpacing: -1.8, marginBottom: 12 },
  wordmarkLine: { width: 48, height: 2, background: '#10b981', marginBottom: 14 },
  tagline: { fontSize: 12, color: '#4a4a4a', letterSpacing: 1.2, textTransform: 'uppercase' },

  // Form
  form: { marginBottom: 32 },
  inputGroup: { marginBottom: 20 },
  inputLabel: { fontSize: 9, color: '#10b981', fontWeight: '700', letterSpacing: 2.5, marginBottom: 8 },
  inputWrap: { display: 'flex', alignItems: 'center', background: '#080808', border: '1px solid #181818', borderRadius: 2 },
  inputWrapFocused: { borderColor: 'rgba(16,185,129,0.45)', background: 'rgba(16,185,129,0.03)' },
  inputGlyph: { width: 44, textAlign: 'center', fontSize: 14, color: '#2a2a2a', fontWeight: '700', flexShrink: 0 },
  inputGlyphFocused: { color: '#10b981' },
  input: { flex: 1, padding: '14px 14px 14px 0', fontSize: 14, color: '#ffffff', background: 'transparent', border: 'none', outline: 'none' },
  eyeBtn: { padding: '14px 16px', background: 'none', border: 'none', cursor: 'pointer' },
  eyeText: { fontSize: 16, color: '#2a2a2a', fontWeight: '700' },
  eyeTextVisible: { color: '#10b981' },

  // Submit
  submitBtn: { borderRadius: 2, border: 'none', padding: 0, cursor: 'pointer', display: 'block', width: '100%', marginTop: 8 },
  submitBtnDisabled: { opacity: 0.5 },
  submitText: { display: 'block', padding: '16px 24px', fontSize: 14, fontWeight: '700', color: '#ffffff', textAlign: 'center', letterSpacing: 1.2 },
  submitTextDisabled: { opacity: 0.7 },

  // OTP
  otpBtn: { background: 'transparent', border: '1px solid #222', borderRadius: 2, padding: '14px 24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', marginTop: 8 },
  otpBtnText: { ...typography.button, color: colors.textSecondary },
  timerText: { color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 4 },

  // Divider
  dividerRow: { display: 'flex', alignItems: 'center', marginTop: 24, marginBottom: 24 },
  divider: { flex: 1, height: 1, background: 'rgba(255,255,255,0.1)' },
  dividerText: { margin: '0 16px', fontSize: 11, color: '#4a4a4a', fontWeight: '600', letterSpacing: 1 },

  // Google
  googleBtn: { borderRadius: 2, border: '1px solid rgba(255,255,255,0.1)', background: '#080808', cursor: 'pointer', display: 'block', width: '100%' },
  googleBtnDisabled: { opacity: 0.5 },
  googleBtnContent: { display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px 24px' },
  googleIconContainer: { width: 20, height: 20, borderRadius: '50%', background: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', marginRight: 12, flexShrink: 0 },
  googleIconSymbol: { fontSize: 12, fontWeight: '700', color: '#000000' },
  googleText: { fontSize: 14, fontWeight: '600', color: '#ffffff', letterSpacing: 0.5 },
  googleTextDisabled: { opacity: 0.7 },

  // Toggle
  toggleRow: { display: 'flex', justifyContent: 'center', alignItems: 'center', marginTop: 32, marginBottom: 32 },
  toggleText: { fontSize: 13, color: '#4a4a4a' },
  toggleLink: { fontSize: 13, fontWeight: '700', color: '#10b981', background: 'none', border: 'none', cursor: 'pointer', marginLeft: 4 },

  // Footer
  footer: { display: 'flex', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' },
  footnote: { fontSize: 10, color: '#1e1e1e', textAlign: 'center', lineHeight: '16px' },
  footnoteLink: { fontSize: 10, color: '#10b981', textDecorationLine: 'underline', textAlign: 'center', lineHeight: '16px' },

  // Role Select
  roleCard: { display: 'flex', alignItems: 'center', gap: 14, borderWidth: 1, borderStyle: 'solid', borderRadius: 2, padding: 16, cursor: 'pointer', width: '100%', marginBottom: 8 },
  roleTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: 700 },
  roleDesc: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  radio: { width: 22, height: 22, borderRadius: '50%', borderWidth: 2, borderStyle: 'solid', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  radioDot: { width: 12, height: 12, borderRadius: '50%', background: colors.primary },
}

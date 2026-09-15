import { ChevronRight, Database, Eye, Lock, Shield, UserCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSEO } from '../hooks/useSEO'

const PRIVACY_SECTIONS = [
  {
    icon: Database,
    title: 'Information We Collect',
    content: 'We collect personal information (name, email, academic institution), usage data (feature usage patterns, device information), and content data (uploaded documents, AI conversations) to provide better services.',
  },
  {
    icon: Eye,
    title: 'How We Use Your Information',
    content: 'We use your information to provide and maintain our services, personalize your learning experience, send important notifications, respond to your questions, develop new features, ensure platform security, and comply with legal obligations.',
  },
  {
    icon: UserCheck,
    title: 'Information Sharing',
    content: 'We do not sell, trade, or transfer your personal information to third parties, except with your explicit consent, to service providers, to comply with legal requirements, in connection with business transfers, or within your academic institution for educational purposes.',
  },
  {
    icon: Shield,
    title: 'Data Security',
    content: 'We implement industry-standard security measures including encryption in transit and at rest, strict access controls, regular security audits, secure redundant storage systems, and compliance with GDPR, CCPA, and educational privacy laws.',
  },
]

const ADDITIONAL_SECTIONS = [
  {
    title: 'AI and Machine Learning',
    content: 'Our AI tutoring system processes your academic data to provide personalized assistance. AI models are trained on anonymized, aggregated data. Personal conversations are not used for training without consent. You can opt out of AI data collection in your settings.',
  },
  {
    title: 'Cookies and Tracking',
    content: 'We use cookies and similar technologies to remember your preferences and login status, analyze platform usage and performance, personalize content and recommendations, and measure effectiveness of our features. You can control cookies through your browser settings.',
  },
  {
    title: 'Your Rights',
    content: 'Depending on your location, you may have the following rights: access to your personal data, correction of inaccurate information, deletion of your data, data portability, restriction of data processing, and objection to certain processing activities.',
  },
  {
    title: 'Data Retention',
    content: 'We retain your information only as long as necessary to provide our services and comply with legal obligations. When you delete your account, we remove or anonymize your personal information within 30 days, except where required by law to retain it longer.',
  },
  {
    title: 'International Data Transfers',
    content: 'Your information may be transferred to and processed in countries other than your own. We ensure appropriate safeguards are in place for international data transfers, including standard contractual clauses and other legal mechanisms as required.',
  },
  {
    title: 'Changes to This Policy',
    content: 'We may update this privacy policy from time to time. We will notify you of any material changes by email or by posting a prominent notice on our platform before the changes take effect.',
  },
  {
    title: 'Account Deletion',
    content: 'You can delete your account at any time through the mobile app settings or by contacting us directly. To delete via app: Go to Settings > Account > Delete Account. To delete via email: Send a request to mosesmichael878@gmail.com or callhernonne@gmail.com with "Delete Account" in the subject line. Upon deletion, all your personal data, uploaded documents, and AI conversations will be permanently removed within 30 days, except where required by law to retain certain information.',
  },
]

export default function Privacy() {
  useSEO({
    title: 'Privacy Policy | Semestra',
    description: 'How Semestra collects, uses, and protects your data. Read our full privacy policy for the academic management platform.',
    path: '/privacy',
  })
  return (
    <div className="min-h-screen bg-black text-white overflow-x-hidden" style={{ fontFamily: "'DM Mono', 'Courier New', monospace" }}>
      
      {/* ── Noise texture overlay ─────────────────────────────────────────── */}
      <div className="pointer-events-none fixed inset-0 z-0 opacity-[0.025]"
        style={{ 
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`, 
          backgroundRepeat: 'repeat', 
          backgroundSize: '128px' 
        }} />

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative pt-36 pb-24 overflow-hidden">
        {/* Grid background */}
        <div className="absolute inset-0 z-0"
          style={{
            backgroundImage: `linear-gradient(rgba(16,185,129,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(16,185,129,0.04) 1px, transparent 1px)`,
            backgroundSize: '48px 48px',
          }} />
        
        {/* Glow blob */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[400px] bg-emerald-500/5 blur-[120px] rounded-full pointer-events-none" />

        <div className="relative z-10 max-w-4xl mx-auto px-6 lg:px-8 text-center">
          <div className="flex items-center justify-center gap-3 mb-8">
            <div className="h-px w-12 bg-emerald-500/40" />
            <span className="text-emerald-500 text-xs font-bold tracking-[0.25em]">PRIVACY</span>
            <div className="h-px w-12 bg-emerald-500/40" />
          </div>

          <h1 className="text-5xl lg:text-7xl font-black tracking-tight mb-8 leading-[0.95]"
            style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
            <span className="block text-white">Privacy</span>
            <span style={{ WebkitTextStroke: '1.5px #10b981', color: 'transparent' }}>Policy</span>
          </h1>

          <p className="text-gray-400 text-lg lg:text-xl leading-relaxed max-w-2xl mx-auto mb-10"
            style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
            Last updated: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
          </p>

          <Link to="/"
            className="group inline-flex items-center gap-2 text-emerald-400 text-sm font-bold hover:text-emerald-300 transition-colors tracking-wide">
            Back to Home
            <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>

        {/* Bottom fade */}
        <div className="absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-black to-transparent pointer-events-none" />
      </section>

      {/* ── Main Content ───────────────────────────────────────────────── */}
      <section className="relative py-28 bg-[#020702]">
        <div className="absolute inset-0 z-0"
          style={{
            backgroundImage: `radial-gradient(circle at 50% 0%, rgba(16,185,129,0.06) 0%, transparent 60%)`,
          }} />

        <div className="relative z-10 max-w-4xl mx-auto px-6 lg:px-8">
          <div className="space-y-8">
            {PRIVACY_SECTIONS.map((section, i) => {
              const Icon = section.icon
              return (
                <div key={i}
                  className="group relative bg-black border border-[#0f1f17] rounded-2xl p-8 hover:border-emerald-500/30 transition-all duration-300 overflow-hidden">
                  {/* Hover glow */}
                  <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/0 to-emerald-500/0 group-hover:from-emerald-500/4 group-hover:to-transparent transition-all duration-500 rounded-2xl pointer-events-none" />
                  
                  {/* Top accent */}
                  <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-emerald-500/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                  <div className="relative z-10 flex items-start gap-6">
                    <div className="w-12 h-12 bg-emerald-500/8 border border-emerald-500/20 rounded-xl flex items-center justify-center flex-shrink-0">
                      <Icon className="w-6 h-6 text-emerald-400" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-white font-bold text-xl mb-4 leading-snug tracking-tight"
                        style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
                        {section.title}
                      </h3>
                      <p className="text-gray-400 leading-relaxed"
                        style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                        {section.content}
                      </p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Additional sections */}
          <div className="mt-12 space-y-8">
            {ADDITIONAL_SECTIONS.map((section, i) => (
              <div key={i}
                className="group relative bg-black border border-[#0f1f17] rounded-2xl p-8 hover:border-emerald-500/30 transition-all duration-300 overflow-hidden">
                {/* Hover glow */}
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/0 to-emerald-500/0 group-hover:from-emerald-500/4 group-hover:to-transparent transition-all duration-500 rounded-2xl pointer-events-none" />
                
                {/* Top accent */}
                <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-emerald-500/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                <div className="relative z-10">
                  <h3 className="text-white font-bold text-xl mb-4 leading-snug tracking-tight"
                    style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
                    {section.title}
                  </h3>
                  <p className="text-gray-400 leading-relaxed"
                    style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                    {section.content}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Contact Section */}
          <div className="mt-16 text-center">
            <div className="inline-flex items-center gap-3 border border-emerald-500/25 bg-emerald-500/5 px-6 py-3 rounded-full">
              <Lock className="w-4 h-4 text-emerald-400" />
              <span className="text-emerald-400 text-sm font-bold tracking-wide">Your Privacy Matters</span>
            </div>
            <div className="mt-6 space-y-2">
              <p className="text-gray-400">Email: <span className="text-emerald-400">privacy@semestra.app</span></p>
              <p className="text-gray-400">Address: <span className="text-emerald-400">123 Education Street, Learning City, LC 12345</span></p>
              <p className="text-gray-400">Phone: <span className="text-emerald-400">+1 (555) 123-4567</span></p>
            </div>
            <p className="text-gray-500 text-sm mt-4 leading-relaxed"
              style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
              We will respond to your inquiry within 30 days of receipt.
            </p>
          </div>
        </div>
      </section>

    </div>
  )
}

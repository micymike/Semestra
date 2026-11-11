import { ChevronRight, Database, Eye, Lock, Shield, UserCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSEO } from '../hooks/useSEO'

const PRIVACY_SECTIONS = [
  {
    icon: Database,
    title: 'Information We Collect',
    content: 'Depending on how you use Semestra, we may process account details such as your name and email, course and study information you add, files or notes you upload, AI prompts and responses, and basic technical or usage information needed to operate and troubleshoot the service.',
  },
  {
    icon: Eye,
    title: 'How We Use Your Information',
    content: 'We use information to operate your account and study features, respond to your requests, provide AI-assisted features you choose to use, maintain and improve the service, protect its security, and meet legal obligations.',
  },
  {
    icon: UserCheck,
    title: 'Information Sharing',
    content: 'Semestra uses third-party providers for services such as hosting, authentication, file storage, email, and AI processing. When you use the AI tutor, the prompts and relevant context you provide are sent to AI service providers to generate a response. Providers process information under their own applicable terms and privacy policies. We may also disclose information when required by law or to protect the service and its users.',
  },
  {
    icon: Shield,
    title: 'Data Security',
    content: 'We take reasonable steps to protect information, but no online service or method of storage can be guaranteed completely secure. Please avoid submitting sensitive personal information in study materials or AI prompts unless it is needed for your request.',
  },
]

const ADDITIONAL_SECTIONS = [
  {
    title: 'AI and Machine Learning',
    content: 'AI features process the messages and any study context you choose to provide so they can generate a response. AI responses may be inaccurate and should be checked before you rely on them. Semestra does not operate or train the third-party foundation models used to provide these features; those providers process requests under their own terms and policies. Do not include sensitive personal information in prompts.',
  },
  {
    title: 'Device Storage and Website Data',
    content: 'The app and web app may store information locally on your device, such as sign-in state, preferences, or cached study data, to support features you use. Browser controls can be used to clear site data; clearing it may sign you out or remove locally cached information.',
  },
  {
    title: 'Your Rights',
    content: 'You can contact us to ask about personal information associated with your account, request correction, or request deletion. Requests may require identity verification and may be subject to applicable legal requirements.',
  },
  {
    title: 'Data Retention and Deletion',
    content: 'We retain information for as long as needed to provide and secure the service, meet legal obligations, and resolve disputes. Retention periods can vary by information type and provider. To request account deletion, email info@semestra.co.ke from the email address associated with your account. Some records may need to be retained where required by law or for legitimate security and operational purposes.',
  },
  {
    title: 'Processing in Other Countries',
    content: 'Some providers that support Semestra may process or store information in countries outside Kenya. The location and handling of information depend on the provider and service involved. See the relevant providers’ privacy information for details about their processing.',
  },
  {
    title: 'Changes to This Policy',
    content: 'We may update this policy as the service changes. The current version will be published on this page with an updated date.',
  },
  {
    title: 'Contact Us',
    content: 'For privacy questions, account-data requests, or account deletion requests, email info@semestra.co.ke. Please write from the email address associated with your Semestra account where possible so we can verify your request.',
  },
]

export default function Privacy() {
  useSEO({
    title: 'Privacy Policy | Semestra',
    description: 'Learn what information Semestra processes to provide its AI-powered study platform, including course materials and AI tutor requests.',
    path: '/privacy',
  })
  return (
    <div className="min-h-screen bg-white text-[#11181C] overflow-x-hidden" style={{ fontFamily: "'DM Mono', 'Courier New', monospace" }}>
      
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
            backgroundImage: `linear-gradient(rgba(16,185,129,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(16,185,129,0.08) 1px, transparent 1px)`,
            backgroundSize: '48px 48px',
          }} />
        
        {/* Glow blob */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[400px] bg-emerald-500/10 blur-[120px] rounded-full pointer-events-none" />

        <div className="relative z-10 max-w-4xl mx-auto px-6 lg:px-8 text-center">
          <div className="flex items-center justify-center gap-3 mb-8">
            <div className="h-px w-12 bg-emerald-500/40" />
            <span className="text-emerald-500 text-xs font-bold tracking-[0.25em]">PRIVACY</span>
            <div className="h-px w-12 bg-emerald-500/40" />
          </div>

          <h1 className="text-5xl lg:text-7xl font-black tracking-tight mb-8 leading-[0.95]"
            style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
            <span className="block text-[#11181C]">Privacy</span>
            <span style={{ WebkitTextStroke: '1.5px #0F766E', color: 'transparent' }}>Policy</span>
          </h1>

          <p className="text-[#4B5563] text-lg lg:text-xl leading-relaxed max-w-2xl mx-auto mb-10"
            style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
            Last updated: {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
          </p>

          <Link to="/"
            className="group inline-flex items-center gap-2 text-[#0F766E] text-sm font-bold hover:text-[#14B8A6] transition-colors tracking-wide">
            Back to Home
            <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </Link>
        </div>

        {/* Bottom fade */}
        <div className="absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-white to-transparent pointer-events-none" />
      </section>

      {/* ── Main Content ───────────────────────────────────────────────── */}
      <section className="relative py-28 bg-white">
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
                  className="group relative bg-white border border-[#E5E7EB] rounded-2xl p-8 hover:border-emerald-400/50 transition-all duration-300 overflow-hidden">
                  {/* Hover glow */}
                  <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/0 to-emerald-500/0 group-hover:from-emerald-500/4 group-hover:to-transparent transition-all duration-500 rounded-2xl pointer-events-none" />
                  
                  {/* Top accent */}
                  <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-emerald-500/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                  <div className="relative z-10 flex items-start gap-6">
                    <div className="w-12 h-12 bg-emerald-500/8 border border-emerald-500/20 rounded-xl flex items-center justify-center flex-shrink-0">
                      <Icon className="w-6 h-6 text-emerald-400" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-[#11181C] font-bold text-xl mb-4 leading-snug tracking-tight"
                        style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
                        {section.title}
                      </h3>
                      <p className="text-[#4B5563] leading-relaxed"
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
                className="group relative bg-white border border-[#E5E7EB] rounded-2xl p-8 hover:border-emerald-400/50 transition-all duration-300 overflow-hidden">
                {/* Hover glow */}
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/0 to-emerald-500/0 group-hover:from-emerald-500/4 group-hover:to-transparent transition-all duration-500 rounded-2xl pointer-events-none" />
                
                {/* Top accent */}
                <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-emerald-500/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                <div className="relative z-10">
                  <h3 className="text-[#11181C] font-bold text-xl mb-4 leading-snug tracking-tight"
                    style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
                    {section.title}
                  </h3>
                  <p className="text-[#4B5563] leading-relaxed"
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
              <span className="text-[#0F766E] text-sm font-bold tracking-wide">Your Privacy Matters</span>
            </div>
            <div className="mt-6 space-y-2">
              <p className="text-[#4B5563]">Email: <a href="mailto:info@semestra.co.ke" className="text-[#0F766E] hover:text-[#14B8A6]">info@semestra.co.ke</a></p>
            </div>
            <p className="text-[#6B7280] text-sm mt-4 leading-relaxed"
              style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
              Send requests from your Semestra account email where possible.
            </p>
          </div>
        </div>
      </section>

    </div>
  )
}

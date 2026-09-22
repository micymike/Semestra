import { AlertCircle, ChevronRight, FileText, Lock, Shield, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSEO } from '../hooks/useSEO'

const SECTIONS = [
  {
    icon: FileText,
    title: '1. Acceptance of Terms',
    content: 'By accessing and using Semestra ("the Service"), you accept and agree to be bound by the terms and provision of this agreement. If you do not agree to abide by the above, please do not use this service.'
  },
  {
    icon: Shield,
    title: '2. Description of Service',
    content: 'Semestra is an academic management platform that provides course and unit organization tools, document storage and sharing capabilities, AI-powered tutoring assistance, real-time notifications and updates, and collaborative learning features.'
  },
  {
    icon: Users,
    title: '3. User Responsibilities',
    content: 'As a user of Semestra, you agree to provide accurate and complete information during registration, maintain the security of your account credentials, use the service for legitimate academic purposes only, respect the intellectual property rights of others, not share inappropriate, illegal, or harmful content, and comply with all applicable laws and regulations.'
  },
  {
    icon: Lock,
    title: '4. Privacy and Data Protection',
    content: 'Your privacy is important to us. Our collection and use of personal information is governed by our Privacy Policy, which is incorporated into these Terms of Service. By using Semestra, you consent to the collection and use of information as described in our Privacy Policy.'
  },
]

export default function Terms() {
  useSEO({
    title: 'Terms of Service | Semestra',
    description: 'Read the terms of service for Semestra — the smart academic management platform for university students and class reps.',
    path: '/terms',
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
            <span className="text-emerald-500 text-xs font-bold tracking-[0.25em]">LEGAL</span>
            <div className="h-px w-12 bg-emerald-500/40" />
          </div>

          <h1 className="text-5xl lg:text-7xl font-black tracking-tight mb-8 leading-[0.95]"
            style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
            <span className="block text-white">Terms of</span>
            <span style={{ WebkitTextStroke: '1.5px #10b981', color: 'transparent' }}>Service</span>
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
            {SECTIONS.map((section, i) => {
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

          {/* Additional sections without icons */}
          <div className="mt-12 space-y-8">
            {[
              {
                title: '5. Intellectual Property',
                content: 'The content and materials available through Semestra, including but not limited to text, graphics, logos, images, and software, are owned by or licensed to Semestra and are protected by copyright, trademark, and other intellectual property laws. Users retain ownership of content they upload to the platform, but grant Semestra a limited license to use, process, and display such content for the purpose of providing the service.'
              },
              {
                title: '6. Prohibited Activities',
                content: 'You may not use Semestra to violate any applicable laws or regulations, infringe on the rights of others, distribute malware or harmful code, attempt to gain unauthorized access to our systems, interfere with or disrupt the service, or engage in fraudulent or deceptive practices.'
              },
              {
                title: '7. Service Availability',
                content: 'We strive to maintain high availability of Semestra, but we cannot guarantee uninterrupted service. We may temporarily suspend, modify, or discontinue the service for maintenance, updates, or other operational reasons without prior notice.'
              },
              {
                title: '8. Limitation of Liability',
                content: 'To the maximum extent permitted by law, Semestra shall not be liable for any indirect, incidental, special, consequential, or punitive damages, including but not limited to loss of profits, data, or use, arising out of or relating to your use of the service.'
              },
              {
                title: '9. Changes to Terms',
                content: 'We reserve the right to modify these terms at any time. If we make material changes, we will notify you by email or by posting a notice on our site prior to the effective date of the changes.'
              },
              {
                title: '10. Account Deletion and Termination',
                content: 'You may delete your account at any time. To delete your account: (1) In the mobile app, navigate to Settings > Account > Delete Account, or (2) Email us at legal@semestra.app with "Account Deletion Request" in the subject line. Upon account deletion, all your data will be permanently removed within 30 days, except as required by law. You understand that deletion is permanent and cannot be undone. You remain responsible for any activity on your account until deletion is complete.'
              },
            ].map((section, i) => (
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
              <AlertCircle className="w-4 h-4 text-emerald-400" />
              <span className="text-emerald-400 text-sm font-bold tracking-wide">Questions?</span>
            </div>
            <div className="mt-6 space-y-2">
              <p className="text-gray-400">Email: <span className="text-emerald-400">legal@semestra.app</span></p>
              <p className="text-gray-400">Address: <span className="text-emerald-400">123 Education Street, Learning City, LC 12345</span></p>
            </div>
          </div>
        </div>
      </section>

    </div>
  )
}

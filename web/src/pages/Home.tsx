import { ArrowRight, BookOpen, ChevronRight, Download, Globe, Search, Sparkles, Users, WifiOff, Zap, Youtube, Layers, FileText, PenTool, GraduationCap } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useSEO } from '../hooks/useSEO'


const FEATURES = [
  {
    icon: BookOpen,
    title: 'Course Management',
    description: 'Track your courses, units, and semesters without spreadsheets or group-chat panic. Switch periods, archive old stuff, stay sane.',
    tag: 'CORE',
  },
  {
    icon: Sparkles,
    title: 'AI Tutor',
    description: 'Ask questions, get answers grounded in YOUR notes and uploaded files — not just whatever the internet thinks is relevant.',
    tag: 'AI',
  },
  {
    icon: FileText,
    title: 'Document Vault',
    description: 'Upload lecture slides, past papers, and notes. Find them instantly with global search. Works offline too, because campus Wi-Fi is a gamble.',
    tag: 'VAULT',
  },
  {
    icon: Layers,
    title: 'Flashcards & Notes',
    description: 'Turn your notes into flashcards and quiz yourself before the exam actually happens. Better than cramming at 3am. We think.',
    tag: 'STUDY',
  },
  {
    icon: Zap,
    title: 'Timetable Extraction',
    description: 'Upload your timetable PDF or screenshot. We pull out your classes automatically. No manual entry, no tears.',
    tag: 'SCAN',
  },
  {
    icon: Youtube,
    title: 'YouTube Suggestions',
    description: 'Ask a question and get relevant YouTube videos alongside the answer. Because sometimes you just need someone to explain it on a whiteboard.',
    tag: 'VIDEO',
  },
]

const MORE_FEATURES = [
  { icon: WifiOff, label: 'Offline Mode' },
  { icon: Users, label: 'Guest Mode' },
  { icon: PenTool, label: 'LaTeX Math Rendering' },
  { icon: FileText, label: 'Essay Export' },
  { icon: Search, label: 'Global Search' },
  { icon: GraduationCap, label: 'Semester Archive' },
]

const STATS = [
  { value: '1', label: 'App For Everything' },
  { value: '6+', label: 'Built-in Tools' },
  { value: '100%', label: 'Free To Start' },
  { value: '0', label: 'Excuses Left' },
]

export default function Home() {
  useSEO({
    title: 'Semestra - Smart Academic Management for Students',
    description: 'AI tutor, notes organizer, flashcards, timetable extraction, YouTube suggestions, and real-time class updates — all in one app for university students.',
    path: '/',
  })
  return (
    <div className="min-h-screen bg-black text-white overflow-x-hidden" style={{ fontFamily: "'DM Mono', 'Courier New', monospace" }}>

      {/* ── Noise texture overlay ─────────────────────────────────────────── */}
      <div className="pointer-events-none fixed inset-0 z-0 opacity-[0.025]"
        style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`, backgroundRepeat: 'repeat', backgroundSize: '128px' }} />

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative min-h-screen flex flex-col justify-center overflow-hidden">
        {/* Grid background */}
        <div className="absolute inset-0 z-0"
          style={{
            backgroundImage: `linear-gradient(rgba(16,185,129,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(16,185,129,0.04) 1px, transparent 1px)`,
            backgroundSize: '48px 48px',
          }} />

        {/* Glow blobs */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-[800px] h-[400px] rounded-full bg-emerald-500/5 blur-[120px] pointer-events-none" />
        <div className="absolute bottom-0 right-0 w-[500px] h-[500px] rounded-full bg-emerald-900/20 blur-[100px] pointer-events-none" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 sm:pt-32 pb-16 sm:pb-24">
          {/* Badge */}
          <div className="flex justify-center mb-8 sm:mb-10">
            <div className="inline-flex items-center gap-2 border border-emerald-500/30 bg-emerald-500/5 px-3 sm:px-4 py-2 rounded-full">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-emerald-400 text-xs sm:text-sm font-bold tracking-[0.2em]">ANDROID & WEB • iOS COMING SOON</span>
            </div>
          </div>

          {/* Heading */}
          <div className="text-center max-w-4xl sm:max-w-5xl lg:max-w-6xl mx-auto mb-8 sm:mb-10">
            <h1 className="text-4xl sm:text-5xl lg:text-7xl lg:text-8xl font-black leading-[0.95] tracking-tighter mb-6 sm:mb-8"
              style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
              <span className="block text-white">Your semester,</span>
              <span className="block" style={{ WebkitTextStroke: '1.5px #10b981', color: 'transparent' }}>
                less chaotic.
              </span>
            </h1>

            <p className="text-gray-400 text-base sm:text-lg lg:text-xl leading-relaxed max-w-xl sm:max-w-2xl lg:max-w-3xl mx-auto mb-8 sm:mb-10"
              style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
              Courses, notes, AI tutor, flashcards, and deadlines — all in one place.
              So you can stop juggling tabs and start actually studying.
            </p>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center mb-12 sm:mb-16">
              <a href="https://app.semestra.co.ke"
                className="group inline-flex items-center justify-center gap-2 sm:gap-3 px-6 sm:px-8 py-3 sm:py-4 bg-emerald-500 text-black font-bold rounded-xl hover:bg-emerald-400 transition-all duration-200 hover:shadow-[0_0_32px_rgba(16,185,129,0.4)] text-xs sm:text-sm tracking-wide w-full sm:w-auto">
                Get Started
                <ArrowRight className="w-3 h-3 sm:w-4 sm:h-4 group-hover:translate-x-1 transition-transform" />
              </a>
              <Link to="/about"
                className="group inline-flex items-center justify-center gap-2 sm:gap-3 px-6 sm:px-8 py-3 sm:py-4 border border-emerald-500/40 text-emerald-400 font-bold rounded-xl hover:bg-emerald-500/8 hover:border-emerald-500/70 transition-all duration-200 text-xs sm:text-sm tracking-wide w-full sm:w-auto">
                About
                <ArrowRight className="w-3 h-3 sm:w-4 sm:h-4 group-hover:translate-x-1 transition-transform" />
              </Link>
              <a href="#features"
                className="inline-flex items-center justify-center gap-2 sm:gap-3 px-6 sm:px-8 py-3 sm:py-4 border border-emerald-500/40 text-emerald-400 font-bold rounded-xl hover:bg-emerald-500/8 hover:border-emerald-500/70 transition-all duration-200 text-xs sm:text-sm tracking-wide w-full sm:w-auto">
                See Features
                <ChevronRight className="w-3 h-3 sm:w-4 sm:h-4" />
              </a>
            </div>

            {/* Stats row */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-px bg-emerald-500/10 rounded-2xl overflow-hidden border border-emerald-500/10">
              {STATS.map((s, i) => (
                <div key={i} className="bg-black/80 px-4 sm:px-6 py-4 sm:py-6 text-center">
                  <div className="text-2xl sm:text-3xl font-black text-emerald-400 mb-1 tracking-tight">{s.value}</div>
                  <div className="text-xs sm:text-sm font-semibold tracking-[0.15em] uppercase text-gray-500">{s.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom fade */}
        <div className="absolute bottom-0 inset-x-0 h-32 bg-gradient-to-t from-black to-transparent pointer-events-none" />
      </section>

      {/* ── Features ─────────────────────────────────────────────────────── */}
      <section id="features" className="relative py-28 bg-[#020702]">
        <div className="absolute inset-0 z-0"
          style={{
            backgroundImage: `radial-gradient(circle at 50% 0%, rgba(16,185,129,0.06) 0%, transparent 60%)`,
          }} />

        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8">
          {/* Section header */}
          <div className="flex flex-col items-center text-center mb-20">
            <div className="flex items-center gap-3 mb-6">
              <div className="h-px w-12 bg-emerald-500/40" />
              <span className="text-emerald-500 text-xs font-bold tracking-[0.25em]">CAPABILITIES</span>
              <div className="h-px w-12 bg-emerald-500/40" />
            </div>
            <h2 className="text-4xl lg:text-5xl font-black tracking-tight mb-5"
              style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
              Everything in one{' '}
              <span style={{ WebkitTextStroke: '1px #10b981', color: 'transparent' }}>place</span>
            </h2>
            <p className="text-gray-400 text-lg max-w-xl leading-relaxed"
              style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
              The tools you actually use, without the ones you don't.
            </p>
          </div>

          {/* Feature grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {FEATURES.map((f, i) => {
              const Icon = f.icon
              return (
                <div key={i}
                  className="group relative bg-black border border-[#0f1f17] rounded-2xl p-7 hover:border-emerald-500/30 transition-all duration-300 overflow-hidden">
                  {/* Hover glow */}
                  <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/0 to-emerald-500/0 group-hover:from-emerald-500/4 group-hover:to-transparent transition-all duration-500 rounded-2xl pointer-events-none" />

                  {/* Top accent */}
                  <div className="absolute top-0 left-6 right-6 h-px bg-gradient-to-r from-transparent via-emerald-500/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />

                  <div className="relative z-10">
                    <div className="flex items-start justify-between mb-5">
                      <div className="w-11 h-11 bg-emerald-500/8 border border-emerald-500/20 rounded-xl flex items-center justify-center">
                        <Icon className="w-5 h-5 text-emerald-400" />
                      </div>
                      <span className="text-[10px] font-bold tracking-[0.2em] text-emerald-600 border border-emerald-500/20 bg-emerald-500/5 px-2 py-1 rounded-md">
                        {f.tag}
                      </span>
                    </div>
                    <h3 className="text-white font-bold text-lg mb-3 leading-snug tracking-tight">
                      {f.title}
                    </h3>
                    <p className="text-gray-500 text-sm leading-relaxed"
                      style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                      {f.description}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>

          {/* More features strip */}
          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-4">
            {MORE_FEATURES.map((f, i) => {
              const Icon = f.icon
              return (
                <div key={i} className="flex items-center gap-2 text-gray-500">
                  <Icon className="w-4 h-4 text-emerald-500/60" />
                  <span className="text-xs sm:text-sm font-medium" style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                    {f.label}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* ── App showcase ─────────────────────────────────────────────────── */}
      <section className="relative py-28 overflow-hidden">
        <div className="absolute right-0 top-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-emerald-900/15 rounded-full blur-[120px] pointer-events-none" />

        <div className="relative z-10 max-w-7xl mx-auto px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-16 items-center">
            <div className="text-center lg:text-left order-2 lg:order-1">
              <div className="flex items-center gap-3 mb-4 sm:mb-6 lg:mb-7 justify-center lg:justify-start">
                <div className="h-px w-6 sm:w-8 bg-emerald-500/40" />
                <span className="text-emerald-500 text-xs sm:text-sm font-bold tracking-[0.25em]">THE AI TUTOR</span>
              </div>
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight mb-4 sm:mb-6 leading-tight text-center lg:text-left"
                style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
                An AI that actually
                <br />
                <span className="text-emerald-400">knows your material</span>
              </h2>
              <p className="text-gray-400 text-base sm:text-lg leading-relaxed mb-6 sm:mb-8 text-center lg:text-left"
                style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                Semestra AI reads your vault notes and uploaded documents, so every answer is grounded in
                your actual course content — not just the internet's best guess.
              </p>

              <div className="space-y-3 sm:space-y-4">
                {[
                  { icon: Sparkles, label: 'RAG-powered answers sourced from your own files' },
                  { icon: Youtube, label: 'Suggests YouTube videos when they\'d actually help' },
                  { icon: Zap, label: 'Pulls deadlines from class announcements automatically' },
                ].map((item, i) => {
                  const Icon = item.icon
                  return (
                    <div key={i} className="flex items-center gap-3 lg:items-start">
                      <div className="w-6 h-6 sm:w-8 sm:h-8 bg-emerald-500/10 border border-emerald-500/20 rounded-lg flex items-center justify-center flex-shrink-0">
                        <Icon className="w-3 h-3 sm:w-4 sm:h-4 text-emerald-400" />
                      </div>
                      <p className="text-gray-300 text-xs sm:text-sm leading-relaxed text-center lg:text-left"
                        style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                        {item.label}
                      </p>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Faux chat preview */}
            <div className="relative order-1 lg:order-2">
              <div className="absolute inset-0 bg-emerald-500/5 rounded-2xl sm:rounded-3xl blur-xl" />
              <div className="relative bg-[#080808] border border-[#0f1f17] rounded-xl sm:rounded-2xl overflow-hidden">
                {/* Chat header */}
                <div className="flex items-center gap-3 px-4 sm:px-5 py-3 sm:py-4 border-b border-[#0f1f17]">
                  <div className="w-6 h-6 sm:w-8 sm:h-8 bg-emerald-500/10 border border-emerald-500/20 rounded-lg flex items-center justify-center">
                    <Sparkles className="w-3 h-3 sm:w-4 sm:h-4 text-emerald-400" />
                  </div>
                  <div>
                    <div className="text-white text-sm sm:text-base font-bold">Semestra AI</div>
                    <div className="flex items-center gap-1.5">
                      <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      <div className="text-emerald-400 text-[10px] sm:text-xs font-semibold tracking-wider">ONLINE</div>
                    </div>
                  </div>
                </div>

                {/* Messages */}
                <div className="p-4 sm:p-5 space-y-3 sm:space-y-4 min-h-[200px] sm:min-h-[280px]">
                  <div className="flex justify-end">
                    <div className="bg-emerald-500 text-black text-xs sm:text-sm px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl rounded-br-sm max-w-[70%] font-medium"
                      style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                      Summarise my notes for Unit 3
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-6 h-6 sm:w-7 sm:h-7 bg-emerald-500/10 border border-emerald-500/20 rounded-lg flex items-center justify-center flex-shrink-0">
                      <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400" />
                    </div>
                    <div className="bg-[#0d0d0d] border border-[#161616] text-xs sm:text-sm px-3 sm:px-4 py-2 sm:py-3 rounded-xl rounded-bl-sm max-w-[80%]"
                      style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                      <div className="text-[#d1fae5] leading-relaxed">
                        <div className="text-emerald-400 font-bold text-xs mb-2 tracking-wider">KEY POINTS</div>
                        <div className="text-gray-300 space-y-1 text-xs">
                          <div>• Cell membrane regulates transport via osmosis</div>
                          <div>• ATP synthesis occurs in mitochondria</div>
                          <div>• DNA replication is semi-conservative</div>
                        </div>
                        <div className="text-gray-500 text-xs mt-2 sm:mt-3">Want me to quiz you on these?</div>
                      </div>
                    </div>
                  </div>

                  {/* Typing indicator */}
                  <div className="flex items-center gap-3">
                    <div className="w-6 h-6 sm:w-7 sm:h-7 bg-emerald-500/10 border border-emerald-500/20 rounded-lg flex items-center justify-center flex-shrink-0">
                      <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400" />
                    </div>
                    <div className="bg-[#0d0d0d] border border-[#161616] px-3 sm:px-4 py-2 sm:py-3 rounded-xl rounded-bl-sm">
                      <div className="flex gap-1.5 items-center">
                        {[0, 150, 300].map(d => (
                          <div key={d} className="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full bg-emerald-500 animate-bounce"
                            style={{ animationDelay: `${d}ms` }} />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Input bar mock */}
                <div className="px-4 sm:px-5 py-3 sm:py-4 border-t border-[#0f1f17] flex items-center gap-3">
                  <div className="flex-1 bg-[#0d0d0d] border border-[#1a1a1a] rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 text-gray-600 text-xs sm:text-sm"
                    style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
                    Ask anything…
                  </div>
                  <div className="w-8 h-8 sm:w-9 sm:h-9 bg-emerald-500 rounded-xl flex items-center justify-center flex-shrink-0">
                    <ArrowRight className="w-3 h-3 sm:w-4 sm:h-4 text-black" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Download CTA ─────────────────────────────────────────────────── */}
      <section className="relative py-28 bg-[#020702]">
        <div className="absolute inset-0 z-0"
          style={{ backgroundImage: 'radial-gradient(ellipse at 50% 100%, rgba(16,185,129,0.08) 0%, transparent 60%)' }} />

        <div className="relative z-10 max-w-4xl mx-auto px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 border border-emerald-500/25 bg-emerald-500/5 px-4 py-2 rounded-full mb-8">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-emerald-400 text-xs font-bold tracking-[0.2em]">FREE TO START</span>
          </div>

          <h2 className="text-4xl lg:text-6xl font-black tracking-tight mb-6 leading-tight"
            style={{ fontFamily: "'DM Serif Display', Georgia, serif" }}>
            Start your
            <br />
            <span style={{ WebkitTextStroke: '1px #10b981', color: 'transparent' }}>smarter semester</span>
          </h2>

          <p className="text-gray-400 text-lg mb-12 max-w-xl mx-auto leading-relaxed"
            style={{ fontFamily: "'DM Sans', system-ui, sans-serif" }}>
            Get organized, study with AI, and maybe — just maybe — get a full night's sleep before the exam.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center mb-8">
            <a href="https://play.google.com/store/apps/details?id=com.semestra.app"
               target="_blank"
               rel="noopener noreferrer"
               className="group inline-flex items-center justify-center gap-3 px-8 py-4 bg-emerald-500 text-black font-bold rounded-xl hover:bg-emerald-400 transition-all duration-200 hover:shadow-[0_0_40px_rgba(16,185,129,0.35)] text-sm tracking-wide">
              <Download className="w-4 h-4" />
              Get it on Google Play
            </a>
            <button
              className="inline-flex items-center justify-center gap-3 px-8 py-4 border border-emerald-500/40 text-emerald-400 font-bold rounded-xl hover:bg-emerald-500/8 hover:border-emerald-500/60 transition-all duration-200 text-sm tracking-wide cursor-default">
              <Download className="w-4 h-4" />
              App Store — Coming Soon
            </button>
          </div>

          <div className="flex justify-center mb-12">
            <a href="https://app.semestra.co.ke"
               target="_blank"
               rel="noopener noreferrer"
               className="group inline-flex items-center justify-center gap-2 px-6 py-3 text-emerald-400 font-semibold rounded-xl hover:text-emerald-300 transition-all duration-200 text-sm tracking-wide">
              <Globe className="w-4 h-4" />
              Or use it on the web
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </a>
          </div>

          {/* Trust badges */}
          <div className="flex flex-wrap items-center justify-center gap-6 text-gray-600 text-xs font-semibold tracking-wider">
            <div className="flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 text-emerald-700" />
              WORKS OFFLINE
            </div>
            <div className="w-px h-3 bg-gray-800" />
            <div className="flex items-center gap-2">
              <Zap className="w-3.5 h-3.5 text-emerald-700" />
              FREE TO START
            </div>
            <div className="w-px h-3 bg-gray-800" />
            <div className="flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-emerald-700" />
              GUEST MODE
            </div>
          </div>
        </div>
      </section>

    </div>
  )
}

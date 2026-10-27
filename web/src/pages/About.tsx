import { ArrowRight, Rocket } from 'lucide-react'
import { useSEO } from '../hooks/useSEO'

const TEAM = {
  founder: {
    name: 'Michael Moses',
    role: 'Founder & Lead Engineer',
    tag: 'AI Engineer • Full-Stack Developer',
    description: 'Architect and primary builder of Semestra. Designed and developed the platform across frontend, backend, and AI systems, focusing on creating intelligent tools that enhance the academic experience.',
    image: '/Michael_Moses.png',
  },
  contributors: [
    {
      name: 'Sheila Wafula',
      role: 'Frontend Contributor',
      tag: 'Student Interface',
      image: '/Sheila_wafula.jpeg',
      description: 'Contributed to early UI work and student-facing interface ideas.',
    },
    {
      name: 'Purity Cherono',
      role: 'Frontend Contributor',
      tag: 'Student Experience',
      image: '/Purity_cherono.jpeg',
      description: 'Participated in early development discussions and interface concepts.',
    },
    {
      name: 'Kennedy Ngige',
      role: 'Dev Ops',
      tag: 'Infrastructure',
      image: '/Kennedy_Nginge.jpeg',
      description: 'Handled deployment and infrastructure setup for the platform.',
    },
  ]
}

const MISSION_STEPS = [
  { number: '01', title: 'Bring study into one space', description: 'Organize courses and materials, then use flashcards, quizzes, practice, and summaries to revise.' },
  { number: '02', title: 'Get help from an AI tutor', description: 'Ask GPT-6 Luna questions and include your notes or uploaded course materials as context when useful.' },
  { number: '03', title: 'Make progress through the semester', description: 'Plan study sessions, keep an eye on deadlines, and follow your learning progress.' },
]

export default function About() {
  useSEO({
    title: 'About Semestra - Our Team & Mission',
    description: 'Learn about Semestra, an AI-powered study platform for organizing course materials, getting tutor help, revising, and planning your semester.',
    path: '/about',
  })
  return (
    <div className="min-h-screen bg-[#030303] text-white selection:bg-emerald-500/30 selection:text-emerald-400">
      
      {/* ── Background Elements ─────────────────────────────────────────── */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")` }} />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[800px] bg-emerald-500/5 blur-[120px] rounded-full" />
      </div>

      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className="relative z-10 pt-40 pb-20 px-6">
        <div className="max-w-4xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-emerald-500/20 bg-emerald-500/5 mb-8">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[10px] font-bold tracking-[0.2em] text-emerald-500 uppercase">Mission Statement</span>
          </div>
          <h1 className="text-6xl md:text-8xl font-black tracking-tighter mb-8 leading-[0.85]" style={{ fontFamily: "'DM Serif Display', serif" }}>
            Built by students,<br />
            <span className="text-emerald-500 italic">for students.</span>
          </h1>
          <p className="text-gray-400 text-lg md:text-xl max-w-2xl mx-auto leading-relaxed font-light">
            Semestra is an AI-powered study platform built to help students organize course materials, get help from an AI tutor, create study tools, and plan their progress through the semester.
          </p>
        </div>
      </section>

      {/* ── The Team: New Visual Layout ──────────────────────────────────── */}
      <section className="relative z-10 py-24 px-6 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Founder Card - Large Hero Style */}
          <div className="lg:col-span-8 group relative overflow-hidden rounded-3xl bg-zinc-900/50 border border-white/5 p-8 lg:p-12">
            <div className="relative z-20 h-full flex flex-col justify-between">
              <div>
                <span className="text-emerald-500 font-mono text-xs font-bold tracking-widest uppercase mb-4 block">{TEAM.founder.role}</span>
                <h2 className="text-4xl md:text-5xl font-bold mb-6 tracking-tight">{TEAM.founder.name}</h2>
                <p className="text-gray-400 text-lg max-w-md leading-relaxed mb-8">{TEAM.founder.description}</p>
              </div>
              <div className="flex items-center gap-3">
                 <span className="px-4 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-bold uppercase tracking-widest">
                   {TEAM.founder.tag}
                 </span>
              </div>
            </div>
            {/* The Image - Positioned to peek in from the right */}
            <div className="absolute top-0 right-0 w-1/2 h-full opacity-40 lg:opacity-100 group-hover:scale-105 transition-transform duration-700">
                <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/40 to-transparent z-10" />
                <img src={TEAM.founder.image} alt={TEAM.founder.name} className="h-full w-full object-cover grayscale hover:grayscale-0 transition-all duration-500" />
            </div>
          </div>

          {/* Mission Mini-Bento */}
          <div className="lg:col-span-4 bg-emerald-500 rounded-3xl p-8 flex flex-col justify-center text-black">
            <Rocket className="w-10 h-10 mb-6" />
            <h3 className="text-2xl font-bold mb-4 tracking-tight">Our Goal</h3>
            <p className="font-medium leading-snug">Build the academic tool we wish we had in school — and make it accessible to every student who needs it.</p>
            <div className="mt-8 pt-8 border-t border-black/10">
                <a href="https://app.semestra.co.ke" className="flex items-center gap-2 font-bold text-sm uppercase tracking-widest">
                    Open Semestra <ArrowRight className="w-4 h-4" />
                </a>
            </div>
          </div>

          {/* Contributors Grid - Visual Focus */}
          {TEAM.contributors.map((member, i) => (
            <div key={i} className="lg:col-span-4 group bg-zinc-900/30 border border-white/5 rounded-3xl overflow-hidden hover:border-emerald-500/30 transition-all">
              <div className="aspect-[4/5] relative overflow-hidden">
                {member.image ? (
                   <img src={member.image} alt={member.name} className="w-full h-full object-cover grayscale group-hover:grayscale-0 group-hover:scale-110 transition-all duration-700" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-zinc-800">
                    <div className="w-12 h-12 bg-zinc-700 rounded-full flex items-center justify-center">
                      <span className="text-zinc-500 text-xl font-bold">{member.name.charAt(0)}</span>
                    </div>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black via-black/20 to-transparent opacity-80" />
                <div className="absolute bottom-6 left-6 right-6">
                  <p className="text-emerald-400 font-mono text-[10px] font-bold tracking-widest uppercase mb-1">{member.role}</p>
                  <h3 className="text-xl font-bold tracking-tight">{member.name}</h3>
                </div>
              </div>
              <div className="p-6">
                <p className="text-gray-500 text-sm leading-relaxed">{member.description}</p>
              </div>
            </div>
          ))}

        </div>
      </section>

      {/* ── Values: Minimalist Section ───────────────────────────────────── */}
      <section className="py-24 border-t border-white/5 bg-[#050505]">
        <div className="max-w-7xl mx-auto px-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
                {MISSION_STEPS.map((step, i) => (
                    <div key={i} className="relative">
                        <span className="text-6xl font-black text-white/5 absolute -top-8 -left-4 leading-none">{step.number}</span>
                        <h4 className="text-xl font-bold mb-4 relative z-10">{step.title}</h4>
                        <p className="text-gray-500 leading-relaxed text-sm">{step.description}</p>
                    </div>
                ))}
            </div>
        </div>
      </section>

      {/* ── Final CTA ───────────────────────────────────────────────────── */}
      <section className="py-40 relative overflow-hidden text-center px-6">
        <div className="max-w-3xl mx-auto">
            <h2 className="text-5xl md:text-7xl font-bold mb-10 tracking-tighter" style={{ fontFamily: "'DM Serif Display', serif" }}>
                Give it a <span className="text-emerald-500">try.</span>
            </h2>
            <a href="https://app.semestra.co.ke"
               target="_blank"
               rel="noopener noreferrer"
               className="inline-block bg-white text-black px-12 py-5 rounded-full font-bold text-sm uppercase tracking-widest hover:bg-emerald-500 hover:text-white transition-all duration-300 transform hover:-translate-y-1">
                Get Started Now
            </a>
        </div>
      </section>
    </div>
  )
}

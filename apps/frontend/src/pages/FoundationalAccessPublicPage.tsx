import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  GraduationCap,
  ListChecks,
  Sparkles,
  Target,
} from 'lucide-react'
import { useState } from 'react'
import { useFoundationalCatalog } from '../services/foundational-programme/hooks'

const FAQS = [
  {
    q: 'Is the Foundational Access Programme a membership?',
    a: 'No. It is a time-boxed business-development programme. It never grants product entitlements — you buy a Product Access Pass or Membership separately when you are ready.',
  },
  {
    q: 'Can I complete activities outside the platform?',
    a: 'Yes. Activities can be delivered inside CHS, externally, or hybrid. Clicking an external link never counts as completion — you submit evidence or an authorised reviewer verifies it.',
  },
  {
    q: 'Can I complete the programme early?',
    a: 'Yes. Unlocking is completion-based, not calendar-gated, so you can move through activities as fast as you like.',
  },
  {
    q: 'What do I get at the end?',
    a: 'A final outcome page with your assessment summary, progress history and tailored recommendations (for example a specific membership tier or access pass).',
  },
]

export default function FoundationalAccessPublicPage() {
  const navigate = useNavigate()
  const { data: catalogRes, isLoading } = useFoundationalCatalog()
  const programmes = catalogRes?.data ?? []
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  const startProgramme = (programmeId: string) => {
    const intent = { route: 'FOUNDATIONAL_ACCESS', programmeId }
    try {
      sessionStorage.setItem('mcom_onboarding_intent', JSON.stringify(intent))
    } catch {
      // ignore
    }
    const isLoggedIn = typeof window !== 'undefined' && Boolean(localStorage.getItem('auth_token'))
    if (isLoggedIn) {
      navigate('/dashboard/foundational')
      return
    }
    const params = new URLSearchParams(intent)
    navigate(`/getstarted/business?${params.toString()}`)
  }

  return (
    <div className="bg-white">
      <section className="pt-28 pb-16 px-6 bg-gradient-to-b from-orange-50/80 via-white to-white">
        <div className="max-w-5xl mx-auto text-center">
          <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 text-orange-700 text-[11px] font-bold uppercase tracking-wider">
              <GraduationCap className="w-3.5 h-3.5" /> Foundational Access Programme
            </span>
            <h1 className="mt-5 text-3xl sm:text-5xl font-black tracking-tight text-slate-950">
              Build your business foundation, one step at a time
            </h1>
            <p className="mt-4 text-base sm:text-lg text-gray-500 max-w-2xl mx-auto">
              A structured, time-boxed programme that helps CHS understand your business, helps you build your foundation, and recommends your best next step — without locking you into a membership.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <a
                href="#programmes"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm"
              >
                View programmes <ArrowRight className="w-4 h-4" />
              </a>
              <Link
                to="/pricing"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-800 font-bold text-sm"
              >
                Compare all routes
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      <section className="py-12 px-6 max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { icon: Target, title: 'Learn about your business', text: 'Progressive setup and scoped questions gather exactly what is needed, when it is needed.' },
          { icon: ListChecks, title: 'Complete structured activities', text: 'Forms, assessments, quizzes, training, webinars, external campaigns and more — inside or outside CHS.' },
          { icon: Sparkles, title: 'Get tailored next steps', text: 'Configurable assessment and IF/THEN rules recommend existing access passes or memberships — never auto-enrol you.' },
        ].map((item) => (
          <div key={item.title} className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
            <div className="w-10 h-10 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center">
              <item.icon className="w-5 h-5" />
            </div>
            <h3 className="mt-3 font-bold text-gray-900">{item.title}</h3>
            <p className="text-sm text-gray-500 mt-1">{item.text}</p>
          </div>
        ))}
      </section>

      <section id="programmes" className="scroll-mt-24 py-12 px-6 max-w-5xl mx-auto">
        <h2 className="text-2xl font-bold tracking-tight text-slate-950 text-center">Choose your programme</h2>
        <p className="text-sm text-gray-500 text-center mt-1">
          Transparent, one-off pricing with structured guidance from the CHS team.
        </p>
        {isLoading ? (
          <div className="py-12 text-center text-sm text-gray-400">Loading programmes…</div>
        ) : programmes.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-gray-200 p-8 text-center text-sm text-gray-500">
            No programmes are open for enrolment right now. Check back soon.
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-6">
            {programmes.map((programme) => {
              const isFree = programme.requiresPayment === false || !(Number(programme.price) > 0)
              const highlights =
                Array.isArray(programme.features) && programme.features.length > 0
                  ? programme.features
                  : Array.isArray(programme.objectives)
                    ? programme.objectives
                    : []
              return (
                <div
                  key={programme.id}
                  className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm hover:border-orange-300 hover:shadow-md transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-xl font-bold text-gray-900">{programme.name}</h3>
                        <p className="text-sm text-gray-500 mt-1">{programme.shortDescription || programme.description}</p>
                      </div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600 bg-orange-50 border border-orange-200 rounded-full px-2.5 py-1 shrink-0">
                        {programme.deliveryMode}
                      </span>
                    </div>

                    <div className="mt-5 flex items-baseline gap-2">
                      <span className="text-3xl font-black text-gray-900">
                        {isFree ? 'Free' : `£${Number(programme.price).toFixed(2)}`}
                      </span>
                      <span className="text-xs text-gray-500 inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> {programme.durationDays} days access
                      </span>
                    </div>

                    {highlights.length > 0 && (
                      <ul className="mt-5 space-y-2 text-sm text-gray-600">
                        {highlights.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => startProgramme(programme.id)}
                    className="mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm transition-colors"
                  >
                    Get started <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="py-12 px-6 max-w-3xl mx-auto">
        <h2 className="text-2xl font-bold tracking-tight text-slate-950 text-center flex items-center justify-center gap-2">
          <BookOpen className="w-5 h-5 text-orange-600" /> Frequently asked questions
        </h2>
        <div className="mt-6 space-y-2">
          {FAQS.map((faq, index) => (
            <div key={faq.q} className="rounded-2xl border border-gray-100 bg-white overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFaq(openFaq === index ? null : index)}
                className="w-full px-5 py-4 flex items-center justify-between text-left"
              >
                <span className="text-sm font-bold text-gray-900">{faq.q}</span>
                <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${openFaq === index ? 'rotate-180' : ''}`} />
              </button>
              {openFaq === index && (
                <p className="px-5 pb-4 text-sm text-gray-500 leading-relaxed">{faq.a}</p>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  GraduationCap,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react'
import { useFoundationalCatalog } from '../services/foundational-programme/hooks'
import { useAccessPlans } from '../services/access/hooks'
import { usePricing } from '../context/PricingContext'
import { useProgrammeAccessPolicy } from '../services/business/hooks'

const TIER_TO_API: Record<string, 'Standard' | 'Pro' | 'ProPlus'> = {
  Standard: 'Standard',
  Pro: 'Pro',
  'Pro+': 'ProPlus',
}

export default function PricingPage() {
  const navigate = useNavigate()
  const isLoggedIn = typeof window !== 'undefined' && Boolean(localStorage.getItem('auth_token'))
  const { data: foundationalRes, isLoading: foundationalLoading } = useFoundationalCatalog()
  const { data: accessRes } = useAccessPlans()
  const { plans: membershipPlans } = usePricing()
  const { data: policy } = useProgrammeAccessPolicy()

  const programmes = foundationalRes?.data ?? []
  const accessPlans = accessRes?.data ?? []
  const trialDays = Number((policy as any)?.trialAccessDays ?? 14)
  const verificationRequired = (policy as any)?.verificationRequired !== false
  const verificationFee = Number((policy as any)?.verificationFeeAmount ?? 1)

  const go = (params: Record<string, string>) => {
    try {
      sessionStorage.setItem('mcom_onboarding_intent', JSON.stringify(params))
    } catch {
      // ignore
    }
    if (isLoggedIn) {
      if (params.route === 'FOUNDATIONAL_ACCESS') {
        navigate('/dashboard/foundational')
        return
      }
      if (params.route === 'PRODUCT_ACCESS_PASS') {
        const query = params.accessPlanId
          ? `?planId=${encodeURIComponent(params.accessPlanId)}`
          : ''
        navigate(`/dashboard/access-passes${query}`)
        return
      }
      if (params.route === 'MEMBERSHIP') {
        const query = new URLSearchParams(
          Object.entries(params).filter(([key, value]) => key !== 'route' && value),
        ).toString()
        navigate(`/dashboard/memberships${query ? `?${query}` : ''}`)
        return
      }
      navigate('/dashboard')
      return
    }
    const search = new URLSearchParams(params).toString()
    navigate(`/getstarted/business?${search}`)
  }

  return (
    <div className="bg-[#F9FAFB] min-h-screen pt-28 pb-20 px-4 sm:px-6">
      <div className="max-w-6xl mx-auto">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="text-center max-w-2xl mx-auto">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-orange-600">Pricing</p>
          <h1 className="mt-2 text-3xl sm:text-5xl font-black tracking-tight text-slate-950">
            Four ways to join CHS
          </h1>
          <p className="mt-3 text-sm sm:text-base text-gray-500">
            Start with a free trial, a structured foundational programme, a product access pass, or a full membership. Each works independently and can be combined later.
          </p>
        </motion.div>

        <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Free Trial */}
          <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm flex flex-col">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-gray-900">Free Trial</h2>
                <p className="text-xs text-gray-500">Try the core platform before committing</p>
              </div>
            </div>
            <div className="mt-4">
              <span className="text-3xl font-black text-gray-900">{trialDays} days</span>
              <span className="text-sm text-gray-500 ml-2">free trial</span>
            </div>
            <ul className="mt-4 space-y-2 text-sm text-gray-600 flex-1">
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" /> Trial access flags on your business profile</li>
              <li className="flex items-start gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" /> Standard tasks targeted to trial businesses</li>
              <li className="flex items-start gap-2"><ShieldCheck className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" /> {verificationRequired ? `£${verificationFee.toFixed(2)} verification fee applies` : 'No verification fee required'}</li>
            </ul>
            <button
              type="button"
              onClick={() => go({ route: 'FREE_TRIAL' })}
              className="mt-5 inline-flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold"
            >
              Start free trial <ArrowRight className="w-4 h-4" />
            </button>
          </section>

          {/* Foundational Access */}
          <section className="rounded-3xl border-2 border-orange-200 bg-white p-6 shadow-sm flex flex-col relative overflow-hidden">
            <span className="absolute top-4 right-4 text-[10px] font-bold uppercase tracking-wider bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full">
              New
            </span>
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-600 text-white flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-gray-900">Foundational Access Programme</h2>
                <p className="text-xs text-gray-500">Structured programme with tailored next steps</p>
              </div>
            </div>
            <div className="mt-4 flex-1">
              {foundationalLoading ? (
                <div className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="w-4 h-4 animate-spin" /> Loading options…</div>
              ) : programmes.length === 0 ? (
                <p className="text-sm text-gray-500">Programme options are being configured. Check back soon.</p>
              ) : (
                <div className="space-y-2">
                  {programmes.flatMap((programme) =>
                    programme.options.map((option) => (
                      <button
                        key={`${programme.id}-${option.id}`}
                        type="button"
                        onClick={() =>
                          go({
                            route: 'FOUNDATIONAL_ACCESS',
                            programmeId: programme.id,
                            optionId: option.id,
                          })
                        }
                        className="w-full flex items-center justify-between gap-3 rounded-2xl border border-gray-200 hover:border-orange-400 px-4 py-3 text-left transition-all"
                      >
                        <div>
                          <p className="text-sm font-bold text-gray-900">{programme.name}</p>
                          <p className="text-[11px] text-gray-500">
                            {option.name} · {option.durationDays} days
                            {programme.requiresPayment === false ? ' · no payment required' : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-lg font-black text-gray-900">
                            {programme.requiresPayment === false
                              ? 'Free'
                              : `£${Number(option.price).toFixed(2)}`}
                          </span>
                          <ArrowRight className="w-4 h-4 text-orange-600" />
                        </div>
                      </button>
                    )),
                  )}
                </div>
              )}
            </div>
            <Link to="/foundational-access" className="mt-4 text-center text-xs font-bold text-orange-600 hover:underline">
              Learn more about the Foundational Access Programme
            </Link>
          </section>

          {/* Product Access Pass */}
          <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm flex flex-col">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center">
                <KeyRound className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-gray-900">Product Access Pass</h2>
                <p className="text-xs text-gray-500">Fixed-duration access to selected MCOM products</p>
              </div>
            </div>
            <div className="mt-4 space-y-2 flex-1">
              {accessPlans.length === 0 ? (
                <p className="text-sm text-gray-500">Access passes are being updated. Check back soon.</p>
              ) : (
                accessPlans.map((plan) => (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => go({ route: 'PRODUCT_ACCESS_PASS', accessPlanId: plan.id })}
                    className="w-full flex items-center justify-between gap-3 rounded-2xl border border-gray-200 hover:border-sky-400 px-4 py-3 text-left transition-all"
                  >
                    <div>
                      <p className="text-sm font-bold text-gray-900">{plan.name}</p>
                      <p className="text-[11px] text-gray-500">{plan.durationDays} days</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-lg font-black text-gray-900">£{Number(plan.price).toFixed(2)}</span>
                      <ArrowRight className="w-4 h-4 text-sky-600" />
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>

          {/* Membership */}
          <section className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm flex flex-col">
            <div className="flex items-center gap-3">
              <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white flex items-center justify-center">
                <CreditCard className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-gray-900">Membership</h2>
                <p className="text-xs text-gray-500">Tiered benefits, products and support</p>
              </div>
            </div>
            <div className="mt-4 space-y-2 flex-1 max-h-[320px] overflow-y-auto pr-1">
              {membershipPlans.length === 0 ? (
                <p className="text-sm text-gray-500">Membership plans are being updated. Check back soon.</p>
              ) : (
                membershipPlans.flatMap((plan) =>
                  (plan.tiers ?? []).map((tier) => (
                    <button
                      key={`${plan.planId || plan.id}-${tier.tier}`}
                      type="button"
                      onClick={() =>
                        go({
                          route: 'MEMBERSHIP',
                          membershipPlanId: plan.planId || plan.id,
                          membershipTier: TIER_TO_API[tier.tier] ?? 'Standard',
                          paymentPlan: 'full',
                        })
                      }
                      className="w-full flex items-center justify-between gap-3 rounded-2xl border border-gray-200 hover:border-violet-400 px-4 py-3 text-left transition-all"
                    >
                      <div>
                        <p className="text-sm font-bold text-gray-900">
                          {plan.name} · {tier.tier}
                        </p>
                        <p className="text-[11px] text-gray-500">{tier.durationDays} days</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-lg font-black text-gray-900">£{Number(tier.fullPrice).toFixed(2)}</span>
                        <ArrowRight className="w-4 h-4 text-violet-600" />
                      </div>
                    </button>
                  )),
                )
              )}
            </div>
          </section>
        </div>

        <p className="mt-8 text-center text-xs text-gray-400">
          Prices and availability are validated server-side at checkout. Access passes, programme participation and memberships each have independent expiry dates.
        </p>
      </div>
    </div>
  )
}

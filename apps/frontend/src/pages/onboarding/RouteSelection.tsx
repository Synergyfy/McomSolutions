import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Building2,
  Check,
  Clock,
  CreditCard,
  GraduationCap,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { useOnboardingState, useSelectRoute } from '../../services/onboarding/hooks'
import type { OnboardingRouteKey, RouteSelectionPayload } from '../../services/onboarding/types'
import VerificationPaymentModal from '../../components/payment/VerificationPaymentModal'
import AccessPassPaymentModal from '../../components/payment/AccessPassPaymentModal'
import MembershipPaymentModal, {
  type MembershipPaymentPlan,
} from '../../components/payment/MembershipPaymentModal'
import FoundationalPaymentModal from '../../components/foundational-programme/FoundationalPaymentModal'
import { useLogout } from '../../services/auth/hooks'
import { foundationalApi } from '../../services/foundational-programme/api'

const UI_TIER: Record<'Standard' | 'Pro' | 'ProPlus', 'Standard' | 'Pro' | 'Pro+'> = {
  Standard: 'Standard',
  Pro: 'Pro',
  ProPlus: 'Pro+',
}

export default function RouteSelection() {
  const navigate = useNavigate()
  const logout = useLogout()
  const { data: stateRes, isLoading, isError, refetch } = useOnboardingState()
  const selectRoute = useSelectRoute()
  const state = stateRes?.data

  const [selectedRoute, setSelectedRoute] = useState<OnboardingRouteKey | null>(null)
  const [programmeId, setProgrammeId] = useState('')
  const [optionId, setOptionId] = useState('')
  const [accessPlanId, setAccessPlanId] = useState('')
  const [membershipPlanId, setMembershipPlanId] = useState('')
  const [membershipTier, setMembershipTier] = useState<'Standard' | 'Pro' | 'ProPlus'>('Standard')
  const [membershipPaymentPlan, setMembershipPaymentPlan] = useState<
    'full' | 'monthly' | 'quarterly' | 'halfYearly'
  >('full')
  const [membershipBilling, setMembershipBilling] = useState<string>('monthly')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showTrialModal, setShowTrialModal] = useState(false)
  const [accessPlanForPayment, setAccessPlanForPayment] = useState<any | null>(null)
  const [membershipPlanForPayment, setMembershipPlanForPayment] = useState<MembershipPaymentPlan | null>(null)
  const [foundationalPayment, setFoundationalPayment] = useState<{
    programmeId: string
    optionId: string
    programmeName: string
    optionName: string
    amount: number
    currency: string
  } | null>(null)
  const [prefilled, setPrefilled] = useState(false)

  const catalog = state?.catalog.routes

  const selectedProgramme = useMemo(
    () => catalog?.foundationalProgrammes.find((programme) => programme.id === programmeId) ?? null,
    [catalog?.foundationalProgrammes, programmeId],
  )
  const selectedMembershipPlan = useMemo(
    () => catalog?.membershipPlans.find((plan) => plan.id === membershipPlanId) ?? null,
    [catalog?.membershipPlans, membershipPlanId],
  )
  const selectedMembershipTierData = useMemo(
    () => selectedMembershipPlan?.tiers.find((tier) => tier.tier === membershipTier) ?? null,
    [selectedMembershipPlan, membershipTier],
  )

  useEffect(() => {
    if (!state || prefilled) return
    const pending = state.pendingSelection
    let stored: Partial<RouteSelectionPayload> | null = null
    try {
      const raw = sessionStorage.getItem('mcom_onboarding_intent')
      if (raw) stored = JSON.parse(raw)
    } catch {
      stored = null
    }
    const source: Partial<RouteSelectionPayload> | null = pending ?? stored ?? null
    if (source?.route) setSelectedRoute(source.route)
    else if (state.selectedRoute) setSelectedRoute(state.selectedRoute)
    if (source?.programmeId) setProgrammeId(source.programmeId)
    if (source?.optionId) setOptionId(source.optionId)
    if (source?.accessPlanId) setAccessPlanId(source.accessPlanId)
    if (source?.membershipPlanId) setMembershipPlanId(source.membershipPlanId)
    if (source?.membershipTier) setMembershipTier(source.membershipTier)
    if (source?.paymentPlan) setMembershipPaymentPlan(source.paymentPlan)
    if (source?.billing) setMembershipBilling(source.billing)
    setPrefilled(true)
  }, [state, prefilled])

  useEffect(() => {
    if (!programmeId && catalog?.foundationalProgrammes.length) {
      const first = catalog.foundationalProgrammes[0]
      setProgrammeId(first.id)
      if (!optionId && first.options.length > 0) setOptionId(first.options[0].id)
    }
  }, [catalog, programmeId, optionId])

  useEffect(() => {
    if (!selectedProgramme) return
    if (!selectedProgramme.options.some((option) => option.id === optionId)) {
      setOptionId(selectedProgramme.options[0]?.id ?? '')
    }
  }, [selectedProgramme, optionId])

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <Loader2 className="w-6 h-6 animate-spin text-orange-600" />
      </div>
    )
  }
  if (isError || !state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white p-4 text-center">
        <div>
          <p className="font-semibold text-gray-900">We couldn’t load your onboarding state.</p>
          <button onClick={() => refetch()} className="mt-3 text-sm font-bold text-orange-600">Try again</button>
        </div>
      </div>
    )
  }
  if (state.stage === 'DASHBOARD') return <Navigate to="/dashboard" replace />
  if (state.stage === 'ROUTE_ACTIVE_SETUP') return <Navigate to="/onboarding/setup" replace />

  const trial = catalog?.trial
  const alreadySelected = Boolean(state.active?.trial.active || state.active?.membership || state.active?.accessPasses.length || state.active?.foundational)

  const handleContinue = async () => {
    if (!selectedRoute) {
      setError('Choose how you want to join to continue.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      let payload: RouteSelectionPayload
      if (selectedRoute === 'FREE_TRIAL') {
        payload = { route: 'FREE_TRIAL' }
      } else if (selectedRoute === 'FOUNDATIONAL_ACCESS') {
        if (!programmeId || !optionId) throw new Error('Choose a programme and duration option.')
        payload = { route: 'FOUNDATIONAL_ACCESS', programmeId, optionId }
      } else if (selectedRoute === 'PRODUCT_ACCESS_PASS') {
        if (!accessPlanId) throw new Error('Choose an access pass.')
        payload = { route: 'PRODUCT_ACCESS_PASS', accessPlanId }
      } else {
        if (!membershipPlanId) throw new Error('Choose a membership plan and tier.')
        payload = {
          route: 'MEMBERSHIP',
          membershipPlanId,
          membershipTier,
          paymentPlan: membershipPaymentPlan,
          ...(membershipBilling ? { billing: membershipBilling } : {}),
        }
      }
      const res = await selectRoute.mutateAsync(payload)
      const nextState = res?.data
      try {
        // Selection is persisted server-side as pending selection; the
        // client-side intent is no longer needed and must not leak into a
        // later signup in this tab.
        sessionStorage.removeItem('mcom_onboarding_intent')
      } catch {
        // ignore storage errors
      }

      if (selectedRoute === 'FREE_TRIAL') {
        if (!trial?.trialFree) {
          setShowTrialModal(true)
          return
        }
        navigate(nextState?.stage === 'ROUTE_ACTIVE_SETUP' ? '/onboarding/setup' : '/dashboard')
        return
      }
      if (selectedRoute === 'PRODUCT_ACCESS_PASS') {
        const plan = catalog?.accessPlans.find((item) => item.id === accessPlanId)
        if (!plan) throw new Error('Selected access pass is no longer available.')
        setAccessPlanForPayment({ ...plan, archived: false })
        return
      }
      if (selectedRoute === 'MEMBERSHIP') {
        const plan = selectedMembershipPlan
        const tier = selectedMembershipTierData
        if (!plan || !tier) throw new Error('Selected membership tier is no longer available.')
        const matchedOption = tier.paymentOptions?.find(
          (opt) => opt.paymentPlan === membershipPaymentPlan,
        )
        const priceToCharge = matchedOption?.totalPrice ?? tier.fullPrice
        setMembershipPlanForPayment({
          id: plan.id,
          name: plan.name,
          price: priceToCharge,
          billingCycle: membershipBilling || 'monthly',
          totalPerCycle: matchedOption?.perChargePrice ?? priceToCharge,
          description: plan.description,
          selectedTier: UI_TIER[tier.tier],
        })
        return
      }
      if (selectedRoute === 'FOUNDATIONAL_ACCESS') {
        const programme = selectedProgramme
        const option = programme?.options.find((item) => item.id === optionId)
        if (!programme || !option) throw new Error('Selected programme option is no longer available.')
        if (programme.requiresPayment === false || !(option.price > 0)) {
          await foundationalApi.enrolFree(programme.id, option.id)
          await refetch()
          navigate('/dashboard')
          return
        }
        setFoundationalPayment({
          programmeId: programme.id,
          optionId: option.id,
          programmeName: programme.name,
          optionName: option.name,
          amount: option.price,
          currency: option.currency,
        })
      }
    } catch (err: any) {
      const raw = err?.response?.data?.message
      setError(Array.isArray(raw) ? raw.join(', ') : raw || err?.message || 'Could not save your choice.')
    } finally {
      setBusy(false)
    }
  }

  const routeCards: Array<{
    id: OnboardingRouteKey
    title: string
    blurb: string
    icon: typeof Clock
    accent: string
  }> = [
    {
      id: 'FREE_TRIAL',
      title: 'Trial Access',
      blurb: trial?.trialFree
        ? `${trial.durationDays}-day trial access — no payment required.`
        : `${trial?.durationDays ?? 14}-day trial access with a £${Number(trial?.verificationFeeAmount ?? 1).toFixed(2)} verification fee.`,
      icon: Clock,
      accent: 'from-emerald-500 to-teal-600',
    },
    {
      id: 'FOUNDATIONAL_ACCESS',
      title: 'Foundational Access Programme',
      blurb: 'A structured programme to build your foundation and get tailored next-step recommendations.',
      icon: GraduationCap,
      accent: 'from-orange-500 to-amber-600',
    },
    {
      id: 'PRODUCT_ACCESS_PASS',
      title: 'Product Access Pass',
      blurb: 'A fixed-duration pass that unlocks selected MCOM products — no membership commitment.',
      icon: KeyRound,
      accent: 'from-sky-500 to-blue-600',
    },
    {
      id: 'MEMBERSHIP',
      title: 'Membership',
      blurb: 'Ongoing membership with tiered benefits, products and account support.',
      icon: CreditCard,
      accent: 'from-violet-500 to-indigo-600',
    },
  ]

  return (
    <div className="min-h-screen bg-[#F9FAFB] py-10 px-4">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-orange-600">Your account is ready</p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 mt-1">How would you like to join?</h1>
            <p className="text-sm text-gray-500 mt-1">
              Choose a route now — you can add other products later from your dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void logout('/login')
            }}
            className="text-xs font-semibold text-gray-500 hover:text-gray-900"
          >
            Sign out
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {routeCards.map((card) => {
            const Icon = card.icon
            const active = selectedRoute === card.id
            if (card.id === 'FOUNDATIONAL_ACCESS' && !state.flags.foundationalProgramme) return null
            return (
              <button
                key={card.id}
                type="button"
                disabled={alreadySelected}
                onClick={() => {
                  setSelectedRoute(card.id)
                  setError(null)
                }}
                className={cn(
                  'text-left rounded-2xl border p-5 bg-white transition-all',
                  active ? 'border-orange-500 ring-2 ring-orange-500/20 shadow-md' : 'border-gray-200 hover:border-gray-300',
                  alreadySelected && 'opacity-60 cursor-not-allowed',
                )}
              >
                <div className="flex items-center justify-between">
                  <span className={cn('w-10 h-10 rounded-xl bg-gradient-to-br text-white flex items-center justify-center', card.accent)}>
                    <Icon className="w-5 h-5" />
                  </span>
                  {active && <Check className="w-5 h-5 text-orange-600" />}
                </div>
                <h3 className="mt-3 font-bold text-gray-900">{card.title}</h3>
                <p className="text-xs text-gray-500 mt-1 leading-relaxed">{card.blurb}</p>
              </button>
            )
          })}
        </div>

        {selectedRoute === 'FOUNDATIONAL_ACCESS' && (
          <div className="mt-5 rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
            <h3 className="font-bold text-gray-900">Choose your programme and duration</h3>
            {catalog?.foundationalProgrammes.length === 0 && (
              <p className="text-sm text-gray-500">No programmes are currently available online.</p>
            )}
            {catalog?.foundationalProgrammes.map((programme) => (
              <div key={programme.id} className="space-y-2">
                {catalog.foundationalProgrammes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setProgrammeId(programme.id)}
                    className={cn(
                      'w-full text-left rounded-xl border px-4 py-3',
                      programme.id === programmeId ? 'border-orange-500 bg-orange-50' : 'border-gray-200',
                    )}
                  >
                    <div className="font-bold text-sm text-gray-900">{programme.name}</div>
                    <div className="text-xs text-gray-500">{programme.shortDescription || programme.description}</div>
                  </button>
                )}
                {programme.id === programmeId && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {programme.options.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setOptionId(option.id)}
                        className={cn(
                          'rounded-xl border p-4 text-left',
                          option.id === optionId ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:bg-gray-50',
                        )}
                      >
                        <div className="text-xs font-bold uppercase tracking-wide text-gray-400">{option.name}</div>
                        <div className="mt-1 text-xl font-black text-gray-900">
                          {programme.requiresPayment === false
                            ? 'Free'
                            : `£${Number(option.price).toFixed(2)}`}
                        </div>
                        <div className="text-[11px] text-gray-500">
                          {option.durationDays} days access
                          {programme.requiresPayment === false ? ' · no payment required' : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {selectedRoute === 'PRODUCT_ACCESS_PASS' && (
          <div className="mt-5 rounded-2xl border border-gray-200 bg-white p-5 space-y-3">
            <h3 className="font-bold text-gray-900">Choose your access pass</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {catalog?.accessPlans.map((plan) => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setAccessPlanId(plan.id)}
                  className={cn(
                    'rounded-xl border p-4 text-left',
                    accessPlanId === plan.id ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:bg-gray-50',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-gray-900">{plan.name}</span>
                    <span className="text-lg font-black text-gray-900">£{Number(plan.price).toFixed(2)}</span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">{plan.description}</p>
                  <p className="text-[11px] font-semibold text-gray-400 mt-2">{plan.durationDays} days</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {selectedRoute === 'MEMBERSHIP' && (
          <div className="mt-5 rounded-2xl border border-gray-200 bg-white p-5 space-y-4">
            <h3 className="font-bold text-gray-900">Choose your membership</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {catalog?.membershipPlans.map((plan) => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => {
                    setMembershipPlanId(plan.id)
                    if (!plan.tiers.some((tier) => tier.tier === membershipTier)) {
                      setMembershipTier(plan.tiers[0]?.tier ?? 'Standard')
                    }
                  }}
                  className={cn(
                    'rounded-xl border p-4 text-left',
                    membershipPlanId === plan.id ? 'border-orange-500 bg-orange-50' : 'border-gray-200 hover:bg-gray-50',
                  )}
                >
                  <div className="font-bold text-sm text-gray-900">{plan.name}</div>
                  <div className="text-xs text-gray-500 mt-1">{plan.description}</div>
                </button>
              ))}
            </div>
            {selectedMembershipPlan && selectedMembershipPlan.tiers.length > 0 && (
              <div>
                <p className="text-xs font-bold text-gray-700 mb-2">Tier</p>
                <div className="flex flex-wrap gap-2">
                  {selectedMembershipPlan.tiers.map((tier) => (
                    <button
                      key={tier.tier}
                      type="button"
                      onClick={() => setMembershipTier(tier.tier)}
                      className={cn(
                        'px-4 py-2 rounded-xl border text-xs font-bold',
                        membershipTier === tier.tier
                          ? 'border-orange-500 bg-orange-50 text-orange-700'
                          : 'border-gray-200 text-gray-700 hover:bg-gray-50',
                      )}
                    >
                      {UI_TIER[tier.tier]} · £{Number(tier.fullPrice).toFixed(2)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-gray-400 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" /> Prices and availability are validated securely on the server.
          </p>
          <button
            type="button"
            onClick={handleContinue}
            disabled={busy || !selectedRoute || alreadySelected}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            {alreadySelected ? 'Route already active' : 'Continue'}
          </button>
        </div>
      </div>

      <VerificationPaymentModal
        open={showTrialModal}
        trialDays={trial?.durationDays ?? 14}
        amount={trial?.verificationFeeAmount ?? 1}
        onClose={() => setShowTrialModal(false)}
        onSuccess={() => {
          setShowTrialModal(false)
          refetch()
          navigate('/onboarding/setup')
        }}
      />

      {accessPlanForPayment && (
        <AccessPassPaymentModal
          plan={accessPlanForPayment}
          onboarding
          onClose={() => setAccessPlanForPayment(null)}
          onSuccess={() => {
            setAccessPlanForPayment(null)
            refetch()
            navigate('/onboarding/setup')
          }}
        />
      )}

      <MembershipPaymentModal
        isOpen={Boolean(membershipPlanForPayment)}
        plan={membershipPlanForPayment}
        source="onboarding"
        onClose={() => setMembershipPlanForPayment(null)}
        onSuccess={() => {
          setMembershipPlanForPayment(null)
          refetch()
          navigate('/onboarding/setup')
        }}
      />

      {foundationalPayment && (
        <FoundationalPaymentModal
          {...foundationalPayment}
          onboarding
          onClose={() => setFoundationalPayment(null)}
          onSuccess={() => {
            setFoundationalPayment(null)
            void (async () => {
              try {
                await refetch()
              } catch {
                // Still navigate — the setup page refetches its own state.
              }
              navigate('/onboarding/setup')
            })()
          }}
        />
      )}
    </div>
  )
}

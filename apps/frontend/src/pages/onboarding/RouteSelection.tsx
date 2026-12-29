import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CreditCard,
  GraduationCap,
  KeyRound,
  Layers,
  Loader2,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react'
import { cn } from '../../lib/utils'
import { useOnboardingState, useSelectRoute } from '../../services/onboarding/hooks'
import type {
  FoundationalProgrammeCatalogItem,
  OnboardingCatalogAccessPlan,
  OnboardingCatalogMembershipPlan,
  OnboardingRouteKey,
  RouteSelectionPayload,
} from '../../services/onboarding/types'
import VerificationPaymentModal from '../../components/payment/VerificationPaymentModal'
import AccessPassPaymentModal from '../../components/payment/AccessPassPaymentModal'
import MembershipPaymentModal, {
  type MembershipPaymentPlan,
} from '../../components/payment/MembershipPaymentModal'
import FoundationalPaymentModal from '../../components/foundational-programme/FoundationalPaymentModal'
import { useLogout } from '../../services/auth/hooks'
import { foundationalApi } from '../../services/foundational-programme/api'

type TierKey = 'Standard' | 'Pro' | 'ProPlus'
type PaymentPlanKey = 'full' | 'monthly' | 'quarterly' | 'halfYearly'

const TIER_ORDER: TierKey[] = ['Standard', 'Pro', 'ProPlus']

const UI_TIER: Record<TierKey, 'Standard' | 'Pro' | 'Pro+'> = {
  Standard: 'Standard',
  Pro: 'Pro',
  ProPlus: 'Pro+',
}

const TIER_META: Record<TierKey, { subtitle: string; badge?: string }> = {
  Standard: { subtitle: 'Essential tools to get started' },
  Pro: { subtitle: 'Expanded reach & growth tools', badge: 'Popular' },
  ProPlus: { subtitle: 'Full-scale business suite', badge: 'Best value' },
}

const PAYMENT_PLAN_LABELS: Record<string, string> = {
  full: 'Pay in full',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  halfYearly: 'Half-yearly',
}

function formatDurationLabel(days: number): string {
  if (days === 365 || days === 366) return '12 months'
  if (days === 180 || days === 182 || days === 183) return '6 months'
  if (days === 90) return '3 months'
  return `${days} days`
}

function normalizeBillingCycle(raw?: string | null): 'monthly' | 'quarterly' | 'yearly' {
  const v = String(raw || '').trim().toLowerCase()
  if (v === 'quarterly') return 'quarterly'
  if (v === 'yearly' || v === 'annual' || v === 'annually') return 'yearly'
  return 'monthly'
}

interface BenefitsListProps {
  title: string
  items: string[]
  expanded: boolean
  onToggle: () => void
}

function CollapsibleBenefits({ title, items, expanded, onToggle }: BenefitsListProps) {
  if (items.length === 0) return null
  return (
    <div className="mt-4 pt-4 border-t border-slate-100">
      {/* Mobile toggle button — hidden on desktop where benefits are always open */}
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="md:hidden w-full flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 hover:bg-slate-100/80 px-3.5 py-2.5 text-xs font-bold text-slate-800 transition-colors"
      >
        <span>
          {expanded ? 'Hide benefits' : `View benefits (${items.length})`}
        </span>
        <ChevronDown
          className={cn(
            'w-4 h-4 text-orange-600 transition-transform duration-200',
            expanded && 'rotate-180',
          )}
        />
      </button>

      {/* Desktop heading */}
      <p className="hidden md:block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-3">
        {title}
      </p>

      {/* Benefits list: collapsible on mobile, always shown on desktop */}
      <ul
        className={cn(
          'space-y-2',
          expanded ? 'mt-3 block' : 'hidden md:block',
        )}
      >
        {items.map((item, idx) => (
          <li
            key={`${item}-${idx}`}
            className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700"
          >
            <CheckCircle2 className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function RouteSelection() {
  const navigate = useNavigate()
  const logout = useLogout()
  const { data: stateRes, isLoading, isError, refetch } = useOnboardingState()
  const selectRoute = useSelectRoute()
  const state = stateRes?.data

  const [selectedRoute, setSelectedRoute] = useState<OnboardingRouteKey | null>(null)
  const [membershipTier, setMembershipTier] = useState<TierKey>('Standard')
  const [planPaymentChoice, setPlanPaymentChoice] = useState<Record<string, PaymentPlanKey>>({})
  const [expandedBenefits, setExpandedBenefits] = useState<Record<string, boolean>>({})
  const [error, setError] = useState<string | null>(null)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [showTrialModal, setShowTrialModal] = useState(false)
  const [accessPlanForPayment, setAccessPlanForPayment] = useState<any | null>(null)
  const [membershipPlanForPayment, setMembershipPlanForPayment] =
    useState<MembershipPaymentPlan | null>(null)
  const [foundationalPayment, setFoundationalPayment] = useState<{
    programmeId: string
    programmeName: string
    durationDays: number
    amount: number
    currency: string
  } | null>(null)
  const [prefilled, setPrefilled] = useState(false)

  const catalog = state?.catalog.routes

  const toggleBenefits = (key: string) => {
    setExpandedBenefits((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  // Available membership tiers across all plans, ordered Standard -> Pro -> Pro+
  const availableMembershipTiers = useMemo(() => {
    const plans = catalog?.membershipPlans ?? []
    const found = new Set<TierKey>()
    for (const plan of plans) {
      for (const t of plan.tiers ?? []) {
        if (TIER_ORDER.includes(t.tier)) found.add(t.tier)
      }
    }
    const ordered = TIER_ORDER.filter((t) => found.has(t))
    return ordered.length > 0 ? ordered : TIER_ORDER
  }, [catalog?.membershipPlans])

  // Ensure active tab is always a valid available tier
  useEffect(() => {
    if (
      availableMembershipTiers.length > 0 &&
      !availableMembershipTiers.includes(membershipTier)
    ) {
      setMembershipTier(availableMembershipTiers[0])
    }
  }, [availableMembershipTiers, membershipTier])

  // Prefill from server pendingSelection or sessionStorage intent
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
    if (source?.membershipTier) setMembershipTier(source.membershipTier)
    if (source?.membershipPlanId && source?.paymentPlan) {
      setPlanPaymentChoice((prev) => ({
        ...prev,
        [source.membershipPlanId!]: source.paymentPlan!,
      }))
    }
    setPrefilled(true)
  }, [state, prefilled])

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F9FAFB]">
        <Loader2 className="w-6 h-6 animate-spin text-orange-600" />
      </div>
    )
  }
  if (isError || !state) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F9FAFB] p-4 text-center">
        <div>
          <p className="font-semibold text-gray-900">We couldn’t load your onboarding state.</p>
          <button onClick={() => refetch()} className="mt-3 text-sm font-bold text-orange-600">
            Try again
          </button>
        </div>
      </div>
    )
  }
  if (state.stage === 'DASHBOARD') return <Navigate to="/dashboard" replace />
  if (state.stage === 'ROUTE_ACTIVE_SETUP') return <Navigate to="/onboarding/setup" replace />

  const trial = catalog?.trial
  const alreadySelected = Boolean(
    state.active?.trial.active ||
      state.active?.membership ||
      state.active?.accessPasses.length ||
      state.active?.foundational,
  )

  const clearStoredIntent = () => {
    try {
      sessionStorage.removeItem('mcom_onboarding_intent')
    } catch {
      // ignore storage errors
    }
  }

  const extractError = (err: any) => {
    const raw = err?.response?.data?.message
    return Array.isArray(raw) ? raw.join(', ') : raw || err?.message || 'Could not save your choice.'
  }

  const handleSelectTrial = async () => {
    setError(null)
    setBusyKey('FREE_TRIAL')
    try {
      const res = await selectRoute.mutateAsync({ route: 'FREE_TRIAL' })
      clearStoredIntent()
      if (!trial?.trialFree) {
        setShowTrialModal(true)
        return
      }
      navigate(res?.data?.stage === 'ROUTE_ACTIVE_SETUP' ? '/onboarding/setup' : '/dashboard')
    } catch (err: any) {
      setError(extractError(err))
    } finally {
      setBusyKey(null)
    }
  }

  const handleSelectFoundational = async (programme: FoundationalProgrammeCatalogItem) => {
    setError(null)
    setBusyKey(programme.id)
    try {
      await selectRoute.mutateAsync({
        route: 'FOUNDATIONAL_ACCESS',
        programmeId: programme.id,
      })
      clearStoredIntent()
      const isFree = programme.requiresPayment === false || !(Number(programme.price) > 0)
      if (isFree) {
        await foundationalApi.enrolFree(programme.id)
        await refetch()
        navigate('/dashboard')
        return
      }
      setFoundationalPayment({
        programmeId: programme.id,
        programmeName: programme.name,
        durationDays: programme.durationDays,
        amount: programme.price,
        currency: programme.currency,
      })
    } catch (err: any) {
      setError(extractError(err))
    } finally {
      setBusyKey(null)
    }
  }

  const handleSelectAccessPass = async (plan: OnboardingCatalogAccessPlan) => {
    setError(null)
    setBusyKey(plan.id)
    try {
      await selectRoute.mutateAsync({
        route: 'PRODUCT_ACCESS_PASS',
        accessPlanId: plan.id,
      })
      clearStoredIntent()
      setAccessPlanForPayment({ ...plan, archived: false })
    } catch (err: any) {
      setError(extractError(err))
    } finally {
      setBusyKey(null)
    }
  }

  const handleSelectMembership = async (plan: OnboardingCatalogMembershipPlan) => {
    const tierData = plan.tiers.find((t) => t.tier === membershipTier)
    if (!tierData) {
      setError('Selected membership tier is no longer available.')
      return
    }
    const activePaymentOptions = tierData.paymentOptions?.filter((o) => o.isActive) ?? []
    const chosenPaymentPlan: PaymentPlanKey =
      planPaymentChoice[plan.id] &&
      activePaymentOptions.some((o) => o.paymentPlan === planPaymentChoice[plan.id])
        ? planPaymentChoice[plan.id]
        : ((activePaymentOptions[0]?.paymentPlan as PaymentPlanKey | undefined) ?? 'full')
    const matchedOption = activePaymentOptions.find((o) => o.paymentPlan === chosenPaymentPlan)
    const priceToCharge = matchedOption?.totalPrice ?? tierData.fullPrice

    const normalizedBilling = normalizeBillingCycle(plan.billingCycle)

    setError(null)
    setBusyKey(`${plan.id}:${membershipTier}`)
    try {
      await selectRoute.mutateAsync({
        route: 'MEMBERSHIP',
        membershipPlanId: plan.id,
        membershipTier,
        paymentPlan: chosenPaymentPlan,
        billing: normalizedBilling,
      })
      clearStoredIntent()
      setMembershipPlanForPayment({
        id: plan.id,
        name: plan.name,
        price: priceToCharge,
        billingCycle: normalizedBilling,
        totalPerCycle: matchedOption?.perChargePrice ?? priceToCharge,
        description: plan.description,
        selectedTier: UI_TIER[tierData.tier],
      })
    } catch (err: any) {
      setError(extractError(err))
    } finally {
      setBusyKey(null)
    }
  }

  const minFoundationalPrice = useMemo(() => {
    const progs = catalog?.foundationalProgrammes ?? []
    if (progs.length === 0) return null
    const free = progs.some((p) => p.requiresPayment === false || !(Number(p.price) > 0))
    if (free) return 'Free option available'
    const min = Math.min(...progs.map((p) => Number(p.price) || 0))
    return `From £${min.toFixed(0)}`
  }, [catalog?.foundationalProgrammes])

  const minAccessPrice = useMemo(() => {
    const plans = catalog?.accessPlans ?? []
    if (plans.length === 0) return null
    const min = Math.min(...plans.map((p) => Number(p.price) || 0))
    return `From £${min.toFixed(0)}`
  }, [catalog?.accessPlans])

  const minMembershipPrice = useMemo(() => {
    const plans = catalog?.membershipPlans ?? []
    const prices = plans.flatMap((p) => (p.tiers ?? []).map((t) => Number(t.fullPrice) || 0))
    if (prices.length === 0) return null
    const min = Math.min(...prices)
    return `From £${min.toFixed(0)}`
  }, [catalog?.membershipPlans])

  const routeCards: Array<{
    id: OnboardingRouteKey
    title: string
    blurb: string
    pill: string | null
    cta: string
    icon: typeof Clock
    accent: string
  }> = [
    {
      id: 'FREE_TRIAL',
      title: 'Trial Access',
      blurb: trial?.trialFree
        ? `Explore the platform for ${trial.durationDays} days with zero upfront payment.`
        : `Explore the platform for ${trial?.durationDays ?? 14} days with a one-off £${Number(trial?.verificationFeeAmount ?? 1).toFixed(2)} verification fee.`,
      pill: trial?.trialFree
        ? 'No payment required'
        : `£${Number(trial?.verificationFeeAmount ?? 1).toFixed(2)} verification`,
      cta: 'View trial details',
      icon: Clock,
      accent: 'from-slate-800 to-slate-950',
    },
    {
      id: 'FOUNDATIONAL_ACCESS',
      title: 'Foundational Access Programme',
      blurb:
        'A structured, guided programme to strengthen your business foundation and unlock tailored next-step recommendations.',
      pill: minFoundationalPrice,
      cta: 'Explore programmes',
      icon: GraduationCap,
      accent: 'from-orange-500 to-orange-600',
    },
    {
      id: 'PRODUCT_ACCESS_PASS',
      title: 'Product Access Pass',
      blurb:
        'Unlock selected MCOM products for a fixed duration with a simple one-off payment — no ongoing membership commitment.',
      pill: minAccessPrice,
      cta: 'Explore access passes',
      icon: KeyRound,
      accent: 'from-orange-500 to-amber-600',
    },
    {
      id: 'MEMBERSHIP',
      title: 'Membership',
      blurb:
        'All-in-one ongoing membership with Standard, Pro & Pro+ tiers, bundled products, and dedicated business support.',
      pill: minMembershipPrice,
      cta: 'Compare membership tiers',
      icon: CreditCard,
      accent: 'from-slate-900 to-orange-600',
    },
  ]

  // Membership plans that include the currently selected tier tab
  const membershipPlansForActiveTier = useMemo(() => {
    const plans = catalog?.membershipPlans ?? []
    return plans
      .map((plan) => {
        const tierData = plan.tiers.find((t) => t.tier === membershipTier)
        return tierData ? { plan, tierData } : null
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
  }, [catalog?.membershipPlans, membershipTier])

  const renderModals = () => (
    <>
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
    </>
  )

  // ─── VIEW 1: Route Selection Home ──────────────────────────────────────────
  if (!selectedRoute) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-orange-50/30 py-7 sm:py-10 px-4">
        <div className="max-w-5xl mx-auto">
          <div className="flex items-start justify-between gap-3 mb-6 sm:mb-8">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-orange-600">
                Your account is ready
              </p>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-950 mt-1">
                How would you like to join?
              </h1>
              <p className="text-sm sm:text-base text-slate-500 mt-1.5 max-w-2xl">
                Select how you’d like to get started — you can always upgrade your access anytime
                from your dashboard.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void logout('/login')
              }}
              className="text-xs font-semibold text-gray-500 hover:text-gray-900 shrink-0 mt-1"
            >
              Sign out
            </button>
          </div>

          {error && (
            <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            {routeCards.map((card) => {
              const Icon = card.icon
              if (card.id === 'FOUNDATIONAL_ACCESS' && !state.flags.foundationalProgramme) {
                return null
              }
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
                    'group text-left rounded-2xl sm:rounded-3xl border border-slate-200/90 p-5 sm:p-6 bg-white transition-all duration-200 flex flex-col justify-between gap-4 sm:gap-5 shadow-sm hover:border-orange-300 hover:shadow-xl hover:shadow-orange-500/10 hover:-translate-y-0.5',
                    alreadySelected && 'opacity-60 cursor-not-allowed hover:translate-y-0',
                  )}
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className={cn(
                          'w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br text-white flex items-center justify-center shadow-sm',
                          card.accent,
                        )}
                      >
                        <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                      </span>
                      {card.pill && (
                        <span className="px-2.5 sm:px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-100 text-[11px] font-bold">
                          {card.pill}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3.5 sm:mt-4 text-base sm:text-lg font-extrabold text-slate-950">
                      {card.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 mt-1.5 leading-relaxed">
                      {card.blurb}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3.5 sm:pt-4 border-t border-slate-100 text-xs font-bold text-slate-900 group-hover:text-orange-600 transition-colors">
                    <span>{card.cta}</span>
                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </button>
              )
            })}
          </div>

          <div className="mt-7 sm:mt-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-orange-600 shrink-0" />
            <span>Prices and availability are validated securely on the server.</span>
          </div>
        </div>

        {renderModals()}
      </div>
    )
  }

  // ─── VIEW 2: Fresh Dedicated Interface for Selected Route ──────────────────
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-orange-50/20 py-5 sm:py-10 px-4">
      <div className="max-w-6xl mx-auto">
        {/* Top Navigation Bar */}
        <div className="flex items-center justify-between gap-3 mb-5 sm:mb-6">
          <button
            type="button"
            onClick={() => {
              setSelectedRoute(null)
              setError(null)
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 shadow-sm transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to all routes
          </button>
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
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* ── MEMBERSHIP FRESH INTERFACE (with Standard / Pro / Pro+ tabs) ── */}
        {selectedRoute === 'MEMBERSHIP' && (
          <div className="space-y-6 sm:space-y-8">
            <div className="text-center max-w-2xl mx-auto">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200/70 text-[11px] font-bold uppercase tracking-wider">
                <CreditCard className="w-3.5 h-3.5" /> Business Membership
              </span>
              <h1 className="mt-3 text-2xl sm:text-4xl font-black tracking-tight text-slate-950">
                Choose your membership tier &amp; plan
              </h1>
              <p className="mt-2 text-xs sm:text-base text-slate-500">
                Switch between Standard, Pro and Pro+ below to compare every plan and the features
                included at each level.
              </p>

              {/* Single-row mobile-first Tier Tabs */}
              <div
                role="tablist"
                aria-label="Membership tiers"
                className="mt-5 grid grid-cols-3 sm:inline-grid gap-1 p-1 rounded-2xl bg-slate-100 border border-slate-200/80 shadow-inner w-full max-w-md sm:max-w-none mx-auto"
              >
                {availableMembershipTiers.map((tier) => {
                  const isActive = membershipTier === tier
                  const meta = TIER_META[tier]
                  return (
                    <button
                      key={tier}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setMembershipTier(tier)
                        setError(null)
                      }}
                      className={cn(
                        'flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 px-2 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-all',
                        isActive
                          ? 'bg-slate-950 text-white shadow-md'
                          : 'text-slate-600 hover:text-slate-950 hover:bg-white/70',
                      )}
                    >
                      <span>{UI_TIER[tier]}</span>
                      {meta.badge && (
                        <span
                          className={cn(
                            'text-[9px] sm:text-[10px] font-bold uppercase tracking-wider px-1.5 sm:px-2 py-0.5 rounded-full leading-none',
                            isActive
                              ? 'bg-orange-600 text-white'
                              : 'bg-orange-100 text-orange-700',
                          )}
                        >
                          {meta.badge}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-xs font-medium text-slate-400">
                {TIER_META[membershipTier].subtitle}
              </p>
            </div>

            {membershipPlansForActiveTier.length === 0 ? (
              <div className="rounded-2xl sm:rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
                <p className="text-sm font-bold text-slate-900">
                  No {UI_TIER[membershipTier]} membership plans are currently available.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Try switching to another tier tab above.
                </p>
              </div>
            ) : (
              <div
                className={cn(
                  'grid grid-cols-1 gap-4 sm:gap-6',
                  membershipPlansForActiveTier.length === 1
                    ? 'max-w-xl mx-auto'
                    : membershipPlansForActiveTier.length === 2
                      ? 'md:grid-cols-2 max-w-4xl mx-auto'
                      : 'md:grid-cols-2 lg:grid-cols-3',
                )}
              >
                {membershipPlansForActiveTier.map(({ plan, tierData }) => {
                  const activePaymentOptions =
                    tierData.paymentOptions?.filter((o) => o.isActive) ?? []
                  const selectedPayPlan: PaymentPlanKey =
                    planPaymentChoice[plan.id] &&
                    activePaymentOptions.some((o) => o.paymentPlan === planPaymentChoice[plan.id])
                      ? planPaymentChoice[plan.id]
                      : ((activePaymentOptions[0]?.paymentPlan as PaymentPlanKey | undefined) ??
                        'full')
                  const matchedPayOption = activePaymentOptions.find(
                    (o) => o.paymentPlan === selectedPayPlan,
                  )
                  const displayPrice = matchedPayOption?.perChargePrice ?? tierData.fullPrice
                  const displayTotal = matchedPayOption?.totalPrice ?? tierData.fullPrice
                  const tierFeatures =
                    tierData.features && tierData.features.length > 0
                      ? tierData.features
                      : plan.features ?? []
                  const cardKey = `membership:${plan.id}:${membershipTier}`
                  const isBusy = busyKey === `${plan.id}:${membershipTier}`
                  const isHighlighted = Boolean(plan.badge) || membershipTier === 'Pro'

                  return (
                    <div
                      key={cardKey}
                      className={cn(
                        'relative rounded-2xl sm:rounded-3xl border bg-white p-5 sm:p-6 flex flex-col justify-between transition-all duration-200 hover:shadow-xl',
                        isHighlighted
                          ? 'border-orange-300 shadow-lg shadow-orange-500/5 ring-1 ring-orange-200/70'
                          : 'border-slate-200 shadow-sm',
                      )}
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200/60 text-[11px] font-extrabold uppercase tracking-wider">
                            {UI_TIER[membershipTier]}
                          </span>
                          {plan.badge && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider">
                              <Star className="w-3 h-3 fill-orange-400 text-orange-400" />
                              {plan.badge}
                            </span>
                          )}
                        </div>

                        <h3 className="mt-3 text-lg sm:text-xl font-black text-slate-950">
                          {plan.name}
                        </h3>
                        {plan.whoItIsFor && (
                          <p className="text-xs font-semibold text-orange-600 mt-0.5">
                            {plan.whoItIsFor}
                          </p>
                        )}
                        <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
                          {plan.description}
                        </p>

                        {/* Pricing Block */}
                        <div className="mt-4 rounded-2xl bg-orange-50/40 border border-orange-100 p-4">
                          <div className="flex items-baseline gap-2">
                            <span className="text-2xl sm:text-3xl font-black text-slate-950">
                              £{Number(displayPrice).toFixed(2)}
                            </span>
                            <span className="text-xs font-semibold text-slate-500">
                              {matchedPayOption && matchedPayOption.installments > 1
                                ? `/ ${PAYMENT_PLAN_LABELS[selectedPayPlan]?.toLowerCase() ?? selectedPayPlan}`
                                : `· ${formatDurationLabel(tierData.durationDays)}`}
                            </span>
                          </div>
                          {matchedPayOption && matchedPayOption.installments > 1 && (
                            <p className="text-[11px] text-slate-500 mt-1">
                              {matchedPayOption.installments} payments · £
                              {Number(displayTotal).toFixed(2)} total for{' '}
                              {formatDurationLabel(tierData.durationDays)}
                            </p>
                          )}

                          {activePaymentOptions.length > 1 && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {activePaymentOptions.map((opt) => {
                                const active = opt.paymentPlan === selectedPayPlan
                                return (
                                  <button
                                    key={opt.paymentPlan}
                                    type="button"
                                    onClick={() =>
                                      setPlanPaymentChoice((prev) => ({
                                        ...prev,
                                        [plan.id]: opt.paymentPlan as PaymentPlanKey,
                                      }))
                                    }
                                    className={cn(
                                      'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors',
                                      active
                                        ? 'bg-slate-950 text-white border-slate-950'
                                        : 'bg-white text-slate-600 border-slate-200 hover:border-orange-300',
                                    )}
                                  >
                                    {PAYMENT_PLAN_LABELS[opt.paymentPlan] ?? opt.paymentPlan}
                                  </button>
                                )
                              })}
                            </div>
                          )}
                        </div>

                        {/* Platform Access Badges */}
                        {Array.isArray(plan.platformAccess) && plan.platformAccess.length > 0 && (
                          <div className="mt-4">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                              Platforms included
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {plan.platformAccess.map((platform) => (
                                <span
                                  key={platform}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-semibold"
                                >
                                  <Layers className="w-3 h-3 text-orange-600" /> {platform}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <CollapsibleBenefits
                          title={`What’s included in ${UI_TIER[membershipTier]}`}
                          items={tierFeatures}
                          expanded={Boolean(expandedBenefits[cardKey])}
                          onToggle={() => toggleBenefits(cardKey)}
                        />
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(busyKey) || alreadySelected}
                        onClick={() => void handleSelectMembership(plan)}
                        className={cn(
                          'mt-5 sm:mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-3.5 rounded-xl sm:rounded-2xl text-sm font-extrabold transition-all disabled:opacity-50',
                          isHighlighted
                            ? 'bg-orange-600 hover:bg-orange-700 text-white shadow-md shadow-orange-600/20'
                            : 'bg-slate-950 hover:bg-slate-800 text-white',
                        )}
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ArrowRight className="w-4 h-4" />
                        )}
                        Select plan
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ── PRODUCT ACCESS PASS FRESH INTERFACE ── */}
        {selectedRoute === 'PRODUCT_ACCESS_PASS' && (
          <div className="space-y-6 sm:space-y-8">
            <div className="text-center max-w-2xl mx-auto">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200/70 text-[11px] font-bold uppercase tracking-wider">
                <KeyRound className="w-3.5 h-3.5" /> Product Access Pass
              </span>
              <h1 className="mt-3 text-2xl sm:text-4xl font-black tracking-tight text-slate-950">
                Pick the access pass that fits your goals
              </h1>
              <p className="mt-2 text-xs sm:text-base text-slate-500">
                One-off fixed-duration access to selected MCOM products — instant activation with no
                recurring membership lock-in.
              </p>
            </div>

            {(catalog?.accessPlans ?? []).length === 0 ? (
              <div className="rounded-2xl sm:rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
                <p className="text-sm font-bold text-slate-900">
                  No access passes are currently available online.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Go back to choose another route or check back soon.
                </p>
              </div>
            ) : (
              <div
                className={cn(
                  'grid grid-cols-1 gap-4 sm:gap-6',
                  (catalog?.accessPlans.length ?? 0) === 1
                    ? 'max-w-xl mx-auto'
                    : (catalog?.accessPlans.length ?? 0) === 2
                      ? 'md:grid-cols-2 max-w-4xl mx-auto'
                      : 'md:grid-cols-2 lg:grid-cols-3',
                )}
              >
                {(catalog?.accessPlans ?? []).map((plan) => {
                  const cardKey = `access:${plan.id}`
                  const isBusy = busyKey === plan.id
                  return (
                    <div
                      key={plan.id}
                      className={cn(
                        'rounded-2xl sm:rounded-3xl border bg-white p-5 sm:p-6 flex flex-col justify-between transition-all duration-200 hover:shadow-xl',
                        plan.badge
                          ? 'border-orange-300 shadow-lg shadow-orange-500/5 ring-1 ring-orange-200/70'
                          : 'border-slate-200 shadow-sm hover:border-orange-300',
                      )}
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200/60 text-[11px] font-extrabold uppercase tracking-wider">
                            {formatDurationLabel(plan.durationDays)} pass
                          </span>
                          {plan.badge && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wider">
                              <Sparkles className="w-3 h-3 text-orange-400" /> {plan.badge}
                            </span>
                          )}
                        </div>

                        <h3 className="mt-3 text-lg sm:text-xl font-black text-slate-950">
                          {plan.name}
                        </h3>
                        {plan.whoItIsFor && (
                          <p className="text-xs font-semibold text-orange-600 mt-0.5">
                            {plan.whoItIsFor}
                          </p>
                        )}
                        <p className="mt-2 text-xs sm:text-sm text-slate-500 leading-relaxed">
                          {plan.description}
                        </p>

                        <div className="mt-4 rounded-2xl bg-orange-50/40 border border-orange-100 p-4">
                          <div className="flex items-baseline gap-2">
                            <span className="text-2xl sm:text-3xl font-black text-slate-950">
                              £{Number(plan.price).toFixed(2)}
                            </span>
                            <span className="text-xs font-semibold text-slate-500">
                              one-off · {plan.durationDays} days
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-1">
                            No automatic renewal — renew or upgrade only if you choose to.
                          </p>
                        </div>

                        {Array.isArray(plan.platformAccess) && plan.platformAccess.length > 0 && (
                          <div className="mt-4">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                              Unlocks access to
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {plan.platformAccess.map((platform) => (
                                <span
                                  key={platform}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-semibold"
                                >
                                  <Layers className="w-3 h-3 text-orange-600" /> {platform}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        <CollapsibleBenefits
                          title="What’s included"
                          items={Array.isArray(plan.features) ? plan.features : []}
                          expanded={Boolean(expandedBenefits[cardKey])}
                          onToggle={() => toggleBenefits(cardKey)}
                        />
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(busyKey) || alreadySelected}
                        onClick={() => void handleSelectAccessPass(plan)}
                        className="mt-5 sm:mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-3.5 rounded-xl sm:rounded-2xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-extrabold shadow-md shadow-orange-600/20 transition-all disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ArrowRight className="w-4 h-4" />
                        )}
                        Get pass
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ── FOUNDATIONAL ACCESS PROGRAMME FRESH INTERFACE ── */}
        {selectedRoute === 'FOUNDATIONAL_ACCESS' && (
          <div className="space-y-6 sm:space-y-8">
            <div className="text-center max-w-2xl mx-auto">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200/70 text-[11px] font-bold uppercase tracking-wider">
                <GraduationCap className="w-3.5 h-3.5" /> Foundational Access Programme
              </span>
              <h1 className="mt-3 text-2xl sm:text-4xl font-black tracking-tight text-slate-950">
                Build a strong foundation for your business
              </h1>
              <p className="mt-2 text-xs sm:text-base text-slate-500">
                Step-by-step guided activities, clear milestones, and tailored next-step
                recommendations when you complete your programme.
              </p>
            </div>

            {(catalog?.foundationalProgrammes ?? []).length === 0 ? (
              <div className="rounded-2xl sm:rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center">
                <p className="text-sm font-bold text-slate-900">
                  No programmes are currently available online.
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Go back to explore another route or check back soon.
                </p>
              </div>
            ) : (
              <div
                className={cn(
                  'grid grid-cols-1 gap-4 sm:gap-6',
                  (catalog?.foundationalProgrammes.length ?? 0) === 1
                    ? 'max-w-xl mx-auto'
                    : (catalog?.foundationalProgrammes.length ?? 0) === 2
                      ? 'md:grid-cols-2 max-w-4xl mx-auto'
                      : 'md:grid-cols-2 lg:grid-cols-3',
                )}
              >
                {(catalog?.foundationalProgrammes ?? []).map((programme) => {
                  const isFree =
                    programme.requiresPayment === false || !(Number(programme.price) > 0)
                  const highlights =
                    Array.isArray(programme.features) && programme.features.length > 0
                      ? programme.features
                      : Array.isArray(programme.objectives)
                        ? programme.objectives
                        : []
                  const cardKey = `foundational:${programme.id}`
                  const isBusy = busyKey === programme.id

                  return (
                    <div
                      key={programme.id}
                      className="rounded-2xl sm:rounded-3xl border border-orange-200/80 bg-white p-5 sm:p-6 flex flex-col justify-between shadow-sm hover:shadow-xl hover:border-orange-300 transition-all duration-200"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-700 text-[11px] font-extrabold uppercase tracking-wider">
                            {programme.durationDays} days access
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold uppercase">
                            {programme.deliveryMode} delivery
                          </span>
                        </div>

                        <h3 className="mt-3 text-lg sm:text-xl font-black text-slate-950">
                          {programme.name}
                        </h3>
                        <p className="mt-1.5 text-xs sm:text-sm text-slate-500 leading-relaxed">
                          {programme.shortDescription || programme.description}
                        </p>

                        <div className="mt-4 rounded-2xl bg-orange-50/50 border border-orange-100 p-4">
                          <div className="flex items-baseline gap-2">
                            <span className="text-2xl sm:text-3xl font-black text-slate-950">
                              {isFree ? 'Free' : `£${Number(programme.price).toFixed(2)}`}
                            </span>
                            <span className="text-xs font-semibold text-slate-500">
                              {isFree
                                ? '· no payment required'
                                : `one-off · ${programme.durationDays} days`}
                            </span>
                          </div>
                        </div>

                        <CollapsibleBenefits
                          title="What you get"
                          items={highlights}
                          expanded={Boolean(expandedBenefits[cardKey])}
                          onToggle={() => toggleBenefits(cardKey)}
                        />
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(busyKey) || alreadySelected}
                        onClick={() => void handleSelectFoundational(programme)}
                        className="mt-5 sm:mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-3.5 rounded-xl sm:rounded-2xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-extrabold shadow-md shadow-orange-600/20 transition-all disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ArrowRight className="w-4 h-4" />
                        )}
                        Enrol
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ── TRIAL ACCESS FRESH INTERFACE ── */}
        {selectedRoute === 'FREE_TRIAL' && (
          <div className="max-w-xl mx-auto">
            <div className="rounded-2xl sm:rounded-3xl border border-slate-200 bg-white p-6 sm:p-9 shadow-lg shadow-slate-900/5">
              <div className="text-center">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-700 border border-orange-200/70 text-[11px] font-bold uppercase tracking-wider">
                  <Clock className="w-3.5 h-3.5" /> {trial?.durationDays ?? 14}-Day Trial Access
                </span>
                <h1 className="mt-3 text-2xl sm:text-3xl font-black tracking-tight text-slate-950">
                  Try the platform risk-free
                </h1>
                <p className="mt-2 text-xs sm:text-sm text-slate-500">
                  {trial?.trialFree
                    ? `Get immediate ${trial.durationDays}-day access to explore your dashboard — no card required.`
                    : `Activate your ${trial?.durationDays ?? 14}-day trial with a quick £${Number(trial?.verificationFeeAmount ?? 1).toFixed(2)} business verification fee.`}
                </p>
              </div>

              <div className="mt-5 rounded-2xl bg-orange-50/50 border border-orange-100 p-5 text-center">
                <div className="text-3xl sm:text-4xl font-black text-slate-950">
                  {trial?.trialFree
                    ? 'Free'
                    : `£${Number(trial?.verificationFeeAmount ?? 1).toFixed(2)}`}
                </div>
                <p className="text-xs font-semibold text-orange-700 mt-1">
                  {trial?.trialFree
                    ? `${trial.durationDays} days full trial access`
                    : `One-off verification fee · ${trial?.durationDays ?? 14} days trial`}
                </p>
              </div>

              <ul className="mt-5 space-y-2.5 text-xs sm:text-sm text-slate-700">
                {[
                  'Set up your business profile and explore your dashboard',
                  'Preview MCOM tools before committing to a full plan',
                  'Upgrade to a Membership or Access Pass anytime',
                ].map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                disabled={Boolean(busyKey) || alreadySelected}
                onClick={() => void handleSelectTrial()}
                className="mt-6 w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl sm:rounded-2xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-extrabold shadow-md shadow-orange-600/20 transition-all disabled:opacity-50"
              >
                {busyKey === 'FREE_TRIAL' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowRight className="w-4 h-4" />
                )}
                Start trial
              </button>
            </div>
          </div>
        )}

        <div className="mt-8 sm:mt-10 flex items-center justify-center gap-2 text-xs text-slate-400 text-center">
          <ShieldCheck className="w-4 h-4 text-orange-600 shrink-0" />
          <span>
            Prices and availability are validated securely on the server · Instant activation on
            confirmation.
          </span>
        </div>
      </div>

      {renderModals()}
    </div>
  )
}

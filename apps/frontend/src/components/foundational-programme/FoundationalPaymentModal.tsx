import { useRef, useState, type FormEvent } from 'react'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import { useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, CreditCard, Loader2, Wallet, X } from 'lucide-react'
import { cn } from '../../lib/utils'
import { foundationalApi } from '../../services/foundational-programme/api'
import { useMyWallet } from '../../services/wallet/hooks'

const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '')

const newIdempotencyKey = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `foundational-${Date.now()}-${Math.random().toString(36).slice(2)}`

const errorMessage = (err: any) => {
  const raw = err?.response?.data?.message
  if (Array.isArray(raw)) return raw.join(', ')
  if (raw) return String(raw)
  return err?.message || 'Payment could not be completed.'
}

interface StripeFormProps {
  paymentIntentId: string
  onSuccess: () => void
  onError: (message: string) => void
}

function StripeForm({ paymentIntentId, onSuccess, onError }: StripeFormProps) {
  const stripe = useStripe()
  const elements = useElements()
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!stripe || !elements) return
    setSubmitting(true)
    onError('')
    try {
      const result = await stripe.confirmPayment({
        elements,
        redirect: 'if_required',
      })
      if (result.error) {
        onError(result.error.message || 'Card payment failed')
        return
      }
      const intentId = result.paymentIntent?.id || paymentIntentId
      await foundationalApi.stripeConfirm(intentId)
      onSuccess()
    } catch (err) {
      onError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <PaymentElement />
      <button
        type="submit"
        disabled={!stripe || submitting}
        className="w-full py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2"
      >
        {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
        Pay securely
      </button>
    </form>
  )
}

interface Props {
  programmeId: string
  optionId: string
  programmeName: string
  optionName: string
  amount: number
  currency: string
  onboarding?: boolean
  onClose: () => void
  onSuccess: () => void
}

export default function FoundationalPaymentModal({
  programmeId,
  optionId,
  programmeName,
  optionName,
  amount,
  currency,
  onboarding = false,
  onClose,
  onSuccess,
}: Props) {
  const queryClient = useQueryClient()
  const [provider, setProvider] = useState<'stripe' | 'paypal' | 'wallet'>('stripe')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [stripeSession, setStripeSession] = useState<{
    clientSecret: string
    paymentIntentId: string
  } | null>(null)
  const idempotencyKey = useRef(newIdempotencyKey())
  const { data: wallet } = useMyWallet()

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['onboarding'] })
    queryClient.invalidateQueries({ queryKey: ['foundational'] })
    queryClient.invalidateQueries({ queryKey: ['profile'] })
    queryClient.invalidateQueries({ queryKey: ['wallet'] })
    onSuccess()
  }

  const startStripe = async () => {
    setLoading(true)
    setError('')
    try {
      const res: any = await foundationalApi.stripeInitiate(programmeId, optionId)
      const data = res?.data ?? res
      if (data?.alreadyPaid) {
        refresh()
        return
      }
      setStripeSession({
        clientSecret: data.clientSecret,
        paymentIntentId: data.paymentIntentId,
      })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const startPaypal = async () => {
    setLoading(true)
    setError('')
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      const returnUrl = origin
        ? `${origin}/checkout/paypal-return?type=foundational${onboarding ? '&onboarding=true' : ''}`
        : undefined
      const cancelUrl = origin
        ? `${origin}/checkout/paypal-cancel?type=foundational${onboarding ? '&onboarding=true' : ''}`
        : undefined
      const res: any = await foundationalApi.paypalInitiate(
        programmeId,
        optionId,
        returnUrl,
        cancelUrl,
      )
      const data = res?.data ?? res
      if (data?.alreadyPaid) {
        refresh()
        return
      }
      if (data?.approvalUrl) {
        window.location.href = data.approvalUrl
        return
      }
      setError('PayPal did not return an approval link.')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const payWithWallet = async () => {
    setLoading(true)
    setError('')
    try {
      await foundationalApi.walletPay(programmeId, optionId, idempotencyKey.current)
      refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-orange-600">
              Foundational Access Programme
            </p>
            <h3 className="text-xl font-bold text-gray-900 mt-0.5">{programmeName}</h3>
            <p className="text-sm text-gray-500">
              {optionName} · £{Number(amount).toFixed(2)} {currency}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-gray-100">
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        {!stripeSession && (
          <>
            <div className="grid grid-cols-3 gap-2 mb-4">
              {(
                [
                  { id: 'stripe', label: 'Card', icon: CreditCard },
                  { id: 'paypal', label: 'PayPal', icon: CheckCircle2 },
                  { id: 'wallet', label: 'Wallet', icon: Wallet },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setProvider(item.id)
                    setError('')
                  }}
                  className={cn(
                    'py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5',
                    provider === item.id
                      ? 'border-orange-500 bg-orange-50 text-orange-700'
                      : 'border-gray-200 text-gray-600 hover:bg-gray-50',
                  )}
                >
                  <item.icon className="w-4 h-4" />
                  {item.label}
                </button>
              ))}
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {provider === 'stripe' && (
              <button
                type="button"
                onClick={startStripe}
                disabled={loading}
                className="w-full py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Continue to card payment
              </button>
            )}
            {provider === 'paypal' && (
              <button
                type="button"
                onClick={startPaypal}
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#0070BA] hover:bg-[#005ea6] text-white font-bold text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Continue with PayPal
              </button>
            )}
            {provider === 'wallet' && (
              <div className="space-y-3">
                <p className="text-xs text-gray-500">
                  Available balance:{' '}
                  <strong className="text-gray-900">
                    £{Number((wallet as any)?.balance ?? (wallet as any)?.data?.balance ?? 0).toFixed(2)}
                  </strong>
                </p>
                <button
                  type="button"
                  onClick={payWithWallet}
                  disabled={loading}
                  className="w-full py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm disabled:opacity-60 inline-flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Pay with MCOM Wallet
                </button>
              </div>
            )}
          </>
        )}

        {stripeSession && (
          <div className="space-y-3">
            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            <Elements stripe={stripePromise} options={{ clientSecret: stripeSession.clientSecret }}>
              <StripeForm
                paymentIntentId={stripeSession.paymentIntentId}
                onSuccess={refresh}
                onError={setError}
              />
            </Elements>
            <button
              type="button"
              onClick={() => setStripeSession(null)}
              className="w-full py-2 text-xs font-semibold text-gray-500 hover:text-gray-800"
            >
              Choose another payment method
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Link2,
  Save,
} from 'lucide-react';
import CatalogImagePicker from '../components/admin/CatalogImagePicker';
import { Section, ErrorNote, InfoTip, Spinner, StatusBadge, cx } from '../components/local-affiliate/ui';
import { btn, btnPrimary } from '../components/admin/local-affiliate/styles';
import {
  useAdminAffiliateMutation,
  useAdminOffer,
  useAdminRewardRules,
} from '../services/local-affiliate/hooks';
import { localAffiliateAdminApi } from '../services/local-affiliate';

const fieldInput =
  'block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-200';
const fieldLabel = 'text-[11px] font-semibold text-slate-700';

function toDateInput(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

function errorText(error: any, fallback: string): string {
  const data = error?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length) return data.errors.join(', ');
  if (typeof data?.message === 'string') return data.message;
  if (typeof data?.message === 'object' && data.message?.message) return String(data.message.message);
  return fallback;
}

/** Label + info tooltip + optional inline error, shared by every field. */
function Field({
  id,
  label,
  hint,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx('relative', className)}>
      <div className="mb-1 flex items-center gap-1">
        <label htmlFor={id} className={fieldLabel}>
          {label}
        </label>
        <InfoTip label={`What is "${label}"?`}>{hint}</InfoTip>
      </div>
      {children}
      {error ? <p className="mt-1 text-[11px] font-medium text-rose-600">{error}</p> : null}
    </div>
  );
}

export default function AdminOfferEditor({ offerId }: { offerId?: string }) {
  const isEdit = !!offerId;
  const offerQuery = useAdminOffer(offerId ?? '');

  if (isEdit && offerQuery.isLoading) return <Spinner />;
  if (isEdit && offerQuery.isError) {
    return <ErrorNote message="This offer could not be loaded. It may have been deleted." />;
  }
  if (isEdit && !offerQuery.data?.data) return <Spinner />;

  return (
    <div key={offerId ?? 'new'}>
      <OfferForm offer={isEdit ? offerQuery.data!.data : null} />
    </div>
  );
}

function OfferForm({ offer }: { offer: any | null }) {
  const navigate = useNavigate();
  const isEdit = !!offer;
  const rules = useAdminRewardRules();

  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [form, setForm] = useState({
    title: offer?.title ?? '',
    subtitle: offer?.subtitle ?? '',
    description: offer?.description ?? '',
    imageUrl: offer?.imageUrl ?? '',
    destinationUrl: offer?.destinationUrl ?? '',
    customerBenefitLabel: offer?.customerBenefit?.label ? String(offer.customerBenefit.label) : '',
    rewardRuleId: offer?.rewardRuleId ?? '',
    eligibilityScope: offer?.eligibilityScope ?? 'GLOBAL',
    redemptionMethod: offer?.redemptionMethod ?? 'NONE',
    holdDays: String(offer?.holdDays ?? 0),
    startsAt: toDateInput(offer?.startsAt),
    endsAt: toDateInput(offer?.endsAt),
    allowOwnerPromotion: !!offer?.allowOwnerPromotion,
  });

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const createOffer = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.createOffer(body),
  );
  const updateOffer = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.updateOffer(offer.id, body),
  );
  const saving = createOffer.isPending || updateOffer.isPending;

  const linkClickRules = useMemo(
    () => (rules.data?.data ?? []).filter((rule: any) => rule.qualifyingEvent === 'LINK_CLICK'),
    [rules.data],
  );

  const urlLooksValid = /^https?:\/\/\S+$/i.test(form.destinationUrl.trim());
  const titleError = form.title.trim().length > 0 && form.title.trim().length < 3
    ? 'Use at least 3 characters.'
    : null;
  const descriptionError = form.description.trim().length > 0 && form.description.trim().length < 20
    ? 'Add at least 20 characters so affiliates know what to say.'
    : null;

  const canSubmit =
    form.title.trim().length >= 3 &&
    form.description.trim().length >= 20 &&
    urlLooksValid &&
    !saving;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!canSubmit) return;
    setError(null);

    const payload: Record<string, unknown> = {
      type: 'EXTERNAL',
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      description: form.description.trim(),
      imageUrl: form.imageUrl || null,
      destinationUrl: form.destinationUrl.trim(),
      customerBenefit: form.customerBenefitLabel.trim()
        ? { type: 'LABEL', label: form.customerBenefitLabel.trim() }
        : null,
      eligibilityScope: form.eligibilityScope,
      redemptionMethod: form.redemptionMethod,
      holdDays: Number(form.holdDays) || 0,
      startsAt: form.startsAt || null,
      endsAt: form.endsAt || null,
      allowOwnerPromotion: form.allowOwnerPromotion,
      rewardRuleId: form.rewardRuleId || null,
    };

    try {
      if (isEdit) {
        await updateOffer.mutateAsync(payload);
      } else {
        await createOffer.mutateAsync(payload);
      }
      navigate('/admin/affiliate-offers');
    } catch (e: any) {
      const message = e?.response?.data?.message;
      setError(
        message === 'REWARD_EVENT_NOT_VERIFIABLE'
          ? 'A link-only external offer can track clicks, but it cannot verify a sale. Pick a link-click reward rule or none.'
          : message === 'INTERNAL_OFFERS_NOT_SUPPORTED'
            ? 'Internal offers are not available yet. Create an external offer from a link.'
            : message === 'INVALID_DESTINATION_URL'
              ? 'The offer link must be an absolute http(s) URL.'
              : errorText(e, `Could not ${isEdit ? 'update' : 'create'} the offer.`),
      );
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            to="/admin/affiliate-offers"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to offers
          </Link>
          <h2 className="mt-1 flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
            {isEdit ? `Edit offer — ${offer.title}` : 'New offer'}
            {isEdit ? <StatusBadge status={offer.status} /> : null}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEdit
              ? 'Changes apply immediately. Rewards are re-checked against what a link-only offer can verify.'
              : 'Create an external offer from an MCOM Mall link. It stays a draft until you approve it.'}
          </p>
        </div>
      </div>

      {error ? <ErrorNote message={error} /> : null}

      <Section
        title="Basics"
        description="What affiliates and customers see on the offer card and offer page."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="offer-title"
            label="Title"
            hint="The offer name shown on cards, in the marketplace and on the public offer page. Keep it short and specific, e.g. 'Weekend brunch for two'."
            error={titleError ?? undefined}
            className="sm:col-span-2"
          >
            <input
              id="offer-title"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder="Weekend brunch for two"
              className={fieldInput}
            />
          </Field>

          <Field
            id="offer-subtitle"
            label="Subtitle"
            hint="An optional second line under the title — usually where the offer comes from, e.g. 'MCOM Mall · Food' or the business name."
          >
            <input
              id="offer-subtitle"
              value={form.subtitle}
              onChange={(e) => set('subtitle', e.target.value)}
              placeholder="MCOM Mall · Food"
              className={fieldInput}
            />
          </Field>

          <Field
            id="offer-benefit"
            label="Customer benefit"
            hint="What the referred customer gets, e.g. '20% off the bill'. Shown as a green badge on the offer card and on the offer page."
          >
            <input
              id="offer-benefit"
              value={form.customerBenefitLabel}
              onChange={(e) => set('customerBenefitLabel', e.target.value)}
              placeholder="20% off the bill"
              className={fieldInput}
            />
          </Field>

          <Field
            id="offer-description"
            label="Description"
            hint="Full description shown on the offer page. Explain what the customer gets, any conditions, and what the affiliate should say when sharing."
            error={descriptionError ?? undefined}
            className="sm:col-span-2"
          >
            <textarea
              id="offer-description"
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              rows={5}
              placeholder="Two-course brunch for two people, valid Monday–Friday before 3pm. The customer pays at the restaurant and shows the voucher code."
              className={fieldInput}
            />
            <p className="mt-1 text-right text-[10px] text-slate-400">
              {form.description.length}/5000
            </p>
          </Field>

          <div className="sm:col-span-2">
            <CatalogImagePicker
              value={form.imageUrl || null}
              onChange={(url) => set('imageUrl', url ?? '')}
              label="Offer image"
              helperText="Upload a file (PNG, JPG or WEBP up to 5MB) or paste a public image URL. Landscape 16:9 works best on cards."
              labelAddon={
                <InfoTip label='What is "Offer image"?'>
                  The picture shown on the offer card and offer page. Use a clear product or venue
                  shot; it is also used as the preview when affiliates share the link.
                </InfoTip>
              }
              uploadFile={(file) => localAffiliateAdminApi.uploadOfferImage(file)}
            />
          </div>
        </div>
      </Section>

      <Section
        title="Where it points"
        description="The link affiliates share and the destination it redirects visitors to."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="offer-destination"
            label="Offer link"
            hint="Where a visitor lands after clicking an affiliate's share link. Paste the full https:// link from MCOM Mall (product, offer or business page). It is never shown to affiliates."
            error={
              touched && !urlLooksValid ? 'Enter the full link, starting with http:// or https://.' : undefined
            }
            className="sm:col-span-2"
          >
            <div className="relative">
              <Link2 className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                id="offer-destination"
                value={form.destinationUrl}
                onChange={(e) => set('destinationUrl', e.target.value)}
                placeholder="https://mall.mcom.com/offer/weekend-brunch"
                className={cx(fieldInput, 'pl-8 font-mono text-[11px]')}
              />
            </div>
          </Field>
        </div>
      </Section>

      <Section
        title="Affiliate reward"
        description="What the affiliate earns. Link-only offers can only reward clicks."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="offer-rule"
            label="Reward rule"
            hint="What the affiliate earns from this offer. Only link-click rules are allowed here: a link-only offer can record a click, but cannot verify a sale, booking or redemption."
            className="sm:col-span-2"
          >
            <select
              id="offer-rule"
              value={form.rewardRuleId}
              onChange={(e) => set('rewardRuleId', e.target.value)}
              className={fieldInput}
            >
              <option value="">No affiliate reward (traffic only)</option>
              {linkClickRules.map((rule: any) => (
                <option key={rule.id} value={rule.id}>
                  v{rule.version} · {rule.name}
                </option>
              ))}
            </select>
          </Field>

          <Field
            id="offer-scope"
            label="Eligibility scope"
            hint="Who this offer is limited to. 'Global' means every approved affiliate can promote it; other scopes narrow it to a city, borough, high street, local mall, membership tier or affiliate status."
          >
            <select
              id="offer-scope"
              value={form.eligibilityScope}
              onChange={(e) => set('eligibilityScope', e.target.value)}
              className={fieldInput}
            >
              {[
                'GLOBAL',
                'CITY',
                'BOROUGH',
                'HIGH_STREET',
                'LOCAL_MALL',
                'MEMBERSHIP_TIER',
                'AFFILIATE_STATUS',
              ].map((scope) => (
                <option key={scope} value={scope}>
                  {scope.replaceAll('_', ' ').toLowerCase()}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      <Section
        title="Availability"
        description="Optional dates and the rules for paying out a reward."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="offer-starts"
            label="Starts"
            hint="The date the offer can start being promoted. Leave blank to start as soon as it is approved."
          >
            <input
              id="offer-starts"
              type="date"
              value={form.startsAt}
              onChange={(e) => set('startsAt', e.target.value)}
              className={fieldInput}
            />
          </Field>

          <Field
            id="offer-ends"
            label="Ends"
            hint="The date the offer stops being promotable. Leave blank for no end date; affiliates stop seeing it after this date."
          >
            <input
              id="offer-ends"
              type="date"
              value={form.endsAt}
              onChange={(e) => set('endsAt', e.target.value)}
              className={fieldInput}
            />
          </Field>

          <Field
            id="offer-hold"
            label="Hold (days)"
            hint="How many days a reward stays pending before it becomes available. A hold gives time to process refunds or cancellations before points are spendable."
          >
            <input
              id="offer-hold"
              type="number"
              min={0}
              value={form.holdDays}
              onChange={(e) => set('holdDays', e.target.value)}
              className={fieldInput}
            />
          </Field>

          <Field
            id="offer-redemption"
            label="Redemption method"
            hint="How the customer's benefit is redeemed. 'None' means no code is needed, 'Platform code' issues a MCOM code, 'Provider code' is issued by the business, and 'Manual' is confirmed by an admin."
          >
            <select
              id="offer-redemption"
              value={form.redemptionMethod}
              onChange={(e) => set('redemptionMethod', e.target.value)}
              className={fieldInput}
            >
              {['NONE', 'PLATFORM_CODE', 'PROVIDER_CODE', 'MANUAL'].map((method) => (
                <option key={method} value={method}>
                  {method.replaceAll('_', ' ').toLowerCase()}
                </option>
              ))}
            </select>
          </Field>

          <div className="relative sm:col-span-2">
            <div className="flex items-center gap-1">
              <label className="flex items-center gap-2 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={form.allowOwnerPromotion}
                  onChange={(e) => set('allowOwnerPromotion', e.target.checked)}
                />
                Allow the business owner to promote this offer
              </label>
              <InfoTip label='What is "Allow the business owner to promote this offer"?'>
                When enabled, the business that owns the offer can also share it with its own
                affiliate link and earn the reward, instead of the offer being affiliate-only.
              </InfoTip>
            </div>
          </div>
        </div>
      </Section>

      <div className="flex flex-wrap items-center justify-end gap-2 pb-4">
        {!canSubmit && touched ? (
          <p className="mr-auto text-[11px] text-rose-600">
            Add a title, a description and a valid offer link to continue.
          </p>
        ) : null}
        <button type="button" className={btn} onClick={() => navigate('/admin/affiliate-offers')} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className={btnPrimary} disabled={!canSubmit}>
          <Save className="h-3 w-3" />
          {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create offer'}
        </button>
      </div>
    </form>
  );
}

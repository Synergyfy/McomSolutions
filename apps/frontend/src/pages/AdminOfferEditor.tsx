import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Globe,
  Link2,
  Save,
  Users,
} from 'lucide-react';
import CatalogImagePicker from '../components/admin/CatalogImagePicker';
import {
  Section,
  ErrorNote,
  InfoTip,
  Spinner,
  StatusBadge,
  cx,
  formatDate,
} from '../components/local-affiliate/ui';
import { btn, btnPrimary } from '../components/admin/local-affiliate/styles';
import {
  ChoiceCard,
  SummaryRow,
  WizardStepper,
  type WizardStep,
} from '../components/admin/local-affiliate/Wizard';
import {
  useAdminAffiliateMutation,
  useAdminOffer,
  useAdminRewardRules,
} from '../services/local-affiliate/hooks';
import { localAffiliateAdminApi } from '../services/local-affiliate';

const fieldInput =
  'block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-200';
const fieldLabel = 'text-[11px] font-semibold text-slate-700';

const STEPS: WizardStep[] = [
  { key: 'basics', label: 'Basics', hint: 'Card and offer page' },
  { key: 'link', label: 'Offer link', hint: 'Where it points' },
  { key: 'promoters', label: 'Who can promote', hint: 'Account types' },
  { key: 'reward', label: 'Reward & scope', hint: 'What affiliates earn' },
  { key: 'availability', label: 'Availability', hint: 'Dates and payouts' },
  { key: 'status', label: 'Status', hint: 'Review and save' },
];

const PROMOTER_ROLE_OPTIONS: Array<{ value: string; label: string; hint: string }> = [
  { value: 'CUSTOMER', label: 'Customers', hint: 'Individual CHS customers' },
  { value: 'BUSINESS', label: 'Businesses', hint: 'Business account holders' },
  { value: 'PARTNER', label: 'Partners', hint: 'Partner accounts' },
  { value: 'AGENT', label: 'Agents', hint: 'Field and commission agents' },
  { value: 'CONSULTANT', label: 'Consultants', hint: 'Advisory consultants' },
  { value: 'ACCOUNT_MANAGER', label: 'Account managers', hint: 'Managed accounts' },
];

const AFFILIATE_SIGNUP_ROLES = ['AGENT', 'CONSULTANT', 'ACCOUNT_MANAGER'] as const;

const REFERRAL_ROLE_OPTIONS: Array<{ value: string; label: string; hint: string }> = [
  { value: 'BUSINESS', label: 'Business', hint: 'Business owners and companies' },
  { value: 'CUSTOMER', label: 'Customer', hint: 'Individual CHS customers' },
  { value: 'AGENT', label: 'Agent', hint: 'Field and commission agents' },
  { value: 'CONSULTANT', label: 'Consultant', hint: 'Advisory consultants' },
  { value: 'ACCOUNT_MANAGER', label: 'Account manager', hint: 'Managed accounts' },
  { value: 'PARTNER', label: 'Partner', hint: 'Partner accounts' },
];

type ReferralAudiencePreset =
  | 'ALL'
  | 'BUSINESS'
  | 'CUSTOMER'
  | 'AFFILIATES'
  | 'AGENT'
  | 'CUSTOM';

const REFERRAL_AUDIENCE_OPTIONS: Array<{
  value: Exclude<ReferralAudiencePreset, 'CUSTOM'>;
  title: string;
  description: string;
}> = [
  {
    value: 'ALL',
    title: 'All users',
    description: 'Anyone can register through the link. They land on the general registration chooser.',
  },
  {
    value: 'BUSINESS',
    title: 'Businesses only',
    description: 'Sends visitors straight to the business onboarding flow.',
  },
  {
    value: 'CUSTOMER',
    title: 'Customers only',
    description: 'Sends visitors to the customer registration page.',
  },
  {
    value: 'AFFILIATES',
    title: 'Affiliates only',
    description: 'Sends visitors to the affiliate role chooser (agent, consultant or account manager).',
  },
  {
    value: 'AGENT',
    title: 'Agents only',
    description: 'Sends visitors straight to the agent signup form.',
  },
];

const AFFILIATE_ROLE_SLUG: Record<string, string> = {
  AGENT: 'agent',
  CONSULTANT: 'consultant',
  ACCOUNT_MANAGER: 'account-manager',
};

function rolesForReferralPreset(
  preset: Exclude<ReferralAudiencePreset, 'CUSTOM'>,
): string[] {
  switch (preset) {
    case 'ALL':
      return [];
    case 'BUSINESS':
      return ['BUSINESS'];
    case 'CUSTOMER':
      return ['CUSTOMER'];
    case 'AFFILIATES':
      return [...AFFILIATE_SIGNUP_ROLES];
    case 'AGENT':
      return ['AGENT'];
  }
}

function referralPresetFromRoles(roles: string[]): ReferralAudiencePreset {
  const normalized = [...roles].map((role) => role.toUpperCase()).sort();
  if (normalized.length === 0) return 'ALL';
  if (normalized.length === 1) {
    if (normalized[0] === 'BUSINESS') return 'BUSINESS';
    if (normalized[0] === 'CUSTOMER') return 'CUSTOMER';
    if (normalized[0] === 'AGENT') return 'AGENT';
  }
  const affiliates = [...AFFILIATE_SIGNUP_ROLES].sort();
  if (
    normalized.length === affiliates.length &&
    normalized.every((role, index) => role === affiliates[index])
  ) {
    return 'AFFILIATES';
  }
  return 'CUSTOM';
}

function referralDestinationPath(roles: string[]): string {
  const normalized = roles.map((role) => role.toUpperCase()).filter(Boolean);
  if (normalized.length === 0) return '/register';
  if (normalized.length === 1) {
    const role = normalized[0];
    if (role === 'BUSINESS') return '/getstarted/business?entry=signup';
    if (role === 'CUSTOMER') return '/register/customer';
    if ((AFFILIATE_SIGNUP_ROLES as readonly string[]).includes(role)) {
      return `/register/affiliate/signup?role=${AFFILIATE_ROLE_SLUG[role]}`;
    }
    return '/register';
  }
  if (normalized.every((role) => (AFFILIATE_SIGNUP_ROLES as readonly string[]).includes(role))) {
    return '/register/affiliate';
  }
  return '/register';
}

function referralAudienceLabel(roles: string[]): string {
  if (roles.length === 0) return 'All users';
  const labels = roles.map(
    (role) => REFERRAL_ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role,
  );
  return labels.join(', ');
}

const STATUS_OPTIONS: Array<{ value: string; title: string; description: string }> = [
  {
    value: 'DRAFT',
    title: 'Draft',
    description: 'Hidden from affiliates while you finish setting it up. Nothing is live.',
  },
  {
    value: 'ACTIVE',
    title: 'Active',
    description:
      'Published straight away. Affiliates can see it, create links and start promoting.',
  },
  {
    value: 'PAUSED',
    title: 'Paused',
    description:
      'Temporarily hidden. Existing affiliate links stop earning until you set it back to active.',
  },
  {
    value: 'ENDED',
    title: 'Ended',
    description: 'Closed permanently. No new links or rewards from this offer.',
  },
];

function toDateInput(value?: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

function errorText(error: any, fallback: string): string {
  const data = error?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length) return data.errors.join(', ');
  if (typeof data?.message === 'string') return data.message;
  if (typeof data?.message === 'object' && data.message?.message)
    return String(data.message.message);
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
  const initialPromoterRoles: string[] = Array.isArray(offer?.promoterRoles)
    ? offer.promoterRoles
    : [];
  const initialReferralRoles: string[] = Array.isArray(offer?.referralRoles)
    ? offer.referralRoles
    : [];

  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: offer?.title ?? '',
    subtitle: offer?.subtitle ?? '',
    description: offer?.description ?? '',
    imageUrl: offer?.imageUrl ?? '',
    destinationUrl: offer?.destinationUrl ?? '',
    isReferralOffer: Boolean(offer?.isReferralOffer),
    customerBenefitLabel: offer?.customerBenefit?.label
      ? String(offer.customerBenefit.label)
      : '',
    rewardRuleId: offer?.rewardRuleId ?? '',
    onboardingRewardRuleId: offer?.onboardingRewardRuleId ?? '',
    purchaseRewardSource: offer?.purchaseRewardSource ?? 'NONE',
    purchaseRewardRuleId: offer?.purchaseRewardRuleId ?? '',
    holdDays: String(offer?.holdDays ?? 0),
    startsAt: toDateInput(offer?.startsAt),
    endsAt: toDateInput(offer?.endsAt),
    status: offer?.status ?? 'DRAFT',
  });
  const [promoterAudience, setPromoterAudience] = useState<'ALL' | 'SPECIFIC'>(
    initialPromoterRoles.length > 0 ? 'SPECIFIC' : 'ALL',
  );
  const [promoterRoles, setPromoterRoles] = useState<string[]>(initialPromoterRoles);
  const [referralRoles, setReferralRoles] = useState<string[]>(initialReferralRoles);
  const [referralAudience, setReferralAudience] = useState<ReferralAudiencePreset>(() =>
    referralPresetFromRoles(initialReferralRoles),
  );

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const toggleRole = (role: string) =>
    setPromoterRoles((current) =>
      current.includes(role)
        ? current.filter((item) => item !== role)
        : [...current, role],
    );

  const toggleReferralRole = (role: string) =>
    setReferralRoles((current) =>
      current.includes(role)
        ? current.filter((item) => item !== role)
        : [...current, role],
    );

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
  const onboardingRules = useMemo(
    () =>
      (rules.data?.data ?? []).filter(
        (rule: any) => rule.qualifyingEvent === 'ONBOARDING_COMPLETED',
      ),
    [rules.data],
  );
  const purchaseRules = useMemo(
    () =>
      (rules.data?.data ?? []).filter(
        (rule: any) => rule.qualifyingEvent === 'APPROVED_PURCHASE',
      ),
    [rules.data],
  );

  const wizardSteps = useMemo(
    () =>
      STEPS.map((wizardStep) =>
        wizardStep.key === 'link' && form.isReferralOffer
          ? { ...wizardStep, label: 'Referral target', hint: 'Who they register as' }
          : wizardStep,
      ),
    [form.isReferralOffer],
  );

  const urlLooksValid = /^https?:\/\/\S+$/i.test(form.destinationUrl.trim());
  const referralAudienceValid =
    referralAudience !== 'CUSTOM' || referralRoles.length > 0;
  const activeReferralRoles =
    referralAudience === 'CUSTOM'
      ? referralRoles
      : rolesForReferralPreset(referralAudience);
  const referralDestination = referralDestinationPath(activeReferralRoles);
  const titleError =
    form.title.trim().length > 0 && form.title.trim().length < 3
      ? 'Use at least 3 characters.'
      : null;
  const descriptionError =
    form.description.trim().length > 0 && form.description.trim().length < 20
      ? 'Add at least 20 characters so affiliates know what to say.'
      : null;
  const destinationError =
    form.destinationUrl.trim().length > 0 && !urlLooksValid
      ? 'Enter the full link, starting with http:// or https://.'
      : null;

  const audienceValid =
    promoterAudience === 'ALL' || promoterRoles.length > 0;

  const stepValid = (index: number): boolean => {
    switch (STEPS[index].key) {
      case 'basics':
        return form.title.trim().length >= 3 && form.description.trim().length >= 20;
      case 'link':
        return form.isReferralOffer ? referralAudienceValid : urlLooksValid;
      case 'promoters':
        return audienceValid;
      default:
        return true;
    }
  };

  const canSubmit = STEPS.every((_, index) => stepValid(index)) && !saving;

  const stepBlocker = (index: number): string | null => {
    if (stepValid(index)) return null;
    switch (STEPS[index].key) {
      case 'basics':
        return 'Add a title of at least 3 characters and a description of at least 20.';
      case 'link':
        return form.isReferralOffer
          ? 'Choose at least one referral role, or switch back to all users.'
          : 'Enter the full offer link, starting with http:// or https://.';
      case 'promoters':
        return 'Choose at least one account type, or allow all users.';
      default:
        return null;
    }
  };

  const goNext = () => {
    if (step < STEPS.length - 1 && stepValid(step)) {
      setStep((current) => current + 1);
    }
  };
  const goBack = () => setStep((current) => Math.max(current - 1, 0));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setError(null);

    const payload: Record<string, unknown> = {
      type: 'EXTERNAL',
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      description: form.description.trim(),
      imageUrl: form.imageUrl || null,
      ...(form.isReferralOffer
        ? {}
        : { destinationUrl: form.destinationUrl.trim() }),
      isReferralOffer: form.isReferralOffer,
      referralRoles: form.isReferralOffer ? activeReferralRoles : [],
      customerBenefit: form.customerBenefitLabel.trim()
        ? { type: 'LABEL', label: form.customerBenefitLabel.trim() }
        : null,
      promoterRoles: promoterAudience === 'ALL' ? [] : promoterRoles,
      holdDays: Number(form.holdDays) || 0,
      startsAt: form.startsAt || null,
      endsAt: form.endsAt || null,
      rewardRuleId: form.rewardRuleId || null,
      onboardingRewardRuleId: form.isReferralOffer
        ? form.onboardingRewardRuleId || null
        : null,
      purchaseRewardSource: form.isReferralOffer ? form.purchaseRewardSource : 'NONE',
      purchaseRewardRuleId:
        form.isReferralOffer && form.purchaseRewardSource === 'AFFILIATE_RULE'
          ? form.purchaseRewardRuleId || null
          : null,
      status: form.status,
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
              : message === 'INVALID_PROMOTER_ROLES'
                ? 'Admin accounts cannot promote offers. Pick affiliates only.'
                : errorText(e, `Could not ${isEdit ? 'update' : 'create'} the offer.`),
      );
    }
  };

  const selectedRule = linkClickRules.find((rule: any) => rule.id === form.rewardRuleId);
  const selectedOnboardingRule = onboardingRules.find(
    (rule: any) => rule.id === form.onboardingRewardRuleId,
  );
  const selectedPurchaseRule = purchaseRules.find(
    (rule: any) => rule.id === form.purchaseRewardRuleId,
  );
  const referralRoleSummary = referralAudienceLabel(activeReferralRoles);
  const audienceLabel =
    promoterAudience === 'ALL'
      ? 'All users'
      : PROMOTER_ROLE_OPTIONS.filter((option) => promoterRoles.includes(option.value))
          .map((option) => option.label)
          .join(', ') || '—';

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (
          event.key === 'Enter' &&
          step < STEPS.length - 1 &&
          (event.target as HTMLElement).tagName === 'INPUT'
        ) {
          event.preventDefault();
          goNext();
        }
      }}
      className="mx-auto max-w-4xl space-y-4"
    >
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
              : 'Create an external offer from an MCOM Mall link. Work through the steps, then choose a status to save.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btn}
            onClick={() => navigate('/admin/affiliate-offers')}
            disabled={saving}
          >
            Cancel
          </button>
        </div>
      </div>

      {error ? <ErrorNote message={error} /> : null}

      <WizardStepper steps={wizardSteps} current={step} onSelect={setStep} />

      {STEPS[step].key === 'basics' ? (
        <Section
          title="Basics"
          description="What affiliates and customers see on the offer card and offer page."
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">Referral offer</p>
              <p className="mt-0.5 max-w-2xl text-[11px] leading-snug text-slate-500">
                Send visitors to a CHS signup page instead of an external link, and reward the
                affiliate across three stages: click, onboarding completed, and membership or
                access-pass purchase.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.isReferralOffer}
              aria-label="Referral offer"
              onClick={() => set('isReferralOffer', !form.isReferralOffer)}
              className={cx(
                'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors',
                form.isReferralOffer
                  ? 'border-orange-600 bg-orange-600'
                  : 'border-slate-300 bg-slate-200',
              )}
            >
              <span
                className={cx(
                  'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
                  form.isReferralOffer ? 'translate-x-[22px]' : 'translate-x-[3px]',
                )}
              />
            </button>
          </div>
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
                cropAspect={16 / 9}
                helperText="Upload a file (PNG, JPG or WEBP up to 5MB) or paste a public image URL. Landscape 16:9 works best on cards."
                labelAddon={
                  <InfoTip label='What is "Offer image"?'>
                    The picture shown on the offer card and offer page. Use a clear product or
                    venue shot; it is also used as the preview when affiliates share the link.
                  </InfoTip>
                }
                uploadFile={(file) => localAffiliateAdminApi.uploadOfferImage(file)}
              />
            </div>
          </div>
        </Section>
      ) : null}

      {STEPS[step].key === 'link' ? (
        form.isReferralOffer ? (
          <Section
            title="Referral target"
            description="Who can register through this referral link. The signup destination is built automatically from the roles you choose."
          >
            <div className="grid gap-3">
              <div className="grid gap-2 sm:grid-cols-2">
                {REFERRAL_AUDIENCE_OPTIONS.map((option) => (
                  <ChoiceCard
                    key={option.value}
                    selected={referralAudience === option.value}
                    onSelect={() => {
                      setReferralAudience(option.value);
                      setReferralRoles(rolesForReferralPreset(option.value));
                    }}
                    title={option.title}
                    description={option.description}
                  />
                ))}
                <ChoiceCard
                  selected={referralAudience === 'CUSTOM'}
                  onSelect={() => setReferralAudience('CUSTOM')}
                  title="Select roles"
                  description="Pick exactly which account types can register through this link."
                />
              </div>

              {referralAudience === 'CUSTOM' ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Roles to refer
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {REFERRAL_ROLE_OPTIONS.map((option) => {
                      const selected = referralRoles.includes(option.value);
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => toggleReferralRole(option.value)}
                          aria-pressed={selected}
                          title={option.hint}
                          className={cx(
                            'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors',
                            selected
                              ? 'border-orange-400 bg-orange-50 text-orange-800'
                              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50',
                          )}
                        >
                          <span
                            className={cx(
                              'flex h-3.5 w-3.5 items-center justify-center rounded-[4px] border',
                              selected
                                ? 'border-orange-600 bg-orange-600 text-white'
                                : 'border-slate-300 bg-white',
                            )}
                          >
                            {selected ? <Check className="h-2.5 w-2.5" /> : null}
                          </span>
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500 ring-1 ring-inset ring-slate-200">
                <p className="font-semibold text-slate-700">Visitors will be sent to</p>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-800">
                  {referralDestination}
                </p>
                <p className="mt-1">
                  Each affiliate gets their own tracking link pointing at this page with a single
                  opaque <code className="font-mono">laf</code> code and the referrer's{' '}
                  <code className="font-mono">ref</code> appended. The referred account is still
                  recorded as referred by the affiliate's CHS identity.
                </p>
              </div>
            </div>
          </Section>
        ) : (
          <Section
            title="Where it points"
            description="The link affiliates share and the destination it redirects visitors to."
          >
            <div className="grid gap-3">
              <Field
                id="offer-destination"
                label="Offer link"
                hint="Where a visitor lands after clicking an affiliate's share link. Paste the full https:// link from MCOM Mall (product, offer or business page). It is never shown to affiliates."
                error={destinationError ?? undefined}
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
              <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500 ring-1 ring-inset ring-slate-200">
                Each affiliate gets their own tracking link that forwards visitors to this
                address with a single opaque <code className="font-mono">laf</code> code
                appended. The destination itself is never shown to affiliates.
              </div>
            </div>
          </Section>
        )
      ) : null}

      {STEPS[step].key === 'promoters' ? (
        <Section
          title="Who can promote this offer"
          description="Control which account types are allowed to create links and earn from this offer. Admin accounts can never promote."
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <ChoiceCard
              selected={promoterAudience === 'ALL'}
              onSelect={() => setPromoterAudience('ALL')}
              title="All users"
              description="Every approved affiliate can promote this offer, whatever their account type."
              bullets={['Simplest option', 'Admin is always excluded']}
              icon={<Globe className="h-3.5 w-3.5" />}
            />
            <ChoiceCard
              selected={promoterAudience === 'SPECIFIC'}
              onSelect={() => setPromoterAudience('SPECIFIC')}
              title="Specific account types"
              description="Only the account types you tick below can promote this offer."
              bullets={['Best for agent-only campaigns', 'Combines with location eligibility']}
              icon={<Users className="h-3.5 w-3.5" />}
            />
          </div>

          {promoterAudience === 'SPECIFIC' ? (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Account types allowed
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PROMOTER_ROLE_OPTIONS.map((option) => {
                  const selected = promoterRoles.includes(option.value);
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => toggleRole(option.value)}
                      aria-pressed={selected}
                      title={option.hint}
                      className={cx(
                        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors',
                        selected
                          ? 'border-orange-400 bg-orange-50 text-orange-800'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50',
                      )}
                    >
                      <span
                        className={cx(
                          'flex h-3.5 w-3.5 items-center justify-center rounded-[4px] border',
                          selected
                            ? 'border-orange-600 bg-orange-600 text-white'
                            : 'border-slate-300 bg-white',
                        )}
                      >
                        {selected ? <Check className="h-2.5 w-2.5" /> : null}
                      </span>
                      {option.label}
                    </button>
                  );
                })}
              </div>
              {!audienceValid ? (
                <p className="mt-2 text-[11px] font-medium text-rose-600">
                  Pick at least one account type, or switch back to all users.
                </p>
              ) : null}
            </div>
          ) : null}
        </Section>
      ) : null}

      {STEPS[step].key === 'reward' ? (
        form.isReferralOffer ? (
          <Section
            title="Referral rewards"
            description="Configure what the affiliate earns at each stage of the referral. Each stage is optional."
          >
            <div className="grid gap-3">
              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs font-semibold text-slate-900">1 · Click</p>
                <p className="mb-2 mt-0.5 text-[11px] text-slate-500">
                  Points when someone clicks the affiliate's referral link.
                </p>
                <select
                  id="offer-rule"
                  value={form.rewardRuleId}
                  onChange={(e) => set('rewardRuleId', e.target.value)}
                  className={fieldInput}
                >
                  <option value="">No click reward</option>
                  {linkClickRules.map((rule: any) => (
                    <option key={rule.id} value={rule.id}>
                      v{rule.version} · {rule.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs font-semibold text-slate-900">
                  2 · Business fully onboarded
                </p>
                <p className="mb-2 mt-0.5 text-[11px] text-slate-500">
                  Points when the referred account completes onboarding.
                </p>
                <select
                  id="offer-onboarding-rule"
                  value={form.onboardingRewardRuleId}
                  onChange={(e) => set('onboardingRewardRuleId', e.target.value)}
                  className={fieldInput}
                >
                  <option value="">No onboarding reward</option>
                  {onboardingRules.map((rule: any) => (
                    <option key={rule.id} value={rule.id}>
                      v{rule.version} · {rule.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl border border-slate-200 p-3">
                <p className="text-xs font-semibold text-slate-900">
                  3 · Membership or access-pass purchase
                </p>
                <p className="mb-2 mt-0.5 text-[11px] text-slate-500">
                  The most important stage: what the affiliate earns when the referred business
                  pays for a membership or access pass.
                </p>
                <select
                  id="offer-purchase-source"
                  value={form.purchaseRewardSource}
                  onChange={(e) => set('purchaseRewardSource', e.target.value)}
                  className={fieldInput}
                >
                  <option value="NONE">No purchase reward</option>
                  <option value="REFERRAL_CONFIG">
                    Use the referral reward from Admin → Referrals
                  </option>
                  <option value="AFFILIATE_RULE">
                    Use a reward rule from Admin → Affiliate Rewards
                  </option>
                </select>

                {form.purchaseRewardSource === 'REFERRAL_CONFIG' ? (
                  <p className="mt-2 text-[11px] leading-snug text-slate-500">
                    Uses the active referral configuration (role and plan eligibility included).
                    The GBP reward is converted to points at 100 points per £1 and paid to the
                    local affiliate. The standard referral commission is skipped for this
                    purchase so it is not paid twice.
                  </p>
                ) : null}

                {form.purchaseRewardSource === 'AFFILIATE_RULE' ? (
                  <div className="mt-2">
                    <label
                      htmlFor="offer-purchase-rule"
                      className="mb-1 block text-[11px] font-medium text-slate-600"
                    >
                      Purchase reward rule
                    </label>
                    <select
                      id="offer-purchase-rule"
                      value={form.purchaseRewardRuleId}
                      onChange={(e) => set('purchaseRewardRuleId', e.target.value)}
                      className={fieldInput}
                    >
                      <option value="">Choose a purchase reward rule</option>
                      {purchaseRules.map((rule: any) => (
                        <option key={rule.id} value={rule.id}>
                          v{rule.version} · {rule.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
              </div>

              <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500 ring-1 ring-inset ring-slate-200">
                Need new rewards? Create click, onboarding and purchase point rules in{' '}
                <Link
                  to="/admin/affiliate-rewards"
                  className="font-semibold text-orange-700 hover:underline"
                >
                  Admin → Affiliate Rewards
                </Link>
                , or manage the global purchase reward in{' '}
                <Link
                  to="/admin/referrals"
                  className="font-semibold text-orange-700 hover:underline"
                >
                  Admin → Referrals
                </Link>
                .
              </div>
            </div>
          </Section>
        ) : (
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
            </div>
          </Section>
        )
      ) : null}

      {STEPS[step].key === 'availability' ? (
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
              hint="A safety buffer before the affiliate's points become spendable. When a click qualifies, the reward stays pending for this many days so refunds and cancellations can be handled first. Set 0 to make rewards available immediately."
            >
              <input
                id="offer-hold"
                type="number"
                min={0}
                value={form.holdDays}
                onChange={(e) => set('holdDays', e.target.value)}
                className={fieldInput}
              />
              <p className="mt-1 text-[10px] leading-snug text-slate-500">
                Example: 14 days means the affiliate sees the points as pending for two weeks,
                then they become available to spend.
              </p>
            </Field>
          </div>
        </Section>
      ) : null}

      {STEPS[step].key === 'status' ? (
        <div className="space-y-4">
          <Section
            title="Status"
            description="This is the last decision: what happens to the offer once you save. Nothing is live until you choose Active."
          >
            <div className="grid gap-2 sm:grid-cols-2">
              {STATUS_OPTIONS.map((option) => (
                <ChoiceCard
                  key={option.value}
                  selected={form.status === option.value}
                  onSelect={() => set('status', option.value)}
                  title={option.title}
                  description={option.description}
                />
              ))}
            </div>
            {form.status === 'ACTIVE' ? (
              <p className="mt-2 text-[11px] leading-snug text-amber-700">
                Publishing now records you as the approver. Make sure the link and reward rule
                are correct — affiliates can share it immediately.
              </p>
            ) : null}
          </Section>

          <Section title="Review" description="A quick check before you save.">
            <div className="grid gap-x-6 sm:grid-cols-2">
              <div>
                <SummaryRow label="Title" value={form.title.trim() || '—'} />
                {form.isReferralOffer ? (
                  <SummaryRow label="Offer type" value="Referral offer" />
                ) : null}
                {form.isReferralOffer ? (
                  <SummaryRow label="Referral target" value={referralRoleSummary} />
                ) : null}
                <SummaryRow
                  label={form.isReferralOffer ? 'Signup destination' : 'Offer link'}
                  value={
                    <span className="break-all font-mono text-[10px]">
                      {form.isReferralOffer
                        ? referralDestination
                        : form.destinationUrl.trim() || '—'}
                    </span>
                  }
                />
                <SummaryRow label="Who can promote" value={audienceLabel} />
              </div>
              <div>
                <SummaryRow
                  label={form.isReferralOffer ? 'Click reward' : 'Reward rule'}
                  value={
                    selectedRule ? `v${selectedRule.version} · ${selectedRule.name}` : 'None'
                  }
                />
                {form.isReferralOffer ? (
                  <>
                    <SummaryRow
                      label="Onboarding reward"
                      value={
                        selectedOnboardingRule
                          ? `v${selectedOnboardingRule.version} · ${selectedOnboardingRule.name}`
                          : 'None'
                      }
                    />
                    <SummaryRow
                      label="Purchase reward"
                      value={
                        form.purchaseRewardSource === 'REFERRAL_CONFIG'
                          ? 'Referral reward configuration'
                          : form.purchaseRewardSource === 'AFFILIATE_RULE'
                            ? selectedPurchaseRule
                              ? `v${selectedPurchaseRule.version} · ${selectedPurchaseRule.name}`
                              : 'Not selected'
                            : 'None'
                      }
                    />
                  </>
                ) : null}
                <SummaryRow
                  label="Runs"
                  value={`${formatDate(form.startsAt || null)} → ${
                    form.endsAt ? formatDate(form.endsAt) : 'No end date'
                  }`}
                />
                <SummaryRow
                  label="Status"
                  value={
                    STATUS_OPTIONS.find((o) => o.value === form.status)?.title ?? form.status
                  }
                />
              </div>
            </div>
          </Section>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2 pb-4">
        {stepBlocker(step) ? (
          <p className="mr-auto text-[11px] text-rose-600">{stepBlocker(step)}</p>
        ) : null}
        {step > 0 ? (
          <button type="button" className={btn} onClick={goBack} disabled={saving}>
            <ArrowLeft className="h-3 w-3" /> Back
          </button>
        ) : null}
        {step < STEPS.length - 1 ? (
          <button
            key="wizard-next"
            type="button"
            className={btnPrimary}
            onClick={goNext}
            disabled={!stepValid(step)}
          >
            Next <ArrowRight className="h-3 w-3" />
          </button>
        ) : (
          <button key="wizard-submit" type="submit" className={btnPrimary} disabled={!canSubmit}>
            <Save className="h-3 w-3" />
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create offer'}
          </button>
        )}
      </div>
    </form>
  );
}

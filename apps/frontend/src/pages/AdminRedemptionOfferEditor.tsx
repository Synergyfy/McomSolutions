import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BadgePercent,
  KeyRound,
  Link2,
  Plus,
  Save,
  Ticket,
  Trash2,
} from 'lucide-react';
import CatalogImagePicker from '../components/admin/CatalogImagePicker';
import {
  ErrorNote,
  InfoTip,
  Section,
  Spinner,
  StatusBadge,
  cx,
  formatDate,
} from '../components/local-affiliate/ui';
import { btn, btnDanger, btnPrimary } from '../components/admin/local-affiliate/styles';
import {
  ChoiceCard,
  SummaryRow,
  WizardStepper,
  type WizardStep,
} from '../components/admin/local-affiliate/Wizard';
import { useAdminAccessPlans, useAdminPlans } from '../services/admin/hooks';
import {
  useAdminAffiliateMutation,
  useAdminRedemptionOffer,
} from '../services/local-affiliate/hooks';
import { localAffiliateAdminApi } from '../services/local-affiliate';
import type {
  InstructionStep,
  RedemptionFulfillment,
  RedemptionOffer,
  RedemptionProduct,
} from '../services/local-affiliate';

function parseLegacyInstructions(text?: string | null): InstructionStep[] {
  if (!text) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const numbered = line.match(/^\s*(?:\d+[.)]|[-*])\s*(.*)$/);
      return { title: (numbered ? numbered[1] : line).trim(), description: '' };
    });
}

function initialInstructionSteps(offer: RedemptionOffer | null): InstructionStep[] {
  const stored = offer?.instructionSteps;
  if (Array.isArray(stored)) {
    return stored.map((step) => ({
      title: String(step?.title ?? ''),
      description: step?.description ? String(step.description) : '',
    }));
  }
  return parseLegacyInstructions(offer?.instructions);
}

const fieldInput =
  'block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-200';
const fieldLabel = 'text-[11px] font-semibold text-slate-700';

const STEPS: WizardStep[] = [
  { key: 'basics', label: 'Basics', hint: 'Card details' },
  { key: 'fulfilment', label: 'Fulfilment', hint: 'What they get' },
  { key: 'instructions', label: 'How to claim', hint: 'Step-by-step' },
  { key: 'limits', label: 'Limits & dates', hint: 'Caps and schedule' },
  { key: 'status', label: 'Status', hint: 'Review and save' },
];

const FULFILMENT_OPTIONS: Array<{
  value: RedemptionFulfillment;
  title: string;
  description: string;
  bullets: string[];
  icon: ReactNode;
}> = [
  {
    value: 'EXTERNAL_LINK',
    title: 'External link',
    description:
      'For rewards you fulfil somewhere else. The affiliate gets a link and your written instructions — no code is generated.',
    bullets: ['No code issued', 'You control the destination page', 'Affiliate follows your steps'],
    icon: <Link2 className="h-3.5 w-3.5" />,
  },
  {
    value: 'COUPON_CODE',
    title: 'Coupon code',
    description:
      'Generates a single-use CHS coupon, locked to the affiliate, for a membership or access pass. You choose the discount.',
    bullets: ['Code minted on redeeming', 'Single use and locked to the affiliate', 'Applies to one plan or all plans'],
    icon: <Ticket className="h-3.5 w-3.5" />,
  },
  {
    value: 'ACCESS_PASS_CODE',
    title: 'Access pass code',
    description:
      'Generates a code that activates one specific access plan the moment the affiliate enters it.',
    bullets: ['Activates the plan instantly', 'One plan per code', 'Good for trials and day passes'],
    icon: <KeyRound className="h-3.5 w-3.5" />,
  },
  {
    value: 'DISCOUNT_LINK',
    title: 'Discount purchase link',
    description:
      'Generates a coupon and sends the affiliate to your purchase page with the code already attached, so they buy at a discount.',
    bullets: ['Coupon + purchase link', 'Code pre-filled on the page', 'Best for paid memberships'],
    icon: <BadgePercent className="h-3.5 w-3.5" />,
  },
];

const STATUS_OPTIONS: Array<{ value: string; title: string; description: string }> = [
  {
    value: 'DRAFT',
    title: 'Draft',
    description: 'Hidden from affiliates. Keep it here while you finish setting it up.',
  },
  {
    value: 'ACTIVE',
    title: 'Active',
    description:
      'Appears in the affiliate catalogue straight away, subject to the dates and limits you set. Points can be spent.',
  },
  {
    value: 'PAUSED',
    title: 'Paused',
    description:
      'Temporarily hidden. Codes already issued still work, but no new redemptions can be made.',
  },
  {
    value: 'ENDED',
    title: 'Ended',
    description:
      'Closed permanently for new redemptions. Codes already issued keep their snapshot and still work.',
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
  if (typeof data?.message === 'object' && data.message?.message) {
    return String(data.message.message);
  }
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

export default function AdminRedemptionOfferEditor({
  offerId,
}: {
  offerId?: string;
}) {
  const isEdit = !!offerId;
  const offerQuery = useAdminRedemptionOffer(offerId ?? '');

  if (isEdit && offerQuery.isLoading) return <Spinner />;
  if (isEdit && offerQuery.isError) {
    return (
      <ErrorNote message="This reward offer could not be loaded. It may have been deleted." />
    );
  }
  if (isEdit && !offerQuery.data?.data) return <Spinner />;

  return (
    <div key={offerId ?? 'new'}>
      <RedemptionOfferForm offer={isEdit ? offerQuery.data!.data : null} />
    </div>
  );
}

function RedemptionOfferForm({
  offer,
}: {
  offer: RedemptionOffer | null;
}) {
  const navigate = useNavigate();
  const isEdit = !!offer;
  const plans = useAdminPlans();
  const accessPlans = useAdminAccessPlans();

  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: offer?.title ?? '',
    subtitle: offer?.subtitle ?? '',
    description: offer?.description ?? '',
    imageUrl: offer?.imageUrl ?? '',
    pointsCost: String(offer?.pointsCost ?? 500),
    fulfillmentType: (offer?.fulfillmentType ?? 'EXTERNAL_LINK') as RedemptionFulfillment,
    status: offer?.status ?? 'DRAFT',
    destinationUrl: offer?.destinationUrl ?? '',
    instructionSteps: initialInstructionSteps(offer),
    productType: (offer?.productType ?? 'MEMBERSHIP') as RedemptionProduct,
    membershipPlanId: offer?.membershipPlanId ?? '',
    accessPlanId: offer?.accessPlanId ?? '',
    discountPercent: String(offer?.discountPercent ?? 10),
    codePrefix: offer?.codePrefix ?? 'LAF',
    perAffiliateLimit: offer?.perAffiliateLimit ? String(offer.perAffiliateLimit) : '',
    totalRedemptionLimit: offer?.totalRedemptionLimit
      ? String(offer.totalRedemptionLimit)
      : '',
    startsAt: toDateInput(offer?.startsAt),
    endsAt: toDateInput(offer?.endsAt),
  });

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const addStep = () =>
    setForm((current) =>
      current.instructionSteps.length >= 20
        ? current
        : {
            ...current,
            instructionSteps: [
              ...current.instructionSteps,
              { title: '', description: '' },
            ],
          },
    );

  const updateStep = (
    index: number,
    key: 'title' | 'description',
    value: string,
  ) =>
    setForm((current) => ({
      ...current,
      instructionSteps: current.instructionSteps.map((step, i) =>
        i === index ? { ...step, [key]: value } : step,
      ),
    }));

  const removeStep = (index: number) =>
    setForm((current) => ({
      ...current,
      instructionSteps: current.instructionSteps.filter((_, i) => i !== index),
    }));

  const stepsIncomplete = form.instructionSteps.some(
    (s) => s.title.trim().length === 0,
  );

  const createOffer = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.createRedemptionOffer(body),
  );
  const updateOffer = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.updateRedemptionOffer(offer!.id, body),
  );
  const saving = createOffer.isPending || updateOffer.isPending;

  const isCodeReward =
    form.fulfillmentType === 'COUPON_CODE' || form.fulfillmentType === 'DISCOUNT_LINK';
  const isAccessPass = form.fulfillmentType === 'ACCESS_PASS_CODE';
  const destinationRequired =
    form.fulfillmentType === 'EXTERNAL_LINK' ||
    form.fulfillmentType === 'DISCOUNT_LINK';
  const showsDestination = destinationRequired || isAccessPass;

  const urlLooksValid =
    !destinationRequired || /^https?:\/\/\S+$/i.test(form.destinationUrl.trim());
  const titleError =
    form.title.trim().length > 0 && form.title.trim().length < 3
      ? 'Use at least 3 characters.'
      : null;
  const destinationError =
    showsDestination &&
    form.destinationUrl.trim().length > 0 &&
    !/^https?:\/\/\S+$/i.test(form.destinationUrl.trim())
      ? 'Use a full http(s) URL.'
      : null;
  const discountError =
    isCodeReward &&
    (!Number.isInteger(Number(form.discountPercent)) ||
      Number(form.discountPercent) < 1 ||
      Number(form.discountPercent) > 100)
      ? 'Use a whole number from 1 to 100.'
      : null;

  const stepValid = (index: number): boolean => {
    switch (STEPS[index].key) {
      case 'basics':
        return form.title.trim().length >= 3 && Number(form.pointsCost) > 0;
      case 'fulfilment':
        return (
          urlLooksValid &&
          (!isAccessPass || !!form.accessPlanId) &&
          (!isCodeReward || !discountError)
        );
      case 'instructions':
        return !stepsIncomplete;
      default:
        return true;
    }
  };

  const canSubmit = STEPS.every((_, index) => stepValid(index)) && !saving;

  const stepBlocker = (index: number): string | null => {
    if (stepValid(index)) return null;
    switch (STEPS[index].key) {
      case 'basics':
        return 'Add a title of at least 3 characters and a points cost.';
      case 'fulfilment':
        return 'Finish the fulfilment settings to continue.';
      case 'instructions':
        return 'Give every step a title, or remove the empty ones.';
      default:
        return 'Complete this step to continue.';
    }
  };

  const goNext = () => {
    if (step >= STEPS.length - 1) return;
    if (!stepValid(step)) return;
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
  };

  const goBack = () => setStep((current) => Math.max(current - 1, 0));

  const selectedOption = FULFILMENT_OPTIONS.find(
    (option) => option.value === form.fulfillmentType,
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setError(null);

    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      description: form.description.trim() || null,
      imageUrl: form.imageUrl || null,
      pointsCost: Number(form.pointsCost),
      fulfillmentType: form.fulfillmentType,
      status: form.status,
      destinationUrl: form.destinationUrl.trim() || null,
      instructionSteps: form.instructionSteps.map((s) => ({
        title: s.title.trim(),
        description: s.description.trim() || null,
      })),
      productType: isCodeReward ? form.productType : isAccessPass ? 'ACCESS_PASS' : null,
      membershipPlanId:
        isCodeReward && form.productType === 'MEMBERSHIP'
          ? form.membershipPlanId || null
          : null,
      accessPlanId:
        isAccessPass || (isCodeReward && form.productType === 'ACCESS_PASS')
          ? form.accessPlanId || null
          : null,
      discountPercent: isCodeReward ? Number(form.discountPercent) : null,
      codePrefix:
        form.fulfillmentType === 'EXTERNAL_LINK'
          ? null
          : form.codePrefix.trim().toUpperCase() || null,
      perAffiliateLimit: form.perAffiliateLimit
        ? Number(form.perAffiliateLimit)
        : null,
      totalRedemptionLimit: form.totalRedemptionLimit
        ? Number(form.totalRedemptionLimit)
        : null,
      startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
    };

    try {
      if (isEdit) {
        await updateOffer.mutateAsync(payload);
      } else {
        await createOffer.mutateAsync(payload);
      }
      navigate('/admin/affiliate-rewards');
    } catch (e: any) {
      const message = e?.response?.data?.message;
      setError(
        message === 'INVALID_DESTINATION_URL'
          ? 'The destination link must be an absolute http(s) URL.'
          : message === 'ACCESS_PLAN_NOT_FOUND'
            ? 'The selected access plan could not be found.'
            : errorText(e, `Could not ${isEdit ? 'update' : 'create'} the reward offer.`),
      );
    }
  };

  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        // Enter should advance the wizard, not submit a half-finished form.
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
            to="/admin/affiliate-rewards"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to rewards
          </Link>
          <h2 className="mt-1 flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
            {isEdit ? `Edit reward — ${offer.title}` : 'New reward offer'}
            {isEdit ? <StatusBadge status={offer.status} /> : null}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEdit
              ? 'Changes apply to new redemptions immediately. Codes already issued keep their snapshot.'
              : 'Create something affiliates can exchange their points for. Work through the steps, then choose a status to save.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btn}
            onClick={() => navigate('/admin/affiliate-rewards')}
            disabled={saving}
          >
            Cancel
          </button>
        </div>
      </div>

      {error ? <ErrorNote message={error} /> : null}

      <WizardStepper steps={STEPS} current={step} onSelect={setStep} />

      {STEPS[step].key === 'basics' ? (
        <Section
          title="What the affiliate sees"
          description="This is the reward card in the affiliate's points catalogue."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="reward-title"
              label="Title"
              hint="The reward name shown on the affiliate's card, e.g. '10% off any membership'. Keep it short and say exactly what they get."
              error={titleError ?? undefined}
              className="sm:col-span-2"
            >
              <input
                id="reward-title"
                value={form.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="10% off any membership"
                className={fieldInput}
              />
            </Field>

            <Field
              id="reward-subtitle"
              label="Subtitle"
              hint="An optional second line under the title, usually the product or programme, e.g. 'Central Hub Solution · Membership'."
            >
              <input
                id="reward-subtitle"
                value={form.subtitle}
                onChange={(e) => set('subtitle', e.target.value)}
                placeholder="Central Hub Solution · Membership"
                className={fieldInput}
              />
            </Field>

            <Field
              id="reward-points"
              label="Points cost"
              hint="How many points an affiliate must spend to claim this reward. Their available balance is checked before anything is issued."
              error={
                Number(form.pointsCost) <= 0 && form.pointsCost !== ''
                  ? 'Must be at least 1 point.'
                  : undefined
              }
            >
              <input
                id="reward-points"
                type="number"
                min={1}
                value={form.pointsCost}
                onChange={(e) => set('pointsCost', e.target.value)}
                placeholder="500"
                className={fieldInput}
              />
            </Field>

            <Field
              id="reward-description"
              label="Description"
              hint="A short explanation of the reward. Tell the affiliate what it is, who it is for and anything they should know before spending points."
              className="sm:col-span-2"
            >
              <textarea
                id="reward-description"
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
                rows={3}
                placeholder="Redeem 500 points for a single-use 10% coupon on any membership."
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
                label="Reward image"
                cropAspect={16 / 9}
                helperText="Optional. Upload a PNG, JPG or WEBP up to 5MB, or paste a public image URL. Landscape 16:9 works best on cards."
                labelAddon={
                  <InfoTip label='What is "Reward image"?'>
                    The picture shown on the affiliate's reward card. Use a clear product or
                    venue shot so the reward is easy to recognise in the catalogue.
                  </InfoTip>
                }
                uploadFile={(file) => localAffiliateAdminApi.uploadOfferImage(file)}
              />
            </div>
          </div>
        </Section>
      ) : null}

      {STEPS[step].key === 'fulfilment' ? (
        <Section
          title="What the affiliate receives"
          description="Pick the fulfilment type first — each option explains how it works. Then configure only the settings it needs."
        >
          <div className="grid gap-2 sm:grid-cols-2">
            {FULFILMENT_OPTIONS.map((option) => (
              <ChoiceCard
                key={option.value}
                selected={form.fulfillmentType === option.value}
                onSelect={() => set('fulfillmentType', option.value)}
                title={option.title}
                description={option.description}
                bullets={option.bullets}
                icon={option.icon}
              />
            ))}
          </div>

          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Configure {selectedOption ? selectedOption.title.toLowerCase() : 'fulfilment'}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {showsDestination ? (
                <Field
                  id="reward-destination"
                  label={
                    form.fulfillmentType === 'DISCOUNT_LINK'
                      ? 'Purchase link'
                      : form.fulfillmentType === 'EXTERNAL_LINK'
                        ? 'Reward link'
                        : 'Link shown with the code'
                  }
                  hint={
                    form.fulfillmentType === 'DISCOUNT_LINK'
                      ? 'Where the affiliate goes to buy the membership or access pass. The generated coupon code is added to this link automatically.'
                      : form.fulfillmentType === 'EXTERNAL_LINK'
                        ? 'The page the affiliate opens to claim the partner reward. Use a full https:// link.'
                        : 'Optional link shown alongside the generated access-pass code, usually where the code can be activated.'
                  }
                  error={destinationError ?? undefined}
                  className="sm:col-span-2"
                >
                  <input
                    id="reward-destination"
                    value={form.destinationUrl}
                    onChange={(e) => set('destinationUrl', e.target.value)}
                    placeholder="https://…"
                    className={fieldInput}
                  />
                </Field>
              ) : null}

              {isCodeReward ? (
                <>
                  <Field
                    id="reward-product"
                    label="Product"
                    hint="Which CHS product the coupon applies to: a membership plan or an access pass."
                  >
                    <select
                      id="reward-product"
                      value={form.productType}
                      onChange={(e) =>
                        set('productType', e.target.value as RedemptionProduct)
                      }
                      className={fieldInput}
                    >
                      <option value="MEMBERSHIP">Membership</option>
                      <option value="ACCESS_PASS">Access pass</option>
                    </select>
                  </Field>

                  <Field
                    id="reward-discount"
                    label="Discount %"
                    hint="The percentage taken off at checkout. 1–100. A 0% discount is rejected; 100% creates a fully discounted coupon."
                    error={discountError ?? undefined}
                  >
                    <input
                      id="reward-discount"
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      value={form.discountPercent}
                      onChange={(e) => set('discountPercent', e.target.value)}
                      className={fieldInput}
                    />
                  </Field>

                  {form.productType === 'MEMBERSHIP' ? (
                    <Field
                      id="reward-membership-plan"
                      label="Membership plan"
                      hint="Optional. Leave blank to let the coupon apply to every membership. Pick one plan to restrict it."
                    >
                      <select
                        id="reward-membership-plan"
                        value={form.membershipPlanId}
                        onChange={(e) => set('membershipPlanId', e.target.value)}
                        className={fieldInput}
                      >
                        <option value="">All memberships</option>
                        {(plans.data?.data ?? []).map((plan: any) => (
                          <option key={plan.id} value={plan.id}>
                            {plan.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ) : (
                    <Field
                      id="reward-access-plan"
                      label="Access plan"
                      hint="Optional. Leave blank to let the coupon apply to every access pass. Pick one plan to restrict it."
                    >
                      <select
                        id="reward-access-plan"
                        value={form.accessPlanId}
                        onChange={(e) => set('accessPlanId', e.target.value)}
                        className={fieldInput}
                      >
                        <option value="">All access passes</option>
                        {(accessPlans.data?.data ?? []).map((plan: any) => (
                          <option key={plan.id} value={plan.id}>
                            {plan.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  )}
                </>
              ) : null}

              {isAccessPass ? (
                <Field
                  id="reward-access-code-plan"
                  label="Access plan"
                  hint="Required. The access-pass code will activate this exact plan when the affiliate enters it."
                >
                  <select
                    id="reward-access-code-plan"
                    value={form.accessPlanId}
                    onChange={(e) => set('accessPlanId', e.target.value)}
                    className={fieldInput}
                  >
                    <option value="">Select a plan…</option>
                    {(accessPlans.data?.data ?? []).map((plan: any) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}

              {form.fulfillmentType !== 'EXTERNAL_LINK' ? (
                <Field
                  id="reward-prefix"
                  label="Code prefix"
                  hint="Optional letters added to the start of every generated code, e.g. 'LAF' produces LAF-XXXX-XXXX. Makes codes easier to recognise and support."
                >
                  <input
                    id="reward-prefix"
                    value={form.codePrefix}
                    onChange={(e) => set('codePrefix', e.target.value)}
                    placeholder="LAF"
                    maxLength={16}
                    className={fieldInput}
                  />
                </Field>
              ) : null}

              {form.fulfillmentType === 'EXTERNAL_LINK' ? (
                <p className="text-[11px] leading-snug text-slate-500 sm:col-span-2">
                  No code is generated for this type. Tell the affiliate what to do in the
                  next step — “How to claim”.
                </p>
              ) : null}
            </div>
          </div>
        </Section>
      ) : null}

      {STEPS[step].key === 'instructions' ? (
        <Section
          title="How to claim it"
          description="Build the step-by-step journey the affiliate follows after redeeming. Each step has a title and an explanation."
          action={
            <button
              type="button"
              className={btn}
              onClick={addStep}
              disabled={form.instructionSteps.length >= 20}
            >
              <Plus className="h-3 w-3" /> Add step
            </button>
          }
        >
          <div className="space-y-3">
            {form.instructionSteps.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center">
                <p className="text-xs font-medium text-slate-600">No steps yet</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Add a step to tell the affiliate exactly what to do. For example: “Click on
                  the See more button”, then explain what happens next.
                </p>
                <button type="button" className={`${btnPrimary} mt-3`} onClick={addStep}>
                  <Plus className="h-3 w-3" /> Add the first step
                </button>
              </div>
            ) : (
              form.instructionSteps.map((instruction, index) => (
                <div
                  key={index}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-800">
                      Step {index + 1}
                    </p>
                    <button
                      type="button"
                      className={btnDanger}
                      onClick={() => removeStep(index)}
                      title={`Remove step ${index + 1}`}
                    >
                      <Trash2 className="h-3 w-3" /> Remove
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field
                      id={`reward-step-${index}-title`}
                      label="Step title"
                      hint="A short instruction for this step, e.g. 'Click on the See more button'. Keep it action-focused so the affiliate knows exactly what to do."
                      error={
                        instruction.title.trim().length === 0
                          ? 'Add a short title for this step.'
                          : undefined
                      }
                    >
                      <input
                        id={`reward-step-${index}-title`}
                        value={instruction.title}
                        onChange={(e) => updateStep(index, 'title', e.target.value)}
                        placeholder="Click on the See more button"
                        maxLength={200}
                        className={fieldInput}
                      />
                    </Field>

                    <Field
                      id={`reward-step-${index}-description`}
                      label="Step description"
                      hint="Explain what happens or what to do in this step. For example: 'This expands the offer details. Copy your code from the box that appears.'"
                    >
                      <textarea
                        id={`reward-step-${index}-description`}
                        value={instruction.description}
                        onChange={(e) =>
                          updateStep(index, 'description', e.target.value)
                        }
                        rows={2}
                        placeholder="This expands the offer details. Copy your code from the box that appears."
                        maxLength={2000}
                        className={fieldInput}
                      />
                    </Field>
                  </div>
                </div>
              ))
            )}

            {form.instructionSteps.length > 0 ? (
              <button
                type="button"
                className={btn}
                onClick={addStep}
                disabled={form.instructionSteps.length >= 20}
              >
                <Plus className="h-3 w-3" /> Add step
              </button>
            ) : null}
          </div>
        </Section>
      ) : null}

      {STEPS[step].key === 'limits' ? (
        <Section
          title="Limits and schedule"
          description="Control how often the reward can be claimed and when it is visible. All optional."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="reward-per-affiliate"
              label="Per-affiliate limit"
              hint="How many times one affiliate may redeem this reward. Useful for one-off perks. Leave blank for unlimited."
            >
              <input
                id="reward-per-affiliate"
                type="number"
                min={1}
                value={form.perAffiliateLimit}
                onChange={(e) => set('perAffiliateLimit', e.target.value)}
                placeholder="Unlimited"
                className={fieldInput}
              />
            </Field>

            <Field
              id="reward-total-limit"
              label="Total limit"
              hint="The maximum number of redemptions across all affiliates. When it is reached the reward shows as fully redeemed. Leave blank for unlimited."
            >
              <input
                id="reward-total-limit"
                type="number"
                min={1}
                value={form.totalRedemptionLimit}
                onChange={(e) => set('totalRedemptionLimit', e.target.value)}
                placeholder="Unlimited"
                className={fieldInput}
              />
            </Field>

            <Field
              id="reward-starts"
              label="Starts"
              hint="Optional. The first day the reward appears in the affiliate catalogue. Leave blank to make it available as soon as it is active."
            >
              <input
                id="reward-starts"
                type="date"
                value={form.startsAt}
                onChange={(e) => set('startsAt', e.target.value)}
                className={fieldInput}
              />
            </Field>

            <Field
              id="reward-ends"
              label="Ends"
              hint="Optional. The last day the reward can be redeemed. Leave blank for no end date."
            >
              <input
                id="reward-ends"
                type="date"
                value={form.endsAt}
                onChange={(e) => set('endsAt', e.target.value)}
                className={fieldInput}
              />
            </Field>
          </div>
        </Section>
      ) : null}

      {STEPS[step].key === 'status' ? (
        <div className="space-y-4">
          <Section
            title="Status"
            description="This is the last decision: what happens to the reward once you save. Nothing is live until you choose Active."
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
          </Section>

          <Section
            title="Review"
            description="A quick check before you save."
          >
            <div className="grid gap-x-6 sm:grid-cols-2">
              <div>
                <SummaryRow label="Title" value={form.title.trim() || '—'} />
                <SummaryRow
                  label="Points cost"
                  value={`${Number(form.pointsCost) || 0} points`}
                />
                <SummaryRow
                  label="Fulfilment"
                  value={selectedOption?.title ?? form.fulfillmentType}
                />
                <SummaryRow
                  label="Status"
                  value={
                    STATUS_OPTIONS.find((o) => o.value === form.status)?.title ??
                    form.status
                  }
                />
              </div>
              <div>
                <SummaryRow
                  label="Per-affiliate limit"
                  value={form.perAffiliateLimit || 'Unlimited'}
                />
                <SummaryRow
                  label="Total limit"
                  value={form.totalRedemptionLimit || 'Unlimited'}
                />
                <SummaryRow
                  label="Runs"
                  value={`${formatDate(form.startsAt || null)} → ${
                    form.endsAt ? formatDate(form.endsAt) : 'No end date'
                  }`}
                />
                <SummaryRow
                  label="Claim steps"
                  value={
                    form.instructionSteps.length > 0
                      ? `${form.instructionSteps.length} step${
                          form.instructionSteps.length === 1 ? '' : 's'
                        }`
                      : 'None'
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
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create reward'}
          </button>
        )}
      </div>
    </form>
  );
}

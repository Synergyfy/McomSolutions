import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Plus, Save, Trash2 } from 'lucide-react';
import CatalogImagePicker from '../components/admin/CatalogImagePicker';
import {
  ErrorNote,
  InfoTip,
  Section,
  Spinner,
  StatusBadge,
  cx,
} from '../components/local-affiliate/ui';
import { btn, btnPrimary } from '../components/admin/local-affiliate/styles';
import { ChoiceCard, SummaryRow, WizardStepper, type WizardStep } from '../components/admin/local-affiliate/Wizard';
import { useAdminAccessPlans, useAdminPlans } from '../services/admin/hooks';
import {
  useAdminExternalProduct,
  useCreateExternalProduct,
  useUpdateExternalProduct,
} from '../services/external-products/hooks';
import type {
  ExternalProduct,
  ExternalProductPlanTier,
  ExternalProductStatus,
} from '../services/external-products';

const fieldInput =
  'block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-200';
const fieldLabel = 'text-[11px] font-semibold text-slate-700';

const TIER_ORDER: ExternalProductPlanTier[] = ['Standard', 'Pro', 'ProPlus'];
const tierLabel = (tier: string) => (tier === 'ProPlus' ? 'Pro+' : tier);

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

function errorText(error: any, fallback: string): string {
  const data = error?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length) return data.errors.join(', ');
  if (Array.isArray(data?.message) && data.message.length) return data.message.join(', ');
  if (typeof data?.message === 'string') return data.message;
  return fallback;
}

const STEPS: WizardStep[] = [
  { key: 'details', label: 'Product details', hint: 'Card contents' },
  { key: 'how', label: 'How to use', hint: 'Instructions' },
  { key: 'audience', label: 'Who can see it', hint: 'Targeting' },
  { key: 'publish', label: 'Save', hint: 'Review and publish' },
];

function planTiers(plan: any): ExternalProductPlanTier[] {
  const rows = Array.isArray(plan?.tiers)
    ? plan.tiers.map((tier: any) => String(tier?.tier ?? ''))
    : [];
  const unique = rows.filter(
    (tier): tier is ExternalProductPlanTier =>
      TIER_ORDER.includes(tier as ExternalProductPlanTier),
  );
  const list = unique.length > 0 ? unique : TIER_ORDER;
  return TIER_ORDER.filter((tier) => list.includes(tier));
}

export default function AdminExternalProductEditor({ productId }: { productId?: string }) {
  const isEdit = !!productId;
  const query = useAdminExternalProduct(productId ?? '');

  if (isEdit && query.isLoading) return <Spinner />;
  if (isEdit && query.isError) {
    return <ErrorNote message="This external product could not be loaded." />;
  }
  if (isEdit && !query.data?.data) return <Spinner />;

  return (
    <div key={productId ?? 'new'}>
      <ProductForm product={isEdit ? query.data!.data : null} />
    </div>
  );
}

function ProductForm({ product }: { product: ExternalProduct | null }) {
  const navigate = useNavigate();
  const isEdit = !!product;
  const plansQuery = useAdminPlans();
  const plans = (plansQuery.data?.data ?? []).filter((plan: any) => !plan.archived);
  const accessPlansQuery = useAdminAccessPlans();
  const accessPlans = (accessPlansQuery.data?.data ?? []).filter(
    (plan: any) => !plan.archived && !plan.deletedAt,
  );

  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: product?.title ?? '',
    subtitle: product?.subtitle ?? '',
    description: product?.description ?? '',
    logoUrl: product?.logoUrl ?? '',
    websiteUrl: product?.websiteUrl ?? '',
    buttonLabel: product?.buttonLabel ?? 'Open product',
    sortOrder: String(product?.sortOrder ?? 0),
    steps: (product?.howToUse ?? []).map((step) => ({
      title: step.title ?? '',
      description: step.description ?? '',
    })),
  });
  const [audienceScope, setAudienceScope] = useState<'ALL' | 'SPECIFIC'>(
    product?.audienceScope === 'SPECIFIC' ? 'SPECIFIC' : 'ALL',
  );
  const [membershipMode, setMembershipMode] = useState<'ALL' | 'SPECIFIC'>(
    product?.membershipMode === 'SPECIFIC' ? 'SPECIFIC' : 'ALL',
  );
  const [accessPassMode, setAccessPassMode] = useState<'ALL' | 'SPECIFIC'>(
    product?.accessPassMode === 'SPECIFIC' ? 'SPECIFIC' : 'ALL',
  );
  const [variants, setVariants] = useState<string[]>(
    (product?.membershipAudiences ?? []).map(
      (audience) => `${audience.membershipPlanId}::${audience.tier}`,
    ),
  );
  const [accessPassIds, setAccessPassIds] = useState<string[]>(
    (product?.accessPassAudiences ?? []).map((audience) => audience.accessPlanId),
  );
  const [step, setStep] = useState(0);
  const [savingAction, setSavingAction] = useState<'DRAFT' | 'PUBLISHED' | null>(null);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const toggleVariant = (planId: string, tier: ExternalProductPlanTier) => {
    const key = `${planId}::${tier}`;
    setVariants((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  };

  const togglePlan = (plan: any) => {
    const tiers = planTiers(plan);
    const keys = tiers.map((tier) => `${plan.id}::${tier}`);
    const allSelected = keys.every((key) => variants.includes(key));
    setVariants((current) =>
      allSelected
        ? current.filter((key) => !keys.includes(key))
        : [...new Set([...current, ...keys])],
    );
  };

  const toggleAccessPass = (accessPlanId: string) =>
    setAccessPassIds((current) =>
      current.includes(accessPlanId)
        ? current.filter((id) => id !== accessPlanId)
        : [...current, accessPlanId],
    );

  const addStep = () =>
    setForm((current) =>
      current.steps.length >= 20
        ? current
        : { ...current, steps: [...current.steps, { title: '', description: '' }] },
    );

  const updateStep = (index: number, key: 'title' | 'description', value: string) =>
    setForm((current) => ({
      ...current,
      steps: current.steps.map((step, i) => (i === index ? { ...step, [key]: value } : step)),
    }));

  const removeStep = (index: number) =>
    setForm((current) => ({
      ...current,
      steps: current.steps.filter((_, i) => i !== index),
    }));

  const createProduct = useCreateExternalProduct();
  const updateProduct = useUpdateExternalProduct();
  const saving = createProduct.isPending || updateProduct.isPending;

  const titleError =
    form.title.trim().length > 0 && form.title.trim().length < 3
      ? 'Use at least 3 characters.'
      : null;
  const stepsIncomplete = form.steps.some((step) => step.title.trim().length === 0);
  const targetingValid =
    audienceScope === 'ALL' ||
    ((membershipMode === 'ALL' || variants.length > 0) &&
      (accessPassMode === 'ALL' || accessPassIds.length > 0));

  const stepValid = (index: number): boolean => {
    switch (STEPS[index].key) {
      case 'details':
        return form.title.trim().length >= 3;
      case 'how':
        return !stepsIncomplete;
      case 'audience':
        return targetingValid;
      default:
        return true;
    }
  };

  const stepBlocker = (index: number): string | null => {
    if (stepValid(index)) return null;
    switch (STEPS[index].key) {
      case 'details':
        return 'Add a title of at least 3 characters.';
      case 'how':
        return 'Give every step a title, or remove the empty ones.';
      case 'audience':
        return membershipMode === 'SPECIFIC' && variants.length === 0
          ? 'Select at least one membership variant, or switch to “All memberships”.'
          : 'Select at least one access pass, or switch to “All access passes”.';
      default:
        return null;
    }
  };

  const goNext = () => {
    if (step < STEPS.length - 1 && stepValid(step)) setStep((current) => current + 1);
  };
  const goBack = () => setStep((current) => Math.max(current - 1, 0));

  const canSubmit = STEPS.every((_, index) => stepValid(index)) && !saving;

  const audienceSummary =
    audienceScope === 'ALL'
      ? 'All businesses'
      : [
          membershipMode === 'ALL'
            ? 'All memberships'
            : `${variants.length} membership variant${variants.length === 1 ? '' : 's'}`,
          accessPassMode === 'ALL'
            ? 'All access passes'
            : `${accessPassIds.length} access pass${accessPassIds.length === 1 ? '' : 'es'}`,
        ].join(' · ');

  const saveWith = async (status: ExternalProductStatus) => {
    if (!canSubmit) return;
    setError(null);
    setSavingAction(status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT');

    const payload = {
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      description: form.description.trim() || null,
      logoUrl: form.logoUrl || null,
      websiteUrl: form.websiteUrl.trim() || null,
      buttonLabel: form.buttonLabel.trim() || null,
      howToUse: form.steps.map((step) => ({
        title: step.title.trim(),
        description: step.description.trim() || null,
      })),
      status,
      sortOrder: Number(form.sortOrder) || 0,
      audienceScope,
      membershipMode: audienceScope === 'ALL' ? 'ALL' : membershipMode,
      accessPassMode: audienceScope === 'ALL' ? 'ALL' : accessPassMode,
      membershipAudiences:
        audienceScope === 'SPECIFIC' && membershipMode === 'SPECIFIC'
          ? variants.map((key) => {
              const [membershipPlanId, tier] = key.split('::');
              return { membershipPlanId, tier: tier as ExternalProductPlanTier };
            })
          : [],
      accessPassAudiences:
        audienceScope === 'SPECIFIC' && accessPassMode === 'SPECIFIC'
          ? accessPassIds
          : [],
    };

    try {
      if (isEdit) {
        await updateProduct.mutateAsync({ id: product!.id, data: payload });
      } else {
        await createProduct.mutateAsync(payload);
      }
      navigate('/admin/external-products');
    } catch (e: any) {
      setError(errorText(e, `Could not ${isEdit ? 'update' : 'create'} the external product.`));
      setSavingAction(null);
    }
  };

  return (
    <form
      onSubmit={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        // Enter advances the wizard rather than submitting a half-finished form.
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
            to="/admin/external-products"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to external products
          </Link>
          <h2 className="mt-1 flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
            {isEdit ? `Edit external product — ${product.title}` : 'New external product'}
            {isEdit ? <StatusBadge status={product.status} /> : null}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Four steps: describe the product, add how-to-use steps, choose who can see it, then
            review and set the status. Nothing goes live until you publish.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btn}
            onClick={() => navigate('/admin/external-products')}
            disabled={saving}
          >
            Cancel
          </button>
        </div>
      </div>

      {error ? <ErrorNote message={error} /> : null}

      <WizardStepper steps={STEPS} current={step} onSelect={setStep} />

      {STEPS[step].key === 'details' ? (
        <Section
          title="Product details"
          description="This is what a business sees on the external product card. The title and logo are the first things they notice, so keep them clear and specific. Everything here is optional except the title."
        >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="external-title"
            label="Title"
            hint="The product name shown on the card, e.g. 'Acme Analytics'."
            error={titleError ?? undefined}
            className="sm:col-span-2"
          >
            <input
              id="external-title"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder="Acme Analytics"
              className={fieldInput}
            />
          </Field>

          <Field
            id="external-subtitle"
            label="Subtitle"
            hint="An optional short line under the title, usually the partner or category."
          >
            <input
              id="external-subtitle"
              value={form.subtitle}
              onChange={(e) => set('subtitle', e.target.value)}
              placeholder="Partner product · Analytics"
              className={fieldInput}
            />
          </Field>

          <Field
            id="external-button"
            label="Button label"
            hint="Text on the call-to-action button. Defaults to 'Open product'."
          >
            <input
              id="external-button"
              value={form.buttonLabel}
              onChange={(e) => set('buttonLabel', e.target.value)}
              placeholder="Open product"
              maxLength={80}
              className={fieldInput}
            />
          </Field>

          <Field
            id="external-description"
            label="Description"
            hint="A short explanation of what the product does and why a business would use it."
            className="sm:col-span-2"
          >
            <textarea
              id="external-description"
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              rows={3}
              placeholder="Dashboards, alerts and reporting for growing businesses."
              className={fieldInput}
            />
            <p className="mt-1 text-right text-[10px] text-slate-400">
              {form.description.length}/5000
            </p>
          </Field>

          <div className="sm:col-span-2">
            <CatalogImagePicker
              value={form.logoUrl || null}
              onChange={(url) => set('logoUrl', url ?? '')}
              label="Logo"
              cropAspect={1}
              helperText="Upload a logo (PNG, JPG, WEBP or SVG up to 5MB) or paste a public image URL. A square logo works best."
              labelAddon={
                <InfoTip label='What is "Logo"?'>
                  The partner or product mark shown on the external product card.
                </InfoTip>
              }
            />
          </div>

          <Field
            id="external-website"
            label="Website URL"
            hint="Where the button sends the business. Leave blank to show the product without a link."
            className="sm:col-span-2"
          >
            <input
              id="external-website"
              value={form.websiteUrl}
              onChange={(e) => set('websiteUrl', e.target.value)}
              placeholder="https://acme.example.com/mcom"
              className={cx(fieldInput, 'font-mono text-[11px]')}
            />
          </Field>

          <Field
            id="external-order"
            label="Sort order"
            hint="Lower numbers appear first on the dashboard tab."
          >
            <input
              id="external-order"
              type="number"
              min={0}
              value={form.sortOrder}
              onChange={(e) => set('sortOrder', e.target.value)}
              className={fieldInput}
            />
          </Field>
        </div>
        </Section>
      ) : null}

      {STEPS[step].key === 'how' ? (
      <Section
        title="How to use"
        description="Give businesses a short, ordered walkthrough of how to get value from this product. These steps appear inside an expandable “How to use it” panel on the card. You can add up to 20 steps."
        action={
          <button
            type="button"
            className={btn}
            onClick={addStep}
            disabled={form.steps.length >= 20}
          >
            <Plus className="h-3 w-3" /> Add step
          </button>
        }
      >
        <div className="space-y-3">
          {form.steps.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center">
              <p className="text-xs font-medium text-slate-600">No steps yet</p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Explain how a business gets started with this product.
              </p>
              <button type="button" className={`${btnPrimary} mt-3`} onClick={addStep}>
                <Plus className="h-3 w-3" /> Add the first step
              </button>
            </div>
          ) : (
            form.steps.map((step, index) => (
              <div key={index} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800">Step {index + 1}</p>
                  <button
                    type="button"
                    className={cx(btn, 'border-rose-300 text-rose-700 hover:bg-rose-50')}
                    onClick={() => removeStep(index)}
                  >
                    <Trash2 className="h-3 w-3" /> Remove
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    id={`external-step-${index}-title`}
                    label="Step title"
                    hint="A short action, e.g. 'Create your free account'."
                    error={
                      step.title.trim().length === 0
                        ? 'Add a short title for this step.'
                        : undefined
                    }
                  >
                    <input
                      id={`external-step-${index}-title`}
                      value={step.title}
                      onChange={(e) => updateStep(index, 'title', e.target.value)}
                      maxLength={200}
                      className={fieldInput}
                    />
                  </Field>
                  <Field
                    id={`external-step-${index}-description`}
                    label="Step description"
                    hint="What happens in this step, and anything the business should know."
                  >
                    <textarea
                      id={`external-step-${index}-description`}
                      value={step.description}
                      onChange={(e) => updateStep(index, 'description', e.target.value)}
                      rows={2}
                      maxLength={2000}
                      className={fieldInput}
                    />
                  </Field>
                </div>
              </div>
            ))
          )}
        </div>
      </Section>
      ) : null}

      {STEPS[step].key === 'audience' ? (
      <Section
        title="Who can see it"
        description="Choose whether every business gets this product, or only businesses that match a membership and/or access-pass rule. With “Specific business”, a business qualifies if it matches either group — you can set one group to All and narrow the other, or narrow both."
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <ChoiceCard
            selected={audienceScope === 'ALL'}
            onSelect={() => setAudienceScope('ALL')}
            title="All businesses"
            description="Every business sees this product on their External products tab."
            bullets={['No targeting needed', 'Admin is unaffected']}
          />
          <ChoiceCard
            selected={audienceScope === 'SPECIFIC'}
            onSelect={() => setAudienceScope('SPECIFIC')}
            title="Specific business"
            description="Only businesses that match the membership and access-pass rules below see it."
            bullets={['Match any one rule', 'Combine memberships and passes']}
          />
        </div>

        {audienceScope === 'SPECIFIC' ? (
          <div className="mt-3 space-y-3">
            {/* Memberships */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Memberships</p>
                  <p className="text-[10px] text-slate-500">
                    {membershipMode === 'ALL'
                      ? 'Any business with an active membership qualifies, on any plan and variant.'
                      : 'Pick exact plan + variant combinations (e.g. Gold · Pro). A business matches only when its current membership is one of them.'}
                  </p>
                </div>
                <div className="flex rounded-lg border border-slate-300 bg-white p-0.5">
                  {(
                    [
                      { value: 'ALL', label: 'All memberships' },
                      { value: 'SPECIFIC', label: 'Specific' },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setMembershipMode(option.value)}
                      className={cx(
                        'rounded-md px-2 py-1 text-[10px] font-bold transition-colors',
                        membershipMode === option.value
                          ? 'bg-orange-500 text-white'
                          : 'text-slate-600 hover:bg-slate-100',
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {membershipMode === 'SPECIFIC' ? (
                plansQuery.isLoading ? (
                  <Spinner label="Loading membership plans…" />
                ) : plans.length === 0 ? (
                  <p className="text-xs text-slate-500">No membership plans found.</p>
                ) : (
                  <div className="space-y-2">
                    {plans.map((plan: any) => {
                      const tiers = planTiers(plan);
                      const allSelected = tiers.every((tier) =>
                        variants.includes(`${plan.id}::${tier}`),
                      );
                      return (
                        <div
                          key={plan.id}
                          className="rounded-lg border border-slate-200 bg-white p-2.5"
                        >
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold text-slate-800">
                              {plan.name}
                            </p>
                            <button
                              type="button"
                              className={btn}
                              onClick={() => togglePlan(plan)}
                            >
                              {allSelected ? 'Clear all' : 'Select all'}
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {tiers.map((tier) => {
                              const key = `${plan.id}::${tier}`;
                              const selected = variants.includes(key);
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  onClick={() => toggleVariant(plan.id, tier)}
                                  aria-pressed={selected}
                                  className={cx(
                                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors',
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
                                    {selected ? '✓' : ''}
                                  </span>
                                  {tierLabel(tier)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    {variants.length === 0 ? (
                      <p className="text-[11px] font-medium text-rose-600">
                        Select at least one membership variant, or switch to “All memberships”.
                      </p>
                    ) : null}
                  </div>
                )
              ) : null}
            </div>

            {/* Access passes */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800">Access passes</p>
                  <p className="text-[10px] text-slate-500">
                    {accessPassMode === 'ALL'
                      ? 'Any business holding an active access pass qualifies.'
                      : 'Pick the access passes that qualify. A business matches while one of them is active.'}
                  </p>
                </div>
                <div className="flex rounded-lg border border-slate-300 bg-white p-0.5">
                  {(
                    [
                      { value: 'ALL', label: 'All access passes' },
                      { value: 'SPECIFIC', label: 'Specific' },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setAccessPassMode(option.value)}
                      className={cx(
                        'rounded-md px-2 py-1 text-[10px] font-bold transition-colors',
                        accessPassMode === option.value
                          ? 'bg-orange-500 text-white'
                          : 'text-slate-600 hover:bg-slate-100',
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {accessPassMode === 'SPECIFIC' ? (
                accessPlansQuery.isLoading ? (
                  <Spinner label="Loading access passes…" />
                ) : accessPlans.length === 0 ? (
                  <p className="text-xs text-slate-500">No access passes found.</p>
                ) : (
                  <div className="space-y-1.5">
                    {accessPlans.map((plan: any) => {
                      const selected = accessPassIds.includes(plan.id);
                      return (
                        <button
                          key={plan.id}
                          type="button"
                          onClick={() => toggleAccessPass(plan.id)}
                          aria-pressed={selected}
                          className={cx(
                            'flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                            selected
                              ? 'border-orange-400 bg-orange-50'
                              : 'border-slate-200 bg-white hover:bg-slate-50',
                          )}
                        >
                          <span
                            className={cx(
                              'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border',
                              selected
                                ? 'border-orange-600 bg-orange-600 text-white'
                                : 'border-slate-300 bg-white',
                            )}
                          >
                            {selected ? '✓' : ''}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[11px] font-semibold text-slate-800">
                              {plan.name}
                            </span>
                            <span className="block text-[10px] text-slate-500">
                              {plan.durationDays} days
                              {plan.price ? ` · £${plan.price}` : ''}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                    {accessPassIds.length === 0 ? (
                      <p className="text-[11px] font-medium text-rose-600">
                        Select at least one access pass, or switch to “All access passes”.
                      </p>
                    ) : null}
                  </div>
                )
              ) : null}
            </div>
          </div>
        ) : (
          <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500 ring-1 ring-inset ring-slate-200">
            Every business account will see this product. Switch to “Specific business” to
            target memberships or access passes.
          </p>
        )}
      </Section>
      ) : null}

      {STEPS[step].key === 'publish' ? (
        <div className="space-y-4">
          <Section
            title="Review"
            description="A final check of what you are about to save. Then choose “Save as draft” to keep it hidden while you finish, or “Save & publish” to make it visible to the audience you selected."
          >
            <div className="grid gap-x-6 sm:grid-cols-2">
              <div>
                <SummaryRow label="Title" value={form.title.trim() || '—'} />
                <SummaryRow label="Subtitle" value={form.subtitle.trim() || '—'} />
                <SummaryRow
                  label="Website"
                  value={
                    <span className="break-all font-mono text-[10px]">
                      {form.websiteUrl.trim() || 'No link'}
                    </span>
                  }
                />
              </div>
              <div>
                <SummaryRow label="Who can see it" value={audienceSummary} />
                <SummaryRow
                  label="How to use"
                  value={
                    form.steps.length > 0
                      ? `${form.steps.length} step${form.steps.length === 1 ? '' : 's'}`
                      : 'No steps'
                  }
                />
              </div>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-xs font-semibold text-slate-800">Save as draft</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                  Keeps the product hidden from businesses. Everything is saved, and you can
                  publish it later from the external products list.
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3">
                <p className="text-xs font-semibold text-emerald-900">Save &amp; publish</p>
                <p className="mt-0.5 text-[11px] leading-snug text-emerald-800">
                  Makes the card visible straight away to the audience selected in the previous
                  step. Double-check the targeting first.
                </p>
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
            type="button"
            className={btnPrimary}
            onClick={goNext}
            disabled={!stepValid(step)}
          >
            Next <ArrowRight className="h-3 w-3" />
          </button>
        ) : (
          <>
            <button
              type="button"
              className={btn}
              onClick={() => saveWith('DRAFT')}
              disabled={!canSubmit || !!savingAction}
            >
              {savingAction === 'DRAFT' ? 'Saving…' : 'Save as draft'}
            </button>
            <button
              type="button"
              className={btnPrimary}
              onClick={() => saveWith('PUBLISHED')}
              disabled={!canSubmit || !!savingAction}
            >
              <Save className="h-3 w-3" />
              {savingAction === 'PUBLISHED' ? 'Publishing…' : 'Save & publish'}
            </button>
          </>
        )}
      </div>
    </form>
  );
}

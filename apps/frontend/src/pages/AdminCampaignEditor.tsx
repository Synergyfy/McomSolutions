import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Megaphone, Plus, Save } from 'lucide-react';
import { ErrorNote, InfoTip, Section, Spinner, StatusBadge, cx } from '../components/local-affiliate/ui';
import { btn, btnPrimary } from '../components/admin/local-affiliate/styles';
import {
  useAdminAffiliateMutation,
  useAdminOffers,
  useAdminRewardRules,
} from '../services/local-affiliate/hooks';
import { localAffiliateAdminApi } from '../services/local-affiliate';

const fieldInput =
  'block w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-200';
const fieldLabel = 'text-[11px] font-semibold text-slate-700';

type SaveMode = 'DRAFT' | 'PUBLISH';

function Field({
  id,
  label,
  hint,
  description,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  description?: string;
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
      {description ? (
        <p className="mt-1 text-[10px] leading-snug text-slate-500">{description}</p>
      ) : null}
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

export default function AdminCampaignEditor() {
  const navigate = useNavigate();
  const rules = useAdminRewardRules();
  const offers = useAdminOffers({ limit: 100 });

  const [error, setError] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState<SaveMode | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    startsAt: '',
    endsAt: '',
    rewardCapUnits: '',
    defaultRewardRuleId: '',
    offerIds: [] as string[],
  });

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const toggleOffer = (id: string) =>
    setForm((current) => ({
      ...current,
      offerIds: current.offerIds.includes(id)
        ? current.offerIds.filter((offerId) => offerId !== id)
        : [...current.offerIds, id],
    }));

  const createCampaign = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.createCampaign(body),
  );

  const nameError =
    form.name.trim().length > 0 && form.name.trim().length < 3
      ? 'Use at least 3 characters.'
      : null;
  const scheduleError =
    form.startsAt && form.endsAt && form.endsAt < form.startsAt
      ? 'The end date must be on or after the start date.'
      : null;
  const canSubmit =
    form.name.trim().length >= 3 && !scheduleError && !createCampaign.isPending;

  const saveWith = async (mode: SaveMode) => {
    if (!canSubmit) return;
    setError(null);
    setSavingAction(mode);

    const status =
      mode === 'DRAFT'
        ? 'DRAFT'
        : form.startsAt && new Date(form.startsAt).getTime() > Date.now()
          ? 'SCHEDULED'
          : 'ACTIVE';

    try {
      await createCampaign.mutateAsync({
        name: form.name.trim(),
        ...(form.description.trim() ? { description: form.description.trim() } : {}),
        status,
        ...(form.startsAt ? { startsAt: form.startsAt } : {}),
        ...(form.endsAt ? { endsAt: form.endsAt } : {}),
        ...(form.rewardCapUnits ? { rewardCapUnits: Number(form.rewardCapUnits) } : {}),
        rewardCapUnit: 'POINTS',
        ...(form.defaultRewardRuleId ? { defaultRewardRuleId: form.defaultRewardRuleId } : {}),
        ...(form.offerIds.length ? { offerIds: form.offerIds } : {}),
      });
      navigate('/admin/affiliate-offers?tab=campaigns');
    } catch (e: any) {
      setError(errorText(e, 'Could not create the campaign.'));
      setSavingAction(null);
    }
  };

  const linkClickRules = (rules.data?.data ?? []).filter(
    (rule: any) => rule.qualifyingEvent === 'LINK_CLICK',
  );
  const offerRows = offers.data?.data ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            to="/admin/affiliate-offers?tab=campaigns"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to campaigns
          </Link>
          <h2 className="mt-1 flex items-center gap-2 text-base font-semibold text-slate-900">
            <Megaphone className="h-4 w-4 text-orange-600" />
            New campaign
          </h2>
          <p className="mt-0.5 max-w-2xl text-xs text-slate-500">
            A campaign groups offers with shared dates, reward caps and a default reward rule.
            Fill in what you know — you can keep it as a draft and finish later.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btn}
            onClick={() => navigate('/admin/affiliate-offers?tab=campaigns')}
            disabled={createCampaign.isPending}
          >
            Cancel
          </button>
        </div>
      </div>

      {error ? <ErrorNote message={error} /> : null}

      <Section
        title="Campaign basics"
        description="Name the campaign and decide how it should start. The description is for your team and does not appear to affiliates."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="campaign-name"
            label="Campaign name"
            hint="A short internal name that makes this campaign easy to find, e.g. 'Black Friday 2026' or 'Summer high-street push'."
            description="Required. Minimum 3 characters."
            error={nameError ?? undefined}
            className="sm:col-span-2"
          >
            <input
              id="campaign-name"
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Black Friday 2026"
              className={fieldInput}
            />
          </Field>

          <Field
            id="campaign-description"
            label="Description"
            hint="Optional notes for your team: the goal of the campaign, the audience, or any internal instructions."
            description="Not shown to affiliates or customers."
            className="sm:col-span-2"
          >
            <textarea
              id="campaign-description"
              value={form.description}
              onChange={(e) => set('description', e.target.value)}
              rows={2}
              placeholder="Seasonal push for high-street offers — 20% extra budget this month."
              className={fieldInput}
            />
          </Field>
        </div>
      </Section>

      <Section
        title="Schedule (optional)"
        description="Leave the dates blank to start the campaign as soon as it is published. If you set a future start date, Save & publish schedules it automatically."
      >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="campaign-starts"
              label="Starts"
              hint="The first day the campaign can run. Required for a scheduled campaign."
              description="The campaign becomes active automatically on this date."
              error={scheduleError ?? undefined}
            >
              <input
                id="campaign-starts"
                type="date"
                value={form.startsAt}
                onChange={(e) => set('startsAt', e.target.value)}
                className={fieldInput}
              />
            </Field>

            <Field
              id="campaign-ends"
              label="Ends"
              hint="The last day the campaign can run. After this date its offers stop being promoted."
              description="Optional. Leave blank for no end date."
            >
              <input
                id="campaign-ends"
                type="date"
                value={form.endsAt}
                onChange={(e) => set('endsAt', e.target.value)}
                className={fieldInput}
              />
            </Field>
          </div>

          <div className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500 ring-1 ring-inset ring-slate-200">
            <CalendarDays className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-slate-400" />
            <span>
              Dates are inclusive. The campaign stops automatically after the end date.
            </span>
          </div>
        </Section>

      <Section
        title="Reward rule and maximum points"
        description="Choose a default reward rule for the campaign and, if you want, cap the total points it can pay out. Individual offers can still override the rule."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            id="campaign-rule"
            label="Default reward rule"
            hint="The reward affiliates earn for offers in this campaign that do not set their own rule. Only link-click rules can be used here."
            description="Optional. Choose None to leave each offer to its own rule."
            className="sm:col-span-2"
          >
            <select
              id="campaign-rule"
              value={form.defaultRewardRuleId}
              onChange={(e) => set('defaultRewardRuleId', e.target.value)}
              className={fieldInput}
            >
              <option value="">None — use each offer’s own rule</option>
              {linkClickRules.map((rule: any) => (
                <option key={rule.id} value={rule.id}>
                  v{rule.version} · {rule.name}
                </option>
              ))}
            </select>
          </Field>

          <Field
            id="campaign-cap"
            label="Maximum points"
            hint="The total points this campaign is allowed to pay out. Leave blank for no limit."
            description="When the limit is reached, no further rewards are issued and the campaign pauses automatically."
            className="sm:col-span-2"
          >
            <input
              id="campaign-cap"
              type="number"
              min={0}
              value={form.rewardCapUnits}
              onChange={(e) => set('rewardCapUnits', e.target.value)}
              placeholder="100000"
              className={fieldInput}
            />
          </Field>
        </div>
      </Section>

      <Section
        title="Offers in this campaign"
        description="Pick the offers that belong to this campaign. You can add or remove offers later."
        action={
          <Link
            to="/admin/affiliate-offers/new"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 hover:text-orange-900"
          >
            <Plus className="h-3 w-3" /> New offer
          </Link>
        }
      >
        {offers.isLoading ? (
          <Spinner label="Loading offers…" />
        ) : offerRows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center">
            <p className="text-xs font-medium text-slate-600">No offers yet</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Create an offer first, then come back to add it to this campaign.
            </p>
            <Link to="/admin/affiliate-offers/new" className={`${btnPrimary} mt-3`}>
              <Plus className="h-3 w-3" /> Create an offer
            </Link>
          </div>
        ) : (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {offerRows.map((offer: any) => {
              const selected = form.offerIds.includes(offer.id);
              return (
                <button
                  key={offer.id}
                  type="button"
                  onClick={() => toggleOffer(offer.id)}
                  aria-pressed={selected}
                  className={cx(
                    'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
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
                      {offer.title}
                    </span>
                    <span className="block text-[10px] text-slate-500">
                      {(offer.type ?? 'EXTERNAL').toLowerCase()} · {offer.status?.toLowerCase()}
                    </span>
                  </span>
                  <StatusBadge status={offer.status} />
                </button>
              );
            })}
          </div>
        )}
        {form.offerIds.length > 0 ? (
          <p className="mt-2 text-[11px] text-slate-500">
            {form.offerIds.length} offer{form.offerIds.length === 1 ? '' : 's'} selected.
          </p>
        ) : null}
      </Section>

      <div className="flex flex-wrap items-center justify-end gap-2 pb-4">
        <p className="mr-auto text-[11px] text-slate-500">
          {form.startsAt && new Date(form.startsAt).getTime() > Date.now()
            ? 'Save & publish schedules this campaign to start automatically on its start date.'
            : 'Save & publish makes this campaign active immediately.'}
        </p>
        <button
          type="button"
          className={btn}
          onClick={() => navigate('/admin/affiliate-offers?tab=campaigns')}
          disabled={!!savingAction}
        >
          Cancel
        </button>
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
          onClick={() => saveWith('PUBLISH')}
          disabled={!canSubmit || !!savingAction}
        >
          <Save className="h-3 w-3" />
          {savingAction === 'PUBLISH' ? 'Publishing…' : 'Save & publish'}
        </button>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Ban,
  CheckCircle2,
  ExternalLink,
  ImageIcon,
  PauseCircle,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  Ticket,
  XCircle,
} from 'lucide-react';
import {
  EmptyState,
  ErrorNote,
  Section,
  Spinner,
  StatusBadge,
  formatDate,
  formatMoneyMinor,
  formatPoints,
} from '../../local-affiliate/ui';
import {
  useAdminAffiliateDetail,
  useAdminAffiliateMutation,
  useAdminAffiliateOverview,
  useAdminAffiliates,
  useAdminCampaigns,
  useAdminConversions,
  useAdminOffers,
  useAdminReconciliation,
  useAdminRedemptionOffers,
  useAdminRewardRedemptions,
  useAdminRewardRules,
} from '../../../services/local-affiliate/hooks';
import type {
  RedemptionFulfillment,
} from '../../../services/local-affiliate';
import { localAffiliateAdminApi } from '../../../services/local-affiliate';
import { btn, btnDanger, btnPrimary, input, label } from './styles';
import { Modal, Tabs } from './primitives';

function errorText(error: any, fallback: string): string {
  const data = error?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length) return data.errors.join(', ');
  if (typeof data?.message === 'string') return data.message;
  if (typeof data?.message === 'object' && data.message?.message) return String(data.message.message);
  return fallback;
}

function hostLabel(url?: string | null): string {
  if (!url) return '—';
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

// ── 1. Affiliates ────────────────────────────────────────────────────────

export function LocalAffiliatesAdminPanel() {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const list = useAdminAffiliates({ limit: 25, status: status || undefined, search: search || undefined });
  const setStatusMutation = useAdminAffiliateMutation(
    ({ id, action, reason }: { id: string; action: 'suspend' | 'reinstate' | 'close'; reason?: string }) =>
      localAffiliateAdminApi.setAffiliateStatus(id, action, reason),
  );

  return (
    <div className="space-y-4">
      <Section
        title="Local Affiliates"
        description="Consumer affiliate profiles. Each row is an existing CHS identity — never a second account."
        action={
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code, name or email"
              className="min-h-9 w-52 rounded-lg border border-slate-300 px-2.5 text-xs"
            />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="min-h-9 rounded-lg border border-slate-300 px-2 text-xs"
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PENDING">Pending</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>
        }
      >
        {list.isLoading ? (
          <Spinner />
        ) : (list.data?.data.length ?? 0) === 0 ? (
          <EmptyState title="No affiliates match this filter" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2">Code</th>
                  <th className="py-2">Name</th>
                  <th className="py-2">Email</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Links</th>
                  <th className="py-2">Created</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.data!.data.map((a: any) => (
                  <tr key={a.id}>
                    <td className="py-2 font-mono text-[11px]">{a.affiliateCode}</td>
                    <td className="py-2">{a.displayName || `${a.user?.firstName ?? ''} ${a.user?.lastName ?? ''}`.trim() || '—'}</td>
                    <td className="py-2 text-slate-600">{a.user?.email}</td>
                    <td className="py-2"><StatusBadge status={a.status} /></td>
                    <td className="py-2 tabular-nums">{a._count?.trackingLinks ?? 0}</td>
                    <td className="py-2 text-slate-500">{formatDate(a.createdAt)}</td>
                    <td className="py-2">
                      <div className="flex justify-end gap-1.5">
                        <button className={btn} onClick={() => setSelected(a.id)}>View</button>
                        {a.status === 'SUSPENDED' ? (
                          <button
                            className={btn}
                            onClick={() =>
                              setStatusMutation.mutate({ id: a.id, action: 'reinstate' })
                            }
                          >
                            Reinstate
                          </button>
                        ) : (
                          <button
                            className={btn}
                            onClick={() =>
                              setStatusMutation.mutate({ id: a.id, action: 'suspend', reason: 'Suspended from admin' })
                            }
                          >
                            Suspend
                          </button>
                        )}
                        {a.status !== 'CLOSED' ? (
                          <button
                            className={btnDanger}
                            onClick={() => {
                              if (window.confirm('Close this affiliate account? This cannot be undone from the UI.')) {
                                setStatusMutation.mutate({ id: a.id, action: 'close' });
                              }
                            }}
                          >
                            Close
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {selected ? <AffiliateDetail id={selected} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}

function AffiliateDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const detail = useAdminAffiliateDetail(id);
  const data = detail.data?.data;

  return (
    <Section
      title="Affiliate detail"
      action={<button className={btn} onClick={onClose}>Close</button>}
    >
      {detail.isLoading || !data ? (
        <Spinner />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <p className="text-[10px] uppercase text-slate-500">Code</p>
              <p className="font-mono text-xs">{data.profile.affiliateCode}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-500">Status</p>
              <StatusBadge status={data.profile.status} />
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-500">Available points</p>
              <p className="text-xs font-semibold">{formatPoints(data.balances.available)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-500">Pending points</p>
              <p className="text-xs font-semibold">{formatPoints(data.balances.pending)}</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <p className="text-[10px] uppercase text-slate-500">Email</p>
              <p className="truncate text-xs text-slate-700">{data.profile.user?.email ?? '—'}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-500">CHS role</p>
              <p className="text-xs">{data.profile.user?.role ?? '—'}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-500">Card</p>
              <p className="text-xs">
                {data.profile.cards?.length
                  ? data.profile.cards.map((c: any) => `${c.provider}: ${c.status}`).join(', ')
                  : 'none'}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase text-slate-500">Tracking links</p>
              <p className="text-xs tabular-nums">{data.profile._count?.trackingLinks ?? 0}</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-[10px] uppercase text-slate-500">Recent ledger</p>
              <div className="divide-y divide-slate-100">
                {data.ledger.slice(0, 8).map((row: any) => (
                  <div key={row.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                    <span className="truncate">{row.description}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums">{formatPoints(row.units)}</span>
                      <StatusBadge status={row.status} />
                    </span>
                  </div>
                ))}
                {data.ledger.length === 0 ? <p className="py-2 text-xs text-slate-500">No ledger entries.</p> : null}
              </div>
            </div>

            <div>
              <p className="mb-1 text-[10px] uppercase text-slate-500">Recent conversions</p>
              <div className="divide-y divide-slate-100">
                {(data.conversions ?? []).slice(0, 8).map((row: any) => (
                  <div key={row.id} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                    <span className="truncate">
                      {row.eventType.replaceAll('_', ' ').toLowerCase()}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums text-slate-600">
                        {formatMoneyMinor(row.amountMinor, row.currency)}
                      </span>
                      <StatusBadge status={row.status} />
                    </span>
                  </div>
                ))}
                {(data.conversions ?? []).length === 0 ? (
                  <p className="py-2 text-xs text-slate-500">No conversions yet.</p>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

// ── 2. Offers & campaigns ────────────────────────────────────────────────

export function AffiliateOffersAdminPanel() {
  const offers = useAdminOffers({ limit: 25 });
  const campaigns = useAdminCampaigns();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'offers' | 'campaigns'>('offers');
  const [creatingCampaign, setCreatingCampaign] = useState(false);

  const approve = useAdminAffiliateMutation((id: string) => localAffiliateAdminApi.approveOffer(id));
  const pause = useAdminAffiliateMutation((id: string) => localAffiliateAdminApi.pauseOffer(id));
  const end = useAdminAffiliateMutation((id: string) => localAffiliateAdminApi.endOffer(id));
  const pauseCampaign = useAdminAffiliateMutation((id: string) => localAffiliateAdminApi.pauseCampaign(id));
  const endCampaign = useAdminAffiliateMutation((id: string) => localAffiliateAdminApi.endCampaign(id));

  const offerRows = offers.data?.data ?? [];

  return (
    <div className="space-y-4">
      <Tabs
        value={tab}
        onChange={(id) => setTab(id as 'offers' | 'campaigns')}
        tabs={[
          { id: 'offers', label: 'Offers', count: offers.data?.total ?? offerRows.length },
          { id: 'campaigns', label: 'Campaigns', count: campaigns.data?.data.length ?? 0 },
        ]}
      />

      {tab === 'offers' ? (
        <Section
          title="Offers"
          description="Create an external offer by pasting a link from MCOM Mall. Only ACTIVE offers appear in the marketplace, and every affiliate gets their own tracked share link."
          action={
            <div className="flex flex-wrap gap-2">
              <button className={btn} onClick={() => offers.refetch()}>
                <RefreshCw className="h-3 w-3" /> Refresh
              </button>
              <button
                className={btnPrimary}
                onClick={() => navigate('/admin/affiliate-offers/new')}
              >
                <Plus className="h-3 w-3" /> New offer
              </button>
            </div>
          }
        >
          {offers.isLoading ? (
            <Spinner />
          ) : offerRows.length === 0 ? (
            <EmptyState
              title="No offers yet"
              description="Create the first offer to make it available to affiliates once approved."
              action={
                <button
                  className={btnPrimary}
                  onClick={() => navigate('/admin/affiliate-offers/new')}
                >
                  <Plus className="h-3 w-3" /> New offer
                </button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2">Title</th>
                    <th className="py-2">Type</th>
                    <th className="py-2">Offer link</th>
                    <th className="py-2">Affiliate links</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {offerRows.map((o: any) => (
                    <tr key={o.id}>
                      <td className="py-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50">
                            {o.imageUrl ? (
                              <img
                                src={o.imageUrl}
                                alt=""
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <ImageIcon className="h-4 w-4 text-slate-300" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-800">{o.title}</p>
                            {o.description ? (
                              <p className="max-w-[18rem] truncate text-[11px] text-slate-500">
                                {o.description}
                              </p>
                            ) : (
                              <p className="text-[11px] text-amber-600">No description</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-2 text-[10px] text-slate-500">
                        {(o.type ?? 'EXTERNAL').toLowerCase()}
                      </td>
                      <td className="max-w-[16rem] truncate py-2 text-slate-600" title={o.destinationUrl}>
                        {hostLabel(o.destinationUrl)}
                      </td>
                      <td className="py-2 tabular-nums">{o._count?.trackingLinks ?? 0}</td>
                      <td className="py-2"><StatusBadge status={o.status} /></td>
                      <td className="py-2">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            className={btn}
                            onClick={() => navigate(`/admin/affiliate-offers/${o.id}/edit`)}
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          {o.status !== 'ACTIVE' ? (
                            <button className={btnPrimary} onClick={() => approve.mutate(o.id)}>
                              <CheckCircle2 className="h-3 w-3" /> Approve
                            </button>
                          ) : (
                            <button className={btn} onClick={() => pause.mutate(o.id)}>
                              <XCircle className="h-3 w-3" /> Pause
                            </button>
                          )}
                          {o.status !== 'ENDED' ? (
                            <button className={btnDanger} onClick={() => end.mutate(o.id)}>
                              <Ban className="h-3 w-3" /> End
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      ) : (
        <Section
          title="Campaigns"
          description="A campaign groups offers with shared dates, caps and eligibility."
          action={
            <div className="flex flex-wrap gap-2">
              <button className={btn} onClick={() => campaigns.refetch()}>
                <RefreshCw className="h-3 w-3" /> Refresh
              </button>
              <button className={btnPrimary} onClick={() => setCreatingCampaign(true)}>
                <Plus className="h-3 w-3" /> New campaign
              </button>
            </div>
          }
        >
          {campaigns.isLoading ? (
            <Spinner />
          ) : (campaigns.data?.data.length ?? 0) === 0 ? (
            <EmptyState
              title="No campaigns yet"
              action={
                <button className={btnPrimary} onClick={() => setCreatingCampaign(true)}>
                  <Plus className="h-3 w-3" /> New campaign
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {campaigns.data!.data.map((c: any) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                  <div>
                    <p className="font-medium text-slate-900">{c.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {c.code} · {c._count?.offers ?? 0} offers · cap{' '}
                      {c.rewardCapUnits ? formatPoints(c.rewardCapUnits) : 'none'} · issued{' '}
                      {formatPoints(c.budgetUnitsIssued)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={c.status} />
                    {c.status !== 'ENDED' ? (
                      <>
                        <button className={btn} onClick={() => pauseCampaign.mutate(c.id)}>Pause</button>
                        <button className={btnDanger} onClick={() => endCampaign.mutate(c.id)}>End</button>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      {creatingCampaign ? (
        <Modal
          title="Create a campaign"
          description="A campaign groups offers with shared dates, caps and eligibility."
          wide
          onClose={() => setCreatingCampaign(false)}
        >
          <CreateCampaignForm onClose={() => setCreatingCampaign(false)} onDone={() => setCreatingCampaign(false)} />
        </Modal>
      ) : null}
    </div>
  );
}

function CreateCampaignForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const rules = useAdminRewardRules();
  const offers = useAdminOffers({ limit: 100 });
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    status: 'DRAFT',
    startsAt: '',
    endsAt: '',
    rewardCapUnits: '',
    rewardCapUnit: 'POINTS',
    defaultRewardRuleId: '',
    defaultAttributionWindowDays: '30',
    offerIds: [] as string[],
  });

  const createCampaign = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.createCampaign(body),
  );

  const submitCampaign = async () => {
    setError(null);
    try {
      await createCampaign.mutateAsync({
        name: form.name.trim(),
        ...(form.description ? { description: form.description } : {}),
        status: form.status,
        ...(form.startsAt ? { startsAt: form.startsAt } : {}),
        ...(form.endsAt ? { endsAt: form.endsAt } : {}),
        ...(form.rewardCapUnits ? { rewardCapUnits: Number(form.rewardCapUnits) } : {}),
        rewardCapUnit: form.rewardCapUnit,
        ...(form.defaultRewardRuleId ? { defaultRewardRuleId: form.defaultRewardRuleId } : {}),
        ...(form.defaultAttributionWindowDays
          ? { defaultAttributionWindowDays: Number(form.defaultAttributionWindowDays) }
          : {}),
        ...(form.offerIds.length ? { offerIds: form.offerIds } : {}),
      });
      onDone();
    } catch (e: any) {
      setError(errorText(e, 'Could not create the campaign.'));
    }
  };

  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={`${label} sm:col-span-2`}>
          Campaign name
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Black Friday 2026"
            className={input}
          />
        </label>
        <label className={label}>
          Status
          <select
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
            className={input}
          >
            {['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'ENDED'].map((s) => (
              <option key={s} value={s}>{s.toLowerCase()}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Starts
          <input type="date" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} className={input} />
        </label>
        <label className={label}>
          Ends
          <input type="date" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} className={input} />
        </label>
        <label className={label}>
          Default reward rule (optional)
          <select
            value={form.defaultRewardRuleId}
            onChange={(e) => setForm({ ...form, defaultRewardRuleId: e.target.value })}
            className={input}
          >
            <option value="">None</option>
            {(rules.data?.data ?? [])
              .filter((r: any) => r.qualifyingEvent === 'LINK_CLICK')
              .map((r: any) => (
                <option key={r.id} value={r.id}>v{r.version} · {r.name}</option>
              ))}
          </select>
        </label>
        <label className={label}>
          Reward cap (units)
          <input
            type="number"
            value={form.rewardCapUnits}
            onChange={(e) => setForm({ ...form, rewardCapUnits: e.target.value })}
            placeholder="100000"
            className={input}
          />
        </label>
        <label className={label}>
          Cap unit
          <select
            value={form.rewardCapUnit}
            onChange={(e) => setForm({ ...form, rewardCapUnit: e.target.value })}
            className={input}
          >
            <option value="POINTS">Points</option>
            <option value="CREDIT">Credit</option>
          </select>
        </label>
        <label className={label}>
          Attribution window (days)
          <input
            type="number"
            value={form.defaultAttributionWindowDays}
            onChange={(e) => setForm({ ...form, defaultAttributionWindowDays: e.target.value })}
            className={input}
          />
        </label>
        <label className={`${label} sm:col-span-3`}>
          Description (optional)
          <textarea
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className={input}
          />
        </label>
      </div>

      <div className="mt-3">
        <p className="text-[10px] uppercase tracking-wide text-slate-500">Offers in this campaign</p>
        {(offers.data?.data.length ?? 0) === 0 ? (
          <p className="mt-1 text-[11px] text-slate-500">Create an offer first.</p>
        ) : (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {(offers.data?.data ?? []).map((o: any) => (
              <label key={o.id} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-700">
                <input
                  type="checkbox"
                  checked={form.offerIds.includes(o.id)}
                  onChange={() =>
                    setForm((f) => ({
                      ...f,
                      offerIds: f.offerIds.includes(o.id)
                        ? f.offerIds.filter((id) => id !== o.id)
                        : [...f.offerIds, o.id],
                    }))
                  }
                />
                {o.title}
              </label>
            ))}
          </div>
        )}
      </div>

      {error ? <div className="mt-2"><ErrorNote message={error} /></div> : null}

      <div className="mt-4 flex justify-end gap-2">
        <button className={btn} onClick={onClose} disabled={createCampaign.isPending}>Cancel</button>
        <button
          className={btnPrimary}
          onClick={submitCampaign}
          disabled={createCampaign.isPending || !form.name.trim()}
        >
          <Plus className="h-3 w-3" /> Create campaign
        </button>
      </div>
    </div>
  );
}

// ── 3. Rewards ───────────────────────────────────────────────────────────

const FULFILLMENT_LABELS: Record<RedemptionFulfillment, string> = {
  EXTERNAL_LINK: 'Link + steps',
  COUPON_CODE: 'Coupon code',
  ACCESS_PASS_CODE: 'Access pass code',
  DISCOUNT_LINK: 'Discount link',
};

export function AffiliateRewardsAdminPanel() {
  const navigate = useNavigate();
  const rules = useAdminRewardRules();
  const conversions = useAdminConversions({ limit: 25 });
  const offers = useAdminRedemptionOffers({ limit: 50 });
  const redemptions = useAdminRewardRedemptions({ limit: 25 });

  const [tab, setTab] = useState<'rules' | 'conversions' | 'offers' | 'redemptions'>(
    'rules',
  );
  const [creatingRule, setCreatingRule] = useState(false);

  const activateOffer = useAdminAffiliateMutation((id: string) =>
    localAffiliateAdminApi.activateRedemptionOffer(id),
  );
  const pauseOffer = useAdminAffiliateMutation((id: string) =>
    localAffiliateAdminApi.pauseRedemptionOffer(id),
  );
  const endOffer = useAdminAffiliateMutation((id: string) =>
    localAffiliateAdminApi.endRedemptionOffer(id),
  );

  const offerRows = offers.data?.data ?? [];
  const redemptionRows = redemptions.data?.data ?? [];

  return (
    <div className="space-y-4">
      <Tabs
        value={tab}
        onChange={(id) =>
          setTab(id as 'rules' | 'conversions' | 'offers' | 'redemptions')
        }
        tabs={[
          { id: 'rules', label: 'Reward rules', count: rules.data?.data.length ?? 0 },
          { id: 'conversions', label: 'Conversions', count: conversions.data?.total ?? 0 },
          { id: 'offers', label: 'Offers', count: offers.data?.total ?? 0 },
          {
            id: 'redemptions',
            label: 'Redemptions',
            count: redemptions.data?.total ?? 0,
          },
        ]}
      />

      {tab === 'rules' ? (
        <Section
          title="Reward rules"
          description="Only link-click point rules can be created right now. Older versions remain visible so history is never rewritten."
          action={
            <button className={btnPrimary} onClick={() => setCreatingRule(true)}>
              <Plus className="h-3 w-3" /> Publish rule
            </button>
          }
        >
          {rules.isLoading ? (
            <Spinner />
          ) : (rules.data?.data.length ?? 0) === 0 ? (
            <EmptyState
              title="No reward rules yet"
              description="Publish a link-click rule to start paying points for tracked clicks."
              action={
                <button className={btnPrimary} onClick={() => setCreatingRule(true)}>
                  <Plus className="h-3 w-3" /> Publish rule
                </button>
              }
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {rules.data!.data.map((r: any) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-slate-900">
                      v{r.version} · {r.name}
                      {r.isCurrent ? (
                        <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          current
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {r.qualifyingEvent.replaceAll('_', ' ').toLowerCase()} ·{' '}
                      {r.rewardType.toLowerCase()} · {r.calculation.toLowerCase()} ·{' '}
                      {r.approvalMode.replaceAll('_', ' ').toLowerCase()} · expiry{' '}
                      {r.expiryDays ?? 'never'}
                    </p>
                  </div>
                  <span className="tabular-nums font-medium text-slate-700">
                    {r.qualifyingEvent === 'LINK_CLICK' && r.calculation === 'FIXED'
                      ? `${formatPoints(r.fixedUnits)} points / click`
                      : r.calculation === 'FIXED'
                        ? `${formatPoints(r.fixedUnits)} ${String(r.unit).toLowerCase()}`
                        : `${Number(r.percentage)}% → ${formatPoints(r.pointsPerCurrencyUnit)} pts/£1`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Section>
      ) : null}

      {tab === 'conversions' ? <ConversionsTable conversions={conversions} /> : null}

      {tab === 'offers' ? (
        <Section
          title="Reward offers"
          description="What affiliates can spend points on: a link with steps, a generated coupon or access-pass code, or a discounted purchase link."
          action={
            <button
              className={btnPrimary}
              onClick={() => navigate('/admin/affiliate-rewards/new')}
            >
              <Plus className="h-3 w-3" /> New offer
            </button>
          }
        >
          {offers.isLoading ? (
            <Spinner />
          ) : offerRows.length === 0 ? (
            <EmptyState
              title="No reward offers yet"
              description="Create something affiliates can redeem their points for."
              action={
                <button
                  className={btnPrimary}
                  onClick={() => navigate('/admin/affiliate-rewards/new')}
                >
                  <Plus className="h-3 w-3" /> New offer
                </button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2">Offer</th>
                    <th className="py-2">Type</th>
                    <th className="py-2">Cost</th>
                    <th className="py-2">Redeemed</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {offerRows.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2">
                        <div className="flex items-center gap-2">
                          <span className="flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50">
                            {o.imageUrl ? (
                              <img
                                src={o.imageUrl}
                                alt=""
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <Ticket className="h-4 w-4 text-slate-300" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-800">{o.title}</p>
                            {o.subtitle ? (
                              <p className="max-w-[18rem] truncate text-[11px] text-slate-500">
                                {o.subtitle}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="py-2 text-[11px] text-slate-600">
                        {FULFILLMENT_LABELS[o.fulfillmentType] ?? o.fulfillmentType}
                        {o.discountPercent ? (
                          <span className="ml-1 text-slate-400">
                            · {o.discountPercent}% off
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 tabular-nums text-slate-700">
                        {formatPoints(o.pointsCost)} pts
                      </td>
                      <td className="py-2 tabular-nums">{o._count?.redemptions ?? o.redemptionCount}</td>
                      <td className="py-2">
                        <StatusBadge status={o.status} />
                      </td>
                      <td className="py-2">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            className={btn}
                            onClick={() => navigate(`/admin/affiliate-rewards/${o.id}/edit`)}
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                          {o.status !== 'ACTIVE' ? (
                            <button className={btnPrimary} onClick={() => activateOffer.mutate(o.id)}>
                              <CheckCircle2 className="h-3 w-3" /> Activate
                            </button>
                          ) : (
                            <button className={btn} onClick={() => pauseOffer.mutate(o.id)}>
                              <PauseCircle className="h-3 w-3" /> Pause
                            </button>
                          )}
                          {o.status !== 'ENDED' ? (
                            <button className={btnDanger} onClick={() => endOffer.mutate(o.id)}>
                              <Ban className="h-3 w-3" /> End
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      ) : null}

      {tab === 'redemptions' ? (
        <Section
          title="Redemptions"
          description="Every time an affiliate spends points on a reward offer."
          action={
            <button className={btn} onClick={() => redemptions.refetch()}>
              <RefreshCw className="h-3 w-3" /> Refresh
            </button>
          }
        >
          {redemptions.isLoading ? (
            <Spinner />
          ) : redemptionRows.length === 0 ? (
            <EmptyState title="No redemptions yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-2">Date</th>
                    <th className="py-2">Affiliate</th>
                    <th className="py-2">Offer</th>
                    <th className="py-2">Points</th>
                    <th className="py-2">Fulfilment</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {redemptionRows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 text-slate-500">{formatDate(r.createdAt)}</td>
                      <td className="py-2">
                        <p className="font-mono text-[11px]">
                          {r.localAffiliate?.affiliateCode ?? '—'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {r.localAffiliate?.displayName ??
                            r.localAffiliate?.user?.email ??
                            '—'}
                        </p>
                      </td>
                      <td className="py-2 text-slate-700">{r.offer?.title ?? '—'}</td>
                      <td className="py-2 tabular-nums">{formatPoints(r.unitsSpent)}</td>
                      <td className="py-2 text-[11px] text-slate-600">
                        {r.code ? (
                          <span className="font-mono font-semibold">{r.code}</span>
                        ) : r.redemptionUrl ? (
                          <a
                            href={r.redemptionUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-orange-700 hover:underline"
                          >
                            Open link <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2">
                        <StatusBadge status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      ) : null}

      {creatingRule ? (
        <Modal
          title="Publish a link-click rule"
          description="Each tracked click on an offer using this rule earns a fixed number of points. Rules are versioned and immutable."
          onClose={() => setCreatingRule(false)}
        >
          <CreateRewardRuleForm
            onClose={() => setCreatingRule(false)}
            onDone={() => setCreatingRule(false)}
          />
        </Modal>
      ) : null}
    </div>
  );
}

function ConversionsTable({
  conversions,
}: {
  conversions: ReturnType<typeof useAdminConversions>;
}) {
  const [attributingId, setAttributingId] = useState<string | null>(null);
  const [trackingCode, setTrackingCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const approveConversion = useAdminAffiliateMutation((id: string) =>
    localAffiliateAdminApi.approveConversion(id, 'Approved by admin'),
  );
  const rejectConversion = useAdminAffiliateMutation((id: string) =>
    localAffiliateAdminApi.rejectConversion(id, 'NOT_ELIGIBLE', 'Rejected by admin'),
  );
  const reverseConversion = useAdminAffiliateMutation((id: string) =>
    localAffiliateAdminApi.reverseConversion(id, 'REFUNDED'),
  );
  const attributeConversion = useAdminAffiliateMutation(
    ({ id, code }: { id: string; code: string }) =>
      localAffiliateAdminApi.attributeConversion(id, code, 'Matched manually by admin'),
  );

  const submitAttribute = async (conversionId: string) => {
    if (!trackingCode.trim()) return;
    setError(null);
    try {
      await attributeConversion.mutateAsync({ id: conversionId, code: trackingCode.trim() });
      setAttributingId(null);
      setTrackingCode('');
    } catch (e: any) {
      setError(errorText(e, 'Could not attribute the conversion.'));
    }
  };

  return (
    <Section
      title="Conversions"
      description="Conversions awaiting a decision. Unmatched rows can be attributed by tracking code."
      action={
        <button className={btn} onClick={() => conversions.refetch()}>
          <RefreshCw className="h-3 w-3" /> Refresh
        </button>
      }
    >
      {error ? <div className="mb-2"><ErrorNote message={error} /></div> : null}
      {conversions.isLoading ? (
        <Spinner />
      ) : (conversions.data?.data.length ?? 0) === 0 ? (
        <EmptyState title="No conversions yet" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-2">Event</th>
                <th className="py-2">Amount</th>
                <th className="py-2">Affiliate</th>
                <th className="py-2">Status</th>
                <th className="py-2">Reward</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {conversions.data!.data.map((c: any) => (
                <tr key={c.id}>
                  <td className="py-2">{c.eventType.replaceAll('_', ' ').toLowerCase()}</td>
                  <td className="py-2 tabular-nums">{formatMoneyMinor(c.amountMinor, c.currency)}</td>
                  <td className="py-2 font-mono text-[10px] text-slate-500">{c.localAffiliateId ? c.localAffiliateId.slice(-8) : 'unmatched'}</td>
                  <td className="py-2"><StatusBadge status={c.status} /></td>
                  <td className="py-2">
                    {c.ledger?.length
                      ? c.ledger.map((l: any) => (
                          <span key={l.id} className="mr-1">
                            <StatusBadge status={l.status} />
                          </span>
                        ))
                      : '—'}
                  </td>
                  <td className="py-2">
                    {attributingId === c.id ? (
                      <div className="flex justify-end gap-1.5">
                        <input
                          value={trackingCode}
                          onChange={(e) => setTrackingCode(e.target.value)}
                          placeholder="tracking code"
                          className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-[11px]"
                        />
                        <button className={btnPrimary} onClick={() => submitAttribute(c.id)} disabled={attributeConversion.isPending}>
                          Link
                        </button>
                        <button className={btn} onClick={() => { setAttributingId(null); setTrackingCode(''); }}>
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <button className={btnPrimary} onClick={() => approveConversion.mutate(c.id)}>
                          Approve
                        </button>
                        <button className={btn} onClick={() => rejectConversion.mutate(c.id)}>
                          Reject
                        </button>
                        <button className={btn} onClick={() => reverseConversion.mutate(c.id)}>
                          Reverse
                        </button>
                        {!c.localAffiliateId ? (
                          <button className={btn} onClick={() => setAttributingId(c.id)}>
                            Attribute
                          </button>
                        ) : null}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function CreateRewardRuleForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    pointsPerClick: '2',
    expiryDays: '365',
    capPerAffiliateUnits: '',
  });

  const createRule = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.createRewardRule(body),
  );

  const submit = async () => {
    setError(null);
    try {
      await createRule.mutateAsync({
        name: form.name.trim(),
        qualifyingEvent: 'LINK_CLICK',
        rewardType: 'POINTS',
        calculation: 'FIXED',
        unit: 'POINTS',
        fixedUnits: Number(form.pointsPerClick),
        approvalMode: 'AUTOMATIC',
        reversalPolicy: 'NO_REVERSAL',
        ...(form.expiryDays ? { expiryDays: Number(form.expiryDays) } : {}),
        ...(form.capPerAffiliateUnits
          ? { capPerAffiliateUnits: Number(form.capPerAffiliateUnits) }
          : {}),
      });
      onDone();
    } catch (e: any) {
      setError(errorText(e, 'Could not publish the reward rule.'));
    }
  };

  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={`${label} sm:col-span-2`}>
          Name
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Link click — 2 points"
            className={input}
          />
        </label>
        <label className={label}>
          Points per click
          <input
            type="number"
            min={1}
            value={form.pointsPerClick}
            onChange={(e) => setForm({ ...form, pointsPerClick: e.target.value })}
            className={input}
          />
        </label>
        <label className={label}>
          Expiry (days, optional)
          <input
            type="number"
            min={1}
            value={form.expiryDays}
            onChange={(e) => setForm({ ...form, expiryDays: e.target.value })}
            className={input}
          />
        </label>
        <label className={label}>
          Cap per affiliate (points, optional)
          <input
            type="number"
            min={1}
            value={form.capPerAffiliateUnits}
            onChange={(e) => setForm({ ...form, capPerAffiliateUnits: e.target.value })}
            placeholder="No cap"
            className={input}
          />
        </label>
      </div>

      <p className="mt-2 text-[11px] text-slate-500">
        Link click is the only rule available right now. Points are credited automatically the
        moment a tracked link is clicked.
      </p>

      {error ? <div className="mt-2"><ErrorNote message={error} /></div> : null}

      <div className="mt-4 flex justify-end gap-2">
        <button className={btn} onClick={onClose} disabled={createRule.isPending}>Cancel</button>
        <button
          className={btnPrimary}
          onClick={submit}
          disabled={createRule.isPending || !form.name.trim() || Number(form.pointsPerClick) <= 0}
        >
          Publish version
        </button>
      </div>
    </div>
  );
}

// ── 4. Reconciliation & reports ──────────────────────────────────────────

const QUEUE_LABELS: Record<string, string> = {
  unmatched_conversions: 'Unmatched conversions',
  duplicate_transactions: 'Duplicate transactions',
  negative_balances: 'Negative balances',
  over_budget_campaigns: 'Over-budget campaigns',
  identity_unverifiable: 'Offers with unverifiable identity',
};

export function AffiliateReconciliationAdminPanel() {
  const reconciliation = useAdminReconciliation();
  const overview = useAdminAffiliateOverview();
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <Section
        title="Programme overview"
        description="Totals and source splits."
        action={
          <button className={btn} onClick={() => { overview.refetch(); reconciliation.refetch(); }}>
            <RefreshCw className="h-3 w-3" /> Refresh
          </button>
        }
      >
        {overview.isLoading || !overview.data?.data ? (
          <Spinner />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                ['Affiliates', overview.data.data.totals.affiliates],
                ['Active offers', overview.data.data.totals.activeOffers],
                ['Active campaigns', overview.data.data.totals.activeCampaigns],
                ['Conversions', overview.data.data.totals.conversions],
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg border border-slate-200 p-3">
                  <p className="text-[10px] uppercase tracking-wide text-slate-500">{label}</p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums">{formatPoints(value as number)}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-[10px] uppercase tracking-wide text-slate-500">By source</p>
                <div className="divide-y divide-slate-100">
                  {(overview.data.data.bySource ?? []).map((row: any) => (
                    <div key={row.source} className="flex justify-between py-1.5 text-xs">
                      <span>{row.source}</span>
                      <span className="tabular-nums text-slate-600">
                        {row.count} · {formatMoneyMinor(row.amountMinor)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-1 text-[10px] uppercase tracking-wide text-slate-500">Rewards by status</p>
                <div className="divide-y divide-slate-100">
                  {Object.entries(overview.data.data.rewardsByStatus ?? {}).map(([status, units]) => (
                    <div key={status} className="flex justify-between py-1.5 text-xs">
                      <StatusBadge status={status} />
                      <span className="tabular-nums text-slate-600">{formatPoints(units as number)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </Section>

      <Section title="Reconciliation queues" description="Items that need a human decision. Click a queue with items to inspect them.">
        {reconciliation.isLoading ? (
          <Spinner />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(reconciliation.data?.data ?? {}).map(([queue, payload]) => {
              const count = (payload as any).count as number;
              const items = ((payload as any).items ?? []) as any[];
              const isOpen = expanded === queue;
              return (
                <div
                  key={queue}
                  className={`rounded-lg border p-3 ${count > 0 ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}
                >
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 text-left"
                    onClick={() => setExpanded(isOpen ? null : queue)}
                    disabled={count === 0}
                  >
                    <p className="text-xs font-semibold text-slate-800">
                      {QUEUE_LABELS[queue] ?? queue}
                    </p>
                    {count > 0 ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    )}
                  </button>
                  <p className="mt-1 text-lg font-semibold tabular-nums">{count}</p>
                  {count === 0 ? (
                    <p className="mt-1 text-[11px] text-slate-500">Nothing to action.</p>
                  ) : isOpen ? (
                    <ul className="mt-2 divide-y divide-amber-200/60 border-t border-amber-200 pt-1">
                      {items.slice(0, 12).map((item, index) => (
                        <li
                          key={item.id ?? `${queue}-${index}`}
                          className="flex items-center justify-between gap-2 py-1 text-[11px]"
                        >
                          <span className="truncate text-slate-700">
                            {item.title ||
                              item.name ||
                              item.code ||
                              item.slug ||
                              item.eventType?.replaceAll('_', ' ').toLowerCase() ||
                              item.syncType ||
                              item.localAffiliateId ||
                              item.id}
                          </span>
                          <span className="flex shrink-0 items-center gap-1.5">
                            {item.status ? <StatusBadge status={item.status} /> : null}
                            {item.amountMinor != null ? (
                              <span className="tabular-nums text-slate-500">{formatMoneyMinor(item.amountMinor)}</span>
                            ) : null}
                            {item.available != null ? (
                              <span className="tabular-nums text-slate-500">{formatPoints(item.available)}</span>
                            ) : null}
                          </span>
                        </li>
                      ))}
                      {items.length > 12 ? (
                        <li className="py-1 text-[10px] text-slate-500">+{items.length - 12} more</li>
                      ) : null}
                    </ul>
                  ) : (
                    <p className="mt-1 text-[11px] text-slate-600">Click to inspect.</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Section>
    </div>
  );
}

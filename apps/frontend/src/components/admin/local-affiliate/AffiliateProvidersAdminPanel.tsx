import { useState } from 'react';
import {
  CheckCircle2,
  Plug,
  Plus,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  EmptyState,
  ErrorNote,
  Section,
  Spinner,
  StatusBadge,
  formatDate,
} from '../../local-affiliate/ui';
import {
  useAdminAffiliateMutation,
  useAdminExternalBusinesses,
  useAdminProviders,
} from '../../../services/local-affiliate/hooks';
import { localAffiliateAdminApi } from '../../../services/local-affiliate';
import { btn, btnPrimary, checkboxLabel, input, label } from './styles';
import { Modal, Tabs } from './primitives';

const PROVIDER_TYPES = [
  'INTERNAL_PLATFORM',
  'EXTERNAL_CHECKOUT',
  'AFFILIATE_NETWORK',
  'EXTERNAL_BUSINESS',
] as const;

const INTEGRATION_LEVELS = [
  'LINK_ONLY',
  'REDEMPTION_CODE',
  'MANUAL_CONFIRMATION',
  'PROVIDER_API',
  'PROVIDER_WEBHOOK',
] as const;

const EVENTS = [
  'LINK_CLICK',
  'QUALIFIED_VISIT',
  'VERIFIED_LEAD',
  'COMPLETED_BOOKING',
  'APPROVED_PURCHASE',
  'VERIFIED_REDEMPTION',
  'CANCELLED_REFUNDED',
] as const;

const REWARD_TYPES = [
  'POINTS',
  'CREDIT',
  'VOUCHER',
  'DISCOUNT',
  'LOYALTY_STAMP',
  'CAMPAIGN_BENEFIT',
] as const;

const PROVIDER_STATUSES = ['DRAFT', 'CONNECTED', 'DEGRADED', 'DISCONNECTED'] as const;

function errorText(error: any, fallback: string): string {
  const data = error?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length) return data.errors.join(', ');
  if (typeof data?.message === 'string') return data.message;
  if (typeof data?.message === 'object' && data.message?.message) return String(data.message.message);
  return fallback;
}

export function AffiliateProvidersAdminPanel() {
  const providers = useAdminProviders();
  const businesses = useAdminExternalBusinesses({ limit: 25 });
  const [tab, setTab] = useState<'providers' | 'businesses'>('providers');
  const [selected, setSelected] = useState<string | null>(null);
  const [creatingProvider, setCreatingProvider] = useState(false);
  const [creatingBusiness, setCreatingBusiness] = useState(false);

  const selectedProvider = selected
    ? (providers.data?.data ?? []).find((p: any) => p.id === selected)
    : null;

  return (
    <div className="space-y-4">
      <Tabs
        value={tab}
        onChange={(id) => setTab(id as 'providers' | 'businesses')}
        tabs={[
          { id: 'providers', label: 'Providers', count: providers.data?.data.length ?? 0 },
          { id: 'businesses', label: 'External businesses', count: businesses.data?.total ?? 0 },
        ]}
      />

      {tab === 'providers' ? (
        <>
          <Section
            title="Providers"
            description="A provider owns a product, checkout or redemption mechanism. Its integration level decides which events it can verify."
            action={
              <div className="flex flex-wrap gap-2">
                <button className={btn} onClick={() => providers.refetch()}>
                  <RefreshCw className="h-3 w-3" /> Refresh
                </button>
                <button className={btnPrimary} onClick={() => setCreatingProvider(true)}>
                  <Plus className="h-3 w-3" /> Add provider
                </button>
              </div>
            }
          >
            {providers.isLoading ? (
              <Spinner />
            ) : (providers.data?.data.length ?? 0) === 0 ? (
              <EmptyState
                title="No providers yet"
                description="Add the first provider to start building offers."
                action={
                  <button className={btnPrimary} onClick={() => setCreatingProvider(true)}>
                    <Plus className="h-3 w-3" /> Add provider
                  </button>
                }
              />
            ) : (
              <ProviderTable
                providers={providers.data?.data ?? []}
                selected={selected}
                onSelect={(id) => setSelected((current) => (current === id ? null : id))}
              />
            )}
          </Section>

          {selected && selectedProvider ? (
            <div key={selected}>
              <ProviderDetail provider={selectedProvider} onClose={() => setSelected(null)} />
            </div>
          ) : null}
        </>
      ) : (
        <Section
          title="External businesses"
          description="Businesses outside MCOM Mall and 247GBS. Verify them, then attach an offer with the appropriate tracking level."
          action={
            <div className="flex flex-wrap gap-2">
              <button className={btn} onClick={() => businesses.refetch()}>
                <RefreshCw className="h-3 w-3" /> Refresh
              </button>
              <button className={btnPrimary} onClick={() => setCreatingBusiness(true)}>
                <Plus className="h-3 w-3" /> Register business
              </button>
            </div>
          }
        >
          <ExternalBusinessTable businesses={businesses} />
        </Section>
      )}

      {creatingProvider ? (
        <Modal
          title="Register a provider"
          description="Connections stay disabled until an account is added and the connection check passes."
          onClose={() => setCreatingProvider(false)}
        >
          <CreateProviderForm
            onClose={() => setCreatingProvider(false)}
            onCreated={(id) => {
              setCreatingProvider(false);
              setSelected(id);
            }}
          />
        </Modal>
      ) : null}

      {creatingBusiness ? (
        <Modal
          title="Register an external business"
          description="Businesses outside MCOM Mall and 247GBS."
          onClose={() => setCreatingBusiness(false)}
        >
          <CreateExternalBusinessForm
            onClose={() => setCreatingBusiness(false)}
            onCreated={() => setCreatingBusiness(false)}
          />
        </Modal>
      ) : null}
    </div>
  );
}

// ── Provider create form (rendered inside a modal) ────────────────────────

const emptyProviderForm = {
  code: '',
  name: '',
  type: 'EXTERNAL_BUSINESS',
  integrationLevel: 'REDEMPTION_CODE',
  supportedEvents: [] as string[],
  supportedRewardTypes: ['POINTS', 'VOUCHER'] as string[],
  requiresManualApproval: false,
  featureFlag: '',
  notes: '',
};

function CreateProviderForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [form, setForm] = useState({ ...emptyProviderForm });
  const [error, setError] = useState<string | null>(null);

  const create = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.createProvider(body),
  );

  const toggle = (key: 'supportedEvents' | 'supportedRewardTypes', value: string) =>
    setForm((f) => ({
      ...f,
      [key]: f[key].includes(value)
        ? f[key].filter((v) => v !== value)
        : [...f[key], value],
    }));

  const submit = async () => {
    setError(null);
    try {
      const result: any = await create.mutateAsync({
        code: form.code.trim(),
        name: form.name.trim(),
        type: form.type,
        integrationLevel: form.integrationLevel,
        supportedEvents: form.supportedEvents,
        supportedRewardTypes: form.supportedRewardTypes,
        requiresManualApproval: form.requiresManualApproval,
        ...(form.featureFlag ? { featureFlag: form.featureFlag.trim() } : {}),
        ...(form.notes ? { notes: form.notes } : {}),
      });
      onCreated(result?.data?.id ?? '');
    } catch (e: any) {
      setError(errorText(e, 'Could not create the provider.'));
    }
  };

  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={label}>
          Code
          <input
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
            placeholder="tamina"
            className={input}
          />
        </label>
        <label className={label}>
          Name
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Tamina"
            className={input}
          />
        </label>
        <label className={label}>
          Provider type
          <select
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
            className={input}
          >
            {PROVIDER_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.replaceAll('_', ' ').toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Integration level
          <select
            value={form.integrationLevel}
            onChange={(e) => setForm({ ...form, integrationLevel: e.target.value })}
            className={input}
          >
            {INTEGRATION_LEVELS.map((l) => (
              <option key={l} value={l}>
                {l.replaceAll('_', ' ').toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Feature flag (optional)
          <input
            value={form.featureFlag}
            onChange={(e) => setForm({ ...form, featureFlag: e.target.value })}
            placeholder="AFFILIATE_PROVIDER_TAMINA_ENABLED"
            className={input}
          />
        </label>
        <label className="flex items-end gap-2 pb-1.5 text-[11px] text-slate-700">
          <input
            type="checkbox"
            checked={form.requiresManualApproval}
            onChange={(e) => setForm({ ...form, requiresManualApproval: e.target.checked })}
          />
          Requires manual approval
        </label>
      </div>

      <div className="mt-3">
        <p className="text-[10px] uppercase tracking-wide text-slate-500">Events this provider can verify</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {EVENTS.map((event) => (
            <label key={event} className={checkboxLabel}>
              <input
                type="checkbox"
                checked={form.supportedEvents.includes(event)}
                onChange={() => toggle('supportedEvents', event)}
              />
              {event.replaceAll('_', ' ').toLowerCase()}
            </label>
          ))}
        </div>
      </div>

      <div className="mt-3">
        <p className="text-[10px] uppercase tracking-wide text-slate-500">Reward types offered</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {REWARD_TYPES.map((type) => (
            <label key={type} className={checkboxLabel}>
              <input
                type="checkbox"
                checked={form.supportedRewardTypes.includes(type)}
                onChange={() => toggle('supportedRewardTypes', type)}
              />
              {type.replaceAll('_', ' ').toLowerCase()}
            </label>
          ))}
        </div>
      </div>

      <label className={`${label} mt-3 block`}>
        Notes
        <textarea
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
          rows={2}
          className={input}
          placeholder="Contracting notes, tracking limitations, go-live conditions…"
        />
      </label>

      {error ? <div className="mt-2"><ErrorNote message={error} /></div> : null}

      <div className="mt-4 flex justify-end gap-2">
        <button className={btn} onClick={onClose} disabled={create.isPending}>Cancel</button>
        <button
          className={btnPrimary}
          onClick={submit}
          disabled={create.isPending || !form.code.trim() || !form.name.trim()}
        >
          <Plus className="h-3 w-3" /> Register provider
        </button>
      </div>
    </div>
  );
}

// ── Provider list ─────────────────────────────────────────────────────────

function ProviderTable({
  providers,
  selected,
  onSelect,
}: {
  providers: any[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-[10px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="py-2">Provider</th>
            <th className="py-2">Type</th>
            <th className="py-2">Level</th>
            <th className="py-2">Status</th>
            <th className="py-2">Accounts</th>
            <th className="py-2">Offers</th>
            <th className="py-2">Last sync</th>
            <th className="py-2 text-right">Manage</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {providers.map((p: any) => (
            <tr key={p.id} className={selected === p.id ? 'bg-orange-50/40' : undefined}>
              <td className="py-2">
                <p className="font-medium text-slate-800">{p.name}</p>
                <p className="font-mono text-[10px] text-slate-500">{p.code}</p>
              </td>
              <td className="py-2 text-[11px] text-slate-600">{p.type.replaceAll('_', ' ').toLowerCase()}</td>
              <td className="py-2 text-[11px] text-slate-600">{p.integrationLevel.replaceAll('_', ' ').toLowerCase()}</td>
              <td className="py-2"><StatusBadge status={p.status} /></td>
              <td className="py-2 tabular-nums">{p.accounts?.length ?? 0}</td>
              <td className="py-2 tabular-nums">{p._count?.offers ?? 0}</td>
              <td className="py-2 text-slate-500">{p.lastSuccessfulSyncAt ? formatDate(p.lastSuccessfulSyncAt) : 'never'}</td>
              <td className="py-2 text-right">
                <button className={btn} onClick={() => onSelect(p.id)}>
                  <Plug className="h-3 w-3" /> {selected === p.id ? 'Hide' : 'Configure'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Provider detail: edit, accounts, test, sync ───────────────────────────

function ProviderDetail({ provider, onClose }: { provider: any; onClose: () => void }) {
  const [form, setForm] = useState(() => ({
    name: provider?.name ?? '',
    integrationLevel: provider?.integrationLevel ?? 'REDEMPTION_CODE',
    status: provider?.status ?? 'DRAFT',
    supportedEvents: (provider?.supportedEvents ?? []) as string[],
    notes: provider?.notes ?? '',
  }));
  const [accountForm, setAccountForm] = useState({
    label: '',
    externalAccountId: '',
    credentials: '',
    config: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<any>(null);
  const [syncResult, setSyncResult] = useState<any>(null);

  const update = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.updateProvider(provider.id, body),
  );
  const addAccount = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.createProviderAccount(provider.id, body),
  );
  const test = useAdminAffiliateMutation(() => localAffiliateAdminApi.testProvider(provider.id));
  const sync = useAdminAffiliateMutation(() => localAffiliateAdminApi.syncProvider(provider.id));

  const toggleEvent = (value: string) =>
    setForm((f) => ({
      ...f,
      supportedEvents: f.supportedEvents.includes(value)
        ? f.supportedEvents.filter((v) => v !== value)
        : [...f.supportedEvents, value],
    }));

  const save = async () => {
    setError(null);
    try {
      await update.mutateAsync({
        name: form.name,
        integrationLevel: form.integrationLevel,
        status: form.status,
        supportedEvents: form.supportedEvents,
        notes: form.notes,
      });
    } catch (e: any) {
      setError(errorText(e, 'Could not update the provider.'));
    }
  };

  const submitAccount = async () => {
    setError(null);
    try {
      let config: Record<string, unknown> | undefined;
      if (accountForm.config.trim()) {
        config = JSON.parse(accountForm.config);
      }
      await addAccount.mutateAsync({
        label: accountForm.label.trim(),
        externalAccountId: accountForm.externalAccountId.trim(),
        ...(accountForm.credentials ? { credentials: accountForm.credentials } : {}),
        ...(config ? { config } : {}),
      });
      setAccountForm({ label: '', externalAccountId: '', credentials: '', config: '' });
    } catch (e: any) {
      setError(
        e instanceof SyntaxError
          ? 'Config must be valid JSON.'
          : errorText(e, 'Could not add the provider account.'),
      );
    }
  };

  const runTest = async () => {
    setError(null);
    try {
      const result: any = await test.mutateAsync(undefined as never);
      setTestResult(result?.data ?? result);
    } catch (e: any) {
      setError(errorText(e, 'Connection check failed.'));
    }
  };

  const runSync = async () => {
    setError(null);
    try {
      const result: any = await sync.mutateAsync(undefined as never);
      setSyncResult(result?.data ?? result);
    } catch (e: any) {
      setError(errorText(e, 'Sync request failed.'));
    }
  };

  return (
    <Section
      title={`Configure — ${provider.name}`}
      description="Credentials are encrypted at rest and never returned by the API."
      action={<button className={btn} onClick={onClose}>Close</button>}
    >
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={label}>
          Name
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
        </label>
        <label className={label}>
          Integration level
          <select
            value={form.integrationLevel}
            onChange={(e) => setForm({ ...form, integrationLevel: e.target.value })}
            className={input}
          >
            {INTEGRATION_LEVELS.map((l) => (
              <option key={l} value={l}>{l.replaceAll('_', ' ').toLowerCase()}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Status
          <select
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
            className={input}
          >
            {PROVIDER_STATUSES.map((s) => (
              <option key={s} value={s}>{s.toLowerCase()}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-3">
        <p className="text-[10px] uppercase tracking-wide text-slate-500">Verifiable events</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {EVENTS.map((event) => (
            <label key={event} className={checkboxLabel}>
              <input
                type="checkbox"
                checked={form.supportedEvents.includes(event)}
                onChange={() => toggleEvent(event)}
              />
              {event.replaceAll('_', ' ').toLowerCase()}
            </label>
          ))}
        </div>
      </div>

      <label className={`${label} mt-3 block`}>
        Notes
        <textarea
          value={form.notes}
          onChange={(e) => setForm({ ...form, notes: e.target.value })}
          rows={2}
          className={input}
        />
      </label>

      <div className="mt-3 flex flex-wrap gap-2">
        <button className={btnPrimary} onClick={save} disabled={update.isPending}>Save provider</button>
        <button className={btn} onClick={runTest} disabled={test.isPending}>Test connection</button>
        <button className={btn} onClick={runSync} disabled={sync.isPending}>Request sync</button>
      </div>

      {error ? <div className="mt-2"><ErrorNote message={error} /></div> : null}

      {testResult ? (
        <div className="mt-3 rounded-lg border border-slate-200 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            {testResult.passed ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
            )}
            {testResult.passed ? 'Connection checks passed' : 'Connection checks incomplete'}
          </p>
          <ul className="mt-2 space-y-1">
            {(testResult.checks ?? []).map((check: any) => (
              <li key={check.name} className="flex items-start gap-1.5 text-[11px]">
                {check.passed ? (
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                ) : (
                  <XCircle className="mt-0.5 h-3 w-3 shrink-0 text-rose-500" />
                )}
                <span className="text-slate-600">
                  <span className="font-medium text-slate-800">{check.name}:</span> {check.detail}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {syncResult ? (
        <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600">
          {syncResult.started ? 'Sync started.' : syncResult.reason ?? 'Sync request acknowledged.'}
        </div>
      ) : null}

      <div className="mt-5 border-t border-slate-100 pt-3">
        <p className="text-xs font-semibold text-slate-800">Provider accounts</p>
        {(provider.accounts ?? []).length === 0 ? (
          <p className="mt-1 text-[11px] text-slate-500">No account added yet.</p>
        ) : (
          <div className="mt-2 divide-y divide-slate-100">
            {provider.accounts.map((account: any) => (
              <div key={account.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-xs">
                <div>
                  <p className="font-medium text-slate-800">{account.label}</p>
                  <p className="font-mono text-[10px] text-slate-500">{account.externalAccountId}</p>
                  {account.lastSyncError ? (
                    <p className="text-[10px] text-rose-600">{account.lastSyncError}</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-500">
                  <StatusBadge status={account.status} />
                  <span>{account.lastSyncedAt ? formatDate(account.lastSyncedAt) : 'never synced'}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <label className={label}>
            Account label
            <input
              value={accountForm.label}
              onChange={(e) => setAccountForm({ ...accountForm, label: e.target.value })}
              placeholder="Awin publisher account"
              className={input}
            />
          </label>
          <label className={label}>
            External account id
            <input
              value={accountForm.externalAccountId}
              onChange={(e) => setAccountForm({ ...accountForm, externalAccountId: e.target.value })}
              placeholder="publisher-12345"
              className={input}
            />
          </label>
          <label className={label}>
            Credentials (secret)
            <input
              type="password"
              value={accountForm.credentials}
              onChange={(e) => setAccountForm({ ...accountForm, credentials: e.target.value })}
              placeholder="API key / token — encrypted at rest"
              className={input}
              autoComplete="new-password"
            />
          </label>
          <label className={label}>
            Config (JSON, optional)
            <input
              value={accountForm.config}
              onChange={(e) => setAccountForm({ ...accountForm, config: e.target.value })}
              placeholder='{"publisherId":"12345"}'
              className={input}
            />
          </label>
        </div>
        <button
          className={`${btnPrimary} mt-2`}
          onClick={submitAccount}
          disabled={addAccount.isPending || !accountForm.label.trim() || !accountForm.externalAccountId.trim()}
        >
          Add account
        </button>
      </div>
    </Section>
  );
}

// ── External businesses ───────────────────────────────────────────────────

const emptyBusinessForm = {
  name: '',
  website: '',
  contactName: '',
  contactEmail: '',
  contactPhone: '',
  address: '',
  postcode: '',
  category: '',
  notes: '',
};

function CreateExternalBusinessForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState({ ...emptyBusinessForm });
  const [error, setError] = useState<string | null>(null);

  const create = useAdminAffiliateMutation((body: Record<string, unknown>) =>
    localAffiliateAdminApi.createExternalBusiness(body),
  );

  const submit = async () => {
    setError(null);
    try {
      await create.mutateAsync({
        name: form.name.trim(),
        ...(form.website ? { website: form.website.trim() } : {}),
        ...(form.contactName ? { contactName: form.contactName.trim() } : {}),
        ...(form.contactEmail ? { contactEmail: form.contactEmail.trim() } : {}),
        ...(form.contactPhone ? { contactPhone: form.contactPhone.trim() } : {}),
        ...(form.address ? { address: form.address.trim() } : {}),
        ...(form.postcode ? { postcode: form.postcode.trim() } : {}),
        ...(form.category ? { category: form.category.trim() } : {}),
        ...(form.notes ? { notes: form.notes } : {}),
      });
      onCreated();
    } catch (e: any) {
      setError(errorText(e, 'Could not register the external business.'));
    }
  };

  return (
    <div>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className={label}>
          Business name
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
        </label>
        <label className={label}>
          Website
          <input
            value={form.website}
            onChange={(e) => setForm({ ...form, website: e.target.value })}
            placeholder="https://…"
            className={input}
          />
        </label>
        <label className={label}>
          Category
          <input
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            placeholder="Hospitality"
            className={input}
          />
        </label>
        <label className={label}>
          Contact name
          <input value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} className={input} />
        </label>
        <label className={label}>
          Contact email
          <input
            type="email"
            value={form.contactEmail}
            onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
            className={input}
          />
        </label>
        <label className={label}>
          Contact phone
          <input value={form.contactPhone} onChange={(e) => setForm({ ...form, contactPhone: e.target.value })} className={input} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Address
          <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={input} />
        </label>
        <label className={label}>
          Postcode
          <input value={form.postcode} onChange={(e) => setForm({ ...form, postcode: e.target.value })} className={input} />
        </label>
        <label className={`${label} sm:col-span-3`}>
          Notes
          <textarea
            rows={2}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className={input}
          />
        </label>
      </div>

      {error ? <div className="mt-2"><ErrorNote message={error} /></div> : null}

      <div className="mt-4 flex justify-end gap-2">
        <button className={btn} onClick={onClose} disabled={create.isPending}>Cancel</button>
        <button className={btnPrimary} onClick={submit} disabled={create.isPending || !form.name.trim()}>
          <Plus className="h-3 w-3" /> Register business
        </button>
      </div>
    </div>
  );
}

function ExternalBusinessTable({
  businesses,
}: {
  businesses: ReturnType<typeof useAdminExternalBusinesses>;
}) {
  const verify = useAdminAffiliateMutation((id: string) =>
    localAffiliateAdminApi.verifyExternalBusiness(id),
  );

  if (businesses.isLoading) return <Spinner />;
  if ((businesses.data?.data.length ?? 0) === 0) {
    return <EmptyState title="No external businesses yet" />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-[10px] uppercase tracking-wide text-slate-500">
          <tr>
            <th className="py-2">Business</th>
            <th className="py-2">Contact</th>
            <th className="py-2">Category</th>
            <th className="py-2">Verification</th>
            <th className="py-2 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {(businesses.data?.data ?? []).map((b: any) => (
            <tr key={b.id}>
              <td className="py-2">
                <p className="font-medium text-slate-800">{b.name}</p>
                {b.website ? (
                  <a
                    href={b.website}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[10px] text-orange-600 hover:underline"
                  >
                    {b.website}
                  </a>
                ) : null}
              </td>
              <td className="py-2 text-[11px] text-slate-600">
                {b.contactName || b.contactEmail || '—'}
              </td>
              <td className="py-2 text-[11px] text-slate-600">{b.category || '—'}</td>
              <td className="py-2"><StatusBadge status={b.verificationStatus} /></td>
              <td className="py-2 text-right">
                {b.verificationStatus !== 'VERIFIED' ? (
                  <button className={btn} onClick={() => verify.mutate(b.id)}>
                    <CheckCircle2 className="h-3 w-3" /> Verify
                  </button>
                ) : (
                  <span className="text-[10px] text-slate-500">Verified</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

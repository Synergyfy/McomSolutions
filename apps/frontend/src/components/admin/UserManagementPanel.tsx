import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Search, Plus, X, Eye, Trash2, Edit3, Building2, UserCircle, Briefcase, Users, Mail, Phone, Shield, ShieldCheck, CheckCircle2, AlertTriangle, Loader2, RotateCcw, ChevronLeft, ChevronRight, Calendar } from 'lucide-react';
import { cn } from '../../lib/utils';
import WhitelabelAccessModal from './WhitelabelAccessModal';
import {
  useAdminBusinesses, useAdminCustomers, useAdminAgents, useAdminConsultants, useAdminAccountManagers,
  useAdminDeletedUsers, useRestoreUser,
  useCreateBusiness, useUpdateBusiness, useDeleteBusiness,
  useCreateCustomer, useUpdateCustomer, useDeleteCustomer,
  useCreateAgent, useUpdateAgent, useDeleteAgent,
  useCreateConsultant, useUpdateConsultant, useDeleteConsultant,
  useCreateAccountManager, useUpdateAccountManager, useDeleteAccountManager,
} from '../../services/admin/hooks';

type UserTab = 'businesses' | 'customers' | 'agents' | 'consultants' | 'account-managers' | 'deleted';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 300;

function rowsOf<T>(res?: { data?: unknown } | null): T[] {
  const data = res?.data as any;
  if (Array.isArray(data)) return data as T[];
  return (data?.data ?? []) as T[];
}

export default function UserManagementPanel() {
  const navigate = useNavigate();

  const [userTab, setUserTab] = useState<UserTab>('businesses');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Debounce the search box so we hit the API once the admin stops typing,
  // and jump back to page 1 whenever the query changes.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const params = useMemo(
    () => ({ page, limit: PAGE_SIZE, ...(search ? { search } : {}) }),
    [page, search],
  );

  const { data: bizRes, isLoading: bizLoading, isFetching: bizFetching } =
    useAdminBusinesses(params, { enabled: userTab === 'businesses' });
  const { data: custRes, isLoading: custLoading, isFetching: custFetching } =
    useAdminCustomers(params, { enabled: userTab === 'customers' });
  const { data: agentRes, isLoading: agentLoading, isFetching: agentFetching } =
    useAdminAgents(params, { enabled: userTab === 'agents' });
  const { data: consRes, isLoading: consLoading, isFetching: consFetching } =
    useAdminConsultants(params, { enabled: userTab === 'consultants' });
  const { data: amRes, isLoading: amLoading, isFetching: amFetching } =
    useAdminAccountManagers(params, { enabled: userTab === 'account-managers' });
  const { data: deletedRes, isLoading: deletedLoading, isFetching: deletedFetching } =
    useAdminDeletedUsers(params, { enabled: userTab === 'deleted' });

  const restoreUser = useRestoreUser();

  const createBiz = useCreateBusiness();
  const updateBiz = useUpdateBusiness();
  const deleteBiz = useDeleteBusiness();

  const createCust = useCreateCustomer();
  const updateCust = useUpdateCustomer();
  const deleteCust = useDeleteCustomer();

  const createAgt = useCreateAgent();
  const updateAgt = useUpdateAgent();
  const deleteAgt = useDeleteAgent();

  const createCons = useCreateConsultant();
  const updateCons = useUpdateConsultant();
  const deleteCons = useDeleteConsultant();

  const createAM = useCreateAccountManager();
  const updateAM = useUpdateAccountManager();
  const deleteAM = useDeleteAccountManager();

  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [whitelabelBusiness, setWhitelabelBusiness] = useState<{ id: string; name: string } | null>(null);

  const businesses = rowsOf<any>(bizRes);
  const customers = rowsOf<any>(custRes);
  const agents = rowsOf<any>(agentRes);
  const consultants = rowsOf<any>(consRes);
  const accountManagers = rowsOf<any>(amRes);
  const deletedUsers = rowsOf<any>(deletedRes);

  const activeRes =
    userTab === 'businesses' ? bizRes
    : userTab === 'customers' ? custRes
    : userTab === 'agents' ? agentRes
    : userTab === 'consultants' ? consRes
    : userTab === 'account-managers' ? amRes
    : deletedRes;

  const isLoading =
    userTab === 'businesses' ? bizLoading
    : userTab === 'customers' ? custLoading
    : userTab === 'agents' ? agentLoading
    : userTab === 'consultants' ? consLoading
    : userTab === 'account-managers' ? amLoading
    : deletedLoading;

  const isFetching =
    userTab === 'businesses' ? bizFetching
    : userTab === 'customers' ? custFetching
    : userTab === 'agents' ? agentFetching
    : userTab === 'consultants' ? consFetching
    : userTab === 'account-managers' ? amFetching
    : deletedFetching;

  const total = activeRes?.total ?? 0;
  const totalPages = activeRes?.totalPages ?? 0;

  // Deleting rows can leave the admin on a page that no longer exists.
  useEffect(() => {
    if (!isLoading && totalPages > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [isLoading, totalPages, page]);

  const selectTab = (tab: UserTab) => {
    setUserTab(tab);
    setPage(1);
  };

  const openUser = (userId: string) => navigate(`/admin/users/${userId}`);
  const openMeetings = (userId: string) => navigate(`/admin/users/${userId}?tab=meetings`);

  const renderTable = () => {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-brand-blue" />
        </div>
      );
    }
    switch (userTab) {
      case 'businesses': return <BusinessTable data={businesses} onView={openUser} onMeetings={openMeetings} onEdit={setEditing} onDelete={(id: string) => deleteBiz.mutate(id)} onAdd={() => setShowAdd(true)} onWhitelabel={(b: any) => setWhitelabelBusiness({ id: b.id, name: b.name })} />;
      case 'customers': return <CustomerTable data={customers} onView={openUser} onEdit={setEditing} onDelete={(id: string) => deleteCust.mutate(id)} onAdd={() => setShowAdd(true)} />;
      case 'agents': return <AgentTable data={agents} onView={openUser} onEdit={setEditing} onDelete={(id: string) => deleteAgt.mutate(id)} onAdd={() => setShowAdd(true)} />;
      case 'consultants': return <ConsultantTable data={consultants} onView={openUser} onMeetings={openMeetings} onEdit={setEditing} onDelete={(id: string) => deleteCons.mutate(id)} onAdd={() => setShowAdd(true)} />;
      case 'account-managers': return <AccountManagerTable data={accountManagers} onView={openUser} onMeetings={openMeetings} onEdit={setEditing} onDelete={(id: string) => deleteAM.mutate(id)} onAdd={() => setShowAdd(true)} />;
      case 'deleted': return <DeletedUsersTable data={deletedUsers} onRestore={(id: string) => restoreUser.mutate(id)} isRestoring={restoreUser.isPending} />;
    }
  };

  return (
    <div>
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div className="overflow-x-auto max-w-full pb-1">
          <div className="flex gap-1.5 sm:gap-2 bg-white p-1.5 rounded-2xl border border-gray-100 shadow-sm shrink-0">
            {(['businesses', 'customers', 'agents', 'consultants', 'account-managers', 'deleted'] as UserTab[]).map(t => (
              <button key={t} onClick={() => selectTab(t)} className={cn("px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0", userTab === t ? "bg-brand-blue text-white shadow-glow" : "text-gray-400 hover:text-gray-600")}>
                {t === 'businesses' ? 'Businesses' : t === 'customers' ? 'Customers' : t === 'agents' ? 'Agents' : t === 'consultants' ? 'Consultants' : t === 'deleted' ? 'Deleted' : 'Account Mgrs'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2 sm:gap-3">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input type="text" placeholder="Search..." value={searchInput} onChange={e => setSearchInput(e.target.value)} className="pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand-blue/20 w-full sm:w-48" />
            {isFetching && !isLoading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-gray-300" />}
          </div>
          {userTab !== 'deleted' && <button onClick={() => setShowAdd(true)} className="px-3 sm:px-4 py-2 bg-brand-blue text-white rounded-xl font-bold text-xs hover:bg-blue-600 transition-all shadow-glow flex items-center gap-1.5 sm:gap-2 shrink-0"><Plus className="w-4 h-4" /> Add New</button>}
        </div>
      </div>

      {renderTable()}

      <PaginationBar
        page={page}
        totalPages={totalPages}
        total={total}
        limit={PAGE_SIZE}
        disabled={isFetching}
        onPageChange={setPage}
      />

      <AnimatePresence>
        {showAdd && (
          <UserFormModal
            type={userTab}
            onClose={() => setShowAdd(false)}
            onSave={(data: any) => {
              if (userTab === 'businesses') createBiz.mutate(data);
              else if (userTab === 'customers') createCust.mutate(data);
              else if (userTab === 'agents') createAgt.mutate(data);
              else if (userTab === 'consultants') createCons.mutate(data);
              else if (userTab === 'account-managers') createAM.mutate(data);
              setShowAdd(false);
            }}
          />
        )}
        {editing && (
          <UserFormModal
            type={userTab}
            initial={editing}
            onClose={() => setEditing(null)}
            onSave={(data: any) => {
              const id = editing.id as string;
              if (userTab === 'businesses') updateBiz.mutate({ id, data });
              else if (userTab === 'customers') updateCust.mutate({ id, data });
              else if (userTab === 'agents') updateAgt.mutate({ id, data });
              else if (userTab === 'consultants') updateCons.mutate({ id, data });
              else if (userTab === 'account-managers') updateAM.mutate({ id, data });
              setEditing(null);
            }}
          />
        )}
        {whitelabelBusiness && (
          <WhitelabelAccessModal
            business={whitelabelBusiness}
            onClose={() => setWhitelabelBusiness(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function PaginationBar({
  page,
  totalPages,
  total,
  limit,
  disabled,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  disabled?: boolean;
  onPageChange: (page: number) => void;
}) {
  if (total === 0) return null;

  const from = (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);
  const canPrev = page > 1 && !disabled;
  const canNext = page < totalPages && !disabled;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-4">
      <p className="text-xs font-bold text-gray-400">
        Showing <span className="text-gray-700">{from}–{to}</span> of <span className="text-gray-700">{total}</span>
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={!canPrev}
          className="flex items-center gap-1 px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Previous page"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Prev
        </button>
        <span className="px-3 py-2 text-xs font-bold text-gray-500 whitespace-nowrap">
          Page {page} of {Math.max(totalPages, 1)}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={!canNext}
          className="flex items-center gap-1 px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          aria-label="Next page"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

// ── Sub-components (BusinessTable, CustomerTable, etc.) ──

function BusinessTable({ data, onView, onMeetings, onEdit, onDelete, onAdd, onWhitelabel }: any) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left min-w-[760px]">
          <thead><tr className="bg-gray-50/50">
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Business</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Membership</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Status</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Revenue</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest text-center">Actions</th>
          </tr></thead>
          <tbody className="divide-y divide-gray-50">
            {data.map((b: any) => (
              <tr key={b.id} onClick={() => onView(b.userId)} className="hover:bg-gray-50/80 transition-colors group cursor-pointer">
                <td className="px-6 py-4"><div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-blue-50 text-brand-blue rounded-lg flex items-center justify-center font-bold text-xs">{b.name?.charAt(0)}</div>
                  <div><div className="font-bold text-sm text-gray-900">{b.name}</div><div className="text-[10px] text-gray-400 font-bold">{b.email}</div></div>
                </div></td>
                <td className="px-6 py-4"><span className="inline-flex items-center whitespace-nowrap px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest border bg-blue-50 text-blue-700 border-blue-200">{b.membership}</span></td>
                <td className="px-6 py-4"><div className="flex items-center gap-2"><span className={cn("w-2 h-2 rounded-full", b.status === 'Active' ? 'bg-green-500' : b.status === 'Pending' ? 'bg-amber-500' : 'bg-red-500')} /><span className="text-xs font-bold">{b.status}</span></div></td>
                <td className="px-6 py-4 text-sm font-bold text-gray-900">{b.revenue}</td>
                <td className="px-6 py-4"><div className="flex justify-center gap-2">
                  <button onClick={(e) => { e.stopPropagation(); onView(b.userId); }} className="flex items-center gap-1.5 px-2.5 py-2 bg-brand-blue/10 text-brand-blue rounded-lg hover:bg-brand-blue/20 transition-all text-[10px] font-bold" aria-label="View full profile" title="View full profile">
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onMeetings?.(b.userId); }} className="flex items-center gap-1.5 px-2.5 py-2 bg-purple-50 text-purple-700 rounded-lg hover:bg-purple-100 transition-all text-[10px] font-bold" aria-label="View meeting schedule" title="View meeting schedule">
                    <Calendar className="w-3.5 h-3.5" /> Meetings
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onWhitelabel?.(b); }} className="flex items-center gap-1.5 px-2.5 py-2 bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100 transition-all text-[10px] font-bold" aria-label="Give white-label access" title="Give white-label access">
                    <ShieldCheck className="w-3.5 h-3.5" /> Give Access
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onEdit(b); }} className="p-2 bg-gray-50 rounded-lg hover:bg-blue-50 hover:text-brand-blue transition-all" aria-label="Edit"><Edit3 className="w-3.5 h-3.5" /></button>
                  <button onClick={(e) => { e.stopPropagation(); onDelete(b.id); }} className="p-2 bg-gray-50 rounded-lg hover:bg-red-50 hover:text-red-500 transition-all" aria-label="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.length === 0 && <div className="p-12 text-center text-sm font-bold text-gray-400">No businesses found</div>}
    </div>
  );
}

function CustomerTable({ data, onView, onEdit, onDelete }: any) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left min-w-[600px]">
          <thead><tr className="bg-gray-50/50">
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Customer</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Loyalty Points</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Status</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest text-center">Actions</th>
          </tr></thead>
          <tbody className="divide-y divide-gray-50">
            {data.map((c: any) => (
              <tr key={c.id} onClick={() => onView(c.userId)} className="hover:bg-gray-50/80 transition-colors group cursor-pointer">
                <td className="px-6 py-4"><div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center font-bold text-xs">{c.name?.charAt(0)}</div>
                  <div><div className="font-bold text-sm text-gray-900">{c.name}</div><div className="text-[10px] text-gray-400 font-bold">{c.email}</div></div>
                </div></td>
                <td className="px-6 py-4 text-sm font-bold text-gray-900">{c.loyaltyPoints?.toLocaleString()}</td>
                <td className="px-6 py-4"><div className="flex items-center gap-2"><span className={cn("w-2 h-2 rounded-full", c.status === 'Active' ? 'bg-green-500' : 'bg-red-500')} /><span className="text-xs font-bold">{c.status}</span></div></td>
                <td className="px-6 py-4"><div className="flex justify-center gap-2">
                  <button onClick={(e) => { e.stopPropagation(); onView(c.userId); }} className="flex items-center gap-1.5 px-2.5 py-2 bg-brand-blue/10 text-brand-blue rounded-lg hover:bg-brand-blue/20 transition-all text-[10px] font-bold" aria-label="View full profile" title="View full profile">
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onEdit(c); }} className="p-2 bg-gray-50 rounded-lg hover:bg-blue-50 hover:text-brand-blue transition-all" aria-label="Edit"><Edit3 className="w-3.5 h-3.5" /></button>
                  <button onClick={(e) => { e.stopPropagation(); onDelete(c.id); }} className="p-2 bg-gray-50 rounded-lg hover:bg-red-50 hover:text-red-500 transition-all" aria-label="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.length === 0 && <div className="p-12 text-center text-sm font-bold text-gray-400">No customers found</div>}
    </div>
  );
}

function AgentTable({ data, onView, onEdit, onDelete }: any) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left min-w-[600px]">
          <thead><tr className="bg-gray-50/50">
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Agent</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Permissions</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Status</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest text-center">Actions</th>
          </tr></thead>
          <tbody className="divide-y divide-gray-50">
            {data.map((a: any) => (
              <tr key={a.id} onClick={() => onView(a.userId)} className="hover:bg-gray-50/80 transition-colors group cursor-pointer">
                <td className="px-6 py-4"><div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-purple-50 text-purple-600 rounded-lg flex items-center justify-center font-bold text-xs">{a.name?.charAt(0)}</div>
                  <div><div className="font-bold text-sm text-gray-900">{a.name}</div><div className="text-[10px] text-gray-400 font-bold">{a.email}</div></div>
                </div></td>
                <td className="px-6 py-4"><div className="flex gap-1 flex-wrap">{a.permissions?.map((p: string) => <span key={p} className="px-2 py-0.5 bg-gray-100 rounded text-[10px] font-bold text-gray-600">{p}</span>)}</div></td>
                <td className="px-6 py-4"><div className="flex items-center gap-2"><span className={cn("w-2 h-2 rounded-full", a.status === 'Active' ? 'bg-green-500' : 'bg-gray-400')} /><span className="text-xs font-bold">{a.status}</span></div></td>
                <td className="px-6 py-4"><div className="flex justify-center gap-2">
                  <button onClick={(e) => { e.stopPropagation(); onView(a.userId); }} className="flex items-center gap-1.5 px-2.5 py-2 bg-brand-blue/10 text-brand-blue rounded-lg hover:bg-brand-blue/20 transition-all text-[10px] font-bold" aria-label="View full profile" title="View full profile">
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onEdit(a); }} className="p-2 bg-gray-50 rounded-lg hover:bg-blue-50 hover:text-brand-blue transition-all" aria-label="Edit"><Edit3 className="w-3.5 h-3.5" /></button>
                  <button onClick={(e) => { e.stopPropagation(); onDelete(a.id); }} className="p-2 bg-gray-50 rounded-lg hover:bg-red-50 hover:text-red-500 transition-all" aria-label="Delete"><Trash2 className="w-3.5 h-3.5" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.length === 0 && <div className="p-12 text-center text-sm font-bold text-gray-400">No agents found</div>}
    </div>
  );
}

function ConsultantTable({ data, onView, onMeetings, onEdit, onDelete }: any) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left min-w-[600px]">
          <thead><tr className="bg-gray-50/50">
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Consultant</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Specialisation</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Status</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest text-center">Actions</th>
          </tr></thead>
          <tbody className="divide-y divide-gray-50">
            {data.map((c: any) => (
              <tr key={c.id} onClick={() => onView(c.userId)} className="hover:bg-gray-50/80 transition-colors group cursor-pointer">
                <td className="px-6 py-4"><div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-amber-50 text-amber-600 rounded-lg flex items-center justify-center font-bold text-xs">{c.name?.charAt(0)}</div>
                  <div><div className="font-bold text-sm text-gray-900">{c.name}</div><div className="text-[10px] text-gray-400 font-bold">{c.email}</div></div>
                </div></td>
                <td className="px-6 py-4 text-sm font-bold text-gray-700">{c.specialisation}</td>
                <td className="px-6 py-4"><div className="flex items-center gap-2"><span className={cn("w-2 h-2 rounded-full", c.status === 'Active' ? 'bg-green-500' : 'bg-gray-400')} /><span className="text-xs font-bold">{c.status}</span></div></td>
                <td className="px-6 py-4"><div className="flex justify-center gap-2">
                  <button onClick={(e) => { e.stopPropagation(); onView(c.userId); }} className="flex items-center gap-1.5 px-2.5 py-2 bg-brand-blue/10 text-brand-blue rounded-lg hover:bg-brand-blue/20 transition-all text-[10px] font-bold" aria-label="View full profile" title="View full profile">
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onMeetings?.(c.userId); }} className="flex items-center gap-1.5 px-2.5 py-2 bg-purple-50 text-purple-700 rounded-lg hover:bg-purple-100 transition-all text-[10px] font-bold" aria-label="View meeting schedule" title="View meeting schedule">
                    <Calendar className="w-3.5 h-3.5" /> Meetings
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onEdit(c); }} className="p-2 bg-gray-50 rounded-lg hover:bg-blue-50 hover:text-brand-blue transition-all"><Edit3 className="w-3.5 h-3.5" /></button>
                  <button onClick={(e) => { e.stopPropagation(); onDelete(c.id); }} className="p-2 bg-gray-50 rounded-lg hover:bg-red-50 hover:text-red-500 transition-all"><Trash2 className="w-3.5 h-3.5" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.length === 0 && <div className="p-12 text-center text-sm font-bold text-gray-400">No consultants found</div>}
    </div>
  );
}

function AccountManagerTable({ data, onView, onMeetings, onEdit, onDelete }: any) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left min-w-[600px]">
          <thead><tr className="bg-gray-50/50">
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Manager</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Assigned Businesses</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Status</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest text-center">Actions</th>
          </tr></thead>
          <tbody className="divide-y divide-gray-50">
            {data.map((a: any) => (
              <tr key={a.id} onClick={() => onView(a.userId)} className="hover:bg-gray-50/80 transition-colors group cursor-pointer">
                <td className="px-6 py-4"><div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-cyan-50 text-cyan-600 rounded-lg flex items-center justify-center font-bold text-xs">{a.name?.charAt(0)}</div>
                  <div><div className="font-bold text-sm text-gray-900">{a.name}</div><div className="text-[10px] text-gray-400 font-bold">{a.email}</div></div>
                </div></td>
                <td className="px-6 py-4 text-sm font-bold text-gray-900">{a.assignedBusinesses}</td>
                <td className="px-6 py-4"><div className="flex items-center gap-2"><span className={cn("w-2 h-2 rounded-full", a.status === 'Active' ? 'bg-green-500' : 'bg-gray-400')} /><span className="text-xs font-bold">{a.status}</span></div></td>
                <td className="px-6 py-4"><div className="flex justify-center gap-2">
                  <button onClick={(e) => { e.stopPropagation(); onView(a.userId); }} className="flex items-center gap-1.5 px-2.5 py-2 bg-brand-blue/10 text-brand-blue rounded-lg hover:bg-brand-blue/20 transition-all text-[10px] font-bold" aria-label="View full profile" title="View full profile">
                    <Eye className="w-3.5 h-3.5" /> View
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onMeetings?.(a.userId); }} className="flex items-center gap-1.5 px-2.5 py-2 bg-purple-50 text-purple-700 rounded-lg hover:bg-purple-100 transition-all text-[10px] font-bold" aria-label="View meeting schedule" title="View meeting schedule">
                    <Calendar className="w-3.5 h-3.5" /> Meetings
                  </button>
                  <button onClick={(e) => { e.stopPropagation(); onEdit(a); }} className="p-2 bg-gray-50 rounded-lg hover:bg-blue-50 hover:text-brand-blue transition-all"><Edit3 className="w-3.5 h-3.5" /></button>
                  <button onClick={(e) => { e.stopPropagation(); onDelete(a.id); }} className="p-2 bg-gray-50 rounded-lg hover:bg-red-50 hover:text-red-500 transition-all"><Trash2 className="w-3.5 h-3.5" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.length === 0 && <div className="p-12 text-center text-sm font-bold text-gray-400">No account managers found</div>}
    </div>
  );
}

function DeletedUsersTable({ data, onRestore, isRestoring }: { data: any[]; onRestore: (id: string) => void; isRestoring: boolean }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left min-w-[680px]">
          <thead><tr className="bg-gray-50/50">
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Account</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Role</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">Deleted</th>
            <th className="px-6 py-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest text-center">Actions</th>
          </tr></thead>
          <tbody className="divide-y divide-gray-50">
            {data.map((u: any) => (
              <tr key={u.userId} className="hover:bg-gray-50/80 transition-colors">
                <td className="px-6 py-4"><div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-red-50 text-red-600 rounded-lg flex items-center justify-center font-bold text-xs">{u.name?.charAt(0)}</div>
                  <div><div className="font-bold text-sm text-gray-900">{u.name}</div><div className="text-[10px] text-gray-400 font-bold">{u.email}</div></div>
                </div></td>
                <td className="px-6 py-4"><span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest border bg-gray-50 text-gray-600 border-gray-200">{String(u.role || '').replace(/_/g, ' ')}</span></td>
                <td className="px-6 py-4 text-xs font-bold text-gray-500">{u.deletedAt ? new Date(u.deletedAt).toLocaleString('en-GB') : '—'}</td>
                <td className="px-6 py-4"><div className="flex justify-center">
                  <button disabled={isRestoring} onClick={() => onRestore(u.userId)} className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100 transition-all text-[10px] font-bold disabled:opacity-50" title="Restore this account">
                    <RotateCcw className="w-3.5 h-3.5" /> Restore
                  </button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.length === 0 && <div className="p-12 text-center text-sm font-bold text-gray-400">No deleted accounts</div>}
    </div>
  );
}

function UserFormModal({ type, initial, onClose, onSave }: any) {
  const [form, setForm] = useState<any>(initial || getDefaults(type));

  const fields = getFormFields(type, form, setForm);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/20 backdrop-blur-sm">
      <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="bg-white rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h4 className="text-lg font-bold">{initial ? 'Edit' : 'Add'} {type === 'businesses' ? 'Business' : type === 'customers' ? 'Customer' : type === 'agents' ? 'Agent' : type === 'consultants' ? 'Consultant' : 'Account Manager'}</h4>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-xl transition-all"><X className="w-5 h-5 text-gray-400" /></button>
        </div>
        <div className="p-6 space-y-4">
          {fields.map((f: any) => (
            <div key={f.name} className="space-y-1.5">
              <label className="text-[10px] font-bold text-gray-400 uppercase tracking-widest pl-2">{f.label}</label>
              {f.type === 'select' ? (
                <select value={form[f.name]} onChange={e => setForm({ ...form, [f.name]: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-brand-blue/20">
                  {f.options.map((o: string) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : f.type === 'multi-select' ? (
                <div className="flex flex-wrap gap-1.5 p-2 bg-gray-50 rounded-xl border border-gray-200">
                  {f.options.map((o: string) => (
                    <button key={o} type="button" onClick={() => {
                      const arr = form[f.name] || [];
                      setForm({ ...form, [f.name]: arr.includes(o) ? arr.filter((x: string) => x !== o) : [...arr, o] });
                    }} className={cn("px-3 py-1.5 rounded-lg text-xs font-bold transition-all", (form[f.name] || []).includes(o) ? "bg-brand-blue text-white" : "bg-white text-gray-500 hover:bg-gray-100")}>{o}</button>
                  ))}
                </div>
              ) : (
                <input type={f.type || 'text'} value={form[f.name] || ''} onChange={e => setForm({ ...form, [f.name]: e.target.value })} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-brand-blue/20" />
              )}
            </div>
          ))}
        </div>
        <div className="px-6 py-4 border-t border-gray-100 flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 bg-gray-50 rounded-xl font-bold text-sm text-gray-500 hover:bg-gray-100 transition-all">Cancel</button>
          <button onClick={() => onSave(form)} className="flex-1 py-3 bg-brand-blue text-white rounded-xl font-bold text-sm hover:bg-blue-600 transition-all shadow-glow">{initial ? 'Save Changes' : 'Create'}</button>
        </div>
      </motion.div>
    </div>
  );
}

function getDefaults(type: string) {
  switch (type) {
    case 'businesses': return { name: '', email: '', phone: '', membership: 'Bronze Normal', platformAccess: ['Loyalty'], status: 'Pending', revenue: '£0', source: 'GBS Loyalty', joined: new Date().toISOString().split('T')[0], googleVerified: false };
    case 'customers': return { name: '', email: '', phone: '', loyaltyPoints: 0, platformUsage: [], membershipStatus: 'None', status: 'Active' };
    case 'agents': return { name: '', email: '', phone: '', permissions: ['View Businesses'], status: 'Active' };
    case 'consultants': return { name: '', email: '', phone: '', specialisation: '', status: 'Active' };
    case 'account-managers': return { name: '', email: '', phone: '', assignedBusinesses: 0, status: 'Active' };
    default: return {};
  }
}

function getFormFields(type: string, form: any, setForm: any) {
  const base = [
    { name: 'name', label: 'Full Name', type: 'text' },
    { name: 'email', label: 'Email Address', type: 'email' },
    { name: 'phone', label: 'Phone Number', type: 'text' },
  ];
  switch (type) {
    case 'businesses': return [
      ...base,
      { name: 'membership', label: 'Membership Tier', type: 'select', options: ['Bronze Normal', 'Silver Normal', 'Gold Pro', 'Gold Pro+', 'Platinum Normal'] },
      { name: 'platformAccess', label: 'Platform Access', type: 'multi-select', options: ['Loyalty', 'Mall', 'Rewards', 'Spin', 'Audit', 'Expo'] },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Pending', 'Suspended', 'Verified'] },
      { name: 'revenue', label: 'Monthly Revenue', type: 'text' },
      { name: 'source', label: 'Source', type: 'select', options: ['GBS Loyalty', 'Mcom Mall', 'Mcom Rewards', 'Mcom Spin', 'GBS Audit', 'GBS Expo', 'McomQ Link'] },
    ];
    case 'customers': return [
      ...base,
      { name: 'loyaltyPoints', label: 'Loyalty Points', type: 'number' },
      { name: 'platformUsage', label: 'Platform Usage', type: 'multi-select', options: ['Rewards', 'Spin', 'Mall', 'Audit', 'Expo'] },
      { name: 'membershipStatus', label: 'Membership Status', type: 'text' },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Suspended'] },
    ];
    case 'agents': return [
      ...base,
      { name: 'permissions', label: 'Permissions', type: 'multi-select', options: ['View Businesses', 'Edit Businesses', 'View Customers', 'Edit Customers', 'Support Access', 'Manage Platforms'] },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Deactivated'] },
    ];
    case 'consultants': return [
      ...base,
      { name: 'specialisation', label: 'Specialisation', type: 'text' },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] },
    ];
    case 'account-managers': return [
      ...base,
      { name: 'assignedBusinesses', label: 'Assigned Businesses', type: 'number' },
      { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] },
    ];
    default: return base;
  }
}

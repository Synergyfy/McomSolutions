import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import CHSLogo from './CHSLogo';
import {
  LayoutDashboard, Users, Building2, Gem, RefreshCw,
  Shield, KeyRound, Store, Rocket, DollarSign, Receipt,
  BarChart3, FileText, Bell, LifeBuoy, ClipboardList, Settings,
  Terminal, Crown, LogOut, Menu, X, ChevronDown, Search,
  ChevronRight, ShoppingBag, AppWindow, Wallet, Layers, BookOpen, Ticket, UserCog, Gift,
  Handshake, Tag, Coins, AlertTriangle, GraduationCap
} from 'lucide-react';
import { cn } from '../lib/utils';
import { useAdminAuth } from '../context/AdminAuthContext';
import { useAdminNotifications } from '../services/admin/hooks';

export type AdminTab =
  'dashboard' | 'users'
  | 'memberships' | 'access' | 'subscriptions' | 'coupons' | 'dashboard-access'
  | 'platform-access'
  | 'external-products'
  | 'payments' | 'billing'
  | 'analytics' | 'reports'
  | 'notifications' | 'support'
  | 'audit-logs'
  | 'console'
  | 'wallet'
  | 'mcom-pay'
  | 'programme' | 'programme-progress'
  | 'foundational-programme'
  | 'business-nominations'
  | 'affiliate-tasks'
  | 'system-settings' | 'developer-center' | 'super-admin'
  | 'high-streets' | 'boroughs' | 'local-malls'
  | 'sectors-categories' | 'cities' | 'referrals'
  | 'local-affiliates' | 'affiliate-offers' | 'affiliate-rewards' | 'affiliate-reconciliation';

interface NavGroup {
  label: string;
  items: { tab: AdminTab; icon: any; label: string }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [{ tab: 'dashboard', icon: LayoutDashboard, label: 'Ecosystem Dashboard' }],
  },
  {
    label: 'Programme',
    items: [
      { tab: 'programme', icon: Rocket, label: 'Activity Programme' },
      { tab: 'programme-progress', icon: ClipboardList, label: 'Programme Progress' },
      { tab: 'foundational-programme', icon: GraduationCap, label: 'Foundational Access' },
      { tab: 'business-nominations', icon: Store, label: 'Business Nominations' },
      { tab: 'affiliate-tasks', icon: UserCog, label: 'Affiliate Tasks' },
    ],
  },
  {
    label: 'Ecosystem',
    items: [
      { tab: 'cities', icon: Building2, label: 'Cities' },
      { tab: 'high-streets', icon: Store, label: 'High Streets' },
      { tab: 'boroughs', icon: Building2, label: 'Boroughs' },
      { tab: 'local-malls', icon: ShoppingBag, label: 'LocalMalls' },
      { tab: 'sectors-categories', icon: Layers, label: 'Sectors & Categories' },
    ],
  },
  {
    label: 'User Management',
    items: [
      { tab: 'users', icon: Users, label: 'All Users' },
      { tab: 'referrals', icon: Gift, label: 'Referral Rewards' },
    ],
  },
  {
    label: 'Local Affiliates',
    items: [
      { tab: 'local-affiliates', icon: Handshake, label: 'Affiliates' },
      { tab: 'affiliate-offers', icon: Tag, label: 'Offers & Campaigns' },
      { tab: 'affiliate-rewards', icon: Coins, label: 'Rewards & Redemptions' },
      { tab: 'affiliate-reconciliation', icon: AlertTriangle, label: 'Reconciliation' },
    ],
  },
  {
    label: 'Plans & Billing',
    items: [
      { tab: 'memberships', icon: Gem, label: 'Plans & Billing' },
      { tab: 'dashboard-access', icon: Shield, label: 'Dashboard Access' },
      { tab: 'access', icon: KeyRound, label: 'Access Passes' },
      { tab: 'subscriptions', icon: RefreshCw, label: 'Subscriptions' },
      { tab: 'coupons', icon: Ticket, label: 'Coupons' },
    ],
  },
  {
    label: 'Platforms',
    items: [
      { tab: 'platform-access', icon: Rocket, label: 'Platforms' },
      { tab: 'external-products', icon: AppWindow, label: 'External Products' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { tab: 'payments', icon: DollarSign, label: 'Payments' },
      { tab: 'billing', icon: Receipt, label: 'Billing' },
      { tab: 'wallet', icon: Wallet, label: 'Wallet Management' },
      { tab: 'mcom-pay', icon: BookOpen, label: 'MCOM Pay Ledger' },
    ],
  },
  {
    label: 'Console',
    items: [
      { tab: 'console', icon: AppWindow, label: 'MCOM Console' },
    ],
  },
  {
    label: 'Analytics',
    items: [
      { tab: 'analytics', icon: BarChart3, label: 'Analytics Center' },
      { tab: 'reports', icon: FileText, label: 'Reporting' },
    ],
  },
  {
    label: 'Communication',
    items: [
      { tab: 'notifications', icon: Bell, label: 'Notifications' },
      { tab: 'support', icon: LifeBuoy, label: 'Support' },
    ],
  },
  {
    label: 'System',
    items: [
      { tab: 'audit-logs', icon: ClipboardList, label: 'Audit Logs' },
      { tab: 'system-settings', icon: Settings, label: 'System Settings' },
      { tab: 'developer-center', icon: Terminal, label: 'Developer Center' },
      { tab: 'super-admin', icon: Crown, label: 'Super Admin' },
    ],
  },
];

interface AdminLayoutProps {
  activeTab: AdminTab;
  onTabChange: (tab: AdminTab) => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  headerActions?: React.ReactNode;
}

export default function AdminLayout({ activeTab, onTabChange, title, subtitle, children, headerActions }: AdminLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const sidebarNavRef = useRef<HTMLElement | null>(null);
  const { admin, logout } = useAdminAuth();

  // Keep the active admin section visible when the sidebar list is taller than
  // the viewport (e.g. Foundational Access is selected via a deep link or
  // navigation from another panel).
  useEffect(() => {
    const nav = sidebarNavRef.current;
    if (!nav) return;
    const active = nav.querySelector<HTMLElement>('[data-admin-active="true"]');
    active?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeTab]);
  const navigate = useNavigate();
  // Real broadcast notifications feed the header bell (no fake indicator).
  const { data: notifsRes } = useAdminNotifications({ page: 1, limit: 5 });
  const recentNotifs: any[] = notifsRes?.data ?? [];
  const scheduledCount = recentNotifs.filter(n => n.status === 'Scheduled').length;

  const handleLogout = () => {
    setUserMenuOpen(false);
    logout();
    navigate('/admin/login');
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex text-gray-900">
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={cn(
        "fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] bg-white border-r border-gray-200 flex flex-col",
        "transition-transform duration-300 ease-in-out",
        sidebarOpen ? "translate-x-0" : "-translate-x-full",
        "lg:translate-x-0"
      )}>
        <div className="p-5 sm:p-6 flex items-center justify-between border-b border-gray-100">
          <Link to="/" className="flex items-center">
            <CHSLogo variant="full" size="md" imageClassName="h-9" subtitle="Admin Hub" />
          </Link>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-2 text-gray-400 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-colors" aria-label="Close sidebar">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav
          ref={sidebarNavRef}
          className="flex-1 px-3 py-4 overflow-y-auto space-y-1"
          style={{ scrollbarWidth: 'thin', scrollbarColor: '#cbd5e1 transparent' }}
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-3 py-2 mt-4 mb-1">
                <span className="text-[9px] font-bold text-gray-400 uppercase tracking-widest">{group.label}</span>
              </div>
              {group.items.map((item) => (
                <button
                  key={item.tab}
                  data-admin-active={activeTab === item.tab ? 'true' : 'false'}
                  onClick={() => { onTabChange(item.tab); setSidebarOpen(false); }}
                  className={cn(
                    "w-full flex items-center gap-3 p-3 rounded-xl transition-all group text-left",
                    activeTab === item.tab
                      ? "bg-brand-blue text-white shadow-glow"
                      : "text-gray-500 hover:text-gray-900 hover:bg-gray-50"
                  )}
                >
                  <item.icon className={cn("w-4 h-4 flex-shrink-0", activeTab === item.tab ? "text-white" : "text-gray-400 group-hover:text-gray-900")} />
                  <span className="font-semibold text-xs">{item.label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-gray-100">
          <button onClick={handleLogout} className="w-full flex items-center gap-3 p-3 text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded-xl transition-all group">
            <LogOut className="w-4 h-4 group-hover:rotate-180 transition-transform" />
            <span className="font-semibold text-xs">Sign Out</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 lg:ml-72 bg-mesh min-h-screen flex flex-col min-w-0 overflow-x-hidden">
        <header className={cn(
          "sticky top-0 px-3 sm:px-6 lg:px-8 py-3 md:py-4 flex items-center justify-between bg-white/90 backdrop-blur-md border-b border-gray-200 gap-2 sm:gap-4 transition-all",
          userMenuOpen ? "z-50" : "z-30"
        )}>
          <div className="flex items-center gap-2.5 sm:gap-4 min-w-0 flex-1">
            <button onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 text-gray-500 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-colors shrink-0" aria-label="Open sidebar">
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg md:text-xl font-bold tracking-tight text-gray-900 truncate">{title}</h1>
              {subtitle && <p className="text-xs text-gray-500 font-medium hidden sm:block truncate">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 md:gap-4 shrink-0">
            {headerActions}
            <div className="relative shrink-0">
              <button
                onClick={() => { setNotifOpen(!notifOpen); setUserMenuOpen(false); }}
                className="p-2 text-gray-400 hover:text-gray-600 relative"
                aria-label="Notifications"
                title={scheduledCount > 0 ? `${scheduledCount} scheduled notifications` : 'Notifications'}
              >
                <Bell className="w-4 h-4" />
                {scheduledCount > 0 && (
                  <span className="absolute top-1 right-1 w-2 h-2 bg-brand-blue rounded-full" />
                )}
              </button>
              {notifOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setNotifOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-2xl border border-gray-200 p-2 z-50">
                    <div className="px-3 py-2 border-b border-gray-100 mb-1">
                      <div className="font-bold text-gray-900 text-sm">Notifications</div>
                      <div className="text-[11px] text-gray-500">{scheduledCount} scheduled · {recentNotifs.length} recent</div>
                    </div>
                    {recentNotifs.length === 0 ? (
                      <p className="px-3 py-4 text-xs text-gray-400 text-center">No broadcast notifications yet.</p>
                    ) : (
                      recentNotifs.slice(0, 5).map((n: any) => (
                        <div key={n.id} className="px-3 py-2 rounded-xl hover:bg-gray-50">
                          <div className="font-semibold text-xs text-gray-900 truncate">{n.title}</div>
                          <div className="text-[10px] text-gray-500">{n.status} · {(n.audience ?? []).join(', ')}</div>
                        </div>
                      ))
                    )}
                    <button
                      onClick={() => { setNotifOpen(false); onTabChange('notifications'); }}
                      className="w-full mt-1 px-3 py-2 rounded-xl text-xs font-bold text-brand-blue hover:bg-blue-50 transition-colors text-center"
                    >
                      Manage notifications
                    </button>
                  </div>
                </>
              )}
            </div>
            <div className={cn("relative shrink-0", userMenuOpen && "z-50")}>
              <button onClick={() => setUserMenuOpen(!userMenuOpen)} className="flex items-center gap-2 pl-2 sm:pl-3 border-l border-gray-200 group">
                <div className="text-right hidden sm:block">
                  <div className="text-xs font-bold text-gray-900 group-hover:text-brand-blue transition-colors">{admin?.name || 'Admin'}</div>
                  <div className="text-[9px] text-gray-500 font-bold uppercase">{admin?.role || 'Admin'}</div>
                </div>
                <div className="w-8 h-8 bg-brand-dark rounded-xl flex items-center justify-center text-white font-bold text-xs shadow-glow">{admin?.avatar || 'AS'}</div>
                <ChevronDown className={cn("w-3 h-3 text-gray-400 transition-transform hidden sm:block", userMenuOpen && "rotate-180")} />
              </button>

              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white rounded-2xl shadow-2xl border border-gray-200 p-2 z-50">
                    <div className="px-3 py-3 border-b border-gray-100 mb-1">
                      <div className="font-bold text-gray-900 text-sm">{admin?.name}</div>
                      <div className="text-xs text-gray-500">{admin?.email}</div>
                    </div>
                    <div className="border-t border-gray-100 pt-1 mt-1">
                      <button onClick={handleLogout} className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-red-50 transition-colors group">
                        <div className="p-1.5 rounded-lg bg-red-50 text-red-500"><LogOut className="w-4 h-4" /></div>
                        <div className="text-left">
                          <div className="font-semibold text-red-600 text-sm">Sign Out</div>
                          <div className="text-xs text-gray-500">Return to login</div>
                        </div>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <div className="flex-1 p-3 sm:p-6 lg:p-8 min-w-0">
          {children}
        </div>
      </main>
    </div>
  );
}

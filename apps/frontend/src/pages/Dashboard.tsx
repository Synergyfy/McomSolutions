import { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import CHSLogo from '../components/CHSLogo';
import {
  Search, Bell, Settings, Grid, LogOut, Menu, X,
  LayoutDashboard, HelpCircle, CreditCard,
  Wallet, Building2, ShieldCheck, Store,
  User, Users, ChevronDown, ExternalLink, MoreHorizontal, MessageSquare, Ticket, KeyRound, UserCog, ClipboardList, Handshake, Calendar, GraduationCap, Lock
} from 'lucide-react';
import { cn } from '../lib/utils';
import { useProfile } from '../services/business/hooks';
import { useLogout } from '../services/auth/hooks';
import { useAuthenticatedAssetUrl } from '../hooks/useAuthenticatedAssetUrl';
import DashboardMemberships from '../components/DashboardMemberships';
import DashboardCoupons from '../components/DashboardCoupons';
import DashboardMessages from '../components/DashboardMessages';
import DashboardAccountManager from '../components/DashboardAccountManager';
import DashboardMeetings from '../components/DashboardMeetings';
import DashboardDelegatedTasks from '../components/DashboardDelegatedTasks';
import TaskComposer from '../components/task-composer/TaskComposer';

import DashboardOverview from '../components/DashboardOverview';
import DashboardAllProducts from '../components/DashboardAllProducts';
import LocalMallPanel from '../components/LocalMallPanel';
import DashboardBilling from '../components/DashboardBilling';
import DashboardBusinessProfile from '../components/DashboardBusinessProfile';
import DashboardAccess from '../components/DashboardAccess';
import DashboardAccessPasses from '../components/DashboardAccessPasses';
import DashboardNotifications from '../components/DashboardNotifications';
import DashboardSupport from '../components/DashboardSupport';
import DashboardSettings from '../components/DashboardSettings';
import DashboardWallet from '../components/DashboardWallet';
import DashboardReferrals from '../components/DashboardReferrals';
import FirstDashboardWelcome from '../components/FirstDashboardWelcome';
import VerificationPaymentModal from '../components/payment/VerificationPaymentModal';
import BusinessSetupGate from '../components/onboarding/BusinessSetupGate';
import FoundationalProgrammePage from './dashboard/FoundationalProgrammePage';
import { useOnboardingState } from '../services/onboarding/hooks';
import { apiClient } from '../services/api';

const DASHBOARD_TABS = [
  'overview', 'foundational', 'local-mall', 'all-products', 'access', 'access-passes', 'notifications', 'messages',
  'account-manager', 'meetings', 'tasks',
  'memberships', 'billing', 'business-profile',
  'referrals', 'support', 'settings', 'wallet', 'coupons',
] as const;

// Tabs available to a business whose only active route is the Foundational
// Access Programme (product areas stay locked until they hold a pass/membership).
const FOUNDATIONAL_ALLOWED_TABS = [
  'overview', 'foundational', 'local-mall', 'billing', 'business-profile', 'settings',
  'notifications', 'support', 'memberships', 'access-passes',
] as const;

// Tabs a business can still reach once their trial/access period has expired.
// Purchase flows restore access, and `foundational` stays reachable read-only
// so completed/expired participants can still inspect their history & outcomes.
const EXPIRED_ACCESS_ALLOWED_TABS = ['memberships', 'access-passes', 'foundational'] as const;

export default function Dashboard() {
  const location = useLocation();
  const pathTab = location.pathname.replace(/^\/dashboard\/?/, '').split('/')[0] || 'overview';
  const activeTab = (DASHBOARD_TABS as readonly string[]).includes(pathTab) ? pathTab : 'overview';
  const isTaskComposer = location.pathname === '/dashboard/tasks/new';
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const { data: profile, refetch: refetchProfile } = useProfile();
  const { data: onboardingRes, refetch: refetchOnboarding } = useOnboardingState(
    typeof window !== 'undefined' && !!localStorage.getItem('auth_token'),
  );
  const onboardingState = onboardingRes?.data;
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [trialConfigDays, setTrialConfigDays] = useState(14);
  const [verificationFeeAmount, setVerificationFeeAmount] = useState(1.00);
  const [trialFree, setTrialFree] = useState(false);
  const [accessPolicyLoaded, setAccessPolicyLoaded] = useState(false);
  const logout = useLogout();
  const [showFirstWelcome, setShowFirstWelcome] = useState(() => {
    return localStorage.getItem('firstDashboardLogin') === 'true';
  });
  const navigate = useNavigate();

  useEffect(() => {
    // Fetch active programme trial access settings
    apiClient.get('/programme/settings')
      .then((res: any) => {
        if (res?.data?.data) {
          if (res.data.data.trialAccessDays) setTrialConfigDays(res.data.data.trialAccessDays);
          if (res.data.data.verificationFeeAmount) setVerificationFeeAmount(res.data.data.verificationFeeAmount);
          if (typeof res.data.data.trialFree === 'boolean') {
            setTrialFree(res.data.data.trialFree);
          }
        }
      })
      .catch(() => {})
      .finally(() => setAccessPolicyLoaded(true));
  }, []);

  useEffect(() => {
    // Check if token exists, redirect if not
    const token = localStorage.getItem('auth_token');
    if (!token) {
      navigate('/login');
      return;
    }
    const storedUserRaw = localStorage.getItem('business_user');
    if (storedUserRaw) {
      try {
        const u = JSON.parse(storedUserRaw);
        if (u?.role === 'CUSTOMER') {
          navigate('/customer', { replace: true });
        }
      } catch {
        // ignore
      }
    }
  }, [navigate]);

  useEffect(() => {
    if (!onboardingState) return;
    if (onboardingState.stage === 'ACCOUNT_ONLY' || onboardingState.stage === 'ROUTE_PAYMENT_PENDING') {
      navigate('/onboarding/route', { replace: true });
    }
  }, [onboardingState, navigate]);

  const handleNav = (tab: string) => {
    setSidebarOpen(false);
    setMoreSheetOpen(false);
    navigate(tab === 'overview' ? '/dashboard' : `/dashboard/${tab}`);
  };

  const handleLogout = () => {
    setUserMenuOpen(false);
    logout();
  };

  
  const membershipLevel = profile?.membershipLevel;
  const hasActiveMembership = (membershipLevel && membershipLevel !== 'Bronze' && profile?.membershipStatus === 'active') || 
    (profile?.membershipExpiresAt && new Date(profile.membershipExpiresAt) > new Date());
  
  const hasPaidVerification = Boolean(profile?.hasPaidVerificationFee);
  const paidTrialExpiresAt = profile?.trialAccessExpiresAt ? new Date(profile.trialAccessExpiresAt) : null;

  // The backend onboarding state is authoritative for trial eligibility — it
  // applies the account-first route guard (verification-optional auto-trials
  // only apply to legacy profiles or an explicit FREE_TRIAL route choice).
  // Only fall back to the paid-trial timestamp before that snapshot loads.
  const serverTrialActive = onboardingState ? Boolean(onboardingState.active?.trial?.active) : null;
  const serverTrialExpiresAt = onboardingState?.active?.trial?.expiresAt
    ? new Date(onboardingState.active.trial.expiresAt)
    : null;
  const trialExpiresAt = onboardingState ? serverTrialExpiresAt : paidTrialExpiresAt;
  const fallbackTrialActive = Boolean(
    paidTrialExpiresAt && paidTrialExpiresAt.getTime() > Date.now(),
  );
  const isTrialActive =
    !hasActiveMembership && (serverTrialActive !== null ? serverTrialActive : fallbackTrialActive);
  const daysRemaining = trialExpiresAt ? Math.max(0, Math.ceil((trialExpiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24))) : 0;
  const hasActiveFoundationalEnrolment = Boolean(onboardingState?.active?.foundational);
  // Businesses that joined via Foundational Access or a Product Access Pass
  // (or have completed/expired history in either) are not unverified trial
  // accounts — once their programme/pass finishes, they should hit the expired
  // access flow (which keeps foundational outcomes, memberships and access
  // passes reachable) rather than the blocking £1 trial verification modal.
  const hasNonTrialRouteHistory = Boolean(
    onboardingState?.history?.hasFoundational ||
      onboardingState?.history?.hasAccessPass ||
      onboardingState?.selectedRoute === 'FOUNDATIONAL_ACCESS' ||
      onboardingState?.selectedRoute === 'PRODUCT_ACCESS_PASS',
  );
  const isUnverifiedBase = accessPolicyLoaded && Boolean(profile) && !hasActiveMembership && !trialFree && !hasPaidVerification;

  // An access pass (or any directly purchased platform package) is provisioned
  // as an active, unexpired `packages` row on the business profile.
  const hasActiveAccessPass = ((profile as any)?.packages ?? []).some((pkg: any) => {
    const status = String(pkg?.status || 'active').toLowerCase();
    if (status !== 'active') return false;
    if (!pkg?.expiresAt) return true; // lifetime pass
    const expiresAt = new Date(pkg.expiresAt);
    return !isNaN(expiresAt.getTime()) && expiresAt.getTime() > Date.now();
  });

  const isUnverified =
    isUnverifiedBase &&
    !hasActiveFoundationalEnrolment &&
    !hasActiveAccessPass &&
    !hasNonTrialRouteHistory;
  // Dashboard access requires one of: active membership, active trial, active access pass, active foundational enrolment.
  const hasDashboardAccess = hasActiveMembership || isTrialActive || hasActiveAccessPass || hasActiveFoundationalEnrolment;
  const isAccessExpired = accessPolicyLoaded && Boolean(profile) && !hasDashboardAccess && !isUnverified;
  const foundationalOnly = hasActiveFoundationalEnrolment && !hasActiveMembership && !isTrialActive && !hasActiveAccessPass;
  const setupGateOpen = Boolean(
    onboardingState &&
      onboardingState.stage === 'ROUTE_ACTIVE_SETUP' &&
      !onboardingState.profile.profileSetupCompleted,
  );
  const isFoundationalLockedTab = (tab: string) =>
    foundationalOnly && !(FOUNDATIONAL_ALLOWED_TABS as readonly string[]).includes(tab);
  const lockedForFoundational = isFoundationalLockedTab(activeTab);

  // Expired businesses are locked to the purchase flows (memberships / access passes)
  // so they can actually restore access instead of being trapped behind the modal.
  const isExpiredAccessTab = (EXPIRED_ACCESS_ALLOWED_TABS as readonly string[]).includes(activeTab);
  const showAccessExpiredGate = isAccessExpired && !isExpiredAccessTab;

  const displayName = profile?.businessName || 'Business Owner';
  const displayEmail = profile?.email || 'owner@mcomsolutions.co.uk';
  const displayInitials = displayName ? displayName.slice(0, 2).toUpperCase() : 'BO';
  const businessLogoUrl = useAuthenticatedAssetUrl(profile?.logoUrl);

  return (
    <div className="min-h-screen bg-[#F9FAFB] flex text-gray-900">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-40 w-72 bg-white border-r border-gray-200 flex flex-col",
        "transition-transform duration-300 ease-in-out",
        sidebarOpen ? "translate-x-0" : "-translate-x-full",
        "lg:translate-x-0"
      )}>
        <div className="p-6 flex items-center justify-between">
          <Link to="/" className="flex items-center">
            <CHSLogo variant="full" size="md" imageClassName="h-9" />
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-2 text-gray-400 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-4 py-6 space-y-2 overflow-y-auto scrollbar-hide">
          <NavItem icon={LayoutDashboard} label="Overview" active={activeTab === 'overview'} locked={isFoundationalLockedTab('overview')} onClick={() => handleNav('overview')} />
          {onboardingState?.flags?.foundationalProgramme !== false && (
            <NavItem icon={GraduationCap} label="Foundational Access" active={activeTab === 'foundational'} locked={isFoundationalLockedTab('foundational')} onClick={() => handleNav('foundational')} />
          )}
          <NavItem icon={Store} label="Local Mall" active={activeTab === 'local-mall'} locked={isFoundationalLockedTab('local-mall')} onClick={() => handleNav('local-mall')} />
          <NavItem icon={Grid} label="All Products" active={activeTab === 'all-products'} locked={isFoundationalLockedTab('all-products')} onClick={() => handleNav('all-products')} />
          <NavItem icon={ShieldCheck} label="Access & Limits" active={activeTab === 'access'} locked={isFoundationalLockedTab('access')} onClick={() => handleNav('access')} />
          <NavItem icon={Bell} label="Notifications" active={activeTab === 'notifications'} locked={isFoundationalLockedTab('notifications')} onClick={() => handleNav('notifications')} />
          <NavItem icon={MessageSquare} label="Messages" active={activeTab === 'messages'} locked={isFoundationalLockedTab('messages')} onClick={() => handleNav('messages')} />
          <NavItem icon={UserCog} label="Account Manager" active={activeTab === 'account-manager'} locked={isFoundationalLockedTab('account-manager')} onClick={() => handleNav('account-manager')} />
          <NavItem icon={Calendar} label="Meetings" active={activeTab === 'meetings'} locked={isFoundationalLockedTab('meetings')} onClick={() => handleNav('meetings')} />
          <NavItem icon={ClipboardList} label="Task Delegation" active={activeTab === 'tasks'} locked={isFoundationalLockedTab('tasks')} onClick={() => handleNav('tasks')} />
          <div className="pt-8 pb-4 px-4">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Earn</span>
          </div>
          <NavItem
            icon={Handshake}
            label="Local Affiliate Hub"
            onClick={() => {
              setSidebarOpen(false);
              navigate('/affiliate-hub');
            }}
          />
          <div className="pt-8 pb-4 px-4">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Billing & Plans</span>
          </div>
          <NavItem icon={CreditCard} label="Memberships" active={activeTab === 'memberships'} locked={isFoundationalLockedTab('memberships')} onClick={() => handleNav('memberships')} />
          <NavItem icon={KeyRound} label="Access Passes" active={activeTab === 'access-passes'} locked={isFoundationalLockedTab('access-passes')} onClick={() => handleNav('access-passes')} />
          <NavItem icon={Ticket} label="My Coupons" active={activeTab === 'coupons'} locked={isFoundationalLockedTab('coupons')} onClick={() => handleNav('coupons')} />

          <div className="pt-8 pb-4 px-4">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Account</span>
          </div>
          <NavItem icon={Wallet} label="Billing" active={activeTab === 'billing'} locked={isFoundationalLockedTab('billing')} onClick={() => handleNav('billing')} />
          <NavItem icon={Wallet} label="Wallet" active={activeTab === 'wallet'} locked={isFoundationalLockedTab('wallet')} onClick={() => handleNav('wallet')} />
          <NavItem icon={Building2} label="Business Profile" active={activeTab === 'business-profile'} locked={isFoundationalLockedTab('business-profile')} onClick={() => handleNav('business-profile')} />
          <NavItem icon={Users} label="Referrals" active={activeTab === 'referrals'} locked={isFoundationalLockedTab('referrals')} onClick={() => handleNav('referrals')} />
          <NavItem icon={HelpCircle} label="Support Center" active={activeTab === 'support'} locked={isFoundationalLockedTab('support')} onClick={() => handleNav('support')} />
          <NavItem icon={Settings} label="Settings" active={activeTab === 'settings'} locked={isFoundationalLockedTab('settings')} onClick={() => handleNav('settings')} />
        </nav>

        <div className="p-6 space-y-4">
          <button onClick={handleLogout} className="w-full flex items-center gap-3 p-4 text-gray-500 hover:text-gray-900 hover:bg-gray-50 rounded-2xl transition-all group">
            <LogOut className="w-5 h-5 group-hover:rotate-180 transition-transform" />
            <span className="font-bold text-sm">Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 lg:ml-72 min-w-0 max-w-full bg-mesh min-h-screen pb-20 lg:pb-0 overflow-x-hidden">
        <header className={cn(
          "sticky top-0 px-4 sm:px-6 lg:px-12 py-3 md:py-6 flex items-center justify-between bg-white/90 backdrop-blur-md border-b border-gray-200 transition-all",
          userMenuOpen ? "z-50" : "z-30"
        )}>
          <div className="flex items-center gap-4">
            {/* Hamburger hidden on mobile — replaced by bottom tab nav */}
            <div className="relative w-full max-w-xs hidden sm:block">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 w-4 h-4" />
              <input
                type="text"
                placeholder="Search ecosystem..."
                className="w-full pl-12 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:bg-white transition-all text-sm"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 md:gap-6">
            <button className="p-2 text-gray-400 hover:text-gray-600 relative">
              <Bell className="w-5 h-5" />
              <span className="absolute top-2 right-2 w-2 h-2 bg-orange-500 rounded-full" />
            </button>
            <button className="p-2 text-gray-400 hover:text-gray-600">
              <HelpCircle className="w-5 h-5" />
            </button>

            {/* User Menu Dropdown */}
            <div className={cn("relative", userMenuOpen && "z-50")}>
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex items-center gap-2 md:gap-3 pl-2 md:pl-4 border-l border-gray-200 group"
              >
                <div className="text-right hidden sm:block">
                  <div className="text-sm font-bold text-gray-900 group-hover:text-orange-500 transition-colors">{displayName}</div>
                  <div className="text-[10px] text-gray-500 font-bold uppercase">Business</div>
                </div>
                <div className="w-9 h-9 md:w-10 md:h-10 bg-gradient-to-br from-orange-500 to-orange-600 rounded-xl flex items-center justify-center text-white font-black shadow-glow overflow-hidden">
                  {businessLogoUrl ? (
                    <img
                      src={businessLogoUrl}
                      alt={displayName}
                      className="w-full h-full object-contain p-0.5 bg-white"
                    />
                  ) : (
                    displayInitials
                  )}
                </div>
                <ChevronDown className={cn("w-4 h-4 text-gray-400 transition-transform hidden sm:block", userMenuOpen && "rotate-180")} />
              </button>

              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40 bg-black/5" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-gray-200 p-3 z-50">
                    <div className="px-3 py-3 border-b border-gray-100 mb-2">
                      <div className="font-bold text-gray-900 text-sm">{displayName}</div>
                      <div className="text-xs text-gray-500">{displayEmail}</div>
                    </div>

                    <button onClick={() => { setUserMenuOpen(false); handleNav('business-profile'); }} className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors group">
                      <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600"><Building2 className="w-4 h-4" /></div>
                      <div className="text-left">
                        <div className="font-semibold text-gray-900 text-sm group-hover:text-orange-500 transition-colors">Business Profile</div>
                        <div className="text-xs text-gray-500">Manage your company info</div>
                      </div>
                    </button>

                    <button onClick={() => { setUserMenuOpen(false); handleNav('settings'); }} className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors group">
                      <div className="p-1.5 rounded-lg bg-gray-100 text-gray-600"><Settings className="w-4 h-4" /></div>
                      <div className="text-left">
                        <div className="font-semibold text-gray-900 text-sm group-hover:text-orange-500 transition-colors">Settings</div>
                        <div className="text-xs text-gray-500">Account & preferences</div>
                      </div>
                    </button>

                    <button onClick={() => { setUserMenuOpen(false); handleNav('billing'); }} className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors group">
                      <div className="p-1.5 rounded-lg bg-green-50 text-green-600"><Wallet className="w-4 h-4" /></div>
                      <div className="text-left">
                        <div className="font-semibold text-gray-900 text-sm group-hover:text-orange-500 transition-colors">Billing</div>
                        <div className="text-xs text-gray-500">Invoices & payments</div>
                      </div>
                    </button>

                    <div className="border-t border-gray-100 mt-2 pt-2">
                      <button onClick={handleLogout} className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-red-50 transition-colors group">
                        <div className="p-1.5 rounded-lg bg-red-50 text-red-500"><LogOut className="w-4 h-4" /></div>
                        <div className="text-left">
                          <div className="font-semibold text-red-600 text-sm">Sign Out</div>
                          <div className="text-xs text-gray-500">Return to login page</div>
                        </div>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Trial Countdown Banner — only for trial-only accounts (hide when an access pass, foundational enrolment or membership is active) */}
        {isTrialActive && !hasActiveMembership && !hasActiveAccessPass && !hasActiveFoundationalEnrolment && (
          <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white px-4 sm:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-medium">
              <span className="text-base">✨</span>
              <span>
                You have <strong className="font-bold underline decoration-white/40">{daysRemaining} {daysRemaining === 1 ? 'day' : 'days'}</strong> remaining of your full platform access.
              </span>
            </div>
            <button
              onClick={() => handleNav('memberships')}
              className="px-3.5 py-1.5 rounded-lg bg-white text-emerald-800 hover:bg-emerald-50 text-xs font-bold transition-all shrink-0 self-start sm:self-auto shadow-sm cursor-pointer"
            >
              Choose a Membership Plan →
            </button>
          </div>
        )}

        {/* Access Expired Notice (shown on the purchase pages so context isn't lost) */}
        {isAccessExpired && isExpiredAccessTab && (
          <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-white px-4 sm:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-sm">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-medium">
              <span className="text-base">⏳</span>
              <span>
                You don't have an active trial, membership, or access pass. Activate one below to restore full access to your dashboard.
              </span>
            </div>
            {activeTab !== 'memberships' && (
              <button
                onClick={() => handleNav('memberships')}
                className="px-3.5 py-1.5 rounded-lg bg-white text-amber-800 hover:bg-amber-50 text-xs font-bold transition-all shrink-0 self-start sm:self-auto shadow-sm cursor-pointer"
              >
                View Membership Plans →
              </button>
            )}
          </div>
        )}

        {/* Unverified Account Gating Modal */}
        {isUnverified && (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 text-center space-y-4 shadow-2xl border border-gray-100">
              <div className="w-16 h-16 rounded-3xl bg-orange-50 text-orange-600 border border-orange-200 flex items-center justify-center mx-auto text-2xl font-bold">
                <ShieldCheck className="w-8 h-8 text-orange-600" />
              </div>
              <div>
                <h3 className="text-xl font-bold text-gray-900">Account Verification Required</h3>
                <p className="text-sm text-gray-500 mt-1.5 leading-relaxed">
                  To complete your business setup and unlock your full {trialConfigDays}-day platform trial, please complete your £{verificationFeeAmount.toFixed(2)} business verification fee.
                </p>
              </div>
              <div className="pt-2 space-y-2">
                <button
                  onClick={() => setShowVerificationModal(true)}
                  className="w-full py-3.5 px-4 bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm rounded-xl shadow-lg shadow-orange-500/20 transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Pay £{verificationFeeAmount.toFixed(2)} Verification Fee
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
                >
                  Log Out
                </button>
              </div>
            </div>
          </div>
        )}

        <VerificationPaymentModal
          open={showVerificationModal}
          trialDays={trialConfigDays}
          amount={verificationFeeAmount}
          onClose={() => setShowVerificationModal(false)}
          onSuccess={() => {
            setShowVerificationModal(false);
            refetchProfile();
          }}
        />

        {/* Access Expired Gating Modal */}
        {showAccessExpiredGate && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 text-center space-y-4 shadow-2xl border border-gray-100">
              <div className="w-16 h-16 rounded-3xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto text-2xl font-bold">
                ⏳
              </div>
              <div>
                <h3 className="text-xl font-bold text-gray-900">Your Access Has Expired</h3>
                <p className="text-sm text-gray-500 mt-1.5 leading-relaxed">
                  You don't have an active trial, membership, or access pass. To continue managing your business storefront, products, and campaign tools, please activate an ongoing membership plan or an access pass.
                </p>
              </div>
              <div className="pt-2 space-y-2">
                <button
                  onClick={() => handleNav('memberships')}
                  className="w-full py-3.5 px-4 bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm rounded-xl shadow-lg shadow-orange-500/20 transition-all cursor-pointer"
                >
                  View & Activate Membership
                </button>
                <button
                  onClick={() => handleNav('access-passes')}
                  className="w-full py-3 px-4 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-sm rounded-xl border border-amber-200 transition-all cursor-pointer"
                >
                  Buy an Access Pass
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-gray-500 hover:text-gray-800 transition-colors cursor-pointer"
                >
                  Log Out
                </button>
              </div>
            </div>
          </div>
        )}


        <div className="p-2.5 sm:p-5 lg:p-8 min-w-0 max-w-full">
          {lockedForFoundational ? (
            <div className="rounded-3xl border border-gray-100 bg-white p-8 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto">
                <Lock className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-bold text-gray-900">Available with a Product Access Pass or Membership</h2>
              <p className="text-sm text-gray-500 max-w-md mx-auto">
                Your Foundational Access Programme is active. Upgrade or purchase a Product Access Pass or Membership to unlock product areas.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button onClick={() => handleNav('access-passes')} className="px-4 py-2.5 rounded-xl bg-orange-600 text-white text-xs font-bold">View Access Passes</button>
                <button onClick={() => handleNav('memberships')} className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-700 text-xs font-bold">View Memberships</button>
              </div>
            </div>
          ) : isTaskComposer ? (
            <TaskComposer />
          ) : (
            <>
              {activeTab === 'foundational' && <FoundationalProgrammePage />}
              {activeTab === 'overview' && (
                showFirstWelcome ? (
                  <FirstDashboardWelcome
                    onDismiss={() => {
                      setShowFirstWelcome(false);
                      localStorage.removeItem('firstDashboardLogin');
                    }}
                  />
                ) : (
                  <DashboardOverview
                    onNavigate={handleNav}
                    foundational={onboardingState?.active?.foundational ?? null}
                  />
                )
              )}
              {activeTab === 'all-products' && <DashboardAllProducts />}
              {activeTab === 'local-mall' && (
                <LocalMallPanel
                  profileHref="/dashboard/business-profile"
                  profileLabel="Update business postcode"
                />
              )}
              {activeTab === 'access' && <DashboardAccess />}
              {activeTab === 'access-passes' && <DashboardAccessPasses />}
              {activeTab === 'notifications' && <DashboardNotifications />}
              {activeTab === 'messages' && <DashboardMessages />}
              {activeTab === 'account-manager' && <DashboardAccountManager />}
              {activeTab === 'meetings' && <DashboardMeetings />}
              {activeTab === 'tasks' && <DashboardDelegatedTasks />}
              {activeTab === 'memberships' && <DashboardMemberships />}
              {activeTab === 'coupons' && <DashboardCoupons />}

              {activeTab === 'billing' && <DashboardBilling />}
              {activeTab === 'wallet' && <DashboardWallet />}
              {activeTab === 'business-profile' && <DashboardBusinessProfile />}
              {activeTab === 'referrals' && <DashboardReferrals />}
              {activeTab === 'support' && <DashboardSupport />}
              {activeTab === 'settings' && <DashboardSettings />}
            </>
          )}
        </div>
      </main>

      {/* Mobile Bottom Tab Nav - 3 tabs + More */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-gray-200 flex items-center justify-around px-1 pt-1.5 pb-[max(8px,env(safe-area-inset-bottom))] shadow-[0_-4px_24px_rgba(0,0,0,0.06)]">
        <button onClick={() => handleNav('overview')} className={cn("flex flex-col items-center justify-center gap-1 flex-1 py-1.5 rounded-xl transition-colors", activeTab === 'overview' ? "text-orange-600" : "text-gray-400")}>
          <div className={cn("p-1.5 rounded-xl transition-colors", activeTab === 'overview' ? "bg-orange-50" : "")}>
            <LayoutDashboard className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-bold leading-none">Overview</span>
        </button>
        {foundationalOnly && onboardingState?.flags?.foundationalProgramme !== false ? (
          <button onClick={() => handleNav('foundational')} className={cn("flex flex-col items-center justify-center gap-1 flex-1 py-1.5 rounded-xl transition-colors", activeTab === 'foundational' ? "text-orange-600" : "text-gray-400")}>
            <div className={cn("p-1.5 rounded-xl transition-colors", activeTab === 'foundational' ? "bg-orange-50" : "")}>
              <GraduationCap className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold leading-none">Foundational</span>
          </button>
        ) : (
          <button onClick={() => handleNav('all-products')} className={cn("flex flex-col items-center justify-center gap-1 flex-1 py-1.5 rounded-xl transition-colors", activeTab === 'all-products' ? "text-orange-600" : "text-gray-400")}>
            <div className={cn("p-1.5 rounded-xl transition-colors", activeTab === 'all-products' ? "bg-orange-50" : "")}>
              <Grid className="w-5 h-5" />
            </div>
            <span className="text-[10px] font-bold leading-none">Products</span>
          </button>
        )}
        <button onClick={() => handleNav('billing')} className={cn("flex flex-col items-center justify-center gap-1 flex-1 py-1.5 rounded-xl transition-colors", activeTab === 'billing' ? "text-orange-600" : "text-gray-400")}>
          <div className={cn("p-1.5 rounded-xl transition-colors", activeTab === 'billing' ? "bg-orange-50" : "")}>
            <Wallet className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-bold leading-none">Billing</span>
        </button>
        <button onClick={() => setMoreSheetOpen(true)} className="flex flex-col items-center justify-center gap-1 flex-1 py-1.5 rounded-xl text-gray-400">
          <div className="p-1.5 rounded-xl bg-gray-50">
            <MoreHorizontal className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-bold leading-none">More</span>
        </button>
      </nav>

      {/* More Sheet */}
      <AnimatePresence>
        {moreSheetOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMoreSheetOpen(false)}
              className="lg:hidden fixed inset-0 bg-black/40 backdrop-blur-sm z-40"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="lg:hidden fixed bottom-0 left-0 right-0 z-50 bg-white rounded-t-[1.5rem] shadow-2xl max-h-[72vh] max-h-[72dvh] flex flex-col"
            >
              <div className="shrink-0 flex flex-col items-center pt-3 pb-2 border-b border-gray-100">
                <div className="w-10 h-1.5 bg-gray-300 rounded-full mb-3" />
                <div className="w-full flex items-center justify-between px-6">
                  <h3 className="font-black text-gray-900">Menu</h3>
                  <button onClick={() => setMoreSheetOpen(false)} className="p-2 rounded-full hover:bg-gray-100 text-gray-500">
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 pb-6 space-y-6">
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest px-2 mb-2">General</p>
                  <div className="grid grid-cols-3 gap-2">
                    {onboardingState?.flags?.foundationalProgramme !== false && (
                      <SheetItem icon={GraduationCap} label="Foundational" active={activeTab === 'foundational'} locked={isFoundationalLockedTab('foundational')} onClick={() => handleNav('foundational')} />
                    )}
                    <SheetItem icon={ShieldCheck} label="Access" active={activeTab === 'access'} locked={isFoundationalLockedTab('access')} onClick={() => handleNav('access')} />
                    <SheetItem icon={Bell} label="Alerts" active={activeTab === 'notifications'} locked={isFoundationalLockedTab('notifications')} onClick={() => handleNav('notifications')} />
                    <SheetItem icon={MessageSquare} label="Messages" active={activeTab === 'messages'} locked={isFoundationalLockedTab('messages')} onClick={() => handleNav('messages')} />
                    <SheetItem icon={UserCog} label="Manager" active={activeTab === 'account-manager'} locked={isFoundationalLockedTab('account-manager')} onClick={() => handleNav('account-manager')} />
                    <SheetItem icon={Calendar} label="Meetings" active={activeTab === 'meetings'} locked={isFoundationalLockedTab('meetings')} onClick={() => handleNav('meetings')} />
                    <SheetItem icon={ClipboardList} label="Tasks" active={activeTab === 'tasks'} locked={isFoundationalLockedTab('tasks')} onClick={() => handleNav('tasks')} />
                    <SheetItem icon={HelpCircle} label="Support" active={activeTab === 'support'} locked={isFoundationalLockedTab('support')} onClick={() => handleNav('support')} />
                    <SheetItem icon={Store} label="Local Mall" active={activeTab === 'local-mall'} locked={isFoundationalLockedTab('local-mall')} onClick={() => handleNav('local-mall')} />
                    <SheetItem
                      icon={Handshake}
                      label="Affiliate"
                      onClick={() => {
                        setMoreSheetOpen(false);
                        navigate('/affiliate-hub');
                      }}
                    />
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest px-2 mb-2">Billing & Plans</p>
                  <div className="grid grid-cols-3 gap-2">
                    <SheetItem icon={CreditCard} label="Memberships" active={activeTab === 'memberships'} locked={isFoundationalLockedTab('memberships')} onClick={() => handleNav('memberships')} />
                    <SheetItem icon={KeyRound} label="Access Passes" active={activeTab === 'access-passes'} locked={isFoundationalLockedTab('access-passes')} onClick={() => handleNav('access-passes')} />
                    <SheetItem icon={Ticket} label="My Coupons" active={activeTab === 'coupons'} locked={isFoundationalLockedTab('coupons')} onClick={() => handleNav('coupons')} />

                    <SheetItem icon={Wallet} label="Billing" active={activeTab === 'billing'} locked={isFoundationalLockedTab('billing')} onClick={() => handleNav('billing')} />
                    <SheetItem icon={Wallet} label="Wallet" active={activeTab === 'wallet'} locked={isFoundationalLockedTab('wallet')} onClick={() => handleNav('wallet')} />
                  </div>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest px-2 mb-2">Account</p>
                  <div className="grid grid-cols-3 gap-2">
                    <SheetItem icon={Building2} label="Profile" active={activeTab === 'business-profile'} locked={isFoundationalLockedTab('business-profile')} onClick={() => handleNav('business-profile')} />
                    <SheetItem icon={Users} label="Referrals" active={activeTab === 'referrals'} locked={isFoundationalLockedTab('referrals')} onClick={() => handleNav('referrals')} />
                    <SheetItem icon={Settings} label="Settings" active={activeTab === 'settings'} locked={isFoundationalLockedTab('settings')} onClick={() => handleNav('settings')} />
                    <SheetItem icon={LogOut} label="Sign Out" onClick={handleLogout} danger />
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {setupGateOpen && (
        <BusinessSetupGate
          onComplete={() => {
            refetchOnboarding();
            refetchProfile();
          }}
        />
      )}
    </div>
  );
}

function SheetItem({ icon: Icon, label, active, locked = false, onClick, danger }: { icon: any, label: string, active?: boolean, locked?: boolean, onClick?: () => void, danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={locked ? 'Available with a Product Access Pass or Membership' : undefined}
      className={cn(
      "relative flex flex-col items-center gap-2 p-3 rounded-2xl border transition-all",
      active ? "bg-orange-500 border-orange-500 text-white shadow-md shadow-orange-500/20" : danger ? "bg-red-50 border-red-100 text-red-600" : "bg-gray-50 border-gray-100 text-gray-700 active:bg-gray-100",
      locked && !active && "opacity-60"
    )}>
      {locked && (
        <Lock className={cn("w-3 h-3 absolute top-2 right-2", active ? "text-white/80" : "text-gray-400")} />
      )}
      <Icon className={cn("w-5 h-5", active ? "text-white" : danger ? "text-red-500" : "text-gray-500")} />
      <span className="text-[11px] font-bold leading-none text-center">{label}</span>
    </button>
  );
}

function NavItem({ icon: Icon, label, active = false, locked = false, onClick }: { icon: any, label: string, active?: boolean, locked?: boolean, onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      title={locked ? 'Available with a Product Access Pass or Membership' : undefined}
      className={cn(
      "w-full flex items-center gap-4 p-4 rounded-2xl transition-all group",
      active ? "bg-orange-500 text-white shadow-glow" : "text-gray-500 hover:text-gray-900 hover:bg-gray-50",
      locked && !active && "opacity-60"
    )}>
      <Icon className={cn("w-5 h-5", active ? "text-white" : "text-gray-400 group-hover:text-gray-900")} />
      <span className="font-bold text-sm">{label}</span>
      {locked && (
        <Lock className={cn("w-3.5 h-3.5 ml-auto shrink-0", active ? "text-white/80" : "text-gray-400")} />
      )}
    </button>
  );
}

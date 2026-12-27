import { Fragment } from 'react';
import { useNavigate, useLocation, useMatch } from 'react-router-dom';
import AdminLayout, { AdminTab } from '../components/AdminLayout';
import OverviewPanel from '../components/admin/OverviewPanel';
import UserManagementPanel from '../components/admin/UserManagementPanel';
import PlanManagementPanel from '../components/admin/PlanManagementPanel';
import SubscriptionManagementPanel from '../components/admin/SubscriptionManagementPanel';
import PlatformPanel from '../components/admin/PlatformPanel';
import FinancePanel from '../components/admin/FinancePanel';
import AnalyticsPanel from '../components/admin/AnalyticsPanel';
import CommunicationPanel from '../components/admin/CommunicationPanel';
import SystemPanel from '../components/admin/SystemPanel';
import ProgrammeManagementPanel from '../components/admin/ProgrammeManagementPanel';
import ProgrammeProgressPanel from '../components/admin/ProgrammeProgressPanel';
import HighStreetsPanel from '../components/admin/HighStreetsPanel';
import BoroughsPanel from '../components/admin/BoroughsPanel';
import LocalMallsPanel from '../components/admin/LocalMallsPanel';
import CitiesPanel from '../components/admin/CitiesPanel';
import ConsolePanel from '../components/admin/console/ConsolePanel';
import { WalletPanel } from '../components/admin/wallet/WalletPanel';
import { McomPayConsole } from '../components/admin/mcom-pay/McomPayConsole';
import SectorsCategoriesPanel from '../components/admin/SectorsCategoriesPanel';
import CouponsPanel from '../components/admin/CouponsPanel';
import AdminMembershipEditor from './AdminMembershipEditor';
import AdminAccessEditor from './AdminAccessEditor';
import AdminUserDetail from './AdminUserDetail';
import AccessPlansPanel from '../components/admin/AccessPlansPanel';
import AdminCouponEditor from './AdminCouponEditor';
import AdminOfferEditor from './AdminOfferEditor';
import AdminRedemptionOfferEditor from './AdminRedemptionOfferEditor';
import AdminExternalProductEditor from './AdminExternalProductEditor';
import AdminCampaignEditor from './AdminCampaignEditor';
import ExternalProductsPanel from '../components/admin/ExternalProductsPanel';
import DashboardAccessPanel from '../components/admin/DashboardAccessPanel';
import FoundationalProgrammeAdmin from '../components/admin/FoundationalProgrammeAdmin';
import BusinessNominationsAdminPanel from '../components/admin/BusinessNominationsAdminPanel';
import AffiliateTaskAdminPanel from '../components/admin/AffiliateTaskAdminPanel';
import AdminTaskComposer from '../components/admin/task-composer/AdminTaskComposer';
import ReferralAdminPanel from '../components/admin/ReferralAdminPanel';
import {
  LocalAffiliatesAdminPanel,
  AffiliateOffersAdminPanel,
  AffiliateRewardsAdminPanel,
  AffiliateReconciliationAdminPanel,
} from '../components/admin/local-affiliate/LocalAffiliateAdminPanel';

const ADMIN_TABS: AdminTab[] = [
  'dashboard', 'users',
  'memberships', 'access', 'subscriptions',
  'coupons', 'dashboard-access',
  'platform-access',
  'external-products',
  'payments', 'billing',
  'analytics', 'reports',
  'notifications', 'support',
  'audit-logs',
  'console',
  'wallet',
  'mcom-pay',
  'programme',
  'programme-progress',
  'foundational-programme',
  'business-nominations',
  'affiliate-tasks',
  'system-settings', 'developer-center', 'super-admin',
  'high-streets', 'boroughs', 'local-malls',
  'sectors-categories', 'cities',
  'referrals',
  'local-affiliates', 'affiliate-offers', 'affiliate-rewards', 'affiliate-reconciliation',
];

export default function AdminDashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const segments = location.pathname.split('/');
  const pathTab = segments[2] || 'dashboard';
  const activeTab = (ADMIN_TABS as readonly string[]).includes(pathTab) ? (pathTab as AdminTab) : 'dashboard';

  // Dedicated editor pages use explicit route matches so nested paths are
  // never mistaken for the list view.
  const membershipNewMatch = useMatch('/admin/memberships/new');
  const membershipEditMatch = useMatch('/admin/memberships/:id/edit');
  const isMembershipEditor = !!(membershipNewMatch || membershipEditMatch);
  const editorTitle = membershipNewMatch ? 'New Membership' : 'Edit Membership';

  const couponNewMatch = useMatch('/admin/coupons/new');
  const couponEditMatch = useMatch('/admin/coupons/:id/edit');
  const isCouponEditor = !!(couponNewMatch || couponEditMatch);
  const couponEditorTitle = couponNewMatch ? 'New Coupon' : 'Edit Coupon';

  const accessNewMatch = useMatch('/admin/access/new');
  const accessEditMatch = useMatch('/admin/access/:id/edit');
  const isAccessEditor = !!(accessNewMatch || accessEditMatch);
  const accessEditorTitle = accessNewMatch ? 'New Access Pass' : 'Edit Access Pass';

  // Full user drill-down: /admin/users/:userId
  const userDetailMatch = useMatch('/admin/users/:userId');
  const isUserDetail = !!userDetailMatch;

  // Full-page admin task composer: /admin/affiliate-tasks/new
  const adminTaskNewMatch = useMatch('/admin/affiliate-tasks/new');
  const isAdminTaskComposer = !!adminTaskNewMatch;

  // Full-page offer editor: /admin/affiliate-offers/new and /admin/affiliate-offers/:id/edit
  const offerNewMatch = useMatch('/admin/affiliate-offers/new');
  const offerEditMatch = useMatch('/admin/affiliate-offers/:id/edit');
  const isOfferEditor = !!(offerNewMatch || offerEditMatch);
  const offerEditorTitle = offerNewMatch ? 'New Offer' : 'Edit Offer';

  // Full-page campaign composer: /admin/affiliate-offers/campaigns/new
  const campaignNewMatch = useMatch('/admin/affiliate-offers/campaigns/new');
  const isCampaignEditor = !!campaignNewMatch;

  // Full-page reward-offer editor: /admin/affiliate-rewards/new and /admin/affiliate-rewards/:id/edit
  const rewardOfferNewMatch = useMatch('/admin/affiliate-rewards/new');
  const rewardOfferEditMatch = useMatch('/admin/affiliate-rewards/:id/edit');
  const isRewardOfferEditor = !!(rewardOfferNewMatch || rewardOfferEditMatch);
  const rewardOfferEditorTitle = rewardOfferNewMatch
    ? 'New Reward Offer'
    : 'Edit Reward Offer';

  // Full-page external product editor: /admin/external-products/new and /:id/edit
  const externalProductNewMatch = useMatch('/admin/external-products/new');
  const externalProductEditMatch = useMatch('/admin/external-products/:id/edit');
  const isExternalProductEditor = !!(externalProductNewMatch || externalProductEditMatch);
  const externalProductEditorTitle = externalProductNewMatch
    ? 'New External Product'
    : 'Edit External Product';

  const handleTabChange = (tab: AdminTab) => {
    navigate(tab === 'dashboard' ? '/admin' : `/admin/${tab}`);
  };

  const getTabInfo = (tab: AdminTab): { title: string; subtitle: string } => {
    const map: Record<AdminTab, { title: string; subtitle: string }> = {
      dashboard: { title: 'Ecosystem Dashboard', subtitle: 'Master overview of the entire MCOM ecosystem' },
      users: { title: 'User Management', subtitle: 'Manage all ecosystem users across roles' },
      memberships: { title: 'Membership Management', subtitle: 'Create and manage ecosystem membership tiers' },
      access: { title: 'Access Passes', subtitle: 'Create fixed-duration, one-time access passes and bundle platform plans' },
      subscriptions: { title: 'Subscription Management', subtitle: 'Control all ecosystem subscriptions' },
      coupons: { title: 'Coupon Management', subtitle: 'Create codes, control redemption limits, and audit every discount' },
      'dashboard-access': { title: 'Dashboard Access & Verification', subtitle: 'Configure trial access duration, verification fee, and verification enforcement' },
      'platform-access': { title: 'Platform Access Control', subtitle: 'Control platform availability and status' },
      payments: { title: 'Payment Management', subtitle: 'Central payment control and reconciliation' },
      billing: { title: 'Billing Management', subtitle: 'Subscription billing and recurring payments' },
      analytics: { title: 'Analytics Center', subtitle: 'Ecosystem intelligence and metrics' },
      reports: { title: 'Reporting Center', subtitle: 'Generate and export ecosystem reports' },
      notifications: { title: 'Notification Management', subtitle: 'Create and manage ecosystem notifications' },
      support: { title: 'Support Management', subtitle: 'Manage support tickets and assignments' },
      'audit-logs': { title: 'Audit Logs', subtitle: 'Track all admin activity in the ecosystem' },
      'console': { title: 'MCOM Console', subtitle: 'Register and manage ecosystem applications' },
      'wallet': { title: 'Wallet Management', subtitle: 'View and manage user wallets and transactions across all platforms' },
      'mcom-pay': { title: 'MCOM Pay Ledger', subtitle: 'Read-only ledger of every charge processed through registered apps' },
      'programme': { title: 'Activity Programme Control', subtitle: 'Full lifecycle control — configure, override, fast-track, monitor every business journey' },
      'programme-progress': { title: 'Programme Progress', subtitle: 'Track every business and customer — tasks done, expired, and still outstanding' },
      'foundational-programme': { title: 'Foundational Access Programme', subtitle: 'Configure programmes, options, publishing, participants, reviews and analytics' },
      'business-nominations': { title: 'Business Nominations & Claiming', subtitle: 'Track nominated unmanaged businesses, owner verification invitations, and verified claims' },
      'affiliate-tasks': { title: 'Affiliate Task Delegation', subtitle: 'Route business requests, review submissions, and manage affiliate reputation' },
      'system-settings': { title: 'System Settings', subtitle: 'Global ecosystem configuration' },
      'developer-center': { title: 'Developer Center', subtitle: 'Technical administration and tools' },
      'super-admin': { title: 'Super Admin Control Center', subtitle: 'Highest-level administrative control' },
      'high-streets': { title: 'High Street Management', subtitle: 'Manage physical and virtual high street ecosystems across boroughs' },
      boroughs: { title: 'Borough Management', subtitle: 'Command center for local borough ecosystems and engagement systems' },
      'local-malls': { title: 'LocalMall Management', subtitle: 'Control centre for local digital economies — postcode territories, businesses, and ecosystem participation' },
      'sectors-categories': { title: 'Sector & Category Management', subtitle: 'Manage ecosystem business sectors, categories, and subcategories' },
      cities: { title: 'City Management', subtitle: 'Top-level geographic hierarchy with assigned business totals' },
      referrals: { title: 'Referral Rewards', subtitle: 'Configure commissions by role, qualifying plans and recurrence; audit every referrer' },
      'local-affiliates': { title: 'Local Affiliates', subtitle: 'Consumer affiliate profiles, CHS identity links, status and activity' },
      'affiliate-offers': { title: 'Offers & Campaigns', subtitle: 'External offers created from a copied link, affiliate tracking and campaign caps' },
      'affiliate-rewards': { title: 'Rewards & Redemptions', subtitle: 'Link-click rules, conversions, reward offers and points redemptions' },
      'affiliate-reconciliation': { title: 'Affiliate Reconciliation', subtitle: 'Unmatched conversions, duplicates, budget issues and negative balances' },
      'external-products': { title: 'External Products', subtitle: 'Partner products shown on the business dashboard, gated by membership variant' },
    };
    return map[tab] || { title: tab, subtitle: '' };
  };

  const tabInfo = getTabInfo(activeTab);
  const title = isUserDetail
    ? 'User Profile'
    : isAdminTaskComposer
      ? 'New Affiliate Task'
      : isOfferEditor
        ? offerEditorTitle
        : isCampaignEditor
          ? 'New Campaign'
          : isRewardOfferEditor
            ? rewardOfferEditorTitle
          : isExternalProductEditor
            ? externalProductEditorTitle
            : isMembershipEditor
              ? editorTitle
              : isAccessEditor
                ? accessEditorTitle
                : isCouponEditor
                  ? couponEditorTitle
                  : tabInfo.title;
  const subtitle = isUserDetail
    ? 'Complete account, membership, subscription, programme and payment history'
    : isAdminTaskComposer
      ? 'Create a delegated task on behalf of a business — brief, dispatch and price it in one flow'
      : isOfferEditor
        ? 'Offer details, image, description, destination link and affiliate reward'
        : isCampaignEditor
          ? 'Group offers with shared dates, caps and a default reward rule'
          : isRewardOfferEditor
            ? 'What the affiliate gets, how it is fulfilled, and who can claim it'
          : isExternalProductEditor
            ? 'Details, logo, how-to-use steps and the membership variants that can see it'
            : isMembershipEditor
              ? 'Step-by-step setup — tiers, splits, features, limits and bundles'
              : isAccessEditor
                ? 'One-time pass — price, fixed duration, platform plans and variants'
                : isCouponEditor
                  ? 'Discount, membership/access scope, validity and redemption limits'
                  : tabInfo.subtitle;

  const renderPanel = () => {
    switch (activeTab) {
      case 'dashboard':
        return <OverviewPanel onNavigate={(tab: string) => handleTabChange(tab as AdminTab)} />;
      case 'users':
        return <UserManagementPanel />;
      case 'memberships':
        return <PlanManagementPanel />;
      case 'access':
        return <AccessPlansPanel />;
      case 'subscriptions':
        return <SubscriptionManagementPanel />;
      case 'coupons':
        return <CouponsPanel />;
      case 'dashboard-access':
        return <DashboardAccessPanel />;
      case 'platform-access':
        return <PlatformPanel />;
      case 'external-products':
        return <ExternalProductsPanel />;
      case 'payments':
      case 'billing':
        return <FinancePanel />;
      case 'analytics':
      case 'reports':
        return <AnalyticsPanel />;
      case 'notifications':
      case 'support':
        return <CommunicationPanel />;
      case 'console':
        return <ConsolePanel />;
      case 'wallet':
        return <WalletPanel />;
      case 'referrals':
        return <ReferralAdminPanel />;
      case 'local-affiliates':
        return <LocalAffiliatesAdminPanel />;
      case 'affiliate-offers':
        return <AffiliateOffersAdminPanel />;
      case 'affiliate-rewards':
        return <AffiliateRewardsAdminPanel />;
      case 'affiliate-reconciliation':
        return <AffiliateReconciliationAdminPanel />;
      case 'mcom-pay':
        return <McomPayConsole />;
      case 'programme':
        return <ProgrammeManagementPanel />;
      case 'programme-progress':
        return <ProgrammeProgressPanel />;
      case 'foundational-programme':
        return <FoundationalProgrammeAdmin />;
      case 'business-nominations':
        return <BusinessNominationsAdminPanel />;
      case 'affiliate-tasks':
        return <AffiliateTaskAdminPanel />;
      case 'audit-logs':
      case 'system-settings':
      case 'developer-center':
      case 'super-admin':
        return <SystemPanel />;
      case 'high-streets':
        return <HighStreetsPanel />;
      case 'boroughs':
        return <BoroughsPanel />;
      case 'local-malls':
        return <LocalMallsPanel />;
      case 'sectors-categories':
        return <SectorsCategoriesPanel />;
      case 'cities':
        return <CitiesPanel />;
      default:
        return <OverviewPanel onNavigate={(tab: string) => handleTabChange(tab as AdminTab)} />;
    }
  };

  return (
    <AdminLayout activeTab={activeTab} onTabChange={handleTabChange} title={title} subtitle={subtitle}>
      {/* Key the routed content, not the layout: switching pages must remount
          the panel (to avoid stale nested views) but keep the sidebar/header
          mounted so the nav doesn't jump back to the top. */}
      <Fragment key={location.pathname}>
        {isUserDetail ? (
          <AdminUserDetail userId={userDetailMatch!.params.userId as string} />
        ) : isAdminTaskComposer ? (
          <AdminTaskComposer />
        ) : isCampaignEditor ? (
          <AdminCampaignEditor />
        ) : isOfferEditor ? (
          <AdminOfferEditor offerId={offerEditMatch?.params.id} />
        ) : isRewardOfferEditor ? (
          <AdminRedemptionOfferEditor offerId={rewardOfferEditMatch?.params.id} />
        ) : isExternalProductEditor ? (
          <AdminExternalProductEditor productId={externalProductEditMatch?.params.id} />
        ) : isMembershipEditor ? (
          <AdminMembershipEditor />
        ) : isAccessEditor ? (
          <AdminAccessEditor />
        ) : isCouponEditor ? (
          <AdminCouponEditor />
        ) : (
          renderPanel()
        )}
      </Fragment>
    </AdminLayout>
  );
}

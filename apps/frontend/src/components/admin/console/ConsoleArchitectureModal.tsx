import { useState } from 'react';
import {
  AppWindow,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  Download,
  FileCode,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Network,
  Puzzle,
  Radio,
  ShieldCheck,
  Sparkles,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { cn } from '../../../lib/utils';
import { generateAiIntegrationPrompt } from './utils/aiPromptGenerator';
import { generateServiceMeshSkillPrompt } from './utils/meshSkillGenerator';
import { generateWhitelabelSkillPrompt } from './utils/whitelabelSkillGenerator';
import { useConsoleApps } from './hooks/useConsoleApps';

interface ConsoleArchitectureModalProps {
  onClose: () => void;
}

type TabType = 'overview' | 'ai-skill' | 'sso' | 'whitelabel' | 'hmac' | 'service-mesh' | 'event-sync' | 'permissions' | 'connector' | 'quickstart';

export default function ConsoleArchitectureModal({ onClose }: ConsoleArchitectureModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>('overview');

  const tabs: { id: TabType; label: string; icon: any }[] = [
    { id: 'overview', label: 'Ecosystem Architecture', icon: Network },
    { id: 'ai-skill', label: '🤖 AI Agent Skill / Blueprint', icon: Bot },
    { id: 'sso', label: 'OAuth 2.0 SSO Flow', icon: KeyRound },
    { id: 'whitelabel', label: 'White-Label Access', icon: ShieldCheck },
    { id: 'hmac', label: 'Inter-Service HMAC', icon: Lock },
    { id: 'service-mesh', label: 'Service Mesh (M2M)', icon: Radio },
    { id: 'event-sync', label: 'Profile & Membership Sync', icon: Layers },
    { id: 'permissions', label: 'Dynamic Permissions', icon: Zap },
    { id: 'connector', label: 'Billing Connector', icon: Puzzle },
    { id: 'quickstart', label: 'Developer Quickstart', icon: Code2 },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      
      <div className="relative bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-gray-900 via-gray-800 to-gray-900 text-white flex items-center justify-between border-b border-gray-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-blue/20 border border-brand-blue/30 flex items-center justify-center text-brand-blue shadow-inner">
              <Workflow className="w-5 h-5 text-brand-blue" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-white text-base font-display">MCOM Console Ecosystem Architecture</h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-blue/30 text-blue-200 border border-brand-blue/40">
                  Engineering Guide & AI Blueprint
                </span>
              </div>
              <p className="text-xs text-gray-400">Zero-downtime dynamic platform onboarding & security specifications.</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-gray-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="px-6 pt-3 bg-gray-50/80 border-b border-gray-100 flex items-center gap-1 overflow-x-auto scrollbar-hide flex-shrink-0">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex items-center gap-2 px-4 py-2.5 rounded-t-xl text-xs font-bold transition-all border-b-2 whitespace-nowrap',
                  isActive
                    ? 'bg-white text-brand-blue border-brand-blue shadow-sm'
                    : 'text-gray-500 hover:text-gray-800 border-transparent hover:bg-gray-100/60',
                )}
              >
                <Icon className={cn('w-3.5 h-3.5', isActive ? 'text-brand-blue' : 'text-gray-400')} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {activeTab === 'overview' && <OverviewTab />}
          {activeTab === 'ai-skill' && <AiSkillTab />}
          {activeTab === 'sso' && <SsoTab />}
          {activeTab === 'whitelabel' && <WhitelabelTab />}
          {activeTab === 'hmac' && <HmacTab />}
          {activeTab === 'service-mesh' && <ServiceMeshTab />}
          {activeTab === 'event-sync' && <EventSyncTab />}
          {activeTab === 'permissions' && <PermissionsTab />}
          {activeTab === 'connector' && <ConnectorTab />}
          {activeTab === 'quickstart' && <QuickstartTab />}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-gray-50 border-t border-gray-100 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2 text-xs text-gray-400 font-medium">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Zero MCOM redeploy required for onboarding new apps</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-900 text-white rounded-xl text-xs font-bold hover:bg-gray-800 transition-colors"
          >
            Close Guide
          </button>
        </div>
      </div>
    </div>
  );
}

function OverviewTab() {
  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-br from-blue-50/70 via-indigo-50/40 to-white p-5 rounded-2xl border border-blue-100">
        <h4 className="font-bold text-gray-900 text-sm flex items-center gap-2 mb-2">
          <Sparkles className="w-4 h-4 text-brand-blue" />
          The Dynamic Onboarding Paradigm
        </h4>
        <p className="text-xs text-gray-600 leading-relaxed">
          Previously, onboarding a platform (e.g. <i>Mcom Mall</i>, <i>Mcom Loyalty</i>, <i>247GBS</i>, <i>Mcom vCard</i>) required touching 6 separate files, modifying CORS headers in source code, adding new connector classes, and redeploying the backend. 
          With <b>Mcom Console</b>, McomSolutions acts as a dynamic identity and billing hub: registering an application in the Console issues instant credentials that work across SSO, CORS, HMAC, and plan synchronization immediately.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-2">
          <div className="w-8 h-8 rounded-xl bg-blue-50 text-brand-blue flex items-center justify-center font-bold text-sm">
            1
          </div>
          <h5 className="font-bold text-gray-900 text-xs">Identity & OAuth 2.0 SSO</h5>
          <p className="text-[11px] text-gray-500 leading-normal">
            Users authenticate through Mcom central login and receive verified identity (first/last name, email, phone, address) plus business, agent, consultant or customer profile and subscription claims via standard OAuth 2.0 Auth Code grant.
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-2">
          <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold text-sm">
            2
          </div>
          <h5 className="font-bold text-gray-900 text-xs">Inter-Service HMAC & Data</h5>
          <p className="text-[11px] text-gray-500 leading-normal">
            Backend-to-backend communication uses 3-tier SHA-256 HMAC signatures with per-client secrets stored in encrypted form in the database.
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-sm">
            3
          </div>
          <h5 className="font-bold text-gray-900 text-xs">Generic Plan Connector</h5>
          <p className="text-[11px] text-gray-500 leading-normal">
            By pointing <code>billingApiUrl</code> to the platform backend, MCOM Solutions discovers and provisions plans with no custom TypeScript connectors.
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-sm space-y-2">
          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold text-sm">
            4
          </div>
          <h5 className="font-bold text-gray-900 text-xs">Event-Driven Profile & Membership Sync</h5>
          <p className="text-[11px] text-gray-500 leading-normal">
            Profile edits fan out as <code>profile.updated</code>; membership purchases, renewals and expiries fan out as <code>membership.updated</code> to the apps bundled in the plan. Apps pull canonical data through the B2B mesh.
          </p>
        </div>
      </div>

      {/* Visual Workflow Diagram */}
      <div className="bg-gray-900 rounded-2xl p-5 text-white space-y-3">
        <div className="flex items-center justify-between text-xs text-gray-400 font-bold uppercase tracking-wider">
          <span>Ecosystem Interaction Model</span>
          <span className="text-emerald-400 font-mono">Live Multi-Tenant Mesh</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="p-3 bg-gray-800/80 rounded-xl border border-gray-700 text-center space-y-1">
            <div className="text-[10px] font-bold text-brand-blue uppercase">Tenant App (Client)</div>
            <div className="text-xs font-bold text-white">vCard / Spin / Mall</div>
            <div className="text-[10px] text-gray-400 font-mono">Stores 4 .env keys</div>
          </div>
          <div className="flex flex-col items-center justify-center gap-1 text-center py-2">
            <div className="text-[10px] font-bold text-gray-300">HTTPS + HMAC / Bearer</div>
            <div className="flex items-center gap-1 text-emerald-400 text-xs font-bold font-mono">
              ◄── Zero Redeploy ──►
            </div>
            <div className="text-[9px] text-gray-500">60s Dynamic CORS Polling</div>
          </div>
          <div className="p-3 bg-gray-800/80 rounded-xl border border-brand-blue/30 text-center space-y-1">
            <div className="text-[10px] font-bold text-brand-blue uppercase">Central Hub</div>
            <div className="text-xs font-bold text-white">McomSolutions API</div>
            <div className="text-[10px] text-emerald-400 font-mono">SSO · Billing · Auth</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AiSkillTab() {
  const [copied, setCopied] = useState(false);
  const samplePrompt = generateAiIntegrationPrompt({
    name: 'Sample Platform (e.g. Mcom vCard)',
    clientId: 'mcom-sample',
    platformSlug: 'sample',
    scopes: ['profile', 'email', 'business', 'membership', 'packages'],
    redirectUris: ['https://sample.mcom.com/auth/callback'],
    corsOrigins: ['https://sample.mcom.com'],
    billingApiUrl: 'https://api.sample.mcom.com',
    webhookUrl: 'https://api.sample.mcom.com/webhooks',
    serviceEnabled: true,
    serviceBaseUrl: 'https://api.sample.mcom.com',
    serviceScopes: ['service:read', 'service:write', 'cards:issue'],
    allowedAudiences: ['mcom-rewards', 'mcom-mall', 'mcom-central'],
    allowedCallers: ['mcom-rewards', 'mcom-mall'],
    allowWhitelabel: true,
    supportedRoles: ['BUSINESS', 'CUSTOMER'],
    profileSyncEndpoint: 'https://api.sample.mcom.com/webhooks/profile-updated',
    membershipSyncEndpoint: 'https://api.sample.mcom.com/webhooks/membership-updated',
  });

  const handleCopy = () => {
    navigator.clipboard?.writeText(samplePrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    const blob = new Blob([samplePrompt], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `MCOM_INTEGRATION_SKILL_TEMPLATE.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="p-5 bg-gradient-to-r from-blue-50 via-indigo-50/70 to-purple-50 rounded-2xl border border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-brand-blue text-white flex items-center justify-center shadow-glow flex-shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-gray-900 text-sm font-display flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-brand-blue" />
              AI Agent Integration Skill / Master Prompt
            </h4>
            <p className="text-xs text-gray-600 mt-0.5">
              Copy this prompt and paste it directly into Cursor, Copilot, ChatGPT, Claude, or Antigravity in the new platform's repository!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleDownload}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all shadow-xs"
          >
            <Download className="w-3.5 h-3.5" /> Download SKILL.md
          </button>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-4 py-2 bg-brand-blue text-white rounded-xl text-xs font-bold hover:bg-brand-dark transition-all shadow-glow"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied Prompt' : 'Copy Master Prompt'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-200/70">
          <span className="font-bold text-gray-900 block mb-1">1. Register App in Console</span>
          <p className="text-[11px] text-gray-500">Go to App Details to get the prompt with your live secrets already populated.</p>
        </div>
        <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-200/70">
          <span className="font-bold text-gray-900 block mb-1">2. Paste into AI Assistant</span>
          <p className="text-[11px] text-gray-500">Paste the prompt into Cursor, Copilot, ChatGPT, or Claude in the new app's repo.</p>
        </div>
        <div className="p-3.5 bg-gray-50 rounded-2xl border border-gray-200/70">
          <span className="font-bold text-gray-900 block mb-1">3. Automated Implementation</span>
          <p className="text-[11px] text-gray-500">The AI implements the OAuth redirect, token exchange, permissions check, and Billing API.</p>
        </div>
      </div>

      <pre className="p-4 bg-gray-900 rounded-2xl font-mono text-xs text-emerald-300 leading-relaxed overflow-x-auto whitespace-pre border border-gray-800 shadow-inner max-h-[380px] overflow-y-auto">
        {samplePrompt}
      </pre>
    </div>
  );
}

function SsoTab() {
  return (
    <div className="space-y-4">
      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <h4 className="font-bold text-gray-900 text-xs flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-brand-blue" />
          OAuth 2.0 Authorization Code Grant
        </h4>
        <p className="text-xs text-gray-500 leading-relaxed">
          Standard OAuth 2.0 flow. Users click "Login with MCOM" on the consumer platform, authenticate on McomSolutions, and are redirected back with a single-use authorization code.
        </p>
      </div>

      <div className="space-y-3">
        <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
          <span className="w-6 h-6 rounded-full bg-brand-blue text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
            1
          </span>
          <div className="space-y-1">
            <p className="text-xs font-bold text-gray-900">Redirect to Authorize Endpoint</p>
            <pre className="text-[11px] font-mono bg-gray-900 text-emerald-300 p-2 rounded-lg overflow-x-auto">
              GET /api/v1/auth/sso/authorize?client_id=&#123;clientId&#125;&redirect_uri=&#123;callbackUrl&#125;&scope=profile+email+business&state=&#123;state&#125;
            </pre>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
          <span className="w-6 h-6 rounded-full bg-brand-blue text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
            2
          </span>
          <div className="space-y-1">
            <p className="text-xs font-bold text-gray-900">Exchange Code for Access & Refresh Tokens</p>
            <pre className="text-[11px] font-mono bg-gray-900 text-emerald-300 p-2 rounded-lg overflow-x-auto">
              POST /api/v1/auth/sso/token
              {"\n"}&#123; "client_id": "...", "client_secret": "...", "code": "...", "redirect_uri": "..." &#125;
            </pre>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
          <span className="w-6 h-6 rounded-full bg-brand-blue text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
            3
          </span>
          <div className="space-y-1">
            <p className="text-xs font-bold text-gray-900">Fetch User Profile & Platform Entitlements</p>
            <pre className="text-[11px] font-mono bg-gray-900 text-emerald-300 p-2 rounded-lg overflow-x-auto">
              GET /api/v1/auth/sso/userinfo
              {"\n"}Header: Authorization: Bearer &#123;accessToken&#125;
            </pre>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
          <span className="w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
            4
          </span>
          <div className="space-y-1">
            <p className="text-xs font-bold text-gray-900">Provision Identity (every role)</p>
            <p className="text-[11px] text-gray-500">
              The <code>user</code> object is the canonical profile for businesses, customers,
              agents/affiliates, consultants and account managers. It is returned by the token
              exchange, <code>/auth/sso/userinfo</code>, <code>/auth/sso/entitlement</code> and the
              launch token.
            </p>
            <pre className="text-[11px] font-mono bg-gray-900 text-emerald-300 p-2 rounded-lg overflow-x-auto">
{`firstName, lastName, fullName, name, email, jobTitle
phone, address, postcode, country
profileType, isAffiliate
businessId, businessName, businessProfile { ... }
agentProfile | consultantProfile | accountManagerProfile | customerProfile`}
            </pre>
            <p className="text-[11px] text-gray-500">
              Use <code>fullName</code> for the person; <code>name</code> is the business name for
              BUSINESS accounts. <code>profileType</code> tells you which profile object is populated.
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 bg-blue-50/60 rounded-xl border border-blue-100 text-[11px] text-blue-900 space-y-1.5">
        <p className="font-bold">What each app should expect</p>
        <p><b>MCOM Mall / Rewards / Spin</b> → <code>profileType</code> is <code>BUSINESS</code> or <code>CUSTOMER</code>.</p>
        <p><b>247GBS affiliate portal</b> → <code>profileType</code> is <code>AGENT</code>, <code>CONSULTANT</code>, or <code>ACCOUNT_MANAGER</code>.</p>
        <p>Any custom ecosystem app → all of the above. Branch on <code>user.profileType</code>; <code>businessProfile</code> is <code>null</code> for non-business roles.</p>
      </div>

      <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-100 text-[11px] text-emerald-900 space-y-1.5">
        <p className="font-bold flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" /> White-label platforms
        </p>
        <p>
          When an app has <b>Allow White-Label Access</b> enabled, only <code>BUSINESS</code>{' '}
          accounts with an explicit admin grant can sign in. The platform must gate on{' '}
          <code>entitlement.access.accessType === 'WHITELABEL'</code> and{' '}
          <code>entitlement.whitelabel.granted === true</code> — and must <b>not</b> check
          membership or access passes. See the <b>White-Label Access</b> tab for the full
          copy-pasteable skill.
        </p>
      </div>
    </div>
  );
}

function WhitelabelTab() {
  const [copied, setCopied] = useState(false);
  const { data: apps = [] } = useConsoleApps();
  const whitelabelApps = apps.filter((app) => app.allowWhitelabel);
  const skillPrompt = generateWhitelabelSkillPrompt(apps);

  const handleCopy = () => {
    navigator.clipboard?.writeText(skillPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const blob = new Blob([skillPrompt], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'MCOM_WHITELABEL_SSO_SKILL.md';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="p-5 bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 rounded-2xl border border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md flex-shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-gray-900 text-sm font-display flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              White-Label SSO AI Agent Skill
            </h4>
            <p className="text-xs text-gray-600 mt-0.5">
              Copy this into the white-label platform’s repository. It implements role-aware SSO:
              customers by role, businesses grant-gated, with no membership or access-pass checks.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleDownload}
            className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all shadow-xs"
          >
            <Download className="w-3.5 h-3.5" /> Download SKILL.md
          </button>
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-all shadow-md"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied Skill' : 'Copy Skill'}
          </button>
        </div>
      </div>

      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <h4 className="font-bold text-gray-900 text-xs flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          How white-label admission works
        </h4>
        <p className="text-xs text-gray-500 leading-relaxed">
          A platform becomes white-label when <b>Allow White-Label Access</b> is enabled in the
          registration wizard or its Configuration tab. Access is then <b>role-aware</b>: customers
          and every other role selected in Console sign in directly, while a <b>business</b> needs
          an admin grant in <code>/admin/users → Businesses → Give Access</code>. Central enforces
          this at authorization-code issuance, token exchange and refresh — the platform never
          checks membership tiers, packages or access passes.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3.5 bg-emerald-50/70 rounded-2xl border border-emerald-100">
          <span className="font-bold text-emerald-900 block mb-1">1. Roles decide</span>
          <p className="text-[11px] text-emerald-800">
            Customers and other selected roles sign in directly; only businesses need an admin
            grant.
          </p>
        </div>
        <div className="p-3.5 bg-blue-50/70 rounded-2xl border border-blue-100">
          <span className="font-bold text-blue-900 block mb-1">2. Grant = access</span>
          <p className="text-[11px] text-blue-800">
            Granted businesses skip every plan, package and access-pass check and land on the
            dashboard.
          </p>
        </div>
        <div className="p-3.5 bg-amber-50/70 rounded-2xl border border-amber-100">
          <span className="font-bold text-amber-900 block mb-1">3. Revocation is live</span>
          <p className="text-[11px] text-amber-800">
            Removing a grant kills sessions and denies the next refresh. Disabling the mode revokes
            all grants.
          </p>
        </div>
      </div>

      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="font-bold text-gray-900 text-xs flex items-center gap-2">
            <Layers className="w-4 h-4 text-brand-blue" />
            White-label platforms ({whitelabelApps.length})
          </h4>
          <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
            Console registry
          </span>
        </div>
        {whitelabelApps.length === 0 ? (
          <p className="text-[11px] text-gray-400">
            None yet. Enable “Allow White-Label Access” while registering or editing an app.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {whitelabelApps.map((app) => (
              <span
                key={app.clientId}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-100 text-[10px] font-bold text-emerald-700"
              >
                <ShieldCheck className="w-3 h-3" />
                {app.name}
                <code className="font-mono text-[9px] text-emerald-600">{app.clientId}</code>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="bg-gray-900 rounded-2xl p-3.5 text-emerald-300 font-mono text-[11px] space-y-1 overflow-x-auto">
        <p className="text-gray-400">// The platform’s only admission gate</p>
        <p>user.entitlement.access.hasAccess === true</p>
        <p>&amp;&amp; user.entitlement.access.accessType === 'WHITELABEL'</p>
        <p>&amp;&amp; user.entitlement.whitelabel.granted === true</p>
        <p className="text-gray-500">{'// granted folds in role support + business grant'}</p>
      </div>

      <pre className="p-4 bg-gray-900 rounded-2xl font-mono text-[11px] text-emerald-300 leading-relaxed overflow-x-auto whitespace-pre border border-gray-800 shadow-inner max-h-[320px] overflow-y-auto">
        {skillPrompt}
      </pre>
    </div>
  );
}

function HmacTab() {
  return (
    <div className="space-y-4">
      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <h4 className="font-bold text-gray-900 text-xs flex items-center gap-2">
          <Lock className="w-4 h-4 text-purple-600" />
          3-Tier Inter-Service HMAC Authentication
        </h4>
        <p className="text-xs text-gray-500 leading-relaxed">
          Server-to-server endpoints (such as <code>/api/v1/data-sharing/*</code>) verify callers using SHA-256 HMAC signatures. The backend executes a backward-compatible 3-tier secret resolution chain:
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="p-4 bg-purple-50/50 rounded-xl border border-purple-100 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-purple-700 uppercase">Tier 1 (Highest)</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-purple-600" />
          </div>
          <p className="font-bold text-xs text-gray-900">Per-Client DB Secret</p>
          <p className="text-[11px] text-gray-500">
            Caller passes <code>X-Mcom-Client-ID</code>. Secret is decrypted via AES-256-GCM from the DB record.
          </p>
        </div>

        <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-100 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-blue-700 uppercase">Tier 2</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-brand-blue" />
          </div>
          <p className="font-bold text-xs text-gray-900">Named Service Env</p>
          <p className="text-[11px] text-gray-500">
            Fallback to legacy environment variable (e.g. <code>MCOM_MALL_SECRET</code>).
          </p>
        </div>

        <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-gray-500 uppercase">Tier 3 (Fallback)</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-gray-400" />
          </div>
          <p className="font-bold text-xs text-gray-900">Global Shared Secret</p>
          <p className="text-[11px] text-gray-500">
            Fallback to global <code>SSO_API_SECRET</code> for unmigrated legacy services.
          </p>
        </div>
      </div>

      <div className="bg-gray-900 rounded-xl p-3.5 text-emerald-300 font-mono text-[11px] overflow-x-auto">
        <p className="text-gray-400 mb-1">// Sending signed request from partner backend:</p>
        <p>const signature = crypto.createHmac('sha256', MCOM_HMAC_SECRET).update(rawBody).digest('hex');</p>
        <p className="mt-1">headers: &#123;</p>
        <p>&nbsp;&nbsp;'X-Mcom-Signature': `sha256=$&#123;signature&#125;`,</p>
        <p>&nbsp;&nbsp;'X-Mcom-Client-ID': MCOM_CLIENT_ID</p>
        <p>&#125;</p>
      </div>
    </div>
  );
}

function ServiceMeshTab() {
  const [copied, setCopied] = useState(false);

  const skillPrompt = generateServiceMeshSkillPrompt(
    [
      {
        id: '1',
        clientId: 'mcom-mall',
        name: 'MCOM Mall',
        platformSlug: 'mall',
        isActive: true,
        isSystemApp: true,
        serviceScopes: ['service:read', 'mall:order:read'],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: '2',
        clientId: 'mcom-rewards',
        name: 'MCOM Rewards',
        platformSlug: 'rewards',
        isActive: true,
        isSystemApp: true,
        serviceScopes: ['service:read', 'rewards:grant', 'central:read', 'central:issue'],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: '3',
        clientId: 'mcom-central',
        name: 'MCOM Central',
        platformSlug: 'mcom-central',
        isActive: true,
        isSystemApp: true,
        serviceScopes: ['central:read', 'central:issue'],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    {
      'mcom-mall': { allowedAudiences: ['mcom-rewards'], allowedCallers: [] },
      'mcom-rewards': { allowedAudiences: ['mcom-central'], allowedCallers: ['mcom-mall'] },
      'mcom-central': { allowedAudiences: [], allowedCallers: ['mcom-rewards'] },
    },
  );

  const handleCopySkill = () => {
    navigator.clipboard?.writeText(skillPrompt);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSkill = () => {
    const blob = new Blob([skillPrompt], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'MCOM_BACKEND_TO_BACKEND_M2M_SKILL.md';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Skill Banner & Action Header */}
      <div className="p-5 bg-gradient-to-r from-emerald-50 via-teal-50 to-blue-50 rounded-2xl border border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md flex-shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h4 className="font-bold text-gray-900 text-sm font-display flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              Backend-to-Backend (M2M) AI Agent Skill
            </h4>
            <p className="text-xs text-gray-600 mt-0.5">
              Specialized executable directive explaining direct peer communication, offline JWKS validation, and credential protocols.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <button
            onClick={handleDownloadSkill}
            className="flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 rounded-xl text-xs font-bold transition-all shadow-xs"
          >
            <Download className="w-3.5 h-3.5" /> Download SKILL.md
          </button>
          <button
            onClick={handleCopySkill}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-all shadow-md"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied M2M Skill' : 'Copy M2M Skill'}
          </button>
        </div>
      </div>

      {/* Webhook Keys FAQ Clarification Card */}
      <div className="p-4 bg-amber-50/80 rounded-2xl border border-amber-200/80 space-y-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-amber-700" />
          <h4 className="font-bold text-gray-900 text-xs">Do Apps Need Webhook Keys to Talk to Each Other?</h4>
        </div>
        <p className="text-xs text-gray-700 leading-relaxed">
          <b>NO. Webhook keys are strictly for Central Hub → App push events</b> (e.g. Stripe subscription updates). Apps <b>never</b> exchange webhook keys or shared API secrets with each other. Instead, peer calls use short-lived <b>RS256 Service Tokens</b> minted using Console credentials (<code className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded border border-amber-200">clientId</code> + <code className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded border border-amber-200">clientSecret</code>) and verified offline against Central's public JWKS.
        </p>
      </div>

      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <h4 className="font-bold text-gray-900 text-xs flex items-center gap-2">
          <Radio className="w-4 h-4 text-emerald-600" />
          Direct Backend-to-Backend Service Mesh (M2M)
        </h4>
        <p className="text-xs text-gray-500 leading-relaxed">
          Registered app backends call each other <b>directly</b> — MCOM is never in the request path. MCOM acts
          only as the credential issuer and registry (control plane); peers verify tokens offline via JWKS (data plane).
        </p>
      </div>

      <div className="bg-gray-900 rounded-2xl p-4 text-white space-y-2">
        <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Request path</div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
          <div className="p-3 bg-gray-800/80 rounded-xl border border-gray-700 text-center">
            <div className="text-xs font-bold text-white">MCOM Mall backend</div>
            <div className="text-[10px] text-gray-400 font-mono">gets token (cached 5m)</div>
          </div>
          <div className="text-center text-emerald-400 text-xs font-bold font-mono py-2">
            ── direct HTTPS ──►
            <div className="text-[9px] text-gray-500 font-normal">Bearer service token</div>
          </div>
          <div className="p-3 bg-gray-800/80 rounded-xl border border-emerald-500/30 text-center">
            <div className="text-xs font-bold text-white">MCOM Rewards backend</div>
            <div className="text-[10px] text-emerald-400 font-mono">verifies offline (JWKS)</div>
          </div>
        </div>
        <p className="text-[10px] text-gray-400 pt-1">
          MCOM is contacted only to mint tokens (once per ~5 min, cached) and to read the public JWKS/registry —
          never per request.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 space-y-2">
          <span className="text-[10px] font-bold text-gray-400 uppercase">Service token (client_credentials)</span>
          <pre className="text-[10px] font-mono text-gray-700 bg-white p-2 rounded-lg border border-gray-100 overflow-x-auto">
{`{
  "iss": "mcom-solutions",
  "sub": "mcom-mall",
  "aud": "mcom-rewards",
  "scope": "rewards:read",
  "typ": "service",
  "jti": "...", "exp": 1730000000
}`}
          </pre>
        </div>
        <div className="p-4 bg-emerald-50/60 rounded-xl border border-emerald-100 space-y-2">
          <span className="text-[10px] font-bold text-emerald-700 uppercase">Delegated token (RFC 8693)</span>
          <pre className="text-[10px] font-mono text-emerald-900 bg-white p-2 rounded-lg border border-emerald-100 overflow-x-auto">
{`{
  "iss": "mcom-solutions",
  "sub": "usr_123",
  "aud": "mcom-rewards",
  "act": { "sub": "mcom-mall" },
  "scope": "rewards:read",
  "typ": "delegated", "exp": 1730000000
}`}
          </pre>
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-[10px] font-bold text-gray-400 uppercase">Endpoints</div>
        <div className="grid grid-cols-1 gap-1.5 font-mono text-[11px]">
          <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-between">
            <span className="text-emerald-700 font-bold">POST</span>
            <span className="text-gray-700">/api/v1/auth/service-token</span>
            <span className="text-gray-400 text-[10px]">Issue service token</span>
          </div>
          <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-between">
            <span className="text-emerald-700 font-bold">POST</span>
            <span className="text-gray-700">/api/v1/auth/service-token/exchange</span>
            <span className="text-gray-400 text-[10px]">User-bound delegation</span>
          </div>
          <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-between">
            <span className="text-blue-700 font-bold">GET</span>
            <span className="text-gray-700">/.well-known/jwks.json</span>
            <span className="text-gray-400 text-[10px]">Public keys (cache it)</span>
          </div>
          <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-between">
            <span className="text-blue-700 font-bold">GET</span>
            <span className="text-gray-700">/api/v1/ecosystem/services</span>
            <span className="text-gray-400 text-[10px]">Registry (cache it)</span>
          </div>
        </div>
      </div>

      <div className="p-4 bg-blue-50/60 rounded-xl border border-blue-100 text-xs text-blue-900 space-y-1">
        <p className="font-bold">Only registered apps can talk.</p>
        <p className="text-blue-700 text-[11px]">
          Only registered apps hold credentials, so only they can obtain a token. Receivers also check the token's
          <code> sub</code> against the cached active registry — an unregistered or deactivated app is rejected.
          Deactivation cuts access within the token/registry TTL (~5 min), with no MCOM call.
        </p>
      </div>

      <div className="p-4 bg-amber-50/60 rounded-xl border border-amber-100 text-xs text-amber-900 space-y-1">
        <p className="font-bold">Directed peer policy — deny by default.</p>
        <p className="text-amber-700 text-[11px]">
          Each app has an egress list (<code>allowedAudiences</code> — who it may call) and an ingress list
          (<code>allowedCallers</code> — who may call it). Empty = deny all; <code>"*"</code> = anyone. A call
          needs <b>both</b> sides to allow it. Manage the whole graph in <b>Service Mesh Policy</b>.
        </p>
      </div>
    </div>
  );
}

function EventSyncTab() {
  return (
    <div className="space-y-4">
      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <h4 className="font-bold text-gray-900 text-xs flex items-center gap-2">
          <Layers className="w-4 h-4 text-brand-blue" />
          Event-Driven Profile &amp; Membership Synchronization
        </h4>
        <p className="text-xs text-gray-500 leading-relaxed">
          Central is the source of truth for user profiles and memberships. It never pushes a full
          snapshot. It sends a signed signal to the app, and the app pulls canonical data over the
          B2B service mesh using an RS256 <code>central:read</code> token. Both streams reuse the
          same HMAC-signed webhook pipeline, retries and dead-letter queue as lifecycle webhooks.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-4 bg-blue-50/60 rounded-2xl border border-blue-100 space-y-2">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-brand-blue" />
            <span className="font-bold text-gray-900 text-xs">profile.updated</span>
          </div>
          <p className="text-[11px] text-blue-900 leading-relaxed">
            Fired when a business, customer, agent, consultant, account manager or partner edits
            their profile. Central routes it only to apps that serve that role. The payload carries
            just <code>userId</code>; the app pulls the canonical profile.
          </p>
          <div className="text-[10px] font-mono text-blue-800 bg-white/70 rounded-lg p-2 border border-blue-100">
            POST /webhooks/profile-updated
            <br />
            {`{ "event": "profile.updated", "data": { "userId": "usr_123" } }`}
          </div>
        </div>

        <div className="p-4 bg-emerald-50/60 rounded-2xl border border-emerald-100 space-y-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-600" />
            <span className="font-bold text-gray-900 text-xs">membership.updated</span>
          </div>
          <p className="text-[11px] text-emerald-900 leading-relaxed">
            Fired when a business buys, renews, lapses or cancels a membership plan. Central routes
            it <b>only to apps bundled in that plan</b>, and includes the plan tier plus the app's
            own package grant.
          </p>
          <div className="text-[10px] font-mono text-emerald-800 bg-white/70 rounded-lg p-2 border border-emerald-100">
            POST /webhooks/membership-updated
            <br />
            {`{ "event": "membership.updated", "data": { "membership": { "tier": "Pro+", "status": "active" }, "package": { "externalPlanId": "mall-pro-plus" } } }`}
          </div>
        </div>
      </div>

      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <h5 className="font-bold text-gray-900 text-xs flex items-center gap-2">
          <Code2 className="w-4 h-4 text-gray-700" />
          Membership lifecycle on the app side
        </h5>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-[11px]">
          <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="font-bold text-gray-900">Purchase</div>
            <p className="text-gray-500 mt-1">Receive <code>active</code>, activate <code>package.externalPlanId</code> until <code>expiresAt</code>.</p>
          </div>
          <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="font-bold text-gray-900">Renewal</div>
            <p className="text-gray-500 mt-1">Receive <code>active</code> again with a new <code>expiresAt</code>; extend access.</p>
          </div>
          <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="font-bold text-gray-900">Lapse</div>
            <p className="text-gray-500 mt-1">Receive <code>expired</code>; revoke or downgrade to free.</p>
          </div>
          <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
            <div className="font-bold text-gray-900">Cancellation</div>
            <p className="text-gray-500 mt-1">Receive <code>cancelled</code>; revoke immediately.</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-4 bg-gray-900 rounded-2xl text-emerald-300 font-mono text-[10px] overflow-x-auto space-y-1">
          <p className="text-gray-400">// Active membership payload</p>
          <p>{`{`}</p>
          <p>{`  "data": {`}</p>
          <p>{`    "userId": "usr_123", "businessId": "biz_123",`}</p>
          <p>{`    "membership": {`}</p>
          <p>{`      "planName": "Gold", "tier": "Pro+",`}</p>
          <p>{`      "status": "active", "expiresAt": "2027-11-22..."`}</p>
          <p>{`    },`}</p>
          <p>{`    "package": {`}</p>
          <p>{`      "externalPlanId": "mall-pro-plus",`}</p>
          <p>{`      "limits": { "listings": 500 }`}</p>
          <p>{`    }`}</p>
          <p>{`  }`}</p>
          <p>{`}`}</p>
        </div>

        <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
          <h5 className="font-bold text-gray-900 text-xs">Console settings</h5>
          <div className="space-y-1.5 text-[11px]">
            {[
              ['Roles', 'Roles this app serves (profile routing)'],
              ['Profile Update Endpoint', 'One URL for profile.updated'],
              ['Membership Update Endpoint', 'One URL for membership.updated'],
              ['Service Scopes', 'central:read is added automatically'],
              ['Allowed Audiences', 'mcom-central is added automatically'],
              ['Service Mesh Policy', 'Central is allowed as a caller automatically'],
            ].map(([label, value]) => (
              <div key={label} className="flex items-start justify-between gap-3 border-b border-gray-100 last:border-0 pb-1.5">
                <span className="font-bold text-gray-700">{label}</span>
                <span className="text-gray-500 text-right">{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="p-4 bg-blue-50/60 rounded-xl border border-blue-100 text-[11px] text-blue-900 space-y-1.5">
        <p className="font-bold flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" /> Delivery guarantees
        </p>
        <p>At-least-once delivery. Deduplicate on <code>data.eventId</code> in both streams.</p>
        <p>Failures retry with exponential backoff and land in the Console dead-letter queue for replay.</p>
        <p>Signature is <code>X-Mcom-Webhook-Signature: sha256=&lt;hex&gt;</code> using the app's webhook secret.</p>
      </div>

      <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-100 text-[11px] text-emerald-900">
        <b>Need copy-pasteable instructions for an app?</b> Open the{' '}
        <b>🤖 AI Agent Skill / Blueprint</b> tab for the full integration prompt, or the{' '}
        <b>Service Mesh (M2M)</b> tab for the backend-to-backend skill. Both now include the full
        <code> membership.updated</code> receiver contract.
      </div>
    </div>
  );
}

function PermissionsTab() {
  return (
    <div className="space-y-4">
      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <h4 className="font-bold text-gray-900 text-xs flex items-center gap-2">
          <Zap className="w-4 h-4 text-amber-500" />
          Dynamic Platform Slugs & Permissions
        </h4>
        <p className="text-xs text-gray-500 leading-relaxed">
          When registering an application, you define a <code>platformSlug</code> (e.g. <code>vcard</code>, <code>spin</code>, <code>expo</code>). This automatically generates dynamic entitlement flags in the user token without changing core enum code.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 space-y-2">
          <span className="text-[10px] font-bold text-gray-400 uppercase">Input Configuration</span>
          <div className="font-mono text-xs font-bold text-gray-900">platformSlug: "vcard"</div>
          <p className="text-[11px] text-gray-500">
            Admin enters <code>vcard</code> during registration.
          </p>
        </div>

        <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-100 space-y-2">
          <span className="text-[10px] font-bold text-emerald-700 uppercase">Generated User Claim</span>
          <div className="font-mono text-xs font-bold text-emerald-900">canAccess_vcard: true</div>
          <p className="text-[11px] text-emerald-700">
            Returned in <code>/auth/sso/userinfo</code> when the user has an active package for this platform.
          </p>
        </div>
      </div>

      <div className="p-4 bg-blue-50/60 rounded-xl border border-blue-100 text-xs text-blue-900 space-y-1">
        <p className="font-bold">Backward Compatibility Guarantee:</p>
        <p className="text-blue-700 text-[11px]">
          Legacy permissions (<code>canAccessMall</code>, <code>canAccessRewards</code>, <code>canAccessSpin</code>, <code>canAccessAudit</code>, <code>canAccessExpo</code>) are always preserved for existing consumers.
        </p>
      </div>
    </div>
  );
}

function ConnectorTab() {
  return (
    <div className="space-y-4">
      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <h4 className="font-bold text-gray-900 text-xs flex items-center gap-2">
          <Puzzle className="w-4 h-4 text-brand-blue" />
          Generic HTTP Billing Connector
        </h4>
        <p className="text-xs text-gray-500 leading-relaxed">
          If your platform offers dynamic subscription plans or features, implement 5 simple standard REST endpoints on your backend. McomSolutions will manage plans seamlessly using the <code>GenericHttpConnector</code>.
        </p>
      </div>

      <div className="space-y-2">
        <div className="text-[10px] font-bold text-gray-400 uppercase">Contract Endpoints (Protected by API Key):</div>
        <div className="grid grid-cols-1 gap-1.5 font-mono text-[11px]">
          <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-between">
            <span className="text-emerald-700 font-bold">GET</span>
            <span className="text-gray-700">/api/v1/system/plans</span>
            <span className="text-gray-400 text-[10px]">List all external plans</span>
          </div>
          <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-between">
            <span className="text-blue-700 font-bold">POST</span>
            <span className="text-gray-700">/api/v1/system/plans</span>
            <span className="text-gray-400 text-[10px]">Create new external plan</span>
          </div>
          <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-between">
            <span className="text-amber-700 font-bold">PATCH</span>
            <span className="text-gray-700">/api/v1/system/plans/:id</span>
            <span className="text-gray-400 text-[10px]">Update plan pricing/features</span>
          </div>
          <div className="px-3 py-2 bg-gray-50 rounded-lg border border-gray-100 flex items-center justify-between">
            <span className="text-red-700 font-bold">DELETE</span>
            <span className="text-gray-700">/api/v1/system/plans/:id</span>
            <span className="text-gray-400 text-[10px]">Delete/archive external plan</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function QuickstartTab() {
  return (
    <div className="space-y-4">
      <div className="border border-gray-100 rounded-2xl p-4 bg-white shadow-sm space-y-2">
        <h4 className="font-bold text-gray-900 text-xs flex items-center gap-2">
          <Code2 className="w-4 h-4 text-emerald-600" />
          New App Consumer Checklist
        </h4>
        <p className="text-xs text-gray-500 leading-relaxed">
          Follow these 4 simple steps to integrate any new frontend/backend with the MCOM Ecosystem:
        </p>
      </div>

      <div className="space-y-3 text-xs">
        <div className="flex items-start gap-3 p-3.5 bg-gray-50 rounded-xl border border-gray-100">
          <div className="w-5 h-5 rounded-full bg-brand-blue text-white text-[10px] font-bold flex items-center justify-center mt-0.5">
            1
          </div>
          <div>
            <p className="font-bold text-gray-900">Register in Console & Copy Secrets</p>
            <p className="text-gray-500 text-[11px]">
              Click "Register New Application" in the Console. Copy all 4 secrets into your app's <code>.env</code> file.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3.5 bg-gray-50 rounded-xl border border-gray-100">
          <div className="w-5 h-5 rounded-full bg-brand-blue text-white text-[10px] font-bold flex items-center justify-center mt-0.5">
            2
          </div>
          <div>
            <p className="font-bold text-gray-900">Configure Login Redirect Button</p>
            <p className="text-gray-500 text-[11px]">
              Direct users to <code>/api/v1/auth/sso/authorize</code> with your registered <code>clientId</code> and <code>redirectUri</code>.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3.5 bg-gray-50 rounded-xl border border-gray-100">
          <div className="w-5 h-5 rounded-full bg-brand-blue text-white text-[10px] font-bold flex items-center justify-center mt-0.5">
            3
          </div>
          <div>
            <p className="font-bold text-gray-900">Handle Callback & Fetch Tokens</p>
            <p className="text-gray-500 text-[11px]">
              POST code and clientSecret from your backend to <code>/api/v1/auth/sso/token</code> to receive JWT access tokens and the full <code>user</code> identity (firstName, lastName, email, phone, address, country, role profile).
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3.5 bg-gray-50 rounded-xl border border-gray-100">
          <div className="w-5 h-5 rounded-full bg-brand-blue text-white text-[10px] font-bold flex items-center justify-center mt-0.5">
            4
          </div>
          <div>
            <p className="font-bold text-gray-900">Verify User Access Rights</p>
            <p className="text-gray-500 text-[11px]">
              Check <code>userInfo.permissions.canAccess_&#123;slug&#125;</code> to confirm active subscription status. Provision the local account from <code>userInfo</code> — it includes <code>firstName</code>, <code>lastName</code>, <code>fullName</code>, <code>email</code>, <code>phone</code>, <code>address</code>, <code>postcode</code>, <code>country</code>, <code>businessId</code>/<code>businessName</code>, and the role-specific profile (<code>businessProfile</code>, <code>agentProfile</code>, <code>consultantProfile</code>, <code>accountManagerProfile</code> or <code>customerProfile</code>).
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3.5 bg-gray-50 rounded-xl border border-gray-100">
          <div className="w-5 h-5 rounded-full bg-brand-blue text-white text-[10px] font-bold flex items-center justify-center mt-0.5">
            5
          </div>
          <div>
            <p className="font-bold text-gray-900">Wire Profile &amp; Membership Sync</p>
            <p className="text-gray-500 text-[11px]">
              In the app's Configuration tab, set a <b>Profile Update Endpoint</b> and a{' '}
              <b>Membership Update Endpoint</b>. Verify the HMAC signature, dedupe on{' '}
              <code>data.eventId</code>, and pull canonical data via the B2B mesh. Membership events
              only arrive for plans that bundle this app.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3 p-3.5 bg-emerald-50 rounded-xl border border-emerald-100">
          <div className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center mt-0.5">
            6
          </div>
          <div>
            <p className="font-bold text-gray-900">White-Label Platforms (role-aware)</p>
            <p className="text-gray-500 text-[11px]">
              If this app has <b>Allow White-Label Access</b> enabled, gate entry on{' '}
              <code>user.entitlement.access.accessType === 'WHITELABEL'</code> and{' '}
              <code>user.entitlement.whitelabel.granted === true</code>. Customers and other
              selected roles are admitted by role; only businesses need a grant. Do not check
              membership, packages or access passes. Copy the full skill from the{' '}
              <b>White-Label Access</b> tab.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

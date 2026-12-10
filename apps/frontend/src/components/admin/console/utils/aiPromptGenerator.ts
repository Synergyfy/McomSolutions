import {
  CONSOLE_PROFILE_ROLES,
  CONSOLE_PROFILE_ROLE_LABELS,
  type PlainSecrets,
  type SsoClientDetail,
} from '../../../../services/admin/types';

export function generateAiIntegrationPrompt(
  client: Partial<SsoClientDetail> & { clientId: string; name: string },
  plainSecrets?: PlainSecrets,
): string {
  const mcomBaseUrl =
    import.meta.env.VITE_API_URL?.replace(/\/api\/v1\/?$/, '') || 'https://api.mcomsolutions.com';

  const clientSecret = plainSecrets?.clientSecret ?? '<MCOM_CLIENT_SECRET>';
  const apiKey = plainSecrets?.apiKey ?? '<MCOM_API_KEY>';
  const hmacSecret = plainSecrets?.hmacSecret ?? '<MCOM_HMAC_SECRET>';
  const webhookSecret = plainSecrets?.webhookSecret ?? '<MCOM_WEBHOOK_SECRET>';
  const platformSlug = client.platformSlug || client.clientId.replace(/^mcom-?/i, '');
  const redirectUri = client.redirectUris?.[0] || 'https://your-app.com/auth/callback';
  const corsOrigin = client.corsOrigins?.[0] || 'https://your-app.com';
  const scopes = client.scopes?.join(' ') || 'profile email business';
  const hasBilling = !!client.billingApiUrl;
  const hasWebhook = !!client.webhookUrl;
  const allowWhitelabel = client.allowWhitelabel === true;
  const serviceEnabled = client.serviceEnabled !== false;
  const serviceBaseUrl = client.serviceBaseUrl || client.billingApiUrl || 'https://api.your-app.com';
  const serviceScopes = client.serviceScopes?.length
    ? client.serviceScopes.join(' ')
    : 'profile email service:read service:write';

  const allowedAudiences = client.allowedAudiences ?? [];
  const allowedCallers = client.allowedCallers ?? [];

  // Empty supportedRoles means "all roles" for backwards compatibility.
  const supportedRoles =
    client.supportedRoles && client.supportedRoles.length > 0
      ? client.supportedRoles
      : [...CONSOLE_PROFILE_ROLES];
  const profileSyncEndpoint = (client.profileSyncEndpoint ?? '').trim();
  const membershipSyncEndpoint = (client.membershipSyncEndpoint ?? '').trim();
  const profileSyncRolesDisplay = supportedRoles.length
    ? supportedRoles
        .map((role) => {
          const label =
            CONSOLE_PROFILE_ROLE_LABELS[
              role as keyof typeof CONSOLE_PROFILE_ROLE_LABELS
            ] ?? role;
          return `| \`${role}\` | ${label} |`;
        })
        .join('\n')
    : '| _none_ | — |';

  const audiencesDisplay = allowedAudiences.length === 0
    ? 'NONE (Deny-by-default — configure in Console under Service Mesh Policy)'
    : allowedAudiences.includes('*')
      ? '* (Wildcard — permitted to call ANY registered peer in ecosystem)'
      : allowedAudiences.join(', ');

  const callersDisplay = allowedCallers.length === 0
    ? 'NONE (Deny-by-default — configure in Console under Service Mesh Policy)'
    : allowedCallers.includes('*')
      ? '* (Wildcard — accepts calls from ANY registered peer in ecosystem)'
      : allowedCallers.join(', ');

  // Pick a realistic sample peer to call for test scripts
  const sampleTargetPeer =
    allowedAudiences.find((a) => a !== '*' && a !== client.clientId) || 'mcom-rewards';

  return `---
name: mcom-ecosystem-integration
description: Complete executable AI integration skill for ${client.name} with MCOM Solutions Central Hub and Ecosystem Service Mesh${allowWhitelabel ? ' — includes role-aware white-label SSO rules (customers admitted by role, businesses grant-gated, no membership checks)' : ''}
version: 2.2.0
target_platform: ${client.name} (${client.clientId})
protocol_version: 2026-10-01
mode: executable-agent-directive
---

# 🚀 AI AGENT DIRECTIVE: Integrate ${client.name} with MCOM Ecosystem

> **READ THIS BEFORE CODING:**
> You are an autonomous AI coding assistant working in the codebase of **${client.name}**.
> Your mission is to connect this application with **MCOM Solutions Central** (Identity, SSO, Entitlements) and the **Ecosystem Service Mesh** (Direct App-to-App M2M Communication).
>
> ⚡ **ACTION RULE:** Do NOT merely summarize this document. You MUST:
> 1. Run the **Immediate 30-Second Smoke Test** in Phase 1 right now to verify live credentials and mesh access.
> 2. Create the required config (\`.env\`) and integration modules.
> 3. Verify all acceptance criteria.
>
> ${allowWhitelabel ? '🔓 **WHITE-LABEL PLATFORM:** This app is in white-label mode. Access is **role-aware**: customers and every other selected role sign in directly, while **business accounts are grant-gated**. Never gate an admitted customer or granted business behind membership, packages, access passes or billing. Read Task 4.6 before writing the auth callback.' : 'ℹ️ This app is **not** in white-label mode. Normal membership/trial entitlement gates apply. Task 4.6 still describes the white-label contract in case MCOM enables it later.'}

---

## ⚡ PHASE 1: Immediate 30-Second Smoke Test (TRY THIS OUT RIGHT NOW)

Before writing full application routes, prove connectivity to MCOM Central Hub and verify that your app can mint service tokens to talk to peer apps.

### Option A: Run directly in terminal (Node.js 18+)
Save the following as \`test-mcom-mesh.mjs\` in your project root and execute it:

\`\`\`javascript
// test-mcom-mesh.mjs — Zero-dependency MCOM Mesh & Auth Smoke Test
const MCOM_URL = process.env.MCOM_SOLUTIONS_URL || '${mcomBaseUrl}';
const CLIENT_ID = process.env.MCOM_CLIENT_ID || '${client.clientId}';
const CLIENT_SECRET = process.env.MCOM_CLIENT_SECRET || '${clientSecret}';
const TARGET_PEER = '${sampleTargetPeer}';

console.log('\\n🔍 [1/3] Testing Ecosystem Discovery at ' + MCOM_URL + '...');
try {
  const discRes = await fetch(MCOM_URL + '/api/v1/ecosystem/discovery');
  const discovery = await discRes.json();
  console.log('✅ Discovery OK! Issuer:', discovery.issuer, '| Signing Alg:', discovery.signing_alg);

  console.log('\\n🔑 [2/3] Requesting RS256 Service Token for audience "' + TARGET_PEER + '"...');
  const basicAuth = Buffer.from(CLIENT_ID + ':' + CLIENT_SECRET).toString('base64');
  const tokenRes = await fetch(MCOM_URL + '/api/v1/auth/service-token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Basic ' + basicAuth,
    },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      audience: TARGET_PEER,
      scope: '${serviceScopes.split(' ')[0] || 'service:read'}',
    }),
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok) {
    console.error('❌ Service Token Failed (' + tokenRes.status + '):', tokenData);
    console.log('💡 HINT: If 403 Forbidden, check if "' + TARGET_PEER + '" is in your Allowed Audiences in MCOM Console.');
  } else {
    console.log('✅ Service Token Minted Successfully!');
    console.log('   - Type:', tokenData.token_type);
    console.log('   - Expires In:', tokenData.expires_in + 's');
    console.log('   - Token Preview:', tokenData.access_token.substring(0, 32) + '...');

    console.log('\\n🌐 [3/3] Fetching Ecosystem Peer Directory...');
    const peerRes = await fetch(MCOM_URL + '/api/v1/ecosystem/services');
    const peers = await peerRes.json();
    console.log('✅ Connected to Ecosystem Mesh! Total active peer services registered:', peers.length);
    console.log('   Peers found:', peers.map(p => p.clientId).join(', '));
  }
} catch (err) {
  console.error('❌ Connectivity test failed:', err.message);
}
\`\`\`

Run it:
\`\`\`bash
node test-mcom-mesh.mjs
\`\`\`

---

## 🛠️ PHASE 2: Environment Configuration

Save these environment variables into your application's \`.env\` or \`.env.local\`:

\`\`\`env
# =========================================================================
# MCOM SOLUTIONS ECOSYSTEM CONFIGURATION — ${client.name.toUpperCase()}
# =========================================================================

# Central Hub API Gateway
MCOM_SOLUTIONS_URL="${mcomBaseUrl}"

# OAuth 2.0 SSO & Service Credentials
MCOM_CLIENT_ID="${client.clientId}"
MCOM_CLIENT_SECRET="${clientSecret}"

# Server-to-Server Security (HMAC Data Sync & Webhooks)
MCOM_API_KEY="${apiKey}"
MCOM_HMAC_SECRET="${hmacSecret}"
MCOM_WEBHOOK_SECRET="${webhookSecret}"

# Client App Settings
MCOM_PLATFORM_SLUG="${platformSlug}"
MCOM_REDIRECT_URI="${redirectUri}"
MCOM_SCOPES="${scopes}"

# White-label platform mode (role-aware SSO — customers by role, businesses grant-gated, no membership checks)
MCOM_WHITELABEL_ENABLED="${allowWhitelabel}"

# -------------------------------------------------------------------------
# DIRECT APP-TO-APP COMMUNICATION (SERVICE MESH M2M)
# -------------------------------------------------------------------------
# Direct peer-to-peer calls NEVER transit MCOM Central in the data path.
# MCOM issues short-lived RS256 tokens; peers verify offline via JWKS.
MCOM_SERVICE_ENABLED="${serviceEnabled}"
MCOM_SERVICE_BASE_URL="${serviceBaseUrl}"
MCOM_SERVICE_SCOPES="${serviceScopes}"

# Service Mesh Access Rules Configured in Console:
# Peers this app can call (Egress): ${audiencesDisplay}
# Peers allowed to call this app (Ingress): ${callersDisplay}
\`\`\`

---

## 🌐 PHASE 3: Inter-App Communication (How Registered Apps Talk to Each Other)

### Architecture: Zero-Hop / Direct Peer-to-Peer
Registered applications in the MCOM ecosystem talk directly to each other **without proxying requests through MCOM Central**.

\`\`\`
┌────────────────────────────────────────────────────────┐
│             MCOM Central Hub (Control Plane)           │
│                                                        │
│  - Issues short-lived RS256 service tokens             │
│  - Publishes public JWKS at /.well-known/jwks.json    │
│  - Publishes service registry at /api/v1/ecosystem/services
└───────────▲───────────────────────────────▲────────────┘
            │ 1. Mint Service Token         │ (JWKS cached offline)
            │    (RS256, 5-min TTL)         │
┌───────────┴───────────────┐               │
│      CALLING APP          │               │
│     (${client.clientId})   │               │
└───────────┬───────────────┘               │
            │                               │
            │ 2. DIRECT HTTP Call           │
            │    (Bearer <service_token>)   │
            │    [NEVER TRANSITS MCOM]      │
            ▼                               ▼
┌────────────────────────────────────────────────────────┐
│                 TARGET PEER APP                        │
│                                                        │
│  - Verifies token OFFLINE via cached JWKS              │
│  - Checks Ingress: is caller in allowedCallers?        │
│  - Processes request and returns direct response       │
└────────────────────────────────────────────────────────┘
\`\`\`

### Rule of Mesh Access: Deny-by-Default
1. **Egress (Calling a peer):** Your app must have the peer's \`clientId\` (or \`*\`) in its **Allowed Audiences**.
2. **Ingress (Accepting calls from a peer):** The caller's \`clientId\` (or \`*\`) must be in your **Allowed Callers**.
3. **Identity Claim:**
   - For machine-to-machine calls: \`payload.sub\` is the calling app's \`clientId\`.
   - For user-delegated calls: \`payload.sub\` is the \`userId\`, and \`payload.act.sub\` is the calling app's \`clientId\`.

---

### Task 3.1: Outbound Peer Caller Client (\`src/mcom/peerClient.ts\`)
Implement this reusable client with automatic in-memory token caching:

\`\`\`typescript
import axios, { AxiosRequestConfig } from 'axios';

interface CachedToken {
  token: string;
  expiresAt: number; // epoch ms
}

const tokenCache = new Map<string, CachedToken>();

/**
 * Mint or retrieve cached short-lived RS256 service token for a target peer.
 */
export async function getServiceToken(audience: string, scope = 'service:read'): Promise<string> {
  const cacheKey = \`\${audience}:\${scope}\`;
  const cached = tokenCache.get(cacheKey);

  // Return cached token if valid for at least another 60 seconds
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const clientId = process.env.MCOM_CLIENT_ID!;
  const clientSecret = process.env.MCOM_CLIENT_SECRET!;
  const mcomUrl = process.env.MCOM_SOLUTIONS_URL!;

  const basicAuth = Buffer.from(\`\${clientId}:\${clientSecret}\`).toString('base64');

  const { data } = await axios.post(
    \`\${mcomUrl}/api/v1/auth/service-token\`,
    {
      grant_type: 'client_credentials',
      audience,
      scope,
    },
    {
      headers: {
        Authorization: \`Basic \${basicAuth}\`,
        'Content-Type': 'application/json',
      },
      timeout: 5000,
    },
  );

  const expiresAt = Date.now() + (data.expires_in || 300) * 1000;
  tokenCache.set(cacheKey, { token: data.access_token, expiresAt });

  return data.access_token;
}

/**
 * Call a peer application DIRECTLY (bypassing MCOM Central).
 * @param peerBaseUrl Base URL of target peer (e.g. "https://api.mcomrewards.com")
 * @param targetAudience Client ID of peer (e.g. "mcom-rewards")
 * @param path Request path (e.g. "/api/v1/points/balance")
 */
export async function callPeer<T = any>(
  peerBaseUrl: string,
  targetAudience: string,
  path: string,
  options: AxiosRequestConfig = {},
): Promise<T> {
  const token = await getServiceToken(targetAudience);

  const url = \`\${peerBaseUrl.replace(/\\/+$/, '')}/\${path.replace(/^\\/+/, '')}\`;

  const response = await axios({
    ...options,
    url,
    headers: {
      ...options.headers,
      Authorization: \`Bearer \${token}\`,
      'X-Origin-App': process.env.MCOM_CLIENT_ID,
    },
  });

  return response.data;
}
\`\`\`

---

### Task 3.2: Inbound Token Verification Middleware (\`src/mcom/serviceAuthMiddleware.ts\`)
Implement this middleware to protect endpoints that peer apps call:

\`\`\`typescript
import { Request, Response, NextFunction } from 'express';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import axios from 'axios';

// Remote JWKS fetched once and cached automatically with background rotation
const mcomUrl = process.env.MCOM_SOLUTIONS_URL || 'https://api.mcomsolutions.com';
const JWKS = createRemoteJWKSet(new URL(\`\${mcomUrl}/.well-known/jwks.json\`));

let allowedCallersCache: { callers: string[]; expiresAt: number } | null = null;

async function getAllowedCallers(): Promise<string[]> {
  // Configured in environment or fetched from central registry
  if (process.env.MCOM_ALLOWED_CALLERS) {
    return process.env.MCOM_ALLOWED_CALLERS.split(',').map((s) => s.trim());
  }

  // Refresh from central registry every 60 seconds
  if (allowedCallersCache && allowedCallersCache.expiresAt > Date.now()) {
    return allowedCallersCache.callers;
  }

  try {
    const { data } = await axios.get(\`\${mcomUrl}/api/v1/ecosystem/services\`, { timeout: 3000 });
    const myApp = (data as any[]).find((s) => s.clientId === process.env.MCOM_CLIENT_ID);
    const callers = myApp?.allowedCallers || [];
    allowedCallersCache = { callers, expiresAt: Date.now() + 60_000 };
    return callers;
  } catch (err) {
    console.warn('Failed to refresh allowed callers from registry, using fallback');
    return allowedCallersCache?.callers || [];
  }
}

export interface AuthenticatedServiceRequest extends Request {
  serviceCaller?: {
    callerAppId: string;
    isDelegated: boolean;
    userId?: string;
    scopes: string[];
    payload: JWTPayload;
  };
}

/**
 * Express middleware to verify incoming direct calls from peer apps.
 */
export async function requireServiceAuth(
  req: AuthenticatedServiceRequest,
  res: Response,
  next: NextFunction,
) {
  const authHeader = req.headers.authorization;
  const token = authHeader?.replace(/^Bearer\\s+/i, '');

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Missing Bearer service token' });
  }

  try {
    // 1. Verify RS256 signature and audience OFFLINE using cached JWKS
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: 'mcom-solutions',
      audience: process.env.MCOM_CLIENT_ID, // Must match this app's own clientId
    });

    // 2. Resolve caller identity
    // If delegated token: act.sub = caller app id, sub = user id
    // If standard service token: sub = caller app id
    const isDelegated = payload.typ === 'delegated';
    const callerAppId = (payload.act?.sub as string) || (payload.sub as string);

    // 3. Deny-by-default ingress policy check
    const allowed = await getAllowedCallers();
    const isPermitted = allowed.includes('*') || allowed.includes(callerAppId);

    if (!isPermitted) {
      console.warn(\`Ingress blocked: Caller "\${callerAppId}" not in allowedCallers for \${process.env.MCOM_CLIENT_ID}\`);
      return res.status(403).json({
        error: \`Forbidden: Caller "\${callerAppId}" is not permitted to call this service\`,
      });
    }

    // Attach caller context to request
    req.serviceCaller = {
      callerAppId,
      isDelegated,
      userId: isDelegated ? (payload.sub as string) : undefined,
      scopes: typeof payload.scope === 'string' ? payload.scope.split(' ') : [],
      payload,
    };

    next();
  } catch (err: any) {
    console.error('Service token verification failed:', err.message);
    return res.status(401).json({ error: 'Unauthorized: Invalid or expired service token' });
  }
}
\`\`\`

---

### Task 3.3: User-Delegated Calls (RFC 8693 Token Exchange)
When a user is logged into **${client.name}** and your backend needs to perform an action on a peer app **on behalf of that user**:

\`\`\`typescript
export async function getDelegatedUserToken(
  userSsoAccessToken: string,
  targetAudience: string,
  scope = 'service:read',
): Promise<string> {
  const clientId = process.env.MCOM_CLIENT_ID!;
  const clientSecret = process.env.MCOM_CLIENT_SECRET!;
  const mcomUrl = process.env.MCOM_SOLUTIONS_URL!;

  const basicAuth = Buffer.from(\`\${clientId}:\${clientSecret}\`).toString('base64');

  const { data } = await axios.post(
    \`\${mcomUrl}/api/v1/auth/service-token/exchange\`,
    {
      subject_token: userSsoAccessToken,
      audience: targetAudience,
      scope,
    },
    {
      headers: {
        Authorization: \`Basic \${basicAuth}\`,
        'Content-Type': 'application/json',
      },
    },
  );

  return data.access_token;
}
\`\`\`

---

## 🔐 PHASE 4: Single Sign-On (SSO) & Unified Entitlement Engine

### Task 4.1: SSO Login Redirect
1. Add a **"Login with MCOM"** button in your login view.
2. Generate a random 32-byte CSRF \`state\` token, save in session/cookie, and redirect to:
   \`\`\`http
   GET \${MCOM_SOLUTIONS_URL}/api/v1/auth/sso/authorize?client_id=\${MCOM_CLIENT_ID}&redirect_uri=\${encodeURIComponent(MCOM_REDIRECT_URI)}&scope=\${encodeURIComponent(MCOM_SCOPES)}&state=\${state}
   \`\`\`

### Task 4.2: Auth Callback & Entitlement Processing
Create the route at \`${new URL(redirectUri).pathname || '/auth/callback'}\`:

\`\`\`typescript
app.get('/auth/callback', async (req, res) => {
  const { code, state } = req.query;

  // 1. Verify CSRF state
  if (!state || state !== req.session.oauthState) {
    return res.status(400).send('Invalid OAuth state parameter');
  }

  // 2. Exchange code for tokens
  const tokenRes = await axios.post(\`\${process.env.MCOM_SOLUTIONS_URL}/api/v1/auth/sso/token\`, {
    client_id: process.env.MCOM_CLIENT_ID,
    client_secret: process.env.MCOM_CLIENT_SECRET,
    code,
    redirect_uri: process.env.MCOM_REDIRECT_URI,
  });

  const { accessToken, refreshToken, user, entitlement } = tokenRes.data;

  // 3. ENFORCE UNIFIED ENTITLEMENT
  // MCOM returns entitlement.access.hasAccess for every platform. White-label
  // platforms additionally return:
  //   entitlement.whitelabel = { enabled, granted, roleEligible, grantedAt }
  const isWhitelabel = entitlement?.whitelabel?.enabled === true;

  if (!entitlement?.access?.hasAccess) {
    const reason = entitlement?.access?.reason; // 'WHITELABEL_ACCESS_DENIED', 'TRIAL_EXPIRED', ...
    console.warn(\`Access denied for \${user.email}: \${reason}\`);

    // NEVER send a white-label user to an upgrade/checkout flow.
    if (isWhitelabel) {
      return res.status(403).send(
        reason === 'WHITELABEL_ROLE_NOT_SUPPORTED'
          ? 'This white-label platform is not enabled for your account type'
          : reason === 'WHITELABEL_ACCESS_DENIED'
            ? 'White-label access has not been granted for this business'
            : 'White-label access denied',
      );
    }

    const upgradeUrl = entitlement?.access?.upgradeUrl;
    return res.redirect(\`/upgrade?reason=\${reason}&upgradeUrl=\${encodeURIComponent(upgradeUrl)}\`);
  }

  // 4. WHITE-LABEL ADMISSION GATE (role-aware; businesses grant-gated)
  // whitelabel.granted already folds in the role check (customer and other
  // selected roles) plus the business grant. Do NOT check membership, packages,
  // access passes, verification or billing for an admitted user.
  if (isWhitelabel) {
    const admitted =
      entitlement.access.accessType === 'WHITELABEL' &&
      entitlement.whitelabel?.granted === true;

    if (!admitted) {
      return res.status(403).send(
        user.profileType === 'BUSINESS'
          ? 'White-label access has not been granted for this business'
          : 'This white-label platform is not enabled for your account type',
      );
    }

    // Admitted = immediate dashboard access. Provision the local account and go.
    req.session.user = user;
    req.session.accessToken = accessToken;
    req.session.refreshToken = refreshToken;
    return res.redirect('/dashboard');
  }

  // 5. Membership / trial platforms: provision session according to plan:
  const isTrial = entitlement.access.accessType === 'TRIAL_PROGRAMME';
  const planId = entitlement.plan?.planId;
  const planName = entitlement.plan?.planName;
  const quotas = entitlement.plan?.quotas || {};
  const programmeTasks = entitlement.trialContext?.programmeTasks || [];

  console.log(\`Provisioning \${user.email}: Plan="\${planName}" (\${planId}), Trial=\${isTrial}\`);

  // Store user session and tokens locally...
  // The user object already carries firstName, lastName, fullName, email, phone,
  // address, postcode, country and the role-specific profile — see Task 4.4.
  req.session.user = user;
  req.session.accessToken = accessToken;

  res.redirect('/dashboard');
});
\`\`\`

### Task 4.3: Real-Time Entitlement Introspection
Whenever you need to check if a user is still entitled or fetch their updated trial tasks:
\`\`\`http
GET \${MCOM_SOLUTIONS_URL}/api/v1/auth/sso/entitlement?client_id=\${MCOM_CLIENT_ID}&user_id=\${userId}
X-API-Key: \${MCOM_API_KEY}
\`\`\`
Or with the user's Bearer token:
\`\`\`http
GET \${MCOM_SOLUTIONS_URL}/api/v1/auth/sso/entitlement
Authorization: Bearer \${accessToken}
\`\`\`

### Task 4.4: Identity & Profile Provisioning (every role)

The SSO response's \`user\` object is the canonical identity — provision your
local account from it instead of deriving names, emails, or contact details
yourself. It is returned by the token exchange, \`/auth/sso/userinfo\`,
\`/auth/sso/entitlement\`, and embedded in the launch token.

\`\`\`typescript
export interface McomSsoUser {
  id: string;
  sub: string;
  email: string;                     // verified central email — unique key for JIT
  role: 'BUSINESS' | 'CUSTOMER' | 'AGENT' | 'CONSULTANT' | 'ACCOUNT_MANAGER' | 'PARTNER' | 'ADMIN';
  profileType: string;               // explicit discriminator (same values as role)
  isAffiliate: boolean;              // true for affiliate/partner-portal accounts

  firstName: string | null;
  lastName: string | null;
  fullName: string;                  // "First Last" — the person, never the business name
  name: string;                      // display name (business name for BUSINESS, else fullName)
  jobTitle: string | null;
  avatarUrl: string | null;          // business logo when available

  phone: string | null;
  address: string | null;
  postcode: string | null;
  country: string | null;

  businessId: string | null;
  businessName: string | null;
  membershipLevel: string | null;
  membershipTier: string | null;
  membershipStatus: string | null;
  membershipPlanName: string | null;
  membershipExpiresAt: string | null;
  hasPaidVerificationFee: boolean | null;
  trialAccessExpiresAt: string | null;

  businessProfile: Record<string, unknown> | null; // full business record
  customerProfile: Record<string, unknown> | null;
  agentProfile: Record<string, unknown> | null;
  consultantProfile: Record<string, unknown> | null;
  accountManagerProfile: Record<string, unknown> | null;
}
\`\`\`

**Which profile is populated**

| \`profileType\` | Populated object | Useful fields |
|---|---|---|
| \`BUSINESS\` | \`businessProfile\` | \`businessName\`, \`businessType\`, \`phone\`, \`email\`, \`address\`, \`postcode\`, \`country\`, \`industry\`, \`category\`, \`subCategory\`, \`description\`, \`website\`, \`logoUrl\`, \`openingHours\`, \`socialMedia\`, membership fields + \`packages\` |
| \`CUSTOMER\` | \`customerProfile\` | \`phone\`, \`loyaltyPoints\`, \`platformUsage\`, \`membershipStatus\`, \`status\` |
| \`AGENT\` (includes affiliates) | \`agentProfile\` | \`phone\`, \`permissions\`, \`status\` |
| \`CONSULTANT\` | \`consultantProfile\` | \`phone\`, \`specialisation\`, \`status\` |
| \`ACCOUNT_MANAGER\` | \`accountManagerProfile\` | \`phone\`, \`assignedBusinesses\`, \`status\` |
| \`PARTNER\` | none | identity/contact fields only |

\`\`\`typescript
// JIT-provision or update the local account from the SSO identity
const localUser = await db.user.upsert({
  where: { email: user.email },
  create: {
    email: user.email,
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    phone: user.phone ?? undefined,
    jobTitle: user.jobTitle ?? undefined,
    address: user.address ?? undefined,
    postcode: user.postcode ?? undefined,
    country: user.country ?? undefined,
    role: user.role,                       // BUSINESS | AGENT | CONSULTANT | ...
    isAffiliate: user.isAffiliate,
    mcomUserId: user.id,
    companyName: user.businessProfile?.businessName,
    companyType: user.businessProfile?.businessType,
    companyIndustry: user.businessProfile?.industry,
    companyWebsite: user.businessProfile?.website,
    companyLogo: user.avatarUrl,
    membershipLevel: user.membershipLevel ?? undefined,
    membershipStatus: user.membershipStatus ?? undefined,
  },
  update: {
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    phone: user.phone ?? undefined,
    address: user.address ?? undefined,
    postcode: user.postcode ?? undefined,
    country: user.country ?? undefined,
    role: user.role,
    isAffiliate: user.isAffiliate,
    mcomUserId: user.id,
    companyName: user.businessProfile?.businessName,
    membershipLevel: user.membershipLevel ?? undefined,
    membershipStatus: user.membershipStatus ?? undefined,
  },
});
\`\`\`

**Rules**
- Prefer \`fullName\` for the person; use \`name\` only as the display name (it is the business name for BUSINESS accounts).
- Key JIT provisioning on \`user.email\` — it is the verified central address.
- \`address\`/\`postcode\`/\`country\` are business-owned and may be \`null\` for every other role.
- \`profileType\` tells you which profile object is populated; \`role\` is the canonical central role.

### Task 4.5: Role response shapes (what YOUR app will receive)

Branch on \`user.profileType\` — do not assume \`businessProfile\` always exists.

**\`BUSINESS\`** — merchant/owner accounts (e.g. MCOM Mall vendors):

\`\`\`json
{
  "id": "usr_biz",
  "sub": "usr_biz",
  "email": "owner@acme.com",
  "role": "BUSINESS",
  "profileType": "BUSINESS",
  "isAffiliate": false,
  "firstName": "Jane",
  "lastName": "Doe",
  "fullName": "Jane Doe",
  "name": "Acme Coffee",
  "jobTitle": "Managing Director",
  "phone": "+44 20 1234 5678",
  "address": "1 High Street, London",
  "postcode": "EC1A 1BB",
  "country": "United Kingdom",
  "businessId": "biz_456",
  "businessName": "Acme Coffee",
  "avatarUrl": "https://cdn.mcom.com/logo.png",
  "businessProfile": {
    "id": "biz_456",
    "businessName": "Acme Coffee",
    "businessType": "Limited Company",
    "phone": "+44 20 1234 5678",
    "email": "hello@acmecoffee.co.uk",
    "address": "1 High Street, London",
    "postcode": "EC1A 1BB",
    "country": "United Kingdom",
    "industry": "Food & Beverage",
    "category": "Coffee Shop",
    "subCategory": "Cafe",
    "description": "Speciality coffee roastery",
    "website": "https://acmecoffee.co.uk",
    "logoUrl": "https://cdn.mcom.com/logo.png",
    "openingHours": "Mon-Sat 8am-6pm",
    "socialMedia": "{\\"instagram\\":\\"@acmecoffee\\"}",
    "membershipLevel": "Gold",
    "membershipTier": "Pro",
    "membershipStatus": "active",
    "packages": []
  },
  "customerProfile": null,
  "agentProfile": null,
  "consultantProfile": null,
  "accountManagerProfile": null
}
\`\`\`

**\`CUSTOMER\`** — shoppers/consumers (e.g. MCOM Mall buyers, Rewards members):

\`\`\`json
{
  "id": "usr_cust",
  "sub": "usr_cust",
  "email": "shopper@example.com",
  "role": "CUSTOMER",
  "profileType": "CUSTOMER",
  "isAffiliate": false,
  "firstName": "Sam",
  "lastName": "Lee",
  "fullName": "Sam Lee",
  "name": "Sam Lee",
  "jobTitle": null,
  "phone": "+44 7700 900999",
  "address": null,
  "postcode": null,
  "country": null,
  "businessId": null,
  "businessName": null,
  "avatarUrl": null,
  "businessProfile": null,
  "customerProfile": {
    "id": "cust_1",
    "phone": "+44 7700 900999",
    "loyaltyPoints": 120,
    "platformUsage": ["mall"],
    "membershipStatus": "None",
    "status": "Active"
  },
  "agentProfile": null,
  "consultantProfile": null,
  "accountManagerProfile": null
}
\`\`\`

**\`AGENT\` (affiliate portal user, e.g. 247GBS affiliate):**

\`\`\`json
{
  "id": "usr_agent",
  "sub": "usr_agent",
  "email": "ade@247gbs.com",
  "role": "AGENT",
  "profileType": "AGENT",
  "isAffiliate": true,
  "firstName": "Ade",
  "lastName": "Okafor",
  "fullName": "Ade Okafor",
  "name": "Ade Okafor",
  "jobTitle": null,
  "phone": "+44 7700 900123",
  "address": null,
  "postcode": null,
  "country": null,
  "businessId": null,
  "businessName": null,
  "avatarUrl": null,
  "businessProfile": null,
  "customerProfile": null,
  "agentProfile": {
    "id": "agent_1",
    "phone": "+44 7700 900123",
    "permissions": ["view_tasks", "submit_deliverables"],
    "status": "Active"
  },
  "consultantProfile": null,
  "accountManagerProfile": null
}
\`\`\`

**\`CONSULTANT\` (affiliate portal user):**

\`\`\`json
{
  "id": "usr_cons",
  "sub": "usr_cons",
  "email": "consultant@247gbs.com",
  "role": "CONSULTANT",
  "profileType": "CONSULTANT",
  "isAffiliate": true,
  "firstName": "Mia",
  "lastName": "Frank",
  "fullName": "Mia Frank",
  "name": "Mia Frank",
  "jobTitle": null,
  "phone": "+44 7700 900456",
  "address": null,
  "postcode": null,
  "country": null,
  "businessId": null,
  "businessName": null,
  "avatarUrl": null,
  "businessProfile": null,
  "customerProfile": null,
  "agentProfile": null,
  "consultantProfile": {
    "id": "consultant_1",
    "phone": "+44 7700 900456",
    "specialisation": "Retail Growth",
    "status": "Active"
  },
  "accountManagerProfile": null
}
\`\`\`

**\`ACCOUNT_MANAGER\` (internal/affiliate staff):**

\`\`\`json
{
  "id": "usr_am",
  "sub": "usr_am",
  "email": "manager@247gbs.com",
  "role": "ACCOUNT_MANAGER",
  "profileType": "ACCOUNT_MANAGER",
  "isAffiliate": true,
  "firstName": "Tunde",
  "lastName": "Bello",
  "fullName": "Tunde Bello",
  "name": "Tunde Bello",
  "jobTitle": null,
  "phone": "+44 7700 900789",
  "address": null,
  "postcode": null,
  "country": null,
  "businessId": null,
  "businessName": null,
  "avatarUrl": null,
  "businessProfile": null,
  "customerProfile": null,
  "agentProfile": null,
  "consultantProfile": null,
  "accountManagerProfile": {
    "id": "am_1",
    "phone": "+44 7700 900789",
    "assignedBusinesses": 12,
    "status": "Active"
  }
}
\`\`\`

**\`PARTNER\`** — no role profile; identity/contact fields only. All five
profile objects are \`null\`.

**App expectations**

| App type | Expect these \`profileType\` values | Skip branches for |
|---|---|---|
| Merchant/consumer apps (MCOM Mall, Rewards, Spin) | \`BUSINESS\`, \`CUSTOMER\` | \`AGENT\`, \`CONSULTANT\`, \`ACCOUNT_MANAGER\`, \`PARTNER\` |
| Affiliate/partner portals (247GBS affiliate) | \`AGENT\`, \`CONSULTANT\`, \`ACCOUNT_MANAGER\` (plus \`ADMIN\` if staff log in) | \`BUSINESS\`, \`CUSTOMER\` |
| Custom ecosystem apps | Any of the above | — |

> Every role gets the same top-level fields. The only difference is which
> profile object (and its role-specific fields) is populated.

${
  allowWhitelabel
    ? `### Task 4.6: White-Label Access (ENABLED for this platform — role-aware, businesses grant-gated)

> 🔓 **WHITE-LABEL MODE IS ON for ${client.name}.**
> Access is role-gated. Customers (and every other role selected for this app in the
> Console) sign in directly; **BUSINESS accounts additionally need an explicit MCOM
> admin grant**. Membership tier, packages, access passes, verification and billing
> are **not** checked.

**Rules**
1. The account's role must be one this platform serves (Console → **Roles & Profile Synchronization**). An empty selection means all roles.
2. \`CUSTOMER\`, \`AGENT\`, \`CONSULTANT\`, \`ACCOUNT_MANAGER\` and \`PARTNER\` are admitted by role alone — no grant required.
3. \`BUSINESS\` accounts get access only after an admin grants them at **/admin/users → Businesses → Give Access** (this platform must be ticked and saved).
4. Admission means immediate dashboard access — no plan picker, no checkout, no upgrade page.
5. MCOM re-checks admission at authorize, token exchange and refresh. Revocation kills live sessions.

**Exact admission gate**
\`\`\`ts
// MCOM folds role support + the business grant into whitelabel.granted.
const admitted =
  user.entitlement?.access?.hasAccess === true &&
  user.entitlement.access.accessType === 'WHITELABEL' &&
  user.entitlement.whitelabel?.granted === true;
\`\`\`

**What the token exchange returns for an admitted customer**
\`\`\`json
"entitlement": {
  "access": { "hasAccess": true, "accessType": "WHITELABEL" },
  "plan": { "planId": "whitelabel_${platformSlug}", "planName": "White-label Access", "source": "whitelabel", "status": "active" },
  "whitelabel": { "enabled": true, "granted": true, "roleEligible": true, "grantedAt": null },
  "membershipContext": { "isIncludedInMembership": false }
}
\`\`\`
A granted business receives the same block, with \`grantedAt\` set when the grant was created.

**Do NOT**
- ❌ Check membership, plans, packages, access passes, verification or billing for an admitted customer or granted business.
- ❌ Redirect a denied white-label user to an upgrade or checkout page.
- ❌ Allow an account whose role was not selected for this platform.
- ❌ Trust a businessId/userId supplied by the browser — use the token-exchange result only.

**Failure modes**

| Situation | MCOM response | App behaviour |
|:--|:--|:--|
| Role not selected for this platform | \`403\` with reason \`WHITELABEL_ROLE_NOT_SUPPORTED\` / login with \`?sso_error=whitelabel_denied\` | Show "this platform is not available for your account type". |
| Business has no grant | \`403\` with reason \`WHITELABEL_ACCESS_DENIED\` / login with \`?sso_error=whitelabel_denied\` | Show "access has not been granted — contact MCOM". |
| Grant revoked mid-session | Refresh returns \`401/403\` | Clear the local session and return to login. |
| White-label mode turned off | Authorize/token/refresh all fail | Treat as access denied. |

**Admin/tooling endpoints**
\`\`\`http
GET /api/v1/admin/users/businesses/:businessId/whitelabel
PUT /api/v1/admin/users/businesses/:businessId/whitelabel
    { "clientIds": ["${client.clientId}"] }
\`\`\`
`
    : `### Task 4.6: White-Label Access (not enabled for this platform)

This app is **not** in white-label mode, so normal membership/trial entitlement
gates apply (Task 4.2). If MCOM later enables white-label on this platform, the
token exchange will start returning \`entitlement.whitelabel.enabled = true\`.
At that point gate entry on \`entitlement.access.accessType === 'WHITELABEL'\`
and \`entitlement.whitelabel.granted === true\` instead of membership, and never
show an upgrade flow to a granted business.
`
}

---

${
  hasBilling
    ? `## 💳 PHASE 5: Generic Billing API Connector
MCOM Solutions manages subscription tiers for **${client.name}** via REST. Implement these 5 endpoints protected by \`X-API-Key\`:

\`\`\`typescript
// Verify incoming API key from MCOM Solutions
app.use('/api/v1/system/plans', (req, res, next) => {
  const key = req.headers['x-mcom-solution-api-key'] || req.headers['x-api-key'];
  if (key !== process.env.MCOM_API_KEY) {
    return res.status(401).json({ error: 'Unauthorized: Invalid MCOM API Key' });
  }
  next();
});

// 1. GET    /api/v1/system/plans      -> Return array of ExternalPlan objects
// 2. POST   /api/v1/system/plans      -> Create plan ({ name, monthlyPrice, annualPrice, features, quotas })
// 3. GET    /api/v1/system/plans/:id  -> Get single plan by ID
// 4. PATCH  /api/v1/system/plans/:id  -> Update plan details
// 5. DELETE /api/v1/system/plans/:id  -> Archive or delete plan
//
// Optional — if this platform sells standalone access passes, expose:
// GET /api/v1/access-passes/plans -> Array of { id, name, price, currency, durationDays, features, configuration }
// MCOM admins bundle these into a single central-hub access pass. Register the
// full URL as the app's "Access Pass Plans Endpoint" in MCOM Console.
\`\`\`

---
`
    : ''
}${
  hasWebhook
    ? `## 🔔 PHASE 6: Webhook Signature Verification
MCOM dispatches lifecycle events (e.g. \`package.created\`, \`package.renewed\`, \`package.expired\`) to \`${client.webhookUrl}\`:

\`\`\`typescript
import * as crypto from 'crypto';

app.post('${new URL(client.webhookUrl || 'https://app.com/webhooks').pathname}', (req, res) => {
  const signatureHeader = req.headers['x-mcom-signature'] as string; // "sha256=<hex>"
  const rawBody = (req as any).rawBody; // Must be raw unparsed Buffer or string

  const expectedSig = crypto
    .createHmac('sha256', process.env.MCOM_WEBHOOK_SECRET!)
    .update(rawBody)
    .digest('hex');

  const receivedSig = (signatureHeader || '').replace(/^sha256=/, '');
  const isValid = receivedSig.length === expectedSig.length &&
    crypto.timingSafeEqual(Buffer.from(receivedSig, 'hex'), Buffer.from(expectedSig, 'hex'));

  if (!isValid) return res.status(401).json({ error: 'Invalid HMAC webhook signature' });

  const event = req.body;
  console.log('Received MCOM webhook event:', event.event);

  res.json({ received: true });
});
\`\`\`

---
`
    : ''
}## 🔄 PHASE 7: Profile Update Synchronization (event + B2B pull)

Central publishes one \`profile.updated\` event per profile change to apps that serve the user's
role. The event carries **only the central user id** — your backend then pulls the canonical
profile over the secure backend-to-backend (service mesh) channel. No profile data is pushed in
the event.

### Roles this app serves

| Role | Audience |
|:--|:--|
${profileSyncRolesDisplay}

${
  profileSyncEndpoint
    ? `**Profile synchronization is enabled.** Events are POSTed to \`${profileSyncEndpoint}\`.`
    : `**Profile synchronization is currently disabled for this app** — no profile endpoint is registered in Console. This is the default. Enable it in **/admin/console → this app → Configuration → Roles & Profile Synchronization**.`
}

### Step 1 — Receive the event

\`POST\` body (signed with \`X-Mcom-Webhook-Signature: sha256=<hex>\` using the app webhook secret;
fall back to \`MCOM_HMAC_SECRET\` if the app has no webhook secret):

\`\`\`json
{
  "event": "profile.updated",
  "platform": "${client.platformSlug || client.clientId}",
  "timestamp": "2026-11-20T10:15:00.000Z",
  "data": {
    "eventId": "4f1c2e8a-8f2b-4a1e-9c3d-2b7e6a1d9f40",
    "occurredAt": "2026-11-20T10:15:00.000Z",
    "userId": "usr_123"
  }
}
\`\`\`

- Respond \`2xx\` quickly (under 10s). Failures retry with exponential backoff (5 attempts), then go
  to the Console dead-letter queue for replay.
- Delivery is at-least-once: deduplicate on \`data.eventId\`.

### Step 2 — Pull the profile over B2B (RS256 service token)

Mint a short-lived service token for Central, then read the canonical profile:

\`\`\`typescript
const MCOM_URL = process.env.MCOM_SOLUTIONS_URL!;
const basic = Buffer.from(
  \`\${process.env.MCOM_CLIENT_ID}:\${process.env.MCOM_CLIENT_SECRET}\`,
).toString('base64');

const tokenRes = await fetch(\`\${MCOM_URL}/api/v1/auth/service-token\`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: \`Basic \${basic}\` },
  body: JSON.stringify({
    grant_type: 'client_credentials',
    audience: 'mcom-central',
    scope: 'central:read',
  }),
});
const { access_token } = await tokenRes.json();

const res = await fetch(\`\${MCOM_URL}/api/v1/ecosystem/profiles/\${data.userId}\`, {
  headers: { Authorization: \`Bearer \${access_token}\` },
});
const profile = await res.json();

// profile.user is the same canonical identity returned by SSO:
// { id, email, role, profileType, firstName, lastName, phone, address, postcode,
//   businessId, businessName, businessProfile, customerProfile, agentProfile,
//   consultantProfile, accountManagerProfile, entitlement, membership, packages }
\`\`\`

Central verifies the RS256 token offline via JWKS (issuer \`mcom-solutions\`, audience
\`mcom-central\`), requires the \`central:read\` scope, and rejects reads for roles this app does
not serve — defence in depth on top of the event routing.

### Step 3 — Console requirements (auto-provisioned)

Saving a profile endpoint in Console automatically adds \`central:read\`, the \`mcom-central\`
audience, service access, and Central's ingress grant for this app. Verify the app's configuration:

| Setting | Expected value |
|:--|:--|
| Service Access | Enabled |
| Service Scopes | includes \`central:read\` |
| Allowed Audiences | includes \`mcom-central\` |
| Service Mesh Policy | \`mcom-central\` allows this app as a caller |

### Step 4 — Upsert the local copy

\`\`\`typescript
const user = profile.user;

await db.profile.upsert({
  where: { mcomUserId: user.id },
  create: {
    mcomUserId: user.id,
    email: user.email,
    role: user.role,
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    phone: user.phone ?? null,
    address: user.address ?? null,
    postcode: user.postcode ?? null,
    companyName: user.businessProfile?.businessName ?? null,
  },
  update: {
    email: user.email,
    role: user.role,
    firstName: user.firstName ?? '',
    lastName: user.lastName ?? '',
    phone: user.phone ?? null,
    address: user.address ?? null,
    postcode: user.postcode ?? null,
    companyName: user.businessProfile?.businessName ?? null,
  },
});

await db.processedEvent.create({ data: { eventId: data.eventId } });
\`\`\`

### Rules
- Key local profiles on \`data.userId\` / \`profile.user.id\` — never email alone.
- The event is only a signal. Always fetch the canonical profile before applying changes.
- Cache the service token and reuse it (short-lived) as you do for other peer calls.
- If your app serves one role only, select only that role in Console; Central then never sends
  other roles to it.


## 🎟️ PHASE 8: Membership Update Synchronization

When a business buys a membership plan that **bundles this app**, Central provisions the matching
platform package and POSTs a signed \`membership.updated\` event to the endpoint configured in
**/admin/console → this app → Configuration → Membership Synchronization**. Apps excluded from the
purchased plan never receive the event.

${
  membershipSyncEndpoint
    ? `**Membership synchronization is enabled.** Events are POSTed to \`${membershipSyncEndpoint}\`.`
    : `**Membership synchronization is currently disabled for this app** — no membership endpoint is registered in Console. Enable it in **/admin/console → this app → Configuration → Membership Synchronization**.`
}

### Receive the event

\`POST\` body (signed with \`X-Mcom-Webhook-Signature: sha256=<hex>\` using the app webhook secret):

\`\`\`json
{
  "event": "membership.updated",
  "platform": "${client.platformSlug || client.clientId}",
  "timestamp": "2026-11-22T10:15:00.000Z",
  "data": {
    "eventId": "8f2c1e9a-3b4d-4c5e-9f6a-1d2b3c4e5f60",
    "occurredAt": "2026-11-22T10:15:00.000Z",
    "userId": "usr_123",
    "businessId": "biz_123",
    "membership": {
      "planId": "plan_gold",
      "planName": "Gold",
      "tier": "Pro+",
      "level": "Gold",
      "status": "active",
      "billingCycle": "Annually",
      "amount": 249,
      "currency": "GBP",
      "startsAt": null,
      "expiresAt": "2027-11-22T00:00:00.000Z"
    },
    "package": {
      "platform": "MCOM Mall",
      "packageName": "Mall Pro+",
      "externalPlanId": "mall-pro-plus",
      "status": "active",
      "limits": { "listings": 500 },
      "expiresAt": "2027-11-22T00:00:00.000Z"
    }
  }
}
\`\`\`

### Rules
- Match \`package.externalPlanId\` (or \`package.packageName\`) to your own plan catalogue and
  activate that access for \`data.userId\` until \`membership.expiresAt\`.
- Branch on \`data.membership.status\`: \`active\` grants access, \`expired\` / \`cancelled\` /
  \`inactive\` revokes it.
- Delivery is at-least-once — deduplicate on \`data.eventId\`.
- Need the canonical entitlement view? Pull \`GET /api/v1/ecosystem/profiles/:userId\` with a
  \`central:read\` service token; the response includes the membership and the app-scoped packages.


## 📋 ACCEPTANCE CHECKLIST & TROUBLESHOOTING

### Agent Verification Checklist:
- [ ] Ran \`node test-mcom-mesh.mjs\` and saw \`✅ Service Token Minted Successfully!\`.
- [ ] \`.env\` file has all required variables filled in.
- [ ] \`callPeer\` utility is created and tested with audience \`"${sampleTargetPeer}"\`.
- [ ] \`requireServiceAuth\` middleware is configured on inbound API routes.
- [ ] Inbound calls reject tokens with mismatched audience or unauthorized callers with \`403 Forbidden\`.
- [ ] SSO Login redirects cleanly to \`/api/v1/auth/sso/authorize\`.
- [ ] Callback handles \`entitlement.access.hasAccess\` and gates features accordingly.
- [ ] Local account is provisioned from \`user\` (firstName, lastName, email, phone, address, country, business/role profile) — see Task 4.4.
- [ ] Business accounts persist \`businessProfile\` details (business name, type, industry, website, logo, address).
- [ ] A \`profile.updated\` receiver verifies \`X-Mcom-Webhook-Signature\`, deduplicates on \`data.eventId\`, and pulls the profile with a B2B service token (\`central:read\`) — see Phase 7.
${
  profileSyncEndpoint
    ? `- [ ] Receiver is deployed at \`${profileSyncEndpoint}\`.`
    : '- [ ] Profile sync endpoint is intentionally blank (default) — no receiver required until an admin configures one.'
}
${
  membershipSyncEndpoint
    ? `- [ ] A \`membership.updated\` receiver is deployed at \`${membershipSyncEndpoint}\` and activates \`package.externalPlanId\` for the user.`
    : '- [ ] Membership sync endpoint is intentionally blank (default) — configure one if this app is bundled in membership plans.'
}
${
  allowWhitelabel
    ? `- [ ] White-label gate requires \`accessType === 'WHITELABEL'\` and \`whitelabel.granted === true\`.
- [ ] Customers (and other selected roles) are admitted by role alone; only businesses need an admin grant.
- [ ] Admitted users land directly on the dashboard — no membership, package, access-pass or billing check.
- [ ] Denied white-label users see an access-denied screen, never an upgrade/checkout page.
- [ ] Revoked grants are detected on token refresh and clear the local session.`
    : ''
}

### Troubleshooting Quick Guide:
| Error Symptom | Root Cause | Fix |
|:---|:---|:---|
| \`403 Client is not permitted to call <peer>\` | Outbound peer not in \`allowedAudiences\` | Open **MCOM Console → Service Mesh Policy**, tick the cell connecting your app to target peer, and click **Save Policy**. |
| \`403 Caller is not permitted to call this service\` | Inbound caller not in target's \`allowedCallers\` | In **MCOM Console**, ensure target peer allows your \`clientId\` in Ingress, or set wildcard \`*\`. |
| \`401 Invalid client credentials\` | \`MCOM_CLIENT_ID\` or \`MCOM_CLIENT_SECRET\` invalid | Verify credentials in MCOM Console → App Details → Credentials Vault. |
| \`JWTExpired\` | Service token exceeded its 5-minute TTL | Ensure your client re-fetches or refreshes the token using \`getServiceToken\`. |
${
  allowWhitelabel
    ? `| \`403 WHITELABEL_ACCESS_DENIED\` | Business has no grant for this platform | Admin must grant access in **/admin/users → Businesses → Give Access**. |
| \`403 WHITELABEL_ROLE_NOT_SUPPORTED\` | The account's role is not selected for this platform | Enable that role in **Console → Roles & Profile Synchronization**. |
| User has a valid session but access was revoked | Grant removed or white-label mode turned off | Expect refresh to fail; clear local session and return to login. |`
    : ''
}
`;
}

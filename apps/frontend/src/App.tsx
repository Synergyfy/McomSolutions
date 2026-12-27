import React from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, useParams, Link, useNavigate, useSearchParams, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import LandingPage from './pages/LandingPage';
import ProductDetail from './pages/ProductDetail';
import Dashboard from './pages/Dashboard';
import AdminDashboard from './pages/AdminDashboard';
import AdminLogin from './pages/AdminLogin';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/ContactPage';
import SupportPage from './pages/SupportPage';
import LegalPage from './pages/LegalPage';
import MembershipPage from './pages/MembershipPage';
import AccessPassesPage from './pages/AccessPassesPage';
import LoginPage from './pages/LoginPage';
import CheckoutPage from './pages/CheckoutPage';
import PayPalReturnPage from './pages/PayPalReturnPage';
import PayPalCancelPage from './pages/PayPalCancelPage';
import PaymentSuccessPage from './pages/PaymentSuccessPage';
import RegistrationEntry from './pages/RegistrationEntry';
import CustomerRegistration from './pages/CustomerRegistration';
import AffiliateRoleSelection from './pages/AffiliateRoleSelection';
import CustomerDashboard from './pages/CustomerDashboard';
import BusinessOnboarding from './pages/getstarted/BusinessOnboarding';
import OnboardingRouter from './pages/getstarted/OnboardingRouter';
import RouteSelection from './pages/onboarding/RouteSelection';
import SetupPage from './pages/onboarding/SetupPage';
import PricingPage from './pages/PricingPage';
import FoundationalAccessPublicPage from './pages/FoundationalAccessPublicPage';
import ClaimBusinessPage from './pages/ClaimBusinessPage';
import HighStreetExplanationUX from './pages/section/ui/ux/high-street/page';
import { AnimatePresence, motion } from 'motion/react';
import { PricingProvider } from './context/PricingContext';
import { BusinessProvider } from './context/BusinessContext';
import { AdminAuthProvider } from './context/AdminAuthContext';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AffiliateSignup from './pages/AffiliateSignup';
import { useAdminAuth } from './context/AdminAuthContext';
import AffiliateCheckEmail from './pages/AffiliateCheckEmail';
import AffiliateVerifyEmail from './pages/AffiliateVerifyEmail';
import ProtectedBusinessRoute from './components/auth/ProtectedBusinessRoute';
import ProtectedCustomerRoute from './components/auth/ProtectedCustomerRoute';
import ProtectedAffiliateRoute from './components/auth/ProtectedAffiliateRoute';
import LocalAffiliateDashboard, { OfferDetailRoute } from './pages/local-affiliate/LocalAffiliateDashboard';
import PublicOffersPage from './pages/local-affiliate/PublicOffersPage';
import PublicAffiliatePage from './pages/local-affiliate/PublicAffiliatePage';
import JoinAffiliatePage from './pages/local-affiliate/JoinAffiliatePage';
import ChatWidget from './components/chat/ChatWidget';
import ChatToastNotifications from './components/chat/ChatToastNotifications';

const queryClient = new QueryClient();

function SignupRedirect() {
  const [searchParams] = useSearchParams();
  const role = searchParams.get('role');
  const navigate = useNavigate();

  React.useEffect(() => {
    const searchStr = searchParams.toString() ? `?${searchParams.toString()}` : '';
    const affiliateInvite =
      searchParams.get('affiliateInvite') ||
      searchParams.get('affiliate_invite') ||
      searchParams.get('invite');
    if (affiliateInvite) {
      // A tracked agent invitation skips the account-type chooser entirely.
      const params = new URLSearchParams(searchParams);
      params.set('entry', 'signup');
      params.set('role', 'business');
      navigate(`/getstarted/business?${params.toString()}`, { replace: true });
    } else if (role === 'customer') {
      navigate(`/register/customer${searchStr}`, { replace: true });
    } else if (role === 'business') {
      navigate(`/getstarted/business${searchStr}`, { replace: true });
    } else {
      navigate(`/register${searchStr}`, { replace: true });
    }
  }, [role, searchParams, navigate]);

  return null;
}

import ErrorBoundary from './components/ErrorBoundary';

function ScrollToTop() {
  const { pathname } = useLocation();

  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

const API_BASE = (
  import.meta.env.VITE_API_URL || 'http://localhost:3010/api/v1'
).replace(/\/$/, '');

/**
 * Public tracking link (/r/:code).
 *
 * The click is recorded by the API, which then 302s to the provider with the
 * opaque tracking code appended. This route forwards the browser to that
 * endpoint so the branded share URL keeps working on the frontend origin.
 */
function TrackingRedirect() {
  const { code = '' } = useParams<{ code: string }>();

  React.useEffect(() => {
    if (!code) return;
    window.location.replace(`${API_BASE}/r/${encodeURIComponent(code)}`);
  }, [code]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
      Redirecting…
    </div>
  );
}

function PageWrapper({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.3 }}
      >
        {children}
      </motion.div>
    </ErrorBoundary>
  );
}

function ProtectedAdminRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useAdminAuth();
  if (!isAuthenticated) {
    return <Navigate to="/admin/login" replace />;
  }
  return <>{children}</>;
}

function AnimatedRoutes() {
  const location = useLocation();
  const isDashboard = location.pathname.startsWith('/dashboard');
  const isCustomerDashboard = location.pathname.startsWith('/customer');
  const isAffiliateHub = location.pathname.startsWith('/affiliate-hub');
  const isTrackingRedirect = location.pathname.startsWith('/r/');
  const isAdmin = location.pathname.startsWith('/admin');
  const isLogin = location.pathname === '/login';
  const isRegister = location.pathname.startsWith('/register');
  const isGetStarted = location.pathname.startsWith('/getstarted') || location.pathname.startsWith('/signup');
  const isOnboarding = location.pathname.startsWith('/onboarding');
  // The affiliate hub is an authenticated app shell with its own header/sidebar,
  // so the fixed marketing navbar must not overlay it.
  const hideNavFooter =
    isDashboard || isCustomerDashboard || isAffiliateHub || isTrackingRedirect || isLogin || isAdmin || isRegister || isGetStarted || isOnboarding;

  return (
    <>
      {!hideNavFooter && <Navbar />}
      <AnimatePresence mode="wait">
        <Routes location={location}>
          <Route 
            path="/" 
            element={
              <PageWrapper>
                <LandingPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/product/:id" 
            element={
              <PageWrapper>
                <ProductDetail />
              </PageWrapper>
            } 
          />
          <Route 
            path="/dashboard/*" 
            element={
              <ProtectedBusinessRoute>
                <PageWrapper>
                  <Dashboard />
                </PageWrapper>
              </ProtectedBusinessRoute>
            } 
          />
          <Route 
            path="/admin/login" 
            element={
              <PageWrapper>
                <AdminLogin />
              </PageWrapper>
            } 
          />
          <Route 
            path="/admin/*" 
            element={
              <ProtectedAdminRoute>
                <PageWrapper>
                  <AdminDashboard />
                </PageWrapper>
              </ProtectedAdminRoute>
            } 
          />
          <Route 
            path="/about" 
            element={
              <PageWrapper>
                <AboutPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/contact" 
            element={
              <PageWrapper>
                <ContactPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/support" 
            element={
              <PageWrapper>
                <SupportPage />
              </PageWrapper>
            } 
          />
          <Route path="/terms" element={<PageWrapper><LegalPage type="terms" /></PageWrapper>} />
          <Route path="/privacy" element={<PageWrapper><LegalPage type="privacy" /></PageWrapper>} />
          <Route 
            path="/pricing" 
            element={
              <PageWrapper>
                <PricingPage />
              </PageWrapper>
            }
          />
          <Route
            path="/foundational-access"
            element={
              <PageWrapper>
                <FoundationalAccessPublicPage />
              </PageWrapper>
            }
          />
          <Route
            path="/claim-business/:claimToken"
            element={
              <PageWrapper>
                <ClaimBusinessPage />
              </PageWrapper>
            }
          />
          <Route
            path="/onboarding/route"
            element={
              <ProtectedBusinessRoute>
                <PageWrapper>
                  <RouteSelection />
                </PageWrapper>
              </ProtectedBusinessRoute>
            }
          />
          <Route
            path="/onboarding/setup"
            element={
              <ProtectedBusinessRoute>
                <PageWrapper>
                  <SetupPage />
                </PageWrapper>
              </ProtectedBusinessRoute>
            }
          />
          <Route 
            path="/membership" 
            element={
              <PageWrapper>
                <MembershipPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/access-passes" 
            element={
              <PageWrapper>
                <AccessPassesPage />
              </PageWrapper>
            } 
          />
          {/* /packages retired (memberships-only model): standalone packages are
              bought on the console-registered external platforms themselves. */}
          <Route 
            path="/login" 
            element={
              <PageWrapper>
                <LoginPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/checkout" 
            element={
              <PageWrapper>
                <CheckoutPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/checkout/paypal-return" 
            element={
              <PageWrapper>
                <PayPalReturnPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/payment/paypal/return" 
            element={
              <PageWrapper>
                <PayPalReturnPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/checkout/paypal-cancel" 
            element={
              <PageWrapper>
                <PayPalCancelPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/payment/paypal/cancel" 
            element={
              <PageWrapper>
                <PayPalCancelPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/payment/success" 
            element={
              <PageWrapper>
                <PaymentSuccessPage />
              </PageWrapper>
            } 
          />
          <Route 
            path="/customer/*"
            element={
              <ProtectedCustomerRoute>
                <PageWrapper>
                  <CustomerDashboard />
                </PageWrapper>
              </ProtectedCustomerRoute>
            } 
          />
          {/* ── Local Affiliate (consumer affiliate programme) ───────────────
              Public routes live outside PageWrapper: the affiliate dashboard
              and the offer pages bring their own chrome, and the redirect /
              share links must not be wrapped in the marketing nav. */}
          <Route path="/r/:code" element={<TrackingRedirect />} />
          <Route path="/offers" element={<PageWrapper><PublicOffersPage /></PageWrapper>} />
          <Route path="/offers/:slug" element={<PageWrapper><OfferDetailRoute /></PageWrapper>} />
          <Route path="/a/:affiliateCode" element={<PageWrapper><PublicAffiliatePage /></PageWrapper>} />
          <Route path="/join-affiliate" element={<PageWrapper><JoinAffiliatePage /></PageWrapper>} />
          <Route
            path="/affiliate-hub/*"
            element={
              <ProtectedAffiliateRoute>
                <PageWrapper>
                  <LocalAffiliateDashboard />
                </PageWrapper>
              </ProtectedAffiliateRoute>
            }
          />
          <Route 
            path="/signup" 
            element={
              <PageWrapper>
                <SignupRedirect />
              </PageWrapper>
            } 
          />
          <Route 
            path="/register" 
            element={
              <PageWrapper>
                <RegistrationEntry />
              </PageWrapper>
            } 
          />
          <Route 
            path="/register/customer" 
            element={
              <PageWrapper>
                <CustomerRegistration />
              </PageWrapper>
            } 
          />
          <Route 
            path="/register/affiliate" 
            element={
              <PageWrapper>
                <AffiliateRoleSelection />
              </PageWrapper>
            } 
          />
          <Route 
            path="/register/affiliate/signup" 
            element={
              <PageWrapper>
                <AffiliateSignup />
              </PageWrapper>
            } 
          />
          <Route 
            path="/register/affiliate/check-email" 
            element={
              <PageWrapper>
                <AffiliateCheckEmail />
              </PageWrapper>
            } 
          />
          <Route 
            path="/register/affiliate/verify-email" 
            element={
              <PageWrapper>
                <AffiliateVerifyEmail />
              </PageWrapper>
            } 
          />
          <Route 
            path="/getstarted" 
            element={
              <PageWrapper>
                <RegistrationEntry />
              </PageWrapper>
            } 
          />
          <Route 
            path="/getstarted/business" 
            element={
              <PageWrapper>
                <OnboardingRouter />
              </PageWrapper>
            } 
          />
          <Route 
            path="/getstarted/business/high-street" 
            element={
              <PageWrapper>
                <HighStreetExplanationUX />
              </PageWrapper>
            } 
          />
        </Routes>
      </AnimatePresence>
      {!hideNavFooter && <Footer />}
      {!isOnboarding && <ChatToastNotifications />}
      {!isOnboarding && <ChatWidget />}
    </>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PricingProvider>
        <BusinessProvider>
          <AdminAuthProvider>
            <Router>
                <ScrollToTop />
                <AnimatedRoutes />
              </Router>
          </AdminAuthProvider>
        </BusinessProvider>
      </PricingProvider>
    </QueryClientProvider>
  );
}

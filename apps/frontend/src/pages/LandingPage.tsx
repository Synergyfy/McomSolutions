import ProductSuite from '../components/ProductSuite';
import FeatureShowcase from '../components/FeatureShowcase';
import Hero from '../components/Hero';
import BentoGrid from '../components/BentoGrid';
import GlobalNetwork from '../components/GlobalNetwork';
import IntegrationFlow from '../components/IntegrationFlow';
import { motion } from 'motion/react';
import { ArrowRight, Layers, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePricing } from '../context/PricingContext';

export default function LandingPage() {
  const { plans, loading: plansLoading } = usePricing();
  const membershipPlans = plans;

  const gridCols =
    membershipPlans.length >= 4
      ? 'lg:grid-cols-4'
      : membershipPlans.length === 2
        ? 'sm:grid-cols-2'
        : 'lg:grid-cols-3';

  return (
    <main className="landing-page w-full max-w-full overflow-x-hidden">
      <Hero />

      <ProductSuite />

      <FeatureShowcase />

      <BentoGrid />

      <IntegrationFlow />

      <GlobalNetwork />

      {/* Membership Section */}
      <section className="py-20 md:py-32 bg-gray-50 overflow-hidden section-visibility-auto">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-50 text-brand-blue text-sm font-semibold mb-6">
              <Sparkles className="w-4 h-4" />
              Membership Tiers
            </div>
            <h2 className="text-3xl sm:text-4xl md:text-5xl font-semibold mb-4 md:mb-6 leading-tight">
              Flexible plans for every scale.
            </h2>
            <p className="text-base sm:text-lg md:text-xl text-gray-600 max-w-2xl mx-auto">
              From startups to global conglomerates, our membership tiers scale
              with your success. No hidden fees, just pure performance.
            </p>
          </div>

          {plansLoading && membershipPlans.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-16">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-96 animate-pulse rounded-3xl border border-slate-100 bg-white"
                />
              ))}
            </div>
          ) : membershipPlans.length === 0 ? (
            <div className="mb-16 rounded-3xl border border-slate-100 bg-white p-10 text-center text-sm text-slate-500">
              Membership plans are not available right now. Please check back soon or contact our team.
            </div>
          ) : (
            <div className={`grid grid-cols-1 sm:grid-cols-2 ${gridCols} gap-6 mb-16`}>
              {membershipPlans.map((plan, index) => {
                const tiers = plan.tiers ?? [];
                const standardTier = tiers.find((t) => t.tier === 'Standard') ?? tiers[0];
                const monthlyPrice = Number(plan.monthlyPrice ?? plan.price);
                const standardPrice = Number(
                  standardTier?.fullPrice ?? plan.tierPrices?.Standard ?? monthlyPrice,
                );
                const hasStandardPrice = Number.isFinite(standardPrice) && standardPrice > 0;
                const otherTiers = tiers.filter(
                  (t) =>
                    t.tier !== standardTier?.tier &&
                    Number.isFinite(Number(t.fullPrice)) &&
                    Number(t.fullPrice) > 0,
                );
                const featureSource =
                  standardTier?.features?.length ? standardTier.features : plan.features;
                const features = featureSource.filter(Boolean).slice(0, 5);
                const includedPlatforms = Array.from(
                  new Set(
                    [
                      ...(plan.whitelabelAccess ?? []).map((grant) => grant.name),
                      ...(plan.includedApps ?? []).map((app) => app.platform),
                    ].filter((name): name is string => Boolean(name)),
                  ),
                );
                const isPopular =
                  Boolean(plan.badge) || plan.name?.toLowerCase().includes('gold');

                return (
                  <motion.div
                    key={plan.id}
                    initial={{ opacity: 0, y: 30 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: index * 0.1 }}
                    className={`relative flex flex-col rounded-3xl border bg-white p-8 shadow-xl transition-all duration-300 hover:-translate-y-2 hover:border-orange-200 hover:shadow-2xl ${
                      isPopular ? 'border-orange-300' : 'border-slate-100'
                    }`}
                  >
                    {plan.badge ? (
                      <span className="absolute -top-3 right-6 rounded-full bg-amber-400 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-950 shadow-sm">
                        {plan.badge}
                      </span>
                    ) : null}
                    <div className="mb-1 text-sm font-bold uppercase tracking-wider text-slate-500">
                      {plan.name}
                    </div>
                    {plan.whoItIsFor ? (
                      <p className="mb-3 text-xs font-medium text-slate-400">{plan.whoItIsFor}</p>
                    ) : null}
                    <div className="mb-2 flex items-end gap-1.5">
                      {hasStandardPrice ? (
                        <>
                          <span className="text-4xl font-bold text-slate-950">
                            £{standardPrice}
                          </span>
                          <span className="pb-1 text-xs font-medium text-slate-400">
                            {standardTier
                              ? `${standardTier.tier}${standardTier.durationDays ? ` · ${standardTier.durationDays} days` : ''}`
                              : '/mo'}
                          </span>
                        </>
                      ) : (
                        <span className="text-4xl font-bold text-slate-950">Contact us</span>
                      )}
                    </div>
                    {otherTiers.length > 0 ? (
                      <div className="mb-4 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-medium text-slate-500">
                        {otherTiers.map((tier) => (
                          <span key={tier.tier}>
                            {tier.tier} £{Number(tier.fullPrice)}
                            {tier.durationDays ? ` · ${tier.durationDays}d` : ''}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <div className="mb-4" />
                    )}
                    {plan.description ? (
                      <p className="mb-6 min-h-10 text-sm text-slate-600">{plan.description}</p>
                    ) : (
                      <div className="mb-6" />
                    )}
                    {features.length > 0 ? (
                      <ul className="space-y-3 mb-6">
                        {features.map((feature, i) => (
                          <li key={i} className="flex items-center gap-2 text-sm text-slate-700">
                            <div className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
                            {feature}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {includedPlatforms.length > 0 ? (
                      <div className="mt-auto border-t border-slate-100 pt-5">
                        <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          <Layers className="h-3 w-3" /> Platforms included
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {includedPlatforms.map((platform) => (
                            <span
                              key={platform}
                              className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                            >
                              {platform}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* Pricing CTA */}
          <div className="flex items-center justify-center">
            <Link to="/register" className="bg-brand-blue text-white px-8 sm:px-10 py-4 sm:py-5 rounded-full font-semibold text-base sm:text-lg transition-all shadow-glow active:scale-95 hover:bg-blue-600 flex items-center gap-2">
              Sign up to choose a tier
              <ArrowRight className="w-5 h-5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-10 md:py-16 bg-white relative overflow-hidden section-visibility-auto">
        <div className="max-w-4xl mx-auto px-6 text-center relative z-10">
          <h2 className="text-3xl sm:text-4xl md:text-6xl font-bold text-gray-900 mb-3 md:mb-4">Ready to build the future?</h2>
          <p className="text-base sm:text-lg md:text-xl text-gray-600 mb-5 md:mb-6 leading-relaxed">
            Join thousands of enterprises already scaling with 24/7 GBS.
            Start your 14-day free trial today. No credit card required.
          </p>
          <div className="flex flex-col items-center justify-center gap-3">
            <Link to="/register" className="w-full sm:w-auto bg-brand-blue text-white px-10 py-4 rounded-full font-semibold text-lg hover:bg-blue-600 transition-all text-center shadow-glow-lg active:scale-95">
              Get Started Now
            </Link>
            <button className="w-full sm:w-auto px-8 py-2 font-semibold text-gray-600 hover:text-gray-900 transition-colors active:scale-95">
              Contact Sales
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}

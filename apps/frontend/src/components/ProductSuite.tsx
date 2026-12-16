import { useMemo } from 'react';
import { AppWindow, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PRODUCTS } from '../constants';
import { useEcosystemApps } from '../services/business/hooks';
import type { RegisteredPlatform } from '../types/platform';

const PRODUCT_IMAGES: Record<string, { src: string; alt: string; fit?: string }> = {
  'gbs-loyalty': {
    src: '/loyalty (2).jpeg',
    alt: 'Illustration of a customer receiving a loyalty reward',
  },
  'gbs-audit': {
    src: '/audit.jpeg',
    alt: 'Illustration of a business audit and compliance review',
  },
  'gbs-expo': {
    src: '/expo.jpeg',
    alt: 'Illustration of an exhibition hall and event attendees',
  },
  'mcom-mall': {
    src: '/mall.jpeg',
    alt: 'Illustration of a customer shopping at a local business',
  },
  'mcom-rewards': {
    src: '/Gemini_Generated_Image_1hnsxs1hnsxs1hns.jpeg',
    alt: 'Illustration of a customer receiving rewards and a gift',
  },
  'mcomq-link': {
    src: '/links.jpeg',
    alt: 'Illustration of people connected through a global network',
  },
};

// Match console-registered apps (by clientId or platformSlug) to the curated
// artwork/taglines that ship with the frontend. Unknown apps still render with
// their live console name, description and logo (or a neutral fallback).
const APP_PRODUCT_ALIASES: Record<string, string> = {
  '247gbs-rewards': 'gbs-loyalty',
  '247gbs_rewards': 'gbs-loyalty',
  'gbs-loyalty': 'gbs-loyalty',
  '247gbs-audit': 'gbs-audit',
  '247gbs_audit': 'gbs-audit',
  'gbs-audit': 'gbs-audit',
  '247gbs-expo': 'gbs-expo',
  '247gbs_expo': 'gbs-expo',
  'gbs-expo': 'gbs-expo',
  'mcom-mall': 'mcom-mall',
  mall: 'mcom-mall',
  'mcom-rewards': 'mcom-rewards',
  rewards: 'mcom-rewards',
  'mcom-links': 'mcomq-link',
  links: 'mcomq-link',
  'mcomq-link': 'mcomq-link',
};

const PRODUCTS_BY_ID = new Map(PRODUCTS.map((product) => [product.id, product]));

const SUITE_DEFINITIONS = [
  {
    id: 'gbs',
    name: '24/7 GBS',
    description: 'Business tools for loyalty, auditing, and events.',
  },
  {
    id: 'mcom',
    name: 'Mcom',
    description: 'Customer-facing commerce and engagement platforms.',
  },
] as const;

type SuiteId = (typeof SUITE_DEFINITIONS)[number]['id'];

interface Suite {
  id: SuiteId;
  name: string;
  description: string;
  apps: RegisteredPlatform[];
}

function getCuratedProductId(app: RegisteredPlatform): string | undefined {
  const candidates = [app.clientId, app.platformSlug].filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
  for (const candidate of candidates) {
    const productId = APP_PRODUCT_ALIASES[candidate.toLowerCase()];
    if (productId) return productId;
  }
  return undefined;
}

function isGbsPlatform(app: RegisteredPlatform): boolean {
  const haystack = `${app.clientId ?? ''} ${app.platformSlug ?? ''} ${app.name ?? ''}`.toLowerCase();
  return haystack.includes('247gbs') || /(^|[^a-z0-9])gbs([^a-z0-9]|$)/.test(haystack);
}

function getExternalAppUrl(appUrl?: string | null): string | null {
  const raw = appUrl?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return raw;
  } catch {
    // Ignore malformed URLs from console data instead of rendering a broken link.
  }
  return null;
}

export default function ProductSuite() {
  const { data: ecosystemApps = [], isLoading, isError } = useEcosystemApps();

  const suites = useMemo<Suite[]>(() => {
    const activeApps = (ecosystemApps ?? []).filter((app) => app?.isActive !== false);
    return SUITE_DEFINITIONS.map((suite) => ({
      id: suite.id,
      name: suite.name,
      description: suite.description,
      apps: activeApps.filter((app) =>
        suite.id === 'gbs' ? isGbsPlatform(app) : !isGbsPlatform(app),
      ),
    })).filter((suite) => suite.apps.length > 0);
  }, [ecosystemApps]);

  return (
    <section id="platforms" className="bg-[#f7f8fa] py-16 sm:py-20 md:py-24 overflow-hidden section-visibility-auto">
      <div className="mx-auto max-w-7xl">
        <div className="mb-12 flex flex-col gap-5 px-5 sm:px-6 md:mb-16 md:flex-row md:items-end md:justify-between md:px-10">
          <div className="max-w-2xl">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-orange-600">Explore the ecosystem</p>
            <h2 className="text-3xl font-semibold leading-tight tracking-[-0.04em] text-slate-950 sm:text-4xl md:text-5xl">
              Two suites. <span className="text-[#f26522]">One connected hub.</span>
            </h2>
            <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
              Explore 24/7 GBS business tools and Mcom commerce and engagement products, connected through one platform.
            </p>
          </div>
          <Link to="/register" className="inline-flex w-fit items-center gap-2 font-semibold text-orange-700 transition-colors hover:text-orange-800">
            Get started <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>

        {isLoading && suites.length === 0 ? (
          <div className="space-y-12 px-5 sm:px-6 md:space-y-14 md:px-10">
            {SUITE_DEFINITIONS.map((suite) => (
              <section key={suite.id} aria-hidden="true">
                <div className="mb-5 space-y-2">
                  <div className="h-7 w-40 animate-pulse rounded-lg bg-slate-200" />
                  <div className="h-5 w-72 max-w-full animate-pulse rounded bg-slate-200" />
                </div>
                <div className="flex gap-4 overflow-hidden">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-64 w-[310px] shrink-0 animate-pulse rounded-3xl border border-slate-200 bg-white sm:h-[420px]"
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : suites.length === 0 ? (
          <div className="mx-5 rounded-3xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center text-sm text-slate-500 sm:mx-6 md:mx-10">
            {isError
              ? 'Unable to load the registered platforms right now. Please try again later.'
              : 'No platforms have been registered yet. Check back soon.'}
          </div>
        ) : (
          <div className="space-y-12 md:space-y-14">
            {suites.map((suite) => (
              <ProductMarquee
                key={suite.id}
                suite={suite}
                direction={suite.id === 'mcom' ? 'right' : 'left'}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function ProductMarquee({
  suite,
  direction,
}: {
  suite: Suite;
  direction: 'left' | 'right';
  key?: string | number;
}) {
  const renderProducts = (copy: boolean) => suite.apps.map((app) => (
    <ProductCard
      key={`${copy ? 'copy-' : ''}${app.id ?? app.clientId}`}
      app={app}
      suiteName={suite.name}
      copy={copy}
    />
  ));

  return (
    <section aria-labelledby={`${suite.id}-suite-heading`}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 px-5 sm:px-6 md:px-10">
        <div>
          <h3 id={`${suite.id}-suite-heading`} className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">{suite.name}</h3>
          <p className="mt-1 text-sm text-slate-600 sm:text-base">{suite.description}</p>
        </div>
        <span className="shrink-0 text-xs font-medium text-slate-500 sm:text-sm">
          {suite.apps.length} {suite.apps.length === 1 ? 'product' : 'products'}
        </span>
      </div>

      <div className="product-marquee py-2" role="region" aria-label={`${suite.name} products`}>
        <div className={`product-marquee-track product-marquee-${direction}`}>
          <div className="product-marquee-group">{renderProducts(false)}</div>
          <div className="product-marquee-group" aria-hidden="true">{renderProducts(true)}</div>
        </div>
      </div>
    </section>
  );
}

function ProductCard({
  app,
  suiteName,
  copy,
}: {
  app: RegisteredPlatform;
  suiteName: string;
  copy: boolean;
  key?: string | number;
}) {
  const curatedProductId = getCuratedProductId(app);
  const curatedProduct = curatedProductId ? PRODUCTS_BY_ID.get(curatedProductId) : undefined;
  const image = curatedProductId ? PRODUCT_IMAGES[curatedProductId] : undefined;
  const logoSrc = app.logoUrl?.trim() || null;
  const href = getExternalAppUrl(app.appUrl);
  const title = app.name?.trim() || app.platformSlug || app.clientId;
  const tagline = app.description?.trim()
    || curatedProduct?.tagline
    || 'Connected through the Central Hub ecosystem.';

  const className =
    'group flex w-[min(86vw,400px)] shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:border-orange-200 hover:shadow-lg hover:shadow-orange-900/5 sm:block sm:w-[310px] sm:rounded-3xl';

  const content = (
    <>
      <div className="relative min-h-[150px] w-[42%] shrink-0 overflow-hidden bg-slate-100 sm:aspect-[1.2/1] sm:min-h-0 sm:w-full">
        {logoSrc ? (
          <img
            src={logoSrc}
            alt={copy ? '' : `${title} logo`}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain p-5 transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : image ? (
          <img
            src={image.src}
            alt={copy ? '' : image.alt}
            loading="lazy"
            decoding="async"
            className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] ${image.fit ?? ''}`}
          />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center bg-gradient-to-br from-orange-100 via-amber-50 to-sky-100 text-orange-500"
            aria-hidden="true"
          >
            <AppWindow className="h-10 w-10 sm:h-12 sm:w-12" />
          </div>
        )}
        <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-orange-600 shadow-sm transition-transform group-hover:rotate-45 sm:right-3 sm:top-3 sm:h-9 sm:w-9">
          <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </span>
      </div>
      <div className="flex w-[58%] min-w-0 flex-none flex-col justify-center p-3 sm:w-auto sm:flex-1 sm:p-5">
        <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-orange-600 sm:text-[10px] sm:tracking-[0.16em]">{suiteName}</p>
        <h4 className="mt-1 text-base font-semibold leading-tight tracking-tight text-slate-950 transition-colors group-hover:text-orange-700 sm:text-lg">{title}</h4>
        <p className="mt-1 line-clamp-2 text-xs leading-[1.4] text-slate-600 sm:text-sm sm:leading-6">{tagline}</p>
        <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-slate-800 group-hover:text-orange-700 sm:mt-4 sm:gap-1.5 sm:text-sm">
          {href ? 'Learn more' : 'Coming soon'}
          {href ? <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : null}
        </span>
      </div>
    </>
  );

  if (!href) {
    return (
      <div
        aria-label={copy ? undefined : title}
        aria-hidden={copy || undefined}
        className={className}
      >
        {content}
      </div>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={copy ? undefined : `Open ${title}`}
      aria-hidden={copy || undefined}
      tabIndex={copy ? -1 : undefined}
      className={className}
    >
      {content}
    </a>
  );
}

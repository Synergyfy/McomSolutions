import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  BadgeCheck,
  Gift,
  HandCoins,
  Info,
  Link2,
  Megaphone,
  Menu,
  MousePointerClick,
  Share2,
  Sparkles,
  Ticket,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import {
  AffiliateStat,
  CopyField,
  EmptyState,
  ErrorNote,
  InfoTip,
  Section,
  Spinner,
  StatusBadge,
  cx,
  explainReward,
  formatDate,
  formatMoneyMinor,
  formatPoints,
} from '../../components/local-affiliate/ui';
import {
  useAffiliateActivity,
  useAffiliateActivitySummary,
  useAffiliateCampaign,
  useAffiliateCampaigns,
  useAffiliateLedger,
  useAffiliateOffer,
  useAffiliateOffers,
  useAffiliateRewards,
  useCreateAffiliateLink,
  useMyAffiliateProfile,
  useMyRedemptions,
  usePublicOfferLink,
  useRedeemOffer,
  useRedemptionOffers,
} from '../../services/local-affiliate/hooks';
import type {
  InstructionStep,
  RedeemOfferResult,
} from '../../services/local-affiliate';

const SECTIONS = [
  { id: 'overview', label: 'Overview', icon: TrendingUp },
  { id: 'offers', label: 'Offers to share', icon: Gift },
  { id: 'campaigns', label: 'Campaigns', icon: Megaphone },
  { id: 'activity', label: 'My activity', icon: MousePointerClick },
  { id: 'rewards', label: 'My rewards', icon: HandCoins },
  { id: 'how-it-works', label: 'How it works', icon: Info },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

export default function LocalAffiliateDashboard() {
  const location = useLocation();
  const navigate = useNavigate();
  // The route is registered as /affiliate-hub/*, so the section comes from the
  // pathname rather than a named route param.
  const segment = location.pathname.replace(/^\/affiliate-hub\/?/, '').split('/')[0];
  const active: SectionId = (SECTIONS.find((s) => s.id === segment)?.id ?? 'overview') as SectionId;

  const profileQuery = useMyAffiliateProfile();
  const profile = profileQuery.data?.data ?? null;
  const [menuOpen, setMenuOpen] = useState(false);

  // Close the mobile menu whenever the section changes.
  useEffect(() => {
    setMenuOpen(false);
  }, [active]);

  // Escape closes the mobile menu.
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  let backTo = '/customer';
  if (typeof window !== 'undefined') {
    try {
      const storedRole = JSON.parse(localStorage.getItem('business_user') || 'null')?.role;
      if (storedRole === 'BUSINESS' || storedRole === 'OWNER') {
        backTo = '/dashboard';
      }
    } catch {
      // ignore malformed local storage
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="border-b border-slate-200 bg-white">
        <div className="relative mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">Local Affiliate</p>
            <p className="truncate text-[11px] text-slate-500">247GBS local affiliate programme</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              to={backTo}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:px-3"
            >
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
              Back to dashboard
            </Link>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="affiliate-mobile-nav"
              aria-label={menuOpen ? 'Close section menu' : 'Open section menu'}
              className="relative z-30 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>

          {menuOpen ? (
            <>
              <button
                type="button"
                aria-hidden="true"
                tabIndex={-1}
                onClick={() => setMenuOpen(false)}
                className="fixed inset-0 z-20 cursor-default bg-slate-900/10 lg:hidden"
              />
              <div
                id="affiliate-mobile-nav"
                className="absolute right-4 top-full z-40 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg sm:right-6 lg:hidden"
              >
                <ul>
                  {SECTIONS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            navigate(`/affiliate-hub/${item.id}`);
                          }}
                          className={cx(
                            'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors',
                            active === item.id
                              ? 'bg-orange-600 text-white'
                              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                          )}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          {item.label}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className="mx-auto flex max-w-7xl gap-6 px-4 py-4 sm:px-6 sm:py-5">
        <nav className="hidden w-52 shrink-0 lg:block">
          <ul className="space-y-1">
            {SECTIONS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.id}>
                  <Link
                    to={`/affiliate-hub/${item.id}`}
                    className={cx(
                      'flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors',
                      active === item.id
                        ? 'bg-orange-600 text-white'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <main className="min-w-0 flex-1">
          {profileQuery.isLoading ? (
            <Spinner />
          ) : profileQuery.isError ? (
            <ErrorNote message="Could not load your affiliate profile. Please refresh." />
          ) : !profile ? (
            <NotAnAffiliateYet />
          ) : (
            <div className="space-y-4 sm:space-y-5">
              <ProfileHeader profile={profile} />
              {active === 'overview' && <OverviewSection />}
              {active === 'offers' && <OffersSection />}
              {active === 'campaigns' && <CampaignsSection />}
              {active === 'activity' && <ActivitySection />}
              {active === 'rewards' && <RewardsSection />}
              {active === 'how-it-works' && <HowItWorksSection />}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function NotAnAffiliateYet() {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
      <Sparkles className="mx-auto h-6 w-6 text-orange-600" />
      <h1 className="mt-3 text-lg font-semibold text-slate-900">Become a Local Affiliate</h1>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
        Share offers from MCOM Mall, local businesses and approved partners. You keep one CHS
        account — becoming an affiliate adds a profile, not another identity.
      </p>
      <Link
        to="/join-affiliate"
        className="mt-4 inline-flex min-h-10 items-center justify-center rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700"
      >
        Activate my affiliate profile
      </Link>
    </div>
  );
}

function ProfileHeader({ profile }: { profile: NonNullable<ReturnType<typeof useMyAffiliateProfile>['data']>['data'] }) {
  if (!profile) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-3 sm:p-4">
      <div className="relative flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-sm font-semibold text-slate-900">
          {profile.displayName || 'Your affiliate profile'}
        </p>
        <StatusBadge status={profile.status} />
        {profile.cardStatus === 'LINKED' ? (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <BadgeCheck className="h-3.5 w-3.5" /> vCard linked
          </span>
        ) : null}
        <InfoTip label="What is my affiliate profile?">
          It is your personal identity in the Local Affiliate programme, holding your affiliate link
          and the points you earn. Visits and purchases through your link are tracked to you, so
          rewards land here — share the link as-is.
        </InfoTip>
        <span className="ml-auto font-mono text-[11px] text-slate-500">{profile.affiliateCode}</span>
      </div>

      <div className="mt-2.5">
        <CopyField value={profile.affiliateLink} />
      </div>

      {profile.status === 'PENDING' ? (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
          Verify your email address to start sharing offers. Your link is reserved but sharing is
          paused until verification completes.
        </p>
      ) : null}
      {profile.status === 'SUSPENDED' ? (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 ring-1 ring-inset ring-rose-200">
          This profile is suspended. Existing rewards are unchanged, but you cannot share new links
          or redeem while suspended.
        </p>
      ) : null}
    </div>
  );
}

function OverviewSection() {
  const summary = useAffiliateActivitySummary();
  const rewards = useAffiliateRewards();
  const points = rewards.data?.data.points;
  const data = summary.data?.data;

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        <AffiliateStat
          label="Available points"
          value={points ? formatPoints(points.available) : '—'}
          tone="positive"
          hint="Ready to redeem"
        />
        <AffiliateStat
          label="Pending points"
          value={points ? formatPoints(points.pending) : '—'}
          tone="warning"
          hint="Awaiting confirmation"
        />
        <AffiliateStat
          label="Link clicks"
          value={data ? formatPoints(data.clicks) : '—'}
          hint="Tracked visits"
        />
        <AffiliateStat
          label="Rewarded events"
          value={data ? formatPoints(data.byStatus?.ATTRIBUTED ?? 0) : '—'}
          hint="Attributed to you"
        />
      </div>

      <Section
        title="What you can promote"
        description="Approved offers you are eligible for."
        action={
          <Link
            to="/affiliate-hub/offers"
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            All offers
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        }
      >
        <OffersGrid limit={4} />
        <p className="mt-3 text-[11px] text-slate-500">
          Share a specific offer from <strong>Offers to share</strong>. A QR code for your link is
          provisioned with your MCOM vCard.
        </p>
      </Section>
    </>
  );
}

function OffersSection() {
  const [search, setSearch] = useState('');
  const offersQuery = useAffiliateOffers({ limit: 48, search: search || undefined });

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search offers"
          className="min-h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-orange-500"
        />
      </div>
      {offersQuery.isLoading ? (
        <Spinner />
      ) : (
        <OffersGrid offers={offersQuery.data?.data} />
      )}
    </>
  );
}

function CampaignsSection() {
  const campaigns = useAffiliateCampaigns();
  const [selected, setSelected] = useState<string | null>(null);
  const detail = useAffiliateCampaign(selected ?? '');
  const rows = campaigns.data?.data ?? [];

  const dateRange = (campaign: any) => {
    if (!campaign.startsAt && !campaign.endsAt) return 'No fixed dates';
    const start = campaign.startsAt ? formatDate(campaign.startsAt) : 'open';
    const end = campaign.endsAt ? formatDate(campaign.endsAt) : 'open';
    return `${start} → ${end}`;
  };

  return (
    <>
      <Section
        title="Campaigns"
        description="Time-boxed promotions grouping offers from multiple providers."
        action={
          <button
            onClick={() => campaigns.refetch()}
            className="inline-flex min-h-8 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
        }
      >
        {campaigns.isLoading ? (
          <Spinner />
        ) : campaigns.isError ? (
          <ErrorNote message="Could not load campaigns. Please refresh." />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No campaigns running right now"
            description="Approved campaigns appear here while they are live or scheduled."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((campaign: any) => (
              <article
                key={campaign.id}
                className={cx(
                  'flex flex-col rounded-xl border bg-white p-3 sm:p-4',
                  selected === campaign.code
                    ? 'border-orange-400 ring-1 ring-orange-200'
                    : 'border-slate-200',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-slate-900">{campaign.name}</h3>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">{campaign.code}</p>
                  </div>
                  <StatusBadge status={campaign.status} />
                </div>
                {campaign.description ? (
                  <p className="mt-2 line-clamp-2 text-xs text-slate-600">{campaign.description}</p>
                ) : null}
                <p className="mt-2 text-[11px] text-slate-500">
                  {campaign._count?.offers ?? 0} offers · {dateRange(campaign)}
                </p>
                <div className="mt-3">
                  <button
                    onClick={() => setSelected(selected === campaign.code ? null : campaign.code)}
                    className="inline-flex min-h-9 items-center rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {selected === campaign.code ? 'Hide offers' : 'View offers'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Section>

      {selected ? (
        <Section
          title={`Offers in ${selected}`}
          action={
            <button
              className="inline-flex min-h-8 items-center rounded-lg border border-slate-300 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              onClick={() => setSelected(null)}
            >
              Close
            </button>
          }
        >
          {detail.isLoading ? (
            <Spinner />
          ) : detail.isError || !detail.data?.data ? (
            <ErrorNote message="Could not load this campaign." />
          ) : (detail.data.data.offers ?? []).length === 0 ? (
            <EmptyState
              title="No offers in this campaign yet"
              description="Offers appear here once the campaign is populated."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {(detail.data.data.offers ?? []).map((row: any) => {
                const offer = row.offer;
                return (
                  <div key={row.offerId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">{offer?.title ?? 'Offer'}</p>
                      <p className="text-[11px] text-slate-500">{offer?.type === 'INTERNAL' ? 'MCOM Mall' : 'External offer'}</p>
                    </div>
                    <Link
                      to={`/offers/${offer?.slug ?? ''}`}
                      className="inline-flex min-h-8 items-center rounded-lg border border-slate-300 px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Details
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </Section>
      ) : null}
    </>
  );
}

function OffersGrid({ offers, limit }: { offers?: any[]; limit?: number }) {
  const query = useAffiliateOffers({ limit: limit ?? 48 });
  const list = (offers ?? query.data?.data ?? []).slice(0, limit ?? undefined);

  if (query.isLoading && !offers) return <Spinner />;
  if (list.length === 0) {
    return (
      <EmptyState
        title="No offers available yet"
        description="Approved offers appear here as soon as they go live in the marketplace."
      />
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-3">
      {list.map((offer) => (
        <Fragment key={offer.id}>
          <OfferCard offer={offer} />
        </Fragment>
      ))}
    </div>
  );
}

function OfferCard({ offer }: { offer: any }) {
  const navigate = useNavigate();
  const createLink = useCreateAffiliateLink();
  const [link, setLink] = useState<string | null>(null);

  const share = async () => {
    const result = await createLink.mutateAsync({ offerId: offer.id });
    setLink(result.data.trackingUrl);
    if (navigator.share) {
      try {
        await navigator.share({ title: offer.title, url: result.data.trackingUrl });
      } catch {
        /* user dismissed */
      }
    }
  };

  return (
    <article className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex items-start justify-between gap-1.5">
        <div className="flex min-w-0 items-start gap-2">
          {offer.imageUrl ? (
            <img
              src={offer.imageUrl}
              alt=""
              loading="lazy"
              className="h-10 w-10 shrink-0 rounded-md border border-slate-200 object-cover"
            />
          ) : null}
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-slate-900 sm:text-sm">
              {offer.title}
            </h3>
            <p className="mt-0.5 truncate text-[10px] text-slate-500 sm:text-[11px]">
              {offer.source?.label ?? 'Offer'}
              {offer.category?.name ? ` · ${offer.category.name}` : ''}
            </p>
          </div>
        </div>
        <span className="hidden shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 sm:inline">
          {offer.integrationLevel.replaceAll('_', ' ')}
        </span>
      </div>

      {offer.customerBenefit?.label ? (
        <p className="mt-1.5 inline-flex items-center gap-1 truncate text-[11px] font-medium text-emerald-700">
          <Ticket className="h-3 w-3 shrink-0" />
          <span className="truncate">{String(offer.customerBenefit.label)}</span>
        </p>
      ) : null}

      <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-slate-600">
        {offer.reward
          ? `You earn ${formatPoints(
              offer.reward.calculation === 'FIXED'
                ? Number(offer.reward.fixedUnits ?? 0)
                : 0,
            )} ${offer.reward.unit.toLowerCase()} per ${offer.reward.qualifyingEvent
              .replaceAll('_', ' ')
              .toLowerCase()}${
              offer.reward.calculation === 'PERCENTAGE'
                ? ` (${Number(offer.reward.percentage)}% of the sale)`
                : ''
            }`
          : 'Traffic only — this offer does not carry a reward yet.'}
      </p>

      {offer.description ? (
        <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-500">
          {String(offer.description)}
        </p>
      ) : null}

      <div className="mt-auto flex items-center gap-1.5 pt-2.5">
        {offer.canPromote ? (
          <button
            onClick={share}
            disabled={createLink.isPending}
            className="inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-2 text-[11px] font-semibold text-white hover:bg-orange-700 disabled:opacity-60 sm:min-h-9 sm:text-xs"
          >
            <Share2 className="h-3.5 w-3.5 shrink-0" />
            {createLink.isPending ? 'Creating…' : 'Share'}
          </button>
        ) : (
          <span className="flex-1 text-[10px] font-medium leading-snug text-amber-700">
            {offer.blockedReason || 'Not available for you yet'}
          </span>
        )}
        <button
          onClick={() => navigate(`/offers/${offer.slug}`)}
          aria-label={`View details for ${offer.title}`}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-300 p-0 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 sm:h-9 sm:w-auto sm:px-3 sm:text-xs"
        >
          <span className="hidden sm:inline">Details</span>
          <ArrowUpRight className="h-3.5 w-3.5 sm:hidden" />
        </button>
      </div>
      {link ? (
        <div className="mt-2 min-w-0">
          <CopyField value={link} />
        </div>
      ) : null}
    </article>
  );
}

function ActivitySection() {
  const [type, setType] = useState<string>('');
  const activity = useAffiliateActivity({ limit: 25, type: type || undefined });
  const summary = useAffiliateActivitySummary();

  const counters = summary.data?.data;

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
        <AffiliateStat label="Clicks" value={counters ? formatPoints(counters.clicks) : '—'} />
        <AffiliateStat label="Purchases" value={counters ? formatPoints(counters.byEventType?.APPROVED_PURCHASE ?? 0) : '—'} />
        <AffiliateStat label="Redemptions" value={counters ? formatPoints(counters.byEventType?.VERIFIED_REDEMPTION ?? 0) : '—'} />
        <AffiliateStat label="Bookings" value={counters ? formatPoints(counters.byEventType?.COMPLETED_BOOKING ?? 0) : '—'} />
      </div>

      <Section
        title="Activity"
        description="Clicks are traffic; purchases, bookings and redemptions are the events that can earn a reward."
        action={
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="min-h-9 rounded-lg border border-slate-300 px-2 text-xs"
          >
            <option value="">All events</option>
            <option value="APPROVED_PURCHASE">Purchases</option>
            <option value="COMPLETED_BOOKING">Bookings</option>
            <option value="VERIFIED_REDEMPTION">Redemptions</option>
            <option value="VERIFIED_LEAD">Leads</option>
          </select>
        }
      >
        {activity.isLoading ? (
          <Spinner />
        ) : (activity.data?.data.length ?? 0) === 0 ? (
          <EmptyState
            title="No activity yet"
            description="Once someone clicks your link and completes a qualifying action, it appears here."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {activity.data!.data.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {item.offer?.title ?? 'Offer'} — {item.eventType.replaceAll('_', ' ').toLowerCase()}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {formatDate(item.occurredAt)} · {formatMoneyMinor(item.amountMinor, item.currency)}
                  </p>
                  {item.reward?.explanationText ? (
                    <p className="mt-1 text-[11px] text-slate-500">
                      {explainReward(item.reward.explanationCode, item.reward.explanationText)}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  {item.reward ? (
                    <span className="text-xs font-semibold text-slate-700">
                      {formatPoints(item.reward.units)} {item.reward.unit.toLowerCase()}
                    </span>
                  ) : null}
                  <StatusBadge status={item.reward?.status ?? item.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

function ClaimSteps({
  steps,
  text,
  variant = 'default',
}: {
  steps?: InstructionStep[] | null;
  text?: string | null;
  variant?: 'default' | 'success';
}) {
  const success = variant === 'success';
  const box = success
    ? 'bg-emerald-100/70 text-emerald-900'
    : 'bg-slate-50 text-slate-600';
  const titleClass = success ? 'text-emerald-900' : 'text-slate-700';
  const numberClass = success
    ? 'bg-emerald-200 text-emerald-900'
    : 'bg-white text-slate-600 ring-1 ring-slate-200';

  if (steps?.length) {
    return (
      <ol className={`mt-2 space-y-2 rounded-lg px-2.5 py-2 text-[11px] ${box}`}>
        {steps.map((step, index) => (
          <li key={`${index}-${step.title}`} className="flex gap-2">
            <span
              className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${numberClass}`}
            >
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className={`font-semibold ${titleClass}`}>{step.title}</p>
              {step.description ? (
                <p className="mt-0.5 leading-snug">{step.description}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    );
  }

  if (!text) return null;
  return (
    <p
      className={`mt-2 whitespace-pre-line rounded-lg px-2.5 py-2 text-[11px] leading-relaxed ${box}`}
    >
      {text}
    </p>
  );
}

function RewardsSection() {
  const rewards = useAffiliateRewards();
  const ledger = useAffiliateLedger({ limit: 25 });
  const offersQuery = useRedemptionOffers();
  const redemptionsQuery = useMyRedemptions({ limit: 10 });
  const redeem = useRedeemOffer();
  const [redeemingId, setRedeemingId] = useState<string | null>(null);
  const [result, setResult] = useState<RedeemOfferResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const points = rewards.data?.data.points;
  const offers = offersQuery.data?.data ?? [];
  const redemptions = redemptionsQuery.data?.data ?? [];

  const doRedeem = async (offerId: string) => {
    setError(null);
    setResult(null);
    setRedeemingId(offerId);
    try {
      const res = await redeem.mutateAsync(offerId);
      setResult(res.data);
    } catch (e: any) {
      const data = e?.response?.data;
      const detail = Array.isArray(data?.errors) ? data.errors[0] : undefined;
      setError(
        data?.message === 'INSUFFICIENT_REWARD_BALANCE'
          ? 'You do not have enough available points for that reward.'
          : detail ?? 'Could not redeem right now. Please try again.',
      );
    } finally {
      setRedeemingId(null);
    }
  };

  const balances = useMemo(
    () =>
      points
        ? [
            { label: 'Available', value: points.available, tone: 'positive' as const },
            { label: 'Pending', value: points.pending, tone: 'warning' as const },
            { label: 'Redeemed', value: points.redeemed, tone: 'muted' as const },
            { label: 'Expired', value: points.expired, tone: 'muted' as const },
            { label: 'Reversed', value: points.reversed, tone: 'muted' as const },
            { label: 'Total earned', value: points.totalEarned, tone: 'default' as const },
          ]
        : [],
    [points],
  );

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 sm:grid-cols-3">
        {balances.map((b) => (
          <Fragment key={b.label}>
            <AffiliateStat label={b.label} value={formatPoints(b.value)} tone={b.tone} />
          </Fragment>
        ))}
      </div>

      <Section
        title="Redeem points"
        description="Swap your available points for a reward: a partner link, a coupon code, an access pass or a discounted purchase."
      >
        {offersQuery.isLoading ? (
          <Spinner />
        ) : offers.length === 0 ? (
          <EmptyState title="No rewards are available right now" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {offers.map((offer) => {
              const canAfford = (points?.available ?? 0) >= offer.pointsCost;
              const available = offer.available !== false;
              const isRedeeming = redeemingId === offer.id;
              return (
                <div
                  key={offer.id}
                  className="flex flex-col rounded-xl border border-slate-200 bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{offer.title}</p>
                      {offer.subtitle ? (
                        <p className="text-[11px] text-slate-500">{offer.subtitle}</p>
                      ) : null}
                    </div>
                    <span className="shrink-0 rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-orange-700 ring-1 ring-inset ring-orange-200">
                      {formatPoints(offer.pointsCost)} pts
                    </span>
                  </div>

                  {offer.description ? (
                    <p className="mt-1.5 text-xs text-slate-600">{offer.description}</p>
                  ) : null}

                  <ClaimSteps steps={offer.instructionSteps} text={offer.instructions} />

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
                    <p className="text-[11px] text-slate-500">
                      {offer.remainingForMe === null
                        ? 'Unlimited redemptions'
                        : `${offer.remainingForMe} left for you`}
                      {offer.discountPercent ? ` · ${offer.discountPercent}% off` : ''}
                    </p>
                    <button
                      type="button"
                      onClick={() => doRedeem(offer.id)}
                      disabled={!available || !canAfford || redeem.isPending}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-orange-600 px-3 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      {isRedeeming
                        ? 'Redeeming…'
                        : !available
                          ? 'Fully redeemed'
                          : !canAfford
                            ? 'Not enough points'
                            : 'Redeem'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {error ? <div className="mt-3"><ErrorNote message={error} /></div> : null}

        {result ? (
          <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-3 text-xs text-emerald-900 ring-1 ring-inset ring-emerald-200">
            <p className="font-semibold">
              Redeemed “{result.offerTitle}” for {formatPoints(result.pointsSpent)} points.
            </p>
            {result.code ? (
              <p className="mt-1">
                Your code: <strong className="font-mono text-sm">{result.code}</strong>
              </p>
            ) : null}
            {result.redemptionUrl ? (
              <a
                href={result.redemptionUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-800 underline"
              >
                Open your reward <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            ) : null}
            <ClaimSteps
              steps={result.instructionSteps}
              text={result.instructions}
              variant="success"
            />
            <p className="mt-1 text-[11px] text-emerald-700">
              Remaining balance: {formatPoints(result.balanceAfter)} points.
            </p>
          </div>
        ) : null}
      </Section>

      {redemptions.length > 0 ? (
        <Section title="My redemptions" description="Rewards you have already claimed.">
          <div className="divide-y divide-slate-100">
            {redemptions.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-900">
                    {row.offer?.title ?? 'Reward'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatDate(row.createdAt)} · {formatPoints(row.unitsSpent)} points
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {row.code ? (
                    <span className="font-mono text-xs font-semibold">{row.code}</span>
                  ) : row.redemptionUrl ? (
                    <a
                      href={row.redemptionUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 hover:underline"
                    >
                      Open <ArrowUpRight className="h-3 w-3" />
                    </a>
                  ) : null}
                  <StatusBadge status={row.status} />
                </div>
              </div>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="Reward history" description="Every credit, spend, expiry and reversal is recorded.">
        {ledger.isLoading ? (
          <Spinner />
        ) : (ledger.data?.data.length ?? 0) === 0 ? (
          <EmptyState title="No rewards yet" />
        ) : (
          <div className="divide-y divide-slate-100">
            {ledger.data!.data.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-900">{row.description}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {formatDate(row.createdAt)}
                    {row.expiresAt ? ` · expires ${formatDate(row.expiresAt)}` : ''}
                  </p>
                  {row.explanationText ? (
                    <p className="mt-1 text-[11px] text-slate-500">
                      {explainReward(row.explanationCode, row.explanationText)}
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={cx(
                      'text-xs font-semibold tabular-nums',
                      row.entryType === 'CREDIT' ? 'text-emerald-700' : 'text-rose-700',
                    )}
                  >
                    {row.entryType === 'CREDIT' ? '+' : '−'}
                    {formatPoints(row.units)} {row.unit.toLowerCase()}
                  </span>
                  <StatusBadge status={row.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}

function HowItWorksSection() {
  const steps = [
    {
      title: 'Share an offer',
      body: 'Pick an offer and share your personal link. The link is unique to you and to that offer.',
    },
    {
      title: 'Someone visits and buys',
      body: 'Your link records the visit. If they complete a qualifying action, the provider reports it.',
    },
    {
      title: 'The provider confirms',
      body: 'Depending on the provider this can be instant (a validated voucher) or take a few days (a purchase).',
    },
    {
      title: 'Your reward becomes available',
      body: 'Points move from Pending to Available. Redeem them for partner offers, coupon codes or discounted memberships.',
    },
  ];

  return (
    <>
      <Section title="How Local Affiliates works">
        <ol className="space-y-4">
          {steps.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-100 text-xs font-bold text-orange-700">
                {i + 1}
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900">{step.title}</p>
                <p className="mt-0.5 text-xs text-slate-600">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Why a reward can be pending">
        <ul className="space-y-2 text-xs text-slate-600">
          <li>• The business or provider has not confirmed the transaction yet.</li>
          <li>• The purchase is inside a short hold period so refunds can be processed.</li>
          <li>• A reward rule marked for manual approval has not been reviewed.</li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">
          Every tracked link click earns the points configured by the programme. Points become
          spendable once the rule's hold period (if any) has passed, then you can redeem them for
          a reward offer.
        </p>
      </Section>

      <Section title="What is not covered">
        <ul className="space-y-2 text-xs text-slate-600">
          <li>• Purchases after the attribution window (30 days by default) may not be attributed.</li>
          <li>• Blocked cookies or a different device can break attribution — that is a limit of every affiliate system.</li>
          <li>• Refunded or cancelled transactions reverse the related reward.</li>
        </ul>
      </Section>
    </>
  );
}

export function OfferDetailRoute() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const affiliateCode = searchParams.get('aff');
  const offerQuery = useAffiliateOffer(slug);
  const publicLink = usePublicOfferLink(affiliateCode, slug);
  const createLink = useCreateAffiliateLink();
  const [link, setLink] = useState<string | null>(null);

  if (offerQuery.isLoading) return <Spinner />;
  if (offerQuery.isError || !offerQuery.data?.data) {
    return <ErrorNote message="This offer could not be found." />;
  }
  const offer = offerQuery.data.data;
  const backTo = affiliateCode ? `/a/${encodeURIComponent(affiliateCode)}` : '/affiliate-hub/offers';
  const backLabel = affiliateCode ? 'Back to offers' : 'Back to affiliate hub';

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 pb-6 pt-28 sm:px-6">
      <Link to={backTo} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
      </Link>
      <Section title={offer.title} description={offer.subtitle ?? undefined}>
        {offer.imageUrl ? (
          <img
            src={offer.imageUrl}
            alt={offer.title}
            className="mb-4 aspect-[16/9] w-full rounded-lg border border-slate-200 object-cover"
          />
        ) : null}
        <p className="text-sm text-slate-700">{offer.description ?? 'No description provided.'}</p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Source</dt>
            <dd className="text-sm text-slate-800">{offer.source?.label ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Category</dt>
            <dd className="text-sm text-slate-800">{offer.category?.name ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Customer gets</dt>
            <dd className="text-sm text-slate-800">
              {offer.customerBenefit?.label ? String(offer.customerBenefit.label) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">You earn</dt>
            <dd className="text-sm text-slate-800">
              {offer.reward
                ? `${formatPoints(
                    offer.reward.calculation === 'FIXED' ? Number(offer.reward.fixedUnits ?? 0) : 0,
                  )} ${offer.reward.unit.toLowerCase()}`
                : 'No reward on this offer'}
            </dd>
          </div>
        </dl>

        {affiliateCode ? (
          <div className="mt-4">
            {publicLink.isLoading ? (
              <p className="text-xs text-slate-500">Preparing this offer…</p>
            ) : publicLink.isError || !publicLink.data?.data?.trackingUrl ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                This offer link is not available right now.
              </p>
            ) : (
              <a
                href={publicLink.data.data.trackingUrl}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700"
              >
                Visit this offer
              </a>
            )}
          </div>
        ) : offer.canPromote ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              onClick={async () => {
                const r = await createLink.mutateAsync({ offerId: offer.id });
                setLink(r.data.trackingUrl);
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-orange-600 px-4 text-sm font-semibold text-white hover:bg-orange-700"
            >
              <Link2 className="h-4 w-4" />
              {link ? 'Refresh my link' : 'Get my share link'}
            </button>
            {link ? <CopyField value={link} /> : null}
          </div>
        ) : offer.blockedReason ? (
          <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
            {offer.blockedReason}
          </p>
        ) : (
          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
            Open this offer through an affiliate&apos;s personal page so the visit can be tracked.
          </p>
        )}
      </Section>
    </div>
  );
}

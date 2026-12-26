import { getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { fetchAdminCommunityIdeas } from '@/features/community/server';
import {
  fetchAdminPendingAvatars,
  fetchAdminRewardLookup,
  fetchAdminRewardsSettings,
} from '@/features/rewards/server';
import { Link } from '@/i18n/navigation';
import { requireAdminAccess } from './server';
import { AdminShell } from './shell';
import { AdminPageHeader } from './workspace-ui';
import {
  AdminAvatarModerationRowClient,
  AdminIdeaRowClient,
  AdminRewardAdjustmentClient,
  AdminRewardLookupForm,
  AdminWelcomeGrantToggleClient,
} from './community-client';

const ADMIN_PAGE_SIZE = 20;

function parsePositivePage(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : 1;
}

function buildAdminCommunityHref(params: {
  status: string;
  lookup: string;
  ideaPage: number;
  avatarPage: number;
}): string {
  const search = new URLSearchParams();
  if (params.status && params.status !== 'under_review') {
    search.set('status', params.status);
  }
  if (params.lookup) {
    search.set('lookup', params.lookup);
  }
  if (params.ideaPage > 1) {
    search.set('ideaPage', String(params.ideaPage));
  }
  if (params.avatarPage > 1) {
    search.set('avatarPage', String(params.avatarPage));
  }
  const qs = search.toString();
  return qs ? `/admin/community?${qs}` : '/admin/community';
}

export default async function AdminCommunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    status?: string;
    lookup?: string;
    ideaPage?: string;
    avatarPage?: string;
  }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const t = await getTranslations('rewards');
  const gate = await requireAdminAccess(locale, { requireMfa: true });

  if (gate.status === 'unavailable') {
    return (
      <main id="main" className="flex min-h-dvh items-center justify-center bg-background p-6">
        <Card className="w-full max-w-[460px] p-6">
          <Alert role="alert" variant="destructive">
            {t('errGeneric')}
          </Alert>
        </Card>
      </main>
    );
  }

  const rawStatus = query.status ?? 'under_review';
  const statusFilter = ['under_review', 'public', 'declined', 'all'].includes(rawStatus)
    ? rawStatus
    : 'under_review';
  const lookupQuery = (query.lookup ?? '').trim();
  const requestedIdeaPage = parsePositivePage(query.ideaPage);
  const requestedAvatarPage = parsePositivePage(query.avatarPage);

  const [initialIdeasRes, initialAvatarsRes, lookupRes, settingsRes] = await Promise.all([
    fetchAdminCommunityIdeas(gate.client, statusFilter, requestedIdeaPage),
    fetchAdminPendingAvatars(gate.client, 'pending', requestedAvatarPage),
    lookupQuery
      ? fetchAdminRewardLookup(gate.client, lookupQuery)
      : Promise.resolve({ data: null, error: false, notFound: false }),
    fetchAdminRewardsSettings(gate.client),
  ]);

  // Clamp cleanly if moderating the last item on a page leaves the requested page empty.
  let ideasRes = initialIdeasRes;
  if (
    !ideasRes.error &&
    ideasRes.data &&
    ideasRes.data.items.length === 0 &&
    ideasRes.data.total > 0 &&
    requestedIdeaPage > 1
  ) {
    const lastIdeaPage = Math.max(1, Math.ceil(ideasRes.data.total / ADMIN_PAGE_SIZE));
    ideasRes = await fetchAdminCommunityIdeas(gate.client, statusFilter, lastIdeaPage);
  }

  let avatarsRes = initialAvatarsRes;
  if (
    !avatarsRes.error &&
    avatarsRes.data &&
    avatarsRes.data.items.length === 0 &&
    avatarsRes.data.total > 0 &&
    requestedAvatarPage > 1
  ) {
    const lastAvatarPage = Math.max(1, Math.ceil(avatarsRes.data.total / ADMIN_PAGE_SIZE));
    avatarsRes = await fetchAdminPendingAvatars(gate.client, 'pending', lastAvatarPage);
  }

  const counts = ideasRes.data?.counts ?? { under_review: 0, public: 0, declined: 0 };
  const ideaPage = ideasRes.data?.page ?? 1;
  const ideaTotalPages = ideasRes.data
    ? Math.max(1, Math.ceil(ideasRes.data.total / ADMIN_PAGE_SIZE))
    : 1;
  const avatarPage = avatarsRes.data?.page ?? 1;
  const avatarTotalPages = avatarsRes.data
    ? Math.max(1, Math.ceil(avatarsRes.data.total / ADMIN_PAGE_SIZE))
    : 1;

  return (
    <AdminShell active="community">
      <AdminPageHeader
        section="community"
        title={t('adminTitle')}
        description={t('adminSubtitle')}
      />

      <div className="grid gap-6">
        {/* 1. Community Ideas Manual Moderation Queue + Separate 150-pt Reward */}
        <section className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-base font-bold text-foreground">{t('adminQueueHeading')}</h2>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['under_review', t('adminFilterUnderReview', { count: counts.under_review })],
                  ['public', t('adminFilterPublic', { count: counts.public })],
                  ['declined', t('adminFilterDeclined', { count: counts.declined })],
                  ['all', t('adminFilterAll')],
                ] as const
              ).map(([key, label]) => (
                <Link
                  key={key}
                  href={buildAdminCommunityHref({
                    status: key,
                    lookup: lookupQuery,
                    ideaPage: 1,
                    avatarPage,
                  })}
                  className={`inline-flex min-h-9 items-center rounded-full px-3 text-xs font-semibold ${
                    statusFilter === key
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-secondary text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

          {ideasRes.error || !ideasRes.data ? (
            <Alert variant="destructive">{t('errGeneric')}</Alert>
          ) : ideasRes.data.items.length === 0 ? (
            <Card className="p-5 text-sm text-muted-foreground">—</Card>
          ) : (
            <div className="grid gap-3">
              {ideasRes.data.items.map((item) => (
                <AdminIdeaRowClient key={item.id} item={item} />
              ))}
            </div>
          )}

          {!ideasRes.error && ideasRes.data && ideaTotalPages > 1 && (
            <nav
              aria-label={t('adminPaginationIdeasLabel')}
              className="flex flex-wrap items-center justify-between gap-2 pt-1"
              data-admin-ideas-pagination
            >
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {t('pageOf', { page: ideaPage, pages: ideaTotalPages })}
              </span>
              <div className="flex items-center gap-2">
                {ideaPage > 1 ? (
                  <Button asChild variant="secondary">
                    <Link
                      href={buildAdminCommunityHref({
                        status: statusFilter,
                        lookup: lookupQuery,
                        ideaPage: ideaPage - 1,
                        avatarPage,
                      })}
                    >
                      {t('previousPage')}
                    </Link>
                  </Button>
                ) : (
                  <Button type="button" variant="secondary" disabled>
                    {t('previousPage')}
                  </Button>
                )}
                {ideaPage < ideaTotalPages ? (
                  <Button asChild variant="secondary">
                    <Link
                      href={buildAdminCommunityHref({
                        status: statusFilter,
                        lookup: lookupQuery,
                        ideaPage: ideaPage + 1,
                        avatarPage,
                      })}
                    >
                      {t('nextPage')}
                    </Link>
                  </Button>
                ) : (
                  <Button type="button" variant="secondary" disabled>
                    {t('nextPage')}
                  </Button>
                )}
              </div>
            </nav>
          )}
        </section>

        {/* 2. Rewards Lookup, Audited Manual Corrections & Welcome Grant Toggle */}
        <section className="grid gap-3">
          <h2 className="m-0 text-base font-bold text-foreground">{t('adminLookupHeading')}</h2>
          <Card className="grid gap-4 p-5">
            <AdminRewardLookupForm initialQuery={lookupQuery} statusFilter={statusFilter} />
            {lookupRes.notFound && <Alert variant="warning">{t('adminLookupNotFound')}</Alert>}
            {lookupRes.error && <Alert variant="destructive">{t('errGeneric')}</Alert>}
            {lookupRes.data && (
              <AdminRewardAdjustmentClient
                key={lookupRes.data.profile.public_id}
                lookup={lookupRes.data}
              />
            )}
          </Card>

          <AdminWelcomeGrantToggleClient
            enabled={settingsRes.error || !settingsRes.data ? null : settingsRes.data.rewards_welcome_grant_enabled}
            points={settingsRes.data?.rewards_welcome_grant_points ?? 250}
            unavailable={settingsRes.error || !settingsRes.data}
          />
        </section>

        {/* 3. Custom Profile Picture Moderation Queue */}
        <section className="grid gap-3">
          <h2 className="m-0 text-base font-bold text-foreground">{t('adminAvatarsHeading')}</h2>
          {avatarsRes.error || !avatarsRes.data ? (
            <Alert variant="destructive">{t('errGeneric')}</Alert>
          ) : avatarsRes.data.items.length === 0 ? (
            <Card className="p-5 text-sm text-muted-foreground">{t('adminAvatarsEmpty')}</Card>
          ) : (
            <div className="grid gap-3">
              {avatarsRes.data.items.map((item) => (
                <AdminAvatarModerationRowClient key={item.media_id} item={item} />
              ))}
            </div>
          )}

          {!avatarsRes.error && avatarsRes.data && avatarTotalPages > 1 && (
            <nav
              aria-label={t('adminPaginationAvatarsLabel')}
              className="flex flex-wrap items-center justify-between gap-2 pt-1"
              data-admin-avatars-pagination
            >
              <span className="text-xs font-medium text-muted-foreground tabular-nums">
                {t('pageOf', { page: avatarPage, pages: avatarTotalPages })}
              </span>
              <div className="flex items-center gap-2">
                {avatarPage > 1 ? (
                  <Button asChild variant="secondary">
                    <Link
                      href={buildAdminCommunityHref({
                        status: statusFilter,
                        lookup: lookupQuery,
                        ideaPage,
                        avatarPage: avatarPage - 1,
                      })}
                    >
                      {t('previousPage')}
                    </Link>
                  </Button>
                ) : (
                  <Button type="button" variant="secondary" disabled>
                    {t('previousPage')}
                  </Button>
                )}
                {avatarPage < avatarTotalPages ? (
                  <Button asChild variant="secondary">
                    <Link
                      href={buildAdminCommunityHref({
                        status: statusFilter,
                        lookup: lookupQuery,
                        ideaPage,
                        avatarPage: avatarPage + 1,
                      })}
                    >
                      {t('nextPage')}
                    </Link>
                  </Button>
                ) : (
                  <Button type="button" variant="secondary" disabled>
                    {t('nextPage')}
                  </Button>
                )}
              </div>
            </nav>
          )}
        </section>
      </div>
    </AdminShell>
  );
}

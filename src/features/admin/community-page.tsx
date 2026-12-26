import { getTranslations } from 'next-intl/server';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { fetchAdminCommunityIdeas } from '@/features/community/server';
import { fetchAdminPendingAvatars, fetchAdminRewardLookup } from '@/features/rewards/server';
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

export default async function AdminCommunityPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ status?: string; lookup?: string }>;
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

  const [ideasRes, avatarsRes, lookupRes, settingsRes] = await Promise.all([
    fetchAdminCommunityIdeas(gate.client, statusFilter, 1),
    fetchAdminPendingAvatars(gate.client, 'pending', 1),
    lookupQuery ? fetchAdminRewardLookup(gate.client, lookupQuery) : Promise.resolve({ data: null, error: false, notFound: false }),
    gate.client.from('platform_settings').select('rewards_welcome_grant_enabled').eq('id', true).maybeSingle(),
  ]);

  const welcomeEnabled = Boolean(settingsRes.data?.rewards_welcome_grant_enabled);
  const counts = ideasRes.data?.counts ?? { under_review: 0, public: 0, declined: 0 };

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
                  href={`/admin/community?status=${key}${lookupQuery ? `&lookup=${encodeURIComponent(lookupQuery)}` : ''}`}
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
        </section>

        {/* 2. Rewards Lookup, Audited Manual Corrections & Welcome Grant Toggle */}
        <section className="grid gap-3">
          <h2 className="m-0 text-base font-bold text-foreground">{t('adminLookupHeading')}</h2>
          <Card className="grid gap-4 p-5">
            <AdminRewardLookupForm initialQuery={lookupQuery} />
            {lookupRes.notFound && <Alert variant="warning">{t('adminLookupNotFound')}</Alert>}
            {lookupRes.error && <Alert variant="destructive">{t('errGeneric')}</Alert>}
            {lookupRes.data && <AdminRewardAdjustmentClient lookup={lookupRes.data} />}
          </Card>

          <AdminWelcomeGrantToggleClient enabled={welcomeEnabled} />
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
        </section>
      </div>
    </AdminShell>
  );
}

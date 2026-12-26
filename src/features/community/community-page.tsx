import { getTranslations } from 'next-intl/server';
import { Award, Lightbulb } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { verifiedClient } from '@/server/supabase/server';
import { fetchMyRewardsDashboard } from '@/features/rewards/server';
import { RewardsPanelClient } from '@/features/rewards/rewards-panel-client';
import { fetchMyCommunityIdeas, fetchPublicCommunityIdeas } from './server';
import { IdeasBoardClient } from './ideas-board-client';
import styles from './community.module.css';

function buildPublicIdeasHref(page: number): string {
  return page > 1 ? `/community?tab=ideas&page=${page}` : '/community';
}

export async function CommunityPage({
  activeTab,
  page = 1,
}: {
  activeTab: 'ideas' | 'rewards';
  page?: number;
}) {
  const [t, tRewards, client] = await Promise.all([
    getTranslations('community'),
    getTranslations('rewards'),
    verifiedClient(),
  ]);

  const isAuthenticated = Boolean(client);
  const safePage = Number.isSafeInteger(page) && page >= 1 ? page : 1;

  const [initialPublicIdeasRes, myIdeasRes, rewardsRes] = await Promise.all([
    activeTab === 'ideas'
      ? fetchPublicCommunityIdeas(safePage, client)
      : Promise.resolve({ data: null, error: false }),
    activeTab === 'ideas' && client
      ? fetchMyCommunityIdeas(client)
      : Promise.resolve({ data: null, error: false }),
    activeTab === 'rewards' && client
      ? fetchMyRewardsDashboard(client)
      : Promise.resolve({ data: null, error: false }),
  ]);

  let publicIdeasRes = initialPublicIdeasRes;
  if (
    activeTab === 'ideas' &&
    !publicIdeasRes.error &&
    publicIdeasRes.data &&
    publicIdeasRes.data.items.length === 0 &&
    publicIdeasRes.data.total > 0 &&
    safePage > 1
  ) {
    const limit = Math.max(1, publicIdeasRes.data.page_size || 20);
    const lastPage = Math.max(1, Math.ceil(publicIdeasRes.data.total / limit));
    publicIdeasRes = await fetchPublicCommunityIdeas(lastPage, client);
  }

  const ideasPage = publicIdeasRes.data?.page ?? 1;
  const ideasLimit = Math.max(1, publicIdeasRes.data?.page_size ?? 20);
  const ideasTotalPages = publicIdeasRes.data
    ? Math.max(1, Math.ceil(publicIdeasRes.data.total / ideasLimit))
    : 1;

  return (
    <main id="main" className={`container ${styles.page}`}>
      <header className={styles.header}>
        <span className={styles.eyebrow}>{t('eyebrow')}</span>
        <div className={styles.titleRow}>
          <div>
            <h1 className={styles.title}>{t('title')}</h1>
            <p className={styles.subtitle}>{t('subtitle')}</p>
          </div>

          <nav className={styles.tabBar} aria-label={t('tabsLabel')}>
            <Link
              href="/community"
              className={styles.tabLink}
              aria-current={activeTab === 'ideas' ? 'page' : undefined}
            >
              <Lightbulb size={16} aria-hidden />
              <span>{t('tabIdeas')}</span>
            </Link>
            <Link
              href="/community?tab=rewards"
              className={styles.tabLink}
              aria-current={activeTab === 'rewards' ? 'page' : undefined}
            >
              <Award size={16} aria-hidden />
              <span>{t('tabRewards')}</span>
            </Link>
          </nav>
        </div>
      </header>

      {activeTab === 'ideas' ? (
        publicIdeasRes.error ? (
          <section className={styles.cardSoft} role="alert">
            <p className={styles.mutedText}>{t('loadError')}</p>
          </section>
        ) : (
          <>
            <IdeasBoardClient
              key={`ideas-page-${ideasPage}`}
              initialIdeas={publicIdeasRes.data?.items ?? []}
              isAuthenticated={isAuthenticated}
              myIdeas={myIdeasRes.data}
            />
            {ideasTotalPages > 1 && (
              <nav
                aria-label={t('paginationLabel')}
                data-community-ideas-pagination
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBlockStart: 8,
                }}
              >
                <span className={`${styles.mutedText} ${styles.tabular}`}>
                  {t('pageOf', { page: ideasPage, pages: ideasTotalPages })}
                </span>
                <div className={styles.actionRow}>
                  {ideasPage > 1 ? (
                    <Button asChild variant="secondary">
                      <Link href={buildPublicIdeasHref(ideasPage - 1)}>{t('previousPage')}</Link>
                    </Button>
                  ) : (
                    <Button type="button" variant="secondary" disabled>
                      {t('previousPage')}
                    </Button>
                  )}
                  {ideasPage < ideasTotalPages ? (
                    <Button asChild variant="secondary">
                      <Link href={buildPublicIdeasHref(ideasPage + 1)}>{t('nextPage')}</Link>
                    </Button>
                  ) : (
                    <Button type="button" variant="secondary" disabled>
                      {t('nextPage')}
                    </Button>
                  )}
                </div>
              </nav>
            )}
          </>
        )
      ) : !isAuthenticated ? (
        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>{tRewards('signInTitle')}</h2>
          <p className={styles.mutedText}>{tRewards('signInBody')}</p>
          <Button asChild variant="primary">
            <Link href="/auth/signin">{t('signInCta')}</Link>
          </Button>
        </section>
      ) : rewardsRes.error || !rewardsRes.data ? (
        <section className={styles.cardSoft} role="alert">
          <p className={styles.mutedText}>{tRewards('errGeneric')}</p>
        </section>
      ) : (
        <RewardsPanelClient initial={rewardsRes.data} />
      )}
    </main>
  );
}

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

export async function CommunityPage({
  activeTab,
}: {
  activeTab: 'ideas' | 'rewards';
}) {
  const [t, tRewards, client] = await Promise.all([
    getTranslations('community'),
    getTranslations('rewards'),
    verifiedClient(),
  ]);

  const isAuthenticated = Boolean(client);

  const [publicIdeasRes, myIdeasRes, rewardsRes] = await Promise.all([
    activeTab === 'ideas'
      ? fetchPublicCommunityIdeas(1, client)
      : Promise.resolve({ data: null, error: false }),
    activeTab === 'ideas' && client
      ? fetchMyCommunityIdeas(client)
      : Promise.resolve({ data: null, error: false }),
    activeTab === 'rewards' && client
      ? fetchMyRewardsDashboard(client)
      : Promise.resolve({ data: null, error: false }),
  ]);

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
          <IdeasBoardClient
            initialIdeas={publicIdeasRes.data?.items ?? []}
            isAuthenticated={isAuthenticated}
            myIdeas={myIdeasRes.data}
          />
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

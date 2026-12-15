import { getTranslations } from 'next-intl/server';
import { AdminContentSkeleton } from './workspace-ui';
import styles from './workspace.module.css';

export async function AdminWorkspaceSkeleton() {
  const t = await getTranslations('shell');
  return (
    <div className={`admin-root ${styles.workspace}`} aria-busy="true">
      <aside className={styles.sidebar} aria-hidden="true">
        <div className="flex flex-col gap-2 p-3 lg:gap-5 lg:px-4 lg:py-6">
          <div className="flex h-12 items-center justify-between">
            <div className="h-7 w-28 rounded-full bg-surface-soft motion-safe:animate-pulse" />
            <div className="h-8 w-14 rounded-full bg-surface-soft motion-safe:animate-pulse lg:hidden" />
          </div>
          <div className={styles.navList}>
            {Array.from({ length: 4 }, (_, index) => (
              <div className="h-11 rounded-xl bg-surface-soft motion-safe:animate-pulse" key={index} />
            ))}
          </div>
        </div>
      </aside>
      <main id="main" className={styles.main}>
        <div className={styles.content}>
          <AdminContentSkeleton label={t('pageLoading')} />
        </div>
      </main>
    </div>
  );
}

import type { ReactNode } from 'react';
import { BarChart3, Flag, LayoutDashboard, Package, ScrollText, Settings, Users, Wrench } from 'lucide-react';
import styles from './workspace.module.css';

const icons = {
  overview: LayoutDashboard,
  listings: Package,
  sellers: Users,
  reports: Flag,
  analytics: BarChart3,
  audit: ScrollText,
  settings: Settings,
  operations: Wrench,
};

export function AdminPageHeader({
  section,
  title,
  description,
  actions,
  meta,
  back,
  leading,
}: {
  section: keyof typeof icons;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  back?: ReactNode;
  leading?: ReactNode;
}) {
  const Icon = icons[section];

  return (
    <div className={back ? 'flex flex-col gap-2.5' : undefined}>
      {back}
      <header className={styles.header} data-admin-page-header={section}>
        <div className={styles.headerBody}>
          {leading ?? <span className={styles.headerIcon}><Icon size={20} aria-hidden /></span>}
          <div className="min-w-0">
            <h1 className={styles.title}>{title}</h1>
            {description && <p className={styles.description}>{description}</p>}
            {meta && <div className={styles.headerMeta}>{meta}</div>}
          </div>
        </div>
        {actions && <div className={styles.headerActions}>{actions}</div>}
      </header>
    </div>
  );
}

export function AdminContentSkeleton({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-[var(--admin-gap)]" aria-busy="true">
      <div className={styles.header}>
        <p role="status" className="route-skeleton-status m-0">
          <span className="page-loading-spinner is-compact" aria-hidden="true" />
          <span>{label}</span>
        </p>
      </div>
      <div className="grid grid-cols-2 gap-[var(--admin-gap)] sm:grid-cols-4" aria-hidden="true">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-24 rounded-[var(--admin-panel-radius)] bg-surface-soft motion-safe:animate-pulse" />
        ))}
      </div>
      <div className="h-80 rounded-[var(--admin-panel-radius)] bg-surface-soft motion-safe:animate-pulse" aria-hidden="true" />
    </div>
  );
}

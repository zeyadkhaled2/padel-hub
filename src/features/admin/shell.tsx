import { Suspense, type ReactNode } from 'react';
import {
  BarChart3,
  ChevronDown,
  Flag,
  Ellipsis,
  LayoutDashboard,
  Package,
  ScrollText,
  Settings,
  Store,
  User,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import { BrandLogo } from '@/components/layout/brand-logo';
import { Preferences } from '@/components/layout/preferences';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { AdminNavSectionId } from './types';
import styles from './workspace.module.css';

type AdminShellProps = {
  active: AdminNavSectionId;
  pendingCount?: number | Promise<number | undefined>;
  openReportsCount?: number | Promise<number | undefined>;
  children: ReactNode;
};

type NavItemConfig = {
  id: AdminNavSectionId;
  Icon: LucideIcon;
  href?: string;
  count?: number | Promise<number | undefined>;
  tone?: 'warning' | 'destructive';
};

async function NavCountBadge({
  count,
  locale,
  tone = 'warning',
}: {
  count: number | Promise<number | undefined>;
  locale: string;
  tone?: 'warning' | 'destructive';
}) {
  const resolved = await count;
  if (typeof resolved !== 'number') return null;
  return (
    <Badge
      variant={resolved > 0 ? tone : 'outline'}
      className="min-w-6 justify-center tabular-nums"
    >
      {resolved.toLocaleString(locale)}
    </Badge>
  );
}

const TOOL_ITEMS = [
  { id: 'analytics', Icon: BarChart3, href: '/admin/analytics' },
  { id: 'audit', Icon: ScrollText, href: '/admin/audit' },
  { id: 'settings', Icon: Settings, href: '/admin/settings' },
  { id: 'operations', Icon: Wrench, href: '/admin/operations' },
] as const;

export async function AdminShell({
  active,
  pendingCount,
  openReportsCount,
  children,
}: AdminShellProps) {
  const t = await getTranslations('admin');
  const locale = await getLocale();

  const liveItems: NavItemConfig[] = [
    { id: 'overview', href: '/admin', Icon: LayoutDashboard },
    { id: 'listings', href: '/admin/listings', Icon: Package, count: pendingCount, tone: 'warning' },
    { id: 'sellers', href: '/admin/sellers', Icon: Users },
    { id: 'reports', href: '/admin/reports', Icon: Flag, count: openReportsCount, tone: 'destructive' },
  ];

  const toolLinks = (
    <ul className={styles.navList} data-admin-tools>
      {TOOL_ITEMS.map(({ id, Icon, href }) => (
        <li key={id}>
          <Link href={href} prefetch={false} className={styles.navLink} aria-current={active === id ? 'page' : undefined}>
            <span className="inline-flex min-w-0 items-center gap-1.5 lg:gap-2.5">
              <Icon size={17} className={cn(styles.navIcon, 'shrink-0')} aria-hidden />
              <span>{t(`nav.${id}`)}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );

  const utilityLinks = (
    <div className="flex flex-row flex-wrap gap-1.5 lg:flex-col lg:gap-1">
      <Link
        href="/"
        className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
      >
        <Store size={15} aria-hidden />
        <span>{t('backToMarketplace')}</span>
      </Link>
      <Link
        href="/account"
        className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-primary"
      >
        <User size={15} aria-hidden />
        <span>{t('account')}</span>
      </Link>
    </div>
  );

  return (
    <div className={styles.workspace} data-admin-workspace>
      <aside
        className={styles.sidebar}
        aria-label={t('navLabel')}
      >
        <div className="flex flex-col gap-2 p-3 lg:sticky lg:top-0 lg:h-dvh lg:gap-5 lg:overflow-y-auto lg:px-4 lg:py-6">
          <div className="flex items-center justify-between pb-1 lg:px-2">
            <Link
              href="/admin"
              className="inline-flex min-h-11 items-center gap-2.5"
              aria-label={t('workspaceLabel')}
            >
              <BrandLogo variant="horizontal" size="sm" decorative />
              <Badge variant="info" className="text-[11px]">
                {t('adminBadge')}
              </Badge>
            </Link>
            <div className="flex items-center gap-1.5 lg:hidden">
              <Suspense fallback={null}><Preferences /></Suspense>
              <details className="relative">
                <summary aria-label={t('nav.utilities')} title={t('nav.utilities')}
                  className="grid size-11 cursor-pointer list-none place-items-center rounded-xl bg-background text-muted-foreground [&::-webkit-details-marker]:hidden">
                  <Ellipsis size={19} aria-hidden="true" />
                </summary>
                <div className="absolute end-0 top-full z-30 mt-2 w-max max-w-60 rounded-xl border border-border bg-card p-2 shadow-lg">
                  {utilityLinks}
                </div>
              </details>
            </div>
          </div>

          <nav
            className="flex w-full flex-col items-stretch gap-3 lg:gap-5"
            aria-label={t('navLabel')}
          >
            <ul className={styles.navList} data-admin-primary-nav>
              {liveItems.map((item) => {
                const isCurrent = active === item.id;
                const Icon = item.Icon;
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href ?? '/admin'}
                      className={styles.navLink}
                      aria-current={isCurrent ? 'page' : undefined}
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 lg:gap-2.5">
                        <Icon
                          size={17}
                          className={cn(styles.navIcon, 'shrink-0', isCurrent ? 'opacity-100' : 'opacity-80')}
                          aria-hidden
                        />
                        <span>{t(`nav.${item.id}`)}</span>
                      </span>
                      {item.count !== undefined && (
                        <Suspense fallback={null}>
                          <span className={styles.navCount}>
                            <NavCountBadge count={item.count} locale={locale} tone={item.tone} />
                          </span>
                        </Suspense>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <Separator className="hidden opacity-45 lg:block" />

            <details className="group rounded-xl border border-border/55 lg:hidden" open={TOOL_ITEMS.some(({ id }) => id === active) || undefined}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                {t('nav.tools')}
                <ChevronDown aria-hidden size={16} className="group-open:rotate-180" />
              </summary>
              <div className="px-1.5 pb-1.5">{toolLinks}</div>
            </details>

            <div className="hidden lg:block">
              <p className="mb-2 px-3 text-xs font-bold text-muted-foreground">{t('nav.tools')}</p>
              {toolLinks}
            </div>
          </nav>

          <div className="hidden gap-3 pt-4 lg:mt-auto lg:flex lg:flex-col lg:items-stretch">
            <div className="flex items-center">
              <Suspense fallback={null}>
                <Preferences />
              </Suspense>
            </div>
            {utilityLinks}
          </div>
        </div>
      </aside>

      <main id="main" className={styles.main}>
        <div className={styles.content}>{children}</div>
      </main>
    </div>
  );
}

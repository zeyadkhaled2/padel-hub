import { Suspense, type ReactNode } from 'react';
import {
  BarChart3,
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

type AdminShellProps = {
  active: AdminNavSectionId;
  compactQueue?: boolean;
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

const PLANNED_SECTIONS: readonly { id: AdminNavSectionId; Icon: LucideIcon }[] = [
  { id: 'analytics', Icon: BarChart3 },
  { id: 'audit', Icon: ScrollText },
  { id: 'settings', Icon: Settings },
  { id: 'operations', Icon: Wrench },
];

export async function AdminShell({
  active,
  compactQueue = false,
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

  const compactMobile = active === 'overview' || compactQueue;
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
    <div className={cn('grid min-h-dvh grid-cols-1', compactQueue ? 'lg:grid-cols-[220px_minmax(0,1fr)]' : 'lg:grid-cols-[256px_minmax(0,1fr)]')}>
      <aside
        className="min-w-0 self-stretch bg-card lg:shadow-[1px_0_24px_rgba(20,35,75,0.03)] dark:lg:shadow-none"
        aria-label={t('navLabel')}
      >
        <div className={cn('flex flex-col gap-3.5 p-4 lg:sticky lg:top-0 lg:h-dvh lg:gap-5 lg:overflow-y-auto lg:px-4 lg:py-6',
          compactMobile && 'max-lg:gap-2 max-lg:p-3')}>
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
            {compactMobile && (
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
            )}
          </div>

          <nav
            className="flex w-full flex-col items-stretch gap-3 lg:gap-5"
            aria-label={t('navLabel')}
          >
            <ul className={cn('m-0 flex list-none flex-row flex-wrap gap-1.5 p-0 lg:flex-col lg:gap-1',
              compactQueue ? 'max-lg:grid max-lg:grid-cols-4 max-lg:gap-1' : compactMobile && 'max-lg:grid max-lg:grid-cols-2 min-[520px]:max-lg:grid-cols-4')}>
              {liveItems.map((item) => {
                const isCurrent = active === item.id;
                const Icon = item.Icon;
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href ?? '/admin'}
                      className={cn(
                        'flex min-h-11 w-auto items-center justify-between gap-2.5 rounded-xl bg-background px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground lg:w-full lg:bg-transparent',
                        compactMobile && 'max-lg:w-full max-lg:gap-1 max-lg:px-2',
                        compactQueue && 'max-lg:justify-center max-[520px]:px-0.5 max-[520px]:text-[11px]',
                        isCurrent &&
                          'bg-accent font-bold text-accent-foreground hover:bg-accent hover:text-accent-foreground',
                      )}
                      aria-current={isCurrent ? 'page' : undefined}
                    >
                      <span className={cn('inline-flex min-w-0 items-center gap-2.5', compactQueue && 'max-[520px]:gap-1')}>
                        <Icon
                          size={17}
                          className={cn('shrink-0', compactQueue && 'max-[400px]:hidden max-[520px]:size-3.5', isCurrent ? 'opacity-100' : 'opacity-80')}
                          aria-hidden
                        />
                        <span>{t(`nav.${item.id}`)}</span>
                      </span>
                      {item.count !== undefined && (
                        <Suspense fallback={null}>
                          <span className={compactQueue ? 'max-[520px]:hidden' : 'contents'}>
                            <NavCountBadge count={item.count} locale={locale} tone={item.tone} />
                          </span>
                        </Suspense>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <Separator className={cn('opacity-45', compactMobile && 'max-lg:hidden')} />

            <div className={compactMobile ? 'max-lg:hidden' : undefined}>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground/80 lg:px-3 rtl:text-xs rtl:normal-case rtl:tracking-normal">
                {t('nav.upcomingHeading')}
              </p>
              <ul className="m-0 flex list-none flex-row flex-wrap gap-1.5 p-0 lg:flex-col lg:gap-0.5">
                {PLANNED_SECTIONS.map(({ id, Icon }) => (
                  <li key={id}>
                    <span
                      className="admin-nav-planned flex min-h-9.5 cursor-default items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground opacity-70 lg:px-3"
                      aria-disabled="true"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2.5">
                        <Icon size={16} className="shrink-0 opacity-80" aria-hidden />
                        <span>{t(`nav.${id}`)}</span>
                      </span>
                      <Badge variant="outline" className="text-[11px] font-semibold">
                        {t('nav.planned')}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </nav>

          <div className={cn('mt-0 flex flex-row flex-wrap items-center justify-between gap-3 pt-2 lg:mt-auto lg:flex-col lg:items-stretch lg:pt-4',
            compactMobile && 'max-lg:hidden')}>
            <div className="flex items-center">
              <Suspense fallback={null}>
                <Preferences />
              </Suspense>
            </div>
            {utilityLinks}
          </div>
        </div>
      </aside>

      <main id="main" className="min-w-0 px-3.5 pt-4 pb-11 sm:px-5 lg:px-8 lg:pt-7 lg:pb-16">
        <div className="mx-auto flex w-full max-w-[1320px] min-w-0 flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}

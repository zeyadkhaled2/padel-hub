import { Suspense, type ReactNode } from 'react';
import {
  BarChart3,
  Flag,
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
  pendingCount?: number | Promise<number | undefined>;
  openReportsCount?: number | Promise<number | undefined>;
  children: ReactNode;
};

type NavItemConfig = {
  id: AdminNavSectionId;
  Icon: LucideIcon;
  href?: string;
  count?: number | Promise<number | undefined>;
};

async function NavCountBadge({
  count,
  locale,
}: {
  count: number | Promise<number | undefined>;
  locale: string;
}) {
  const resolved = await count;
  if (typeof resolved !== 'number') return null;
  return (
    <Badge
      variant={resolved > 0 ? 'default' : 'outline'}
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
  pendingCount,
  openReportsCount,
  children,
}: AdminShellProps) {
  const t = await getTranslations('admin');
  const locale = await getLocale();

  const liveItems: NavItemConfig[] = [
    { id: 'overview', href: '/admin', Icon: LayoutDashboard },
    { id: 'listings', href: '/admin/listings', Icon: Package, count: pendingCount },
    { id: 'sellers', href: '/admin/sellers', Icon: Users },
    { id: 'reports', href: '/admin/reports', Icon: Flag, count: openReportsCount },
  ];

  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[264px_minmax(0,1fr)]">
      <aside
        className="min-w-0 self-stretch border-b border-border bg-card lg:border-b-0 lg:border-e"
        aria-label={t('navLabel')}
      >
        <div className="flex flex-col gap-3.5 p-4 lg:sticky lg:top-0 lg:h-dvh lg:gap-5 lg:overflow-y-auto lg:px-4 lg:py-6">
          <div className="flex items-center justify-between border-b border-border pb-3 lg:px-2 lg:pb-4">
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
          </div>

          <nav
            className="flex w-full flex-col items-stretch gap-3 lg:gap-5"
            aria-label={t('navLabel')}
          >
            <ul className="m-0 flex list-none flex-row flex-wrap gap-2 p-0 lg:flex-col lg:gap-1">
              {liveItems.map((item) => {
                const isCurrent = active === item.id;
                const Icon = item.Icon;
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href ?? '/admin'}
                      className={cn(
                        'flex min-h-11 w-auto items-center justify-between gap-2.5 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground lg:w-full lg:border-transparent lg:bg-transparent',
                        isCurrent &&
                          'border-primary/30 bg-accent font-bold text-accent-foreground hover:bg-accent hover:text-accent-foreground lg:border-transparent',
                      )}
                      aria-current={isCurrent ? 'page' : undefined}
                    >
                      <span className="inline-flex min-w-0 items-center gap-2.5">
                        <Icon
                          size={17}
                          className={cn('shrink-0', isCurrent ? 'opacity-100' : 'opacity-85')}
                          aria-hidden
                        />
                        <span>{t(`nav.${item.id}`)}</span>
                      </span>
                      {item.count !== undefined && (
                        <Suspense fallback={null}>
                          <NavCountBadge count={item.count} locale={locale} />
                        </Suspense>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <Separator />

            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground lg:px-3 rtl:text-xs rtl:normal-case rtl:tracking-normal">
                {t('nav.upcomingHeading')}
              </p>
              <ul className="m-0 flex list-none flex-row flex-wrap gap-2 p-0 lg:flex-col lg:gap-1">
                {PLANNED_SECTIONS.map(({ id, Icon }) => (
                  <li key={id}>
                    <span
                      className="admin-nav-planned flex min-h-9.5 cursor-default items-center justify-between gap-2 rounded-xl border border-dashed border-border px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground opacity-75 lg:border-transparent lg:px-3"
                      aria-disabled="true"
                    >
                      <span className="inline-flex min-w-0 items-center gap-2.5">
                        <Icon size={16} className="shrink-0 opacity-85" aria-hidden />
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

          <div className="mt-0 flex flex-row flex-wrap items-center justify-between gap-3 border-t border-border pt-3 lg:mt-auto lg:flex-col lg:items-stretch lg:pt-4">
            <div className="flex items-center">
              <Suspense fallback={null}>
                <Preferences />
              </Suspense>
            </div>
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
          </div>
        </div>
      </aside>

      <main id="main" className="min-w-0 px-3.5 pt-4 pb-11 sm:px-5 lg:px-8 lg:pt-7 lg:pb-16">
        <div className="mx-auto flex w-full max-w-[1320px] min-w-0 flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}

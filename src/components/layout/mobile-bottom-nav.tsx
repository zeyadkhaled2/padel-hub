'use client';

import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Plus, Rows3, Search, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { Link, usePathname } from '@/i18n/navigation';

interface MobileBottomNavProps {
  accountTab: ReactNode;
}

type PendingTab = 'home' | 'sell' | 'account';

export function MobileBottomAccountTab({
  isAuthenticated,
  displayName,
  avatarPreset,
}: {
  isAuthenticated: boolean;
  displayName?: string | null;
  avatarPreset?: string | null;
}) {
  const t = useTranslations('shell');
  const pathname = usePathname();
  const isSellActive = pathname.startsWith('/account/listings');
  const isAccountActive = isAuthenticated
    ? pathname === '/account' ||
      (pathname.startsWith('/account/') && !isSellActive)
    : pathname.startsWith('/auth/');

  return (
    <Link
      href={isAuthenticated ? '/account' : '/auth/signin'}
      prefetch={false}
      data-tab="account"
      className={`mobile-bottom-tab${isAccountActive ? ' is-active' : ''}`}
      aria-current={isAccountActive ? 'page' : undefined}
    >
      {isAuthenticated && (avatarPreset || displayName) ? (
        <SellerAvatar
          avatarPreset={avatarPreset}
          displayName={displayName}
          size={22}
          className="avatar mobile-bottom-avatar"
          priority
        />
      ) : (
        <User size={19} aria-hidden />
      )}
      <span>
        {isAuthenticated ? (displayName ? <bdi>{displayName}</bdi> : t('account')) : t('signIn')}
      </span>
    </Link>
  );
}

export function MobileBottomNav({ accountTab }: MobileBottomNavProps) {
  const t = useTranslations('shell');
  const pathname = usePathname();
  const [pendingState, setPendingState] = useState<{
    tab: PendingTab;
    fromPath: string;
  } | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (
    pathname.startsWith('/equipment/') ||
    pathname.startsWith('/account/listings/') ||
    pathname.startsWith('/auth/')
  ) {
    return null;
  }

  const isHomeActive = pathname === '/';
  const isSellActive = pathname.startsWith('/account/listings');
  const pendingTab =
    pendingState && pendingState.fromPath === pathname ? pendingState.tab : null;

  const handleHomeClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== '/' || window.scrollY <= 4) return;
    event.preventDefault();
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  };

  const handleSearchClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== '/') return;
    const form = document.getElementById('marketplace-search');
    if (!form) return;
    event.preventDefault();
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    form.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    const input = document.getElementById(
      'marketplace-search-input',
    ) as HTMLInputElement | null;
    input?.focus({ preventScroll: true });
  };

  const handleNavClickCapture = (event: MouseEvent<HTMLElement>) => {
    const anchor = (event.target as HTMLElement | null)?.closest(
      'a.mobile-bottom-tab[data-tab]',
    ) as HTMLAnchorElement | null;
    if (!anchor) return;
    const tab = anchor.dataset.tab;
    if (tab !== 'home' && tab !== 'sell' && tab !== 'account') return;
    if (anchor.getAttribute('aria-current') === 'page') return;

    setPendingState({ tab, fromPath: pathname });
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setPendingState(null);
      timerRef.current = null;
    }, 4000);
  };

  return (
    <nav
      className="mobile-bottom-nav"
      aria-label={t('bottomNavLabel')}
      data-pending-tab={pendingTab ?? undefined}
      onClickCapture={handleNavClickCapture}
    >
      <Link
        href="/"
        data-tab="home"
        className={`mobile-bottom-tab${isHomeActive ? ' is-active' : ''}`}
        aria-current={isHomeActive ? 'page' : undefined}
        onClick={handleHomeClick}
      >
        <Rows3 size={19} aria-hidden />
        <span>{t('navHome')}</span>
      </Link>

      <Link
        href="/#marketplace-search"
        data-tab="search"
        className="mobile-bottom-tab"
        onClick={handleSearchClick}
      >
        <Search size={19} aria-hidden />
        <span>{t('navSearch')}</span>
      </Link>

      <Link
        href="/account/listings"
        prefetch={false}
        data-tab="sell"
        className={`mobile-bottom-tab is-sell${isSellActive ? ' is-active' : ''}`}
        aria-current={isSellActive ? 'page' : undefined}
      >
        <span className="mobile-bottom-sell-badge" aria-hidden="true">
          <Plus size={14} strokeWidth={2.75} />
        </span>
        <span>{t('navSell')}</span>
      </Link>

      {accountTab}
    </nav>
  );
}

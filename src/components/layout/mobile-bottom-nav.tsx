'use client';

import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { Award, Plus, Rows3, Search, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { SellerAvatar } from '@/components/ui/seller-avatar';
import { Link, usePathname } from '@/i18n/navigation';

interface MobileBottomNavProps {
  accountTab: ReactNode;
}

type PendingTab = 'home' | 'sell' | 'community' | 'account';

export function MobileBottomAccountTab({
  isAuthenticated,
  displayName,
  avatarPreset,
  avatarMediaId,
}: {
  isAuthenticated: boolean;
  displayName?: string | null;
  avatarPreset?: string | null;
  avatarMediaId?: string | null;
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
      title={isAuthenticated ? (displayName ?? undefined) : undefined}
      className={`mobile-bottom-tab${isAccountActive ? ' is-active' : ''}`}
      aria-current={isAccountActive ? 'page' : undefined}
    >
      {isAuthenticated && (avatarMediaId || avatarPreset || displayName) ? (
        <SellerAvatar
          avatarPreset={avatarPreset}
          avatarMediaId={avatarMediaId}
          displayName={displayName}
          size={24}
          className="avatar mobile-bottom-avatar"
          priority
        />
      ) : (
        <User size={23} strokeWidth={1.95} aria-hidden />
      )}
      <span>
        {isAuthenticated ? t('navProfile') : t('navSignIn')}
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
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const isTextEntry = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const type = (target as HTMLInputElement).type;
        return !['checkbox', 'radio', 'file', 'hidden', 'submit', 'button', 'reset'].includes(type);
      }
      return target.isContentEditable;
    };

    const updateKeyboardState = () => {
      const vv = window.visualViewport;
      const viewportShrunk = vv ? vv.height < window.innerHeight * 0.75 : false;
      const focusedText = isTextEntry(document.activeElement);
      setKeyboardOpen(viewportShrunk || focusedText);
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (isTextEntry(event.target)) setKeyboardOpen(true);
    };
    const handleFocusOut = () => {
      window.setTimeout(updateKeyboardState, 80);
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    window.visualViewport?.addEventListener('resize', updateKeyboardState);

    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      window.visualViewport?.removeEventListener('resize', updateKeyboardState);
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
  const isCommunityActive = pathname === '/community' || pathname.startsWith('/community/');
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
    if (tab !== 'home' && tab !== 'sell' && tab !== 'community' && tab !== 'account') return;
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
      data-keyboard-open={keyboardOpen ? 'true' : undefined}
      hidden={keyboardOpen || undefined}
      onClickCapture={handleNavClickCapture}
    >
      <Link
        href="/"
        data-tab="home"
        className={`mobile-bottom-tab${isHomeActive ? ' is-active' : ''}`}
        aria-current={isHomeActive ? 'page' : undefined}
        onClick={handleHomeClick}
      >
        <Rows3 size={23} strokeWidth={1.95} aria-hidden />
        <span>{t('navHome')}</span>
      </Link>

      <Link
        href="/#marketplace-search"
        data-tab="search"
        className="mobile-bottom-tab"
        onClick={handleSearchClick}
      >
        <Search size={23} strokeWidth={1.95} aria-hidden />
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
          <Plus size={18} strokeWidth={2.75} />
        </span>
        <span>{t('navSell')}</span>
      </Link>

      <Link
        href="/community"
        data-tab="community"
        className={`mobile-bottom-tab${isCommunityActive ? ' is-active' : ''}`}
        aria-current={isCommunityActive ? 'page' : undefined}
      >
        <Award size={23} strokeWidth={1.95} aria-hidden />
        <span>{t('navCommunity')}</span>
      </Link>

      {accountTab}
    </nav>
  );
}

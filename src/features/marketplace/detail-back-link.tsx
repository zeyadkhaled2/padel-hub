'use client';

import type { MouseEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import { readSavedMarketplaceScroll } from './marketplace-scroll-restore';

interface DetailBackLinkProps {
  fallbackHref: string;
  label: string;
}

function isMarketplaceReferrer(referrer: string): boolean {
  if (!referrer) return false;
  try {
    const refUrl = new URL(referrer);
    if (refUrl.origin !== window.location.origin) return false;
    return /^\/(?:en|ar)?\/?$/.test(refUrl.pathname);
  } catch {
    return false;
  }
}

export function DetailBackLink({ fallbackHref, label }: DetailBackLinkProps) {
  const router = useRouter();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      typeof window !== 'undefined' &&
      window.history.length > 1 &&
      (readSavedMarketplaceScroll() !== null || isMarketplaceReferrer(document.referrer))
    ) {
      event.preventDefault();
      router.back();
    }
  };

  return (
    <Link href={fallbackHref} className="detail-back-link" onClick={handleClick}>
      <ArrowLeft size={16} className="icon-directional" aria-hidden />
      <span>{label}</span>
    </Link>
  );
}

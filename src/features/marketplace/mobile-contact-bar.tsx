'use client';

import { WhatsAppContactLink } from './whatsapp-contact-link';
import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MessageCircle } from 'lucide-react';

interface MobileContactBarProps {
  listingId: string;
  locale: string;
  priceLabel: string;
  sublabel?: string;
  targetId: string;
}

export function MobileContactBar({
  listingId,
  locale,
  priceLabel,
  sublabel,
  targetId,
}: MobileContactBarProps) {
  const t = useTranslations('buyer');
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const target = document.getElementById(targetId)?.querySelector('a');
    if (!target || typeof IntersectionObserver === 'undefined') return;

    const header = document.querySelector('.site-header');
    const visibleThreshold = 0.95;
    let observer: IntersectionObserver | undefined;
    let lastHeaderHeight = -1;

    const watch = () => {
      const headerHeight = Math.ceil(header?.getBoundingClientRect().height ?? 0);
      if (headerHeight === lastHeaderHeight) return;
      lastHeaderHeight = headerHeight;
      observer?.disconnect();
      observer = new IntersectionObserver(([entry]) => {
        if (entry) setVisible(entry.intersectionRatio < visibleThreshold);
      }, {
        rootMargin: `-${headerHeight}px 0px 0px`,
        threshold: visibleThreshold,
      });
      observer.observe(target);
    };

    watch();
    const resize = header && typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(watch)
      : null;
    if (header) resize?.observe(header);
    return () => {
      observer?.disconnect();
      resize?.disconnect();
    };
  }, [listingId, targetId]);

  if (!visible) return null;

  return (
    <aside className="mobile-contact-bar" aria-label={t('quickContactBar')}>
      <div className="mobile-contact-bar-inner">
        <div className="mobile-contact-price">
          <strong>{priceLabel}</strong>
          {sublabel && <span>{sublabel}</span>}
        </div>
        <Button asChild variant="whatsapp" className="mobile-contact-cta">
          <WhatsAppContactLink
            listingId={listingId}
            href={`/api/contact/${listingId}?locale=${locale}`}
            rel="nofollow"
          >
            <MessageCircle size={17} aria-hidden />
            <span>{t('whatsapp')}</span>
          </WhatsAppContactLink>
        </Button>
      </div>
    </aside>
  );
}

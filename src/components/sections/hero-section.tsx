import { getTranslations } from 'next-intl/server';
import { MapPin, CheckCircle2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';

export async function HeroSection() {
  const t = await getTranslations('market');

  return (
    <section className="hero">
      <div className="hero-top">
        <div className="hero-copy">
          <div className="hero-badge">
            <MapPin size={13} aria-hidden />
            <span>{t('badge')}</span>
          </div>

          <h1>{t('title')}</h1>

          <p className="hero-subtitle">{t('intro')}</p>
        </div>

        <div className="hero-actions">
          <a href="#equipment-heading" className="button secondary hero-cta">
            {t('heroBrowseCta')}
          </a>
          <Link
            href="/account/listings"
            prefetch={false}
            className="button secondary hero-cta"
          >
            {t('heroSellCta')}
          </Link>
        </div>
      </div>

      <ul className="hero-highlights" aria-label={t('badge')}>
        <li>
          <CheckCircle2 size={14} aria-hidden />
          <span>{t('heroHighlight1')}</span>
        </li>
        <li>
          <CheckCircle2 size={14} aria-hidden />
          <span>{t('heroHighlight2')}</span>
        </li>
        <li>
          <CheckCircle2 size={14} aria-hidden />
          <span>{t('heroHighlight3')}</span>
        </li>
      </ul>
    </section>
  );
}

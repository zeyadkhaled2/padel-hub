import { Button } from '@/components/ui/button';
import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import {
  Check,
  Clock,
  CreditCard,
  Info,
  MessageCircle,
  PlusCircle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { CopyEmailButton } from '@/components/ui/copy-email-button';
import { buildLocaleAlternates, getSiteOrigin, resolveSeoLocale } from '@/lib/seo';
import {
  buildSupportContactApiHref,
  isSupportWhatsAppConfigured,
} from './support-whatsapp';
import {
  FoundingBusinessBadgeSvg,
  FoundingCoachBadgeSvg,
  VerifiedShopBadgeSvg,
} from './plan-badges';

export async function plansMetadata(locale: string): Promise<Metadata> {
  const safeLocale = resolveSeoLocale(locale);
  const t = await getTranslations({ locale: safeLocale, namespace: 'plans' });
  const shell = await getTranslations({ locale: safeLocale, namespace: 'shell' });
  const title = `${t('metaTitle')} — ${shell('brandName')}`;
  const description = t('metaDescription');
  const origin = getSiteOrigin();
  return {
    title,
    description,
    alternates: buildLocaleAlternates(safeLocale, '/plans', origin),
    openGraph: {
      title,
      description,
      url: `${origin}/${safeLocale}/plans`,
    },
  };
}

export async function PlansPage() {
  const [rawLocale, t, legal, market, shell] = await Promise.all([
    getLocale(),
    getTranslations('plans'),
    getTranslations('legal'),
    getTranslations('market'),
    getTranslations('shell'),
  ]);
  const safeLocale = resolveSeoLocale(rawLocale);
  const hasWhatsApp = isSupportWhatsAppConfigured();

  const handle = (chunks: ReactNode) => <bdi dir="ltr" className="plan-handle">{chunks}</bdi>;
  type TierFeature = { text: ReactNode; badgePreview?: 'founding' | 'verified' | 'foundingCoach' };
  const tiers: Array<{
    key: 'personal' | 'starter' | 'pro';
    featured: boolean;
    hasTrial: boolean;
    isFounder: boolean;
    title: string;
    kicker: string;
    savingsBadge?: string;
    price: string;
    regularPrice?: string;
    regularPriceSr?: string;
    period: string;
    priceNote: string;
    description: string;
    featuresHeading: string;
    features: TierFeature[];
    ctaLabel: string;
    ctaHint: string;
    internalHref: '/auth/signup' | '/about#support';
    whatsappHref: string | null;
  }> = [
    {
      key: 'personal',
      featured: false,
      hasTrial: false,
      isFounder: false,
      title: t('tiers.personal.name'),
      kicker: t('tiers.personal.kicker'),
      price: t('tiers.personal.price'),
      period: t('tiers.personal.period'),
      priceNote: t('tiers.personal.priceNote'),
      description: t('tiers.personal.description'),
      featuresHeading: t('tiers.personal.featuresHeading'),
      features: [
        { text: t('tiers.personal.f1') },
        { text: t('tiers.personal.f2') },
        { text: t.rich('tiers.personal.f3', { handle }) },
        { text: t('tiers.personal.f4') },
        { text: t('tiers.personal.f5') },
      ],
      ctaLabel: t('tiers.personal.cta'),
      ctaHint: t('tiers.personal.ctaHint'),
      internalHref: '/auth/signup',
      whatsappHref: null,
    },
    {
      key: 'starter',
      featured: true,
      hasTrial: true,
      isFounder: true,
      title: t('tiers.starter.name'),
      kicker: t('tiers.starter.kicker'),
      savingsBadge: t('tiers.starter.savingsBadge'),
      price: t('tiers.starter.price'),
      regularPrice: t('tiers.starter.regularPrice'),
      regularPriceSr: t('tiers.starter.regularPriceSr'),
      period: t('tiers.starter.period'),
      priceNote: t('tiers.starter.priceNote'),
      description: t('tiers.starter.description'),
      featuresHeading: t('tiers.starter.featuresHeading'),
      features: [
        { text: t('tiers.starter.f1') },
        { text: t('tiers.starter.f2'), badgePreview: 'foundingCoach' },
        { text: t('tiers.starter.f3') },
        { text: t('tiers.starter.f4') },
      ],
      ctaLabel: hasWhatsApp ? t('tiers.starter.whatsappCta') : t('tiers.starter.cta'),
      ctaHint: t('tiers.starter.ctaHint'),
      internalHref: '/about#support',
      whatsappHref: hasWhatsApp
        ? buildSupportContactApiHref('starter', safeLocale)
        : null,
    },
    {
      key: 'pro',
      featured: false,
      hasTrial: true,
      isFounder: true,
      title: t('tiers.pro.name'),
      kicker: t('tiers.pro.kicker'),
      savingsBadge: t('tiers.pro.savingsBadge'),
      price: t('tiers.pro.price'),
      regularPrice: t('tiers.pro.regularPrice'),
      regularPriceSr: t('tiers.pro.regularPriceSr'),
      period: t('tiers.pro.period'),
      priceNote: t('tiers.pro.priceNote'),
      description: t('tiers.pro.description'),
      featuresHeading: t('tiers.pro.featuresHeading'),
      features: [
        { text: t('tiers.pro.f1') },
        { text: t('tiers.pro.f2') },
        { text: t('tiers.pro.f3'), badgePreview: 'founding' },
        { text: t('tiers.pro.f4'), badgePreview: 'verified' },
        { text: t('tiers.pro.f5') },
      ],
      ctaLabel: hasWhatsApp ? t('tiers.pro.whatsappCta') : t('tiers.pro.cta'),
      ctaHint: t('tiers.pro.ctaHint'),
      internalHref: '/about#support',
      whatsappHref: hasWhatsApp
        ? buildSupportContactApiHref('pro', safeLocale)
        : null,
    },
  ];

  const addons = [
    {
      key: 'featured',
      title: t('addons.featured.title'),
      price: t('addons.featured.price'),
      body: t('addons.featured.body'),
      meta: t('addons.featured.meta'),
    },
    {
      key: 'extraSlots',
      title: t('addons.extraSlots.title'),
      price: t('addons.extraSlots.price'),
      body: t('addons.extraSlots.body'),
      meta: t('addons.extraSlots.meta'),
    },
    {
      key: 'verifiedBadge',
      title: t('addons.verifiedBadge.title'),
      price: t('addons.verifiedBadge.price'),
      body: t('addons.verifiedBadge.body'),
      meta: t('addons.verifiedBadge.meta'),
    },
  ] as const;

  return (
    <main id="main" className="container plans-page">
      <header className="plans-header">
        <p className="eyebrow">{t('eyebrow')}</p>
        <h1>{t('title')}</h1>
        <p className="hero-intro">{t('subtitle')}</p>
      </header>

      <section aria-labelledby="plans-tiers-heading">
        <h2 id="plans-tiers-heading" className="sr-only">
          {t('tiersHeading')}
        </h2>
        <div className="plans-grid">
          {tiers.map((tier) => (
            <article
              key={tier.key}
              className={`seller-card plan-card is-tier-${tier.key}${
                tier.featured ? ' is-featured' : ''
              }${tier.hasTrial ? ' has-trial' : ''}`}
            >
              {tier.hasTrial && (
                <span className="plan-trial-pill">{t('trialBadge')}</span>
              )}
              <div className="plan-card-mesh" aria-hidden />

              <div className="plan-card-inner">
                <h3>{tier.title}</h3>

                <div className="plan-price-block">
                  <div className="plan-kicker-row">
                    <p className={`plan-kicker${tier.isFounder ? ' is-founder' : ''}`}>
                      {tier.kicker}
                    </p>
                    {tier.savingsBadge && (
                      <span className="plan-savings-pill">{tier.savingsBadge}</span>
                    )}
                  </div>
                  <div className="plan-price-row">
                    <span className="plan-price">{tier.price}</span>
                    <span className="plan-period">{tier.period}</span>
                    {tier.regularPrice && (
                      <del className="plan-price-regular">
                        <span className="sr-only">{tier.regularPriceSr}: </span>
                        {tier.regularPrice}
                      </del>
                    )}
                  </div>
                  <p className="plan-price-note">{tier.priceNote}</p>
                </div>

                <p className="plan-description">{tier.description}</p>

                <div className="plan-cta-group">
                  {tier.whatsappHref ? (
                    <Button asChild variant={tier.featured ? 'primary' : 'secondary'} className="plan-cta">
                      <a
                        href={tier.whatsappHref}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MessageCircle size={16} aria-hidden />
                        <span>{tier.ctaLabel}</span>
                      </a>
                    </Button>
                  ) : (
                    <Button asChild variant={tier.featured ? 'primary' : 'secondary'} className="plan-cta">
                      <Link
                        href={tier.internalHref}
                        prefetch={false}
                      >
                        {tier.ctaLabel}
                      </Link>
                    </Button>
                  )}
                  <p className="plan-cta-hint">{tier.ctaHint}</p>
                </div>

                <hr className="plan-divider" />

                <p className="plan-features-lead">{tier.featuresHeading}</p>
                <ul className="plan-features">
                  {tier.features.map((feature, index) => (
                    <li key={`${tier.key}-f${index}`}>
                      <Check size={15} aria-hidden />
                      <span className="plan-feature-text">
                        <span>{feature.text}</span>
                        {feature.badgePreview === 'foundingCoach' && (
                          <span
                            className="plan-badge-chip is-founding-coach"
                            data-badge-preview="founding-coach"
                          >
                            <FoundingCoachBadgeSvg />
                            <span>{t('badgePreviews.foundingCoachLabel')}</span>
                          </span>
                        )}
                        {feature.badgePreview === 'founding' && (
                          <span
                            className="plan-badge-chip is-founding"
                            data-badge-preview="founding"
                          >
                            <FoundingBusinessBadgeSvg />
                            <span>{t('badgePreviews.foundingLabel')}</span>
                          </span>
                        )}
                        {feature.badgePreview === 'verified' && (
                          <span
                            className="plan-badge-chip is-verified"
                            data-badge-preview="verified"
                          >
                            <VerifiedShopBadgeSvg />
                            <span>{t('badgePreviews.verifiedLabel')}</span>
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </section>

      <div role="note" className="plans-status-banner">
        <Info size={18} aria-hidden />
        <div className="plans-status-copy">
          <strong>{t('gatewayNoticeTitle')}</strong>
          <p>
            {t.rich('gatewayNoticeBody', {
              email: (chunks) => (
                <a href="mailto:support@raketna.com" className="text-link">
                  {chunks}
                </a>
              ),
            })}
          </p>
          <div className="plans-banner-actions">
            {hasWhatsApp && (
              <Button asChild variant="secondary" className="plans-whatsapp-btn">
                <a
                  href={buildSupportContactApiHref('general', safeLocale)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle size={15} aria-hidden />
                  <span>{t('whatsappCta')}</span>
                </a>
              </Button>
            )}
            <CopyEmailButton
              email="support@raketna.com"
              label={shell('copyEmail')}
              copiedLabel={shell('emailCopied')}
              ariaLabel={shell('copyEmailAria')}
              compact
            />
          </div>
        </div>
      </div>

      <section className="plans-explainer" aria-labelledby="plans-explainer-heading">
        <h2 id="plans-explainer-heading" className="sr-only">
          {t('explainer.heading')}
        </h2>
        <div className="plans-explainer-grid">
          <article className="plans-explainer-card">
            <span className="plans-explainer-pill is-featured-mock">
              <Sparkles size={13} aria-hidden />
              <span>{t('explainer.featuredPill')}</span>
            </span>
            <h3>{t('explainer.featuredTitle')}</h3>
            <p>{t('explainer.featuredBody')}</p>
          </article>

          <article className="plans-explainer-card">
            <span className="plans-explainer-pill is-trial-mock">
              <Clock size={13} aria-hidden />
              <span>{t('explainer.trialPill')}</span>
            </span>
            <h3>{t('explainer.trialTitle')}</h3>
            <p>{t.rich('explainer.trialBody', { handle })}</p>
          </article>
        </div>
      </section>

      <section className="plans-addons-section" aria-labelledby="plans-addons-heading">
        <div className="plans-section-head">
          <h2 id="plans-addons-heading">{t('addons.heading')}</h2>
          <p className="field-hint">{t('addons.subtitle')}</p>
        </div>

        <div className="addons-grid">
          {addons.map((addon) => (
            <article key={addon.key} className="seller-card addon-card">
              <div className="addon-card-head">
                <span
                  className={`addon-icon-chip is-addon-${addon.key}`}
                  aria-hidden="true"
                >
                  {addon.key === 'featured' && <Sparkles size={16} />}
                  {addon.key === 'extraSlots' && <PlusCircle size={16} />}
                  {addon.key === 'verifiedBadge' && <VerifiedShopBadgeSvg size={20} />}
                </span>
                <h3>{addon.title}</h3>
              </div>
              <p className="addon-price">{addon.price}</p>
              <p className="addon-body">{addon.body}</p>
              <p className="addon-meta">{addon.meta}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="seller-card plans-trust-panel" aria-labelledby="plans-trust-heading">
        <div className="plans-section-head">
          <h2 id="plans-trust-heading">{t('trust.heading')}</h2>
          <p className="field-hint">{t('trust.subtitle')}</p>
        </div>

        <div className="plans-trust-grid">
          <div className="plans-trust-item">
            <span className="detail-panel-icon" aria-hidden>
              <ShieldCheck size={18} />
            </span>
            <div>
              <h3>{t('trust.item1Title')}</h3>
              <p>{t('trust.item1Body')}</p>
            </div>
          </div>

          <div className="plans-trust-item">
            <span className="detail-panel-icon" aria-hidden>
              <CreditCard size={18} />
            </span>
            <div>
              <h3>{t('trust.item2Title')}</h3>
              <p>{t('trust.item2Body')}</p>
            </div>
          </div>

          <div className="plans-trust-item">
            <span className="detail-panel-icon" aria-hidden>
              <Info size={18} />
            </span>
            <div>
              <h3>{t('trust.item3Title')}</h3>
              <p>{t('trust.item3Body')}</p>
            </div>
          </div>
        </div>

        <div className="plans-custom-strip">
          <p className="plans-custom-note">{t('trust.customNote')}</p>
          {hasWhatsApp ? (
            <Button asChild variant="secondary" className="plans-custom-btn">
              <a
                href={buildSupportContactApiHref('general', safeLocale)}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={15} aria-hidden />
                <span>{t('trust.customCta')}</span>
              </a>
            </Button>
          ) : (
            <Button asChild variant="secondary" className="plans-custom-btn">
              <Link
                href="/about#support"
                prefetch={false}
              >
                {t('trust.customFallbackCta')}
              </Link>
            </Button>
          )}
        </div>

        <div className="plans-footer-links">
          <Button asChild variant="secondary" className="plans-back-btn">
            <Link href="/">
              {market('back')}
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/refund-policy">
              {legal('refund.title')}
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/terms">
              {legal('terms.title')}
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href="/privacy">
              {legal('privacy.title')}
            </Link>
          </Button>
        </div>
      </section>
    </main>
  );
}

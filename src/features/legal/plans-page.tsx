import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { Check, CreditCard, Info, MessageCircle, ShieldCheck } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { CopyEmailButton } from '@/components/ui/copy-email-button';
import { buildLocaleAlternates, getSiteOrigin, resolveSeoLocale } from '@/lib/seo';
import {
  buildSupportContactApiHref,
  isSupportWhatsAppConfigured,
} from './support-whatsapp';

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

  const tiers = [
    {
      key: 'personal' as const,
      featured: false,
      hasTrial: false,
      isFounder: false,
      title: t('tiers.personal.name'),
      kicker: t('tiers.personal.kicker'),
      price: t('tiers.personal.price'),
      period: t('tiers.personal.period'),
      description: t('tiers.personal.description'),
      featuresHeading: t('tiers.personal.featuresHeading'),
      features: [
        t('tiers.personal.f1'),
        t('tiers.personal.f2'),
        t('tiers.personal.f3'),
        t('tiers.personal.f4'),
        t('tiers.personal.f5'),
      ],
      ctaLabel: t('tiers.personal.cta'),
      internalHref: '/auth/signup' as const,
      whatsappHref: null,
    },
    {
      key: 'starter' as const,
      featured: true,
      hasTrial: true,
      isFounder: true,
      title: t('tiers.starter.name'),
      kicker: t('tiers.starter.kicker'),
      price: t('tiers.starter.price'),
      period: t('tiers.starter.period'),
      description: t('tiers.starter.description'),
      featuresHeading: t('tiers.starter.featuresHeading'),
      features: [
        t('tiers.starter.f1'),
        t('tiers.starter.f2'),
        t('tiers.starter.f3'),
        t('tiers.starter.f4'),
        t('tiers.starter.f5'),
      ],
      ctaLabel: hasWhatsApp ? t('tiers.starter.whatsappCta') : t('tiers.starter.cta'),
      internalHref: '/about#support' as const,
      whatsappHref: hasWhatsApp
        ? buildSupportContactApiHref('starter', safeLocale)
        : null,
    },
    {
      key: 'pro' as const,
      featured: false,
      hasTrial: true,
      isFounder: true,
      title: t('tiers.pro.name'),
      kicker: t('tiers.pro.kicker'),
      price: t('tiers.pro.price'),
      period: t('tiers.pro.period'),
      description: t('tiers.pro.description'),
      featuresHeading: t('tiers.pro.featuresHeading'),
      features: [
        t('tiers.pro.f1'),
        t('tiers.pro.f2'),
        t('tiers.pro.f3'),
        t('tiers.pro.f4'),
        t('tiers.pro.f5'),
      ],
      ctaLabel: hasWhatsApp ? t('tiers.pro.whatsappCta') : t('tiers.pro.cta'),
      internalHref: '/about#support' as const,
      whatsappHref: hasWhatsApp
        ? buildSupportContactApiHref('pro', safeLocale)
        : null,
    },
  ] as const;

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
                <a
                  href={buildSupportContactApiHref('general', safeLocale)}
                  target="_blank"
                  rel="noreferrer"
                  className="button secondary plans-whatsapp-btn"
                >
                  <MessageCircle size={15} aria-hidden />
                  <span>{t('whatsappCta')}</span>
                </a>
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
                  <p className={`plan-kicker${tier.isFounder ? ' is-founder' : ''}`}>
                    {tier.kicker}
                  </p>
                  <div className="plan-price-row">
                    <span className="plan-price">{tier.price}</span>
                    <span className="plan-period">{tier.period}</span>
                  </div>
                </div>

                <p className="plan-description">{tier.description}</p>

                {tier.whatsappHref ? (
                  <a
                    href={tier.whatsappHref}
                    target="_blank"
                    rel="noreferrer"
                    className={`button ${tier.featured ? 'primary' : 'secondary'} plan-cta`}
                  >
                    <MessageCircle size={16} aria-hidden />
                    <span>{tier.ctaLabel}</span>
                  </a>
                ) : (
                  <Link
                    href={tier.internalHref}
                    prefetch={false}
                    className={`button ${tier.featured ? 'primary' : 'secondary'} plan-cta`}
                  >
                    {tier.ctaLabel}
                  </Link>
                )}

                <hr className="plan-divider" />

                <p className="plan-features-lead">{tier.featuresHeading}</p>
                <ul className="plan-features">
                  {tier.features.map((feature, index) => (
                    <li key={`${tier.key}-f${index}`}>
                      <Check size={15} aria-hidden />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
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
              <h3>{addon.title}</h3>
              <p className="addon-price">{addon.price}</p>
              <p className="addon-body">{addon.body}</p>
              <p className="field-hint">{addon.meta}</p>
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

        <div className="plans-footer-links">
          <Link href="/" className="button primary">
            {market('back')}
          </Link>
          <Link href="/refund-policy" className="button secondary">
            {legal('refund.title')}
          </Link>
          <Link href="/terms" className="button secondary">
            {legal('terms.title')}
          </Link>
          <Link href="/privacy" className="button secondary">
            {legal('privacy.title')}
          </Link>
        </div>
      </section>
    </main>
  );
}

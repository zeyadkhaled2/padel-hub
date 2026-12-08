import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Check, CreditCard, Info, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { CopyEmailButton } from '@/components/ui/copy-email-button';
import { buildLocaleAlternates, getSiteOrigin, resolveSeoLocale } from '@/lib/seo';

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
  const [t, legal, market, shell] = await Promise.all([
    getTranslations('plans'),
    getTranslations('legal'),
    getTranslations('market'),
    getTranslations('shell'),
  ]);

  const tiers = [
    {
      key: 'personal',
      featured: false,
      hasFounder: false,
      badge: t('tiers.personal.badge'),
      title: t('tiers.personal.name'),
      price: t('tiers.personal.price'),
      period: t('tiers.personal.period'),
      description: t('tiers.personal.description'),
      features: [
        t('tiers.personal.f1'),
        t('tiers.personal.f2'),
        t('tiers.personal.f3'),
        t('tiers.personal.f4'),
        t('tiers.personal.f5'),
      ],
      ctaLabel: t('tiers.personal.cta'),
      internalHref: '/auth/signup' as const,
    },
    {
      key: 'starter',
      featured: true,
      hasFounder: true,
      badge: t('tiers.starter.badge'),
      title: t('tiers.starter.name'),
      price: t('tiers.starter.price'),
      period: t('tiers.starter.period'),
      founderNote: t('tiers.starter.founderNote'),
      description: t('tiers.starter.description'),
      features: [
        t('tiers.starter.f1'),
        t('tiers.starter.f2'),
        t('tiers.starter.f3'),
        t('tiers.starter.f4'),
        t('tiers.starter.f5'),
      ],
      ctaLabel: t('tiers.starter.cta'),
      internalHref: '/about#support' as const,
    },
    {
      key: 'pro',
      featured: false,
      hasFounder: true,
      badge: t('tiers.pro.badge'),
      title: t('tiers.pro.name'),
      price: t('tiers.pro.price'),
      period: t('tiers.pro.period'),
      founderNote: t('tiers.pro.founderNote'),
      description: t('tiers.pro.description'),
      features: [
        t('tiers.pro.f1'),
        t('tiers.pro.f2'),
        t('tiers.pro.f3'),
        t('tiers.pro.f4'),
        t('tiers.pro.f5'),
      ],
      ctaLabel: t('tiers.pro.cta'),
      internalHref: '/about#support' as const,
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
            <CopyEmailButton
              email="support@raketna.com"
              label={shell('copyEmail')}
              copiedLabel={shell('emailCopied')}
              ariaLabel={shell('copyEmailAria')}
              compact
            />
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
              className={`seller-card plan-card${tier.featured ? ' is-featured' : ''}`}
            >
              <div className="plan-card-head">
                <span className={`plan-badge${tier.featured ? ' is-featured' : ''}`}>
                  {tier.badge}
                </span>
                <h3>{tier.title}</h3>
              </div>

              <div className="plan-price-row">
                <span className="plan-price">{tier.price}</span>
                <span className="plan-period">{tier.period}</span>
              </div>

              {tier.hasFounder && tier.founderNote ? (
                <p className="plan-founder-note">
                  <Sparkles size={14} aria-hidden />
                  <span>{tier.founderNote}</span>
                </p>
              ) : null}

              <p className="plan-description">{tier.description}</p>

              <ul className="plan-features">
                {tier.features.map((feature, index) => (
                  <li key={`${tier.key}-f${index}`}>
                    <Check size={16} aria-hidden />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <Link
                href={tier.internalHref}
                prefetch={false}
                className={`button ${tier.featured ? 'primary' : 'secondary'} plan-cta`}
              >
                {tier.ctaLabel}
              </Link>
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

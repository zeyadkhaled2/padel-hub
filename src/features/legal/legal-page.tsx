import { Button } from '@/components/ui/button';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { ScrollToTop } from '@/components/navigation/scroll-to-top';
import { CopyEmailButton } from '@/components/ui/copy-email-button';
import { buildLocaleAlternates, getSiteOrigin, resolveSeoLocale } from '@/lib/seo';

export type LegalDocumentKind = 'privacy' | 'terms' | 'refund';

const LEGAL_PATHS: Record<LegalDocumentKind, string> = {
  privacy: '/privacy',
  terms: '/terms',
  refund: '/refund-policy',
};

const PRIVACY_SECTIONS = [
  'collect',
  'photos',
  'contact',
  'payments',
  'analytics',
  'providers',
  'retention',
  'rights',
] as const;

const TERMS_SECTIONS = [
  'role',
  'accounts',
  'paidServices',
  'listings',
  'moderation',
  'conduct',
  'intellectualProperty',
  'liability',
  'termination',
  'contact',
] as const;

const REFUND_SECTIONS = [
  'scope',
  'delivery',
  'cancellation',
  'refunds',
  'planChanges',
  'consumerRights',
] as const;

const SECTION_KEYS: Record<LegalDocumentKind, readonly string[]> = {
  privacy: PRIVACY_SECTIONS,
  terms: TERMS_SECTIONS,
  refund: REFUND_SECTIONS,
};

export async function legalMetadata(
  locale: string,
  kind: LegalDocumentKind,
): Promise<Metadata> {
  const safeLocale = resolveSeoLocale(locale);
  const t = await getTranslations({ locale: safeLocale, namespace: `legal.${kind}` });
  const shell = await getTranslations({ locale: safeLocale, namespace: 'shell' });
  const title = `${t('title')} — ${shell('brandName')}`;
  const description = t('subtitle');
  const origin = getSiteOrigin();
  const path = LEGAL_PATHS[kind];
  return {
    title,
    description,
    alternates: buildLocaleAlternates(safeLocale, path, origin),
    openGraph: {
      title,
      description,
      url: `${origin}/${safeLocale}${path}`,
    },
  };
}

export async function LegalPage({ kind }: { kind: LegalDocumentKind }) {
  const [t, legal, market, shell] = await Promise.all([
    getTranslations(`legal.${kind}`),
    getTranslations('legal'),
    getTranslations('market'),
    getTranslations('shell'),
  ]);

  const sectionKeys = SECTION_KEYS[kind];
  const siblingDocs = (
    [
      { doc: 'privacy', href: '/privacy', label: legal('privacy.title') },
      { doc: 'terms', href: '/terms', label: legal('terms.title') },
      { doc: 'refund', href: '/refund-policy', label: legal('refund.title') },
    ] as const
  ).filter((item) => item.doc !== kind);

  return (
    <main id="main" className="container legal-page">
      <ScrollToTop />
      <article className="legal-doc">
        <header className="legal-header">
          <p className="eyebrow">{legal('eyebrow')}</p>
          <h1>{t('title')}</h1>
          <p className="hero-intro">{t('subtitle')}</p>
          <p className="legal-updated">{legal('effectiveDate')}</p>
        </header>

        <div className="legal-sections">
          {sectionKeys.map((key) => (
            <section
              key={key}
              aria-labelledby={`legal-${kind}-${key}`}
              className="seller-card legal-section"
            >
              <h2 id={`legal-${kind}-${key}`}>{t(`sections.${key}.heading`)}</h2>
              <p>{t(`sections.${key}.body`)}</p>
            </section>
          ))}

          <section
            aria-labelledby={`legal-${kind}-contact-strip`}
            className="seller-card legal-section legal-contact-card"
          >
            <h2 id={`legal-${kind}-contact-strip`}>{legal('contactHeading')}</h2>
            <p>{legal('contactBody')}</p>
            <div className="legal-contact-meta">
              <a href="mailto:support@raketna.com" className="text-link">
                support@raketna.com
              </a>
              <CopyEmailButton
                email="support@raketna.com"
                label={shell('copyEmail')}
                copiedLabel={shell('emailCopied')}
                ariaLabel={shell('copyEmailAria')}
                compact
              />
              <span>{legal('location')}</span>
              <span>{legal('responseTime')}</span>
            </div>
          </section>
        </div>

        <footer className="legal-footer-actions">
          <Button asChild variant="primary">
            <Link href="/">
              {market('back')}
            </Link>
          </Button>
          {siblingDocs.map((item) => (
            <Button key={item.doc} asChild variant="secondary">
              <Link href={item.href}>
                {item.label}
              </Link>
            </Button>
          ))}
          {kind === 'privacy' ? (
            <Button asChild variant="secondary">
              <Link href="/account#account-deletion" prefetch={false}>
                {legal('goToDeletion')}
              </Link>
            </Button>
          ) : (
            <Button asChild variant="secondary">
              <Link href="/plans">
                {legal('viewPlans')}
              </Link>
            </Button>
          )}
        </footer>
      </article>
    </main>
  );
}

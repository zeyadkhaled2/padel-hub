import { Button } from '@/components/ui/button';
import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { MessageCircle } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { CopyEmailButton } from '@/components/ui/copy-email-button';
import { FeedbackGroupCard } from '@/components/ui/feedback-group-card';
import { SocialLinks } from '@/components/ui/social-links';
import {
  buildSupportContactApiHref,
  isSupportWhatsAppConfigured,
} from '@/features/legal/support-whatsapp';
import { HowItWorksSection } from '@/components/sections/how-it-works-section';
import { FeaturesSection } from '@/components/sections/features-section';
import { FaqSection } from '@/components/sections/faq-section';
import {
  buildFaqJsonLd,
  buildLocaleAlternates,
  getSiteOrigin,
  resolveSeoLocale,
  serializeJsonLd,
} from '@/lib/seo';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const safeLocale = resolveSeoLocale(locale);
  const [t, shell] = await Promise.all([
    getTranslations({ locale: safeLocale, namespace: 'market' }),
    getTranslations({ locale: safeLocale, namespace: 'shell' }),
  ]);
  const title = `${t('aboutMetaTitle')} — ${shell('brandName')}`;
  const description = t('aboutMetaDescription');
  const origin = getSiteOrigin();

  return {
    title,
    description,
    alternates: buildLocaleAlternates(safeLocale, '/about', origin),
    openGraph: {
      title,
      description,
      url: `${origin}/${safeLocale}/about`,
    },
  };
}

export default async function AboutPage() {
  const [rawLocale, t, b, shell, faq, rewards] = await Promise.all([
    getLocale(),
    getTranslations('market'),
    getTranslations('buyer'),
    getTranslations('shell'),
    getTranslations('marketing.faq'),
    getTranslations('rewards'),
  ]);
  const safeLocale = resolveSeoLocale(rawLocale);
  const hasWhatsApp = isSupportWhatsAppConfigured();

  const faqJsonLd = buildFaqJsonLd([
    { question: faq('q1'), answer: faq('a1') },
    { question: faq('q2'), answer: faq('a2') },
    { question: faq('q3'), answer: faq('a3') },
    { question: faq('q4'), answer: b('availabilityAnswer') },
  ]);

  return (
    <main id="main" className="container detail-page about-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />
      <h1>{t('aboutTitle')}</h1>
      <p className="hero-intro">{t('aboutIntro')}</p>

      <HowItWorksSection showHeader={false} />

      <FeaturesSection />

      <section
        id="safety-tips"
        aria-labelledby="about-safety-heading"
        className="seller-card"
      >
        <h2 id="about-safety-heading">{b('safetyHeading')}</h2>
        <ul className="detail-safety-list">
          <li>{b('safetyTip1')}</li>
          <li>{b('safetyTip2')}</li>
          <li>{b('safetyTip3')}</li>
        </ul>
        <p className="field-hint">{b('safety')}</p>
      </section>

      <section
        id="rewards"
        aria-labelledby="about-rewards-heading"
        className="seller-card"
      >
        <h2 id="about-rewards-heading">{rewards('welcomeTitle')}</h2>
        <p className="field-hint">{rewards('welcomeBody')}</p>
        <div className="photo-upload-actions">
          <Button asChild variant="secondary">
            <Link href="/community?tab=rewards">
              {shell('rewards')}
            </Link>
          </Button>
        </div>
      </section>

      <FaqSection />

      <section
        id="support"
        aria-labelledby="support-heading"
        className="seller-card"
      >
        <h2 id="support-heading">{t('supportHeading')}</h2>
        <p className="field-hint">{t('supportBody')}</p>

        <dl className="support-details-list">
          <div className="support-detail-row">
            <dt>{t('supportOperatorLabel')}</dt>
            <dd>{t('supportOperatorValue')}</dd>
          </div>
          <div className="support-detail-row">
            <dt>{t('supportEmailLabel')}</dt>
            <dd>
              <a href="mailto:support@raketna.com" className="text-link">
                support@raketna.com
              </a>
            </dd>
          </div>
          <div className="support-detail-row">
            <dt>{t('supportLocationLabel')}</dt>
            <dd>{t('supportLocationValue')}</dd>
          </div>
          <div className="support-detail-row">
            <dt>{t('supportResponseLabel')}</dt>
            <dd>{t('supportResponseValue')}</dd>
          </div>
        </dl>

        <div className="photo-upload-actions">
          {hasWhatsApp && (
            <Button asChild variant="primary">
              <a
                href={buildSupportContactApiHref('general', safeLocale)}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle size={16} aria-hidden />
                <span>{t('supportWhatsAppCta')}</span>
              </a>
            </Button>
          )}
          <Button asChild variant="secondary">
            <a href="mailto:support@raketna.com">
              {t('supportEmailCta')}
            </a>
          </Button>
          <CopyEmailButton
            email="support@raketna.com"
            label={shell('copyEmail')}
            copiedLabel={shell('emailCopied')}
            ariaLabel={shell('copyEmailAria')}
          />
        </div>

        <SocialLinks variant="buttons" showHandles />

        <FeedbackGroupCard />
      </section>

      <section
        id="open-source-notices"
        aria-labelledby="open-source-notices-heading"
        className="seller-card"
      >
        <h2 id="open-source-notices-heading">{t('openSourceHeading')}</h2>
        <p className="field-hint">{t('openSourceLibheifBody')}</p>
        <div className="photo-upload-actions">
          <Button asChild variant="secondary">
            <a href="/licenses/libheif-js-NOTICE.txt">
              {t('openSourceNoticeLink')}
            </a>
          </Button>
          <Button asChild variant="secondary">
            <a href="/licenses/libheif-js-LICENSE.txt">
              {t('openSourceLicenseLink')}
            </a>
          </Button>
        </div>
      </section>

      <div className="about-footer-actions">
        <Button asChild variant="secondary" className="about-back-btn">
          <Link href="/">
            {t('back')}
          </Link>
        </Button>
      </div>
    </main>
  );
}

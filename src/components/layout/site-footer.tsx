import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { BrandLogo } from './brand-logo';
import { GooglePlaySoonBadge, SocialLinks } from '@/components/ui/social-links';

export async function SiteFooter() {
  const t = await getTranslations('shell');

  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-brand-block">
          <BrandLogo label={t('brandName')} />
          <p className="footer-tagline">{t('footerTagline')}</p>
          <p className="footer-trust-pill">{t('footerSafetyNote')}</p>
          <div className="footer-social-row">
            <SocialLinks variant="footer" />
            <GooglePlaySoonBadge />
          </div>
        </div>

        <div className="footer-meta-block">
          <div className="footer-links">
            <Link href="/">{t('explore')}</Link>
            <Link href="/community">{t('community')}</Link>
            <Link href="/community?tab=rewards">{t('rewards')}</Link>
            <Link href="/about">{t('how')}</Link>
            <Link href="/plans">{t('plans')}</Link>
            <Link href="/about#safety-tips">{t('safetyTips')}</Link>
            <Link href="/about#support">{t('support')}</Link>
          </div>
          <div className="footer-legal-row">
            <div className="footer-legal-links">
              <Link href="/privacy">{t('privacy')}</Link>
              <Link href="/terms">{t('terms')}</Link>
              <Link href="/refund-policy">{t('refundPolicy')}</Link>
              <Link href="/about#open-source-notices">{t('openSourceNotices')}</Link>
            </div>
            <span className="footer-signoff">{t('copyright')}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

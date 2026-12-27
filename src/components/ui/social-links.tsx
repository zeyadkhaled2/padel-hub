import { getTranslations } from 'next-intl/server';

export const RAKETNA_SOCIAL_LINKS = {
  instagram: 'https://www.instagram.com/raketnapadel/',
  tiktok: 'https://www.tiktok.com/@raketnapadel',
} as const;

export function InstagramIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

export function TikTokIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.75a8.18 8.18 0 0 0 4.76 1.52V6.84a4.84 4.84 0 0 1-1-.15z" />
    </svg>
  );
}

export async function SocialLinks({
  variant = 'footer',
  showHandles = false,
}: {
  variant?: 'footer' | 'buttons';
  showHandles?: boolean;
}) {
  const t = await getTranslations('shell');
  const linkClass = variant === 'buttons' ? 'button secondary' : 'footer-social-link';

  return (
    <div className={variant === 'buttons' ? 'about-social-links' : 'footer-social-links'}>
      <a
        href={RAKETNA_SOCIAL_LINKS.instagram}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('instagramAria')}
        className={linkClass}
      >
        <InstagramIcon size={16} />
        <span>{showHandles ? `${t('instagramLabel')} (@raketnapadel)` : t('instagramLabel')}</span>
      </a>
      <a
        href={RAKETNA_SOCIAL_LINKS.tiktok}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('tiktokAria')}
        className={linkClass}
      >
        <TikTokIcon size={16} />
        <span>{showHandles ? `${t('tiktokLabel')} (@raketnapadel)` : t('tiktokLabel')}</span>
      </a>
    </div>
  );
}

export function GooglePlayIcon({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3.61 1.814L13.793 12 3.61 22.186a1.76 1.76 0 0 1-.41-1.132V2.946c0-.427.152-.826.41-1.132z"
        fill="#4285F4"
      />
      <path
        d="M17.204 8.589L13.793 12l3.411 3.411 3.854-2.192c.784-.446.784-1.992 0-2.438l-3.854-2.192z"
        fill="#FBBC05"
      />
      <path
        d="M3.61 22.186L13.793 12l3.411 3.411-12.164 6.918c-.553.314-1.08.234-1.43-.143z"
        fill="#EA4335"
      />
      <path
        d="M3.61 1.814c.35-.377.877-.457 1.43-.143l12.164 6.918L13.793 12 3.61 1.814z"
        fill="#34A853"
      />
    </svg>
  );
}

export function AppleIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
    </svg>
  );
}

export async function AppStoreSoonBadges() {
  const t = await getTranslations('shell');

  return (
    <div className="footer-store-badges">
      <div
        className="footer-store-badge"
        role="note"
        aria-label={`${t('googlePlayEyebrow')} ${t('googlePlayTitle')}`}
      >
        <GooglePlayIcon size={22} />
        <div className="footer-store-badge-copy">
          <span className="footer-store-badge-eyebrow">{t('googlePlayEyebrow')}</span>
          <span className="footer-store-badge-title" dir="ltr">
            {t('googlePlayTitle')}
          </span>
        </div>
      </div>

      <div
        className="footer-store-badge"
        role="note"
        aria-label={`${t('appStoreEyebrow')} ${t('appStoreTitle')}`}
      >
        <AppleIcon size={22} />
        <div className="footer-store-badge-copy">
          <span className="footer-store-badge-eyebrow">{t('appStoreEyebrow')}</span>
          <span className="footer-store-badge-title" dir="ltr">
            {t('appStoreTitle')}
          </span>
        </div>
      </div>
    </div>
  );
}

export const GooglePlaySoonBadge = AppStoreSoonBadges;

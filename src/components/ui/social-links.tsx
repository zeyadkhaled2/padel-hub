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

export async function GooglePlaySoonBadge() {
  const t = await getTranslations('shell');

  return (
    <div className="footer-store-badge" role="note" aria-label={`${t('googlePlayEyebrow')} ${t('googlePlayTitle')}`}>
      <GooglePlayIcon size={20} />
      <div className="footer-store-badge-copy">
        <span className="footer-store-badge-eyebrow">{t('googlePlayEyebrow')}</span>
        <span className="footer-store-badge-title" dir="ltr">
          {t('googlePlayTitle')}
        </span>
      </div>
    </div>
  );
}

import { getTranslations } from 'next-intl/server';

export const RAKETNA_SOCIAL_LINKS = {
  instagram: 'https://www.instagram.com/ziadontech/',
  tiktok: 'https://www.tiktok.com/@ziadontech',
} as const;

export function InstagramIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="raketna-ig-grad-1" cx="30%" cy="107%" r="135%">
          <stop offset="0%" stopColor="#FDF497" />
          <stop offset="5%" stopColor="#FDF497" />
          <stop offset="45%" stopColor="#FD5949" />
          <stop offset="60%" stopColor="#D6249F" />
          <stop offset="90%" stopColor="#285AEB" />
        </radialGradient>
      </defs>
      <rect width="22" height="22" x="1" y="1" rx="6" fill="url(#raketna-ig-grad-1)" />
      <rect
        x="5.4"
        y="5.4"
        width="13.2"
        height="13.2"
        rx="3.8"
        stroke="#FFFFFF"
        strokeWidth="1.75"
      />
      <circle cx="12" cy="12" r="3.15" stroke="#FFFFFF" strokeWidth="1.75" />
      <circle cx="15.8" cy="8.2" r="0.95" fill="#FFFFFF" />
    </svg>
  );
}

export function TikTokIcon({ size = 22 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect width="22" height="22" x="1" y="1" rx="6" fill="#010101" />
      <path
        d="M16.92 8.23a3.6 3.6 0 0 1-2.82-3.17V4.7h-2.58v10.22a2.16 2.16 0 1 1-1.56-2.08v-2.6a4.74 4.74 0 1 0 4.14 4.7v-5.2a6.12 6.12 0 0 0 3.56 1.14V8.34a3.6 3.6 0 0 1-.74-.11z"
        fill="#25F4EE"
        transform="translate(-0.55 -0.45)"
      />
      <path
        d="M16.92 8.23a3.6 3.6 0 0 1-2.82-3.17V4.7h-2.58v10.22a2.16 2.16 0 1 1-1.56-2.08v-2.6a4.74 4.74 0 1 0 4.14 4.7v-5.2a6.12 6.12 0 0 0 3.56 1.14V8.34a3.6 3.6 0 0 1-.74-.11z"
        fill="#FE2C55"
        transform="translate(0.55 0.45)"
      />
      <path
        d="M16.92 8.23a3.6 3.6 0 0 1-2.82-3.17V4.7h-2.58v10.22a2.16 2.16 0 1 1-1.56-2.08v-2.6a4.74 4.74 0 1 0 4.14 4.7v-5.2a6.12 6.12 0 0 0 3.56 1.14V8.34a3.6 3.6 0 0 1-.74-.11z"
        fill="#FFFFFF"
      />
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
  const iconOnly = variant === 'footer' && !showHandles;
  const linkClass =
    variant === 'buttons'
      ? 'button secondary'
      : iconOnly
        ? 'footer-social-link is-icon-only'
        : 'footer-social-link';
  const iconSize = iconOnly ? 24 : 20;

  return (
    <div className={variant === 'buttons' ? 'about-social-links' : 'footer-social-links'}>
      <a
        href={RAKETNA_SOCIAL_LINKS.instagram}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('instagramAria')}
        title={t('instagramLabel')}
        className={linkClass}
      >
        <InstagramIcon size={iconSize} />
        {!iconOnly && (
          <span>{showHandles ? `${t('instagramLabel')} (@ziadontech)` : t('instagramLabel')}</span>
        )}
      </a>
      <a
        href={RAKETNA_SOCIAL_LINKS.tiktok}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('tiktokAria')}
        title={t('tiktokLabel')}
        className={linkClass}
      >
        <TikTokIcon size={iconSize} />
        {!iconOnly && (
          <span>{showHandles ? `${t('tiktokLabel')} (@ziadontech)` : t('tiktokLabel')}</span>
        )}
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

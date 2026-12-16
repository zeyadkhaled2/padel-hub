'use client';

import { Button } from '@/components/ui/button';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Heart } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { formatAmount } from '@/lib/format';
import { toggleProfileLike } from './actions';

export function LikeProfileButton({
  publicId,
  username,
  initialLikesCount,
  initialLiked,
  isOwnProfile,
  isAuthenticated,
}: {
  publicId: string;
  username: string;
  initialLikesCount: number;
  initialLiked: boolean;
  isOwnProfile: boolean;
  isAuthenticated: boolean;
}) {
  const t = useTranslations('publicProfile');
  const locale = useLocale();
  const router = useRouter();
  const [liked, setLiked] = useState(initialLiked);
  const [likesCount, setLikesCount] = useState(initialLikesCount);
  const [errorKey, setErrorKey] = useState<'likeRateLimited' | 'likeUnavailable' | null>(null);
  const [isPending, startTransition] = useTransition();

  const formattedCount = formatAmount(likesCount, locale);
  const countLabel = t('likesCount', { count: likesCount, formatted: formattedCount });

  if (isOwnProfile) {
    return (
      <div className="profile-like-wrap">
        <span className="profile-like-pill is-readonly" aria-label={countLabel}>
          <Heart size={16} aria-hidden />
          <span className="profile-like-count">{countLabel}</span>
        </span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="profile-like-wrap">
        <Button asChild variant="secondary" className="profile-like-btn">
          <Link href="/auth/signin">
            <Heart size={16} aria-hidden />
            <span>{t('likeAction')}</span>
            <span className="profile-like-count-badge" dir="ltr">
              {formattedCount}
            </span>
            <span className="sr-only">
              {' '}
              — {t('likeSignInAria', { username, count: formattedCount })}
            </span>
          </Link>
        </Button>
      </div>
    );
  }

  function handleToggle() {
    if (isPending) return;
    setErrorKey(null);
    const prevLiked = liked;
    const prevCount = likesCount;
    const optimisticLiked = !prevLiked;
    const optimisticCount = Math.max(0, prevCount + (optimisticLiked ? 1 : -1));

    setLiked(optimisticLiked);
    setLikesCount(optimisticCount);

    startTransition(async () => {
      try {
        const res = await toggleProfileLike(locale, publicId, username);
        if (!res.ok) {
          setLiked(prevLiked);
          setLikesCount(prevCount);
          if (res.reason === 'session') {
            router.push(`/${locale}/auth/signin`);
            return;
          }
          setErrorKey(res.reason === 'rateLimited' ? 'likeRateLimited' : 'likeUnavailable');
          return;
        }
        setLiked(res.liked);
        setLikesCount(res.likesCount);
      } catch {
        setLiked(prevLiked);
        setLikesCount(prevCount);
        setErrorKey('likeUnavailable');
      }
    });
  }

  return (
    <div className="profile-like-wrap">
      <Button variant="secondary" className={`profile-like-btn${liked ? ' is-liked' : ''}`}
        type="button"
        aria-pressed={liked}
        disabled={isPending}
        onClick={handleToggle}
      >
        <Heart size={16} aria-hidden className={liked ? 'is-filled' : undefined} />
        <span>{t(liked ? 'likedAction' : 'likeAction')}</span>
        <span className="profile-like-count-badge" dir="ltr">
          {formattedCount}
        </span>
      </Button>
      {errorKey && (
        <p role="status" aria-live="polite" className="field-error profile-like-error">
          {t(errorKey)}
        </p>
      )}
    </div>
  );
}

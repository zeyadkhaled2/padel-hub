import type { ReactNode } from 'react';
import { getAvatarPresetSrc } from '@/lib/avatars';

export interface SellerAvatarProps {
  avatarPreset?: string | null;
  displayName?: string | null;
  fallback?: ReactNode;
  size: number;
  className?: string;
  priority?: boolean;
  decorative?: boolean;
}

export function SellerAvatar({
  avatarPreset,
  displayName,
  fallback,
  size,
  className = 'avatar',
  priority = false,
  decorative = true,
}: SellerAvatarProps) {
  const src = getAvatarPresetSrc(avatarPreset);
  const initial = displayName?.trim().charAt(0).toUpperCase() || '@';

  return (
    <span className={className} aria-hidden={decorative || undefined}>
      {src ? (
        // Static CDN-cached SVG from /public/avatars/v1/ needs no Next.js raster optimization.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : undefined}
          decoding="async"
          draggable={false}
          className="avatar-img"
        />
      ) : (
        (fallback ?? initial)
      )}
    </span>
  );
}

interface SkeletonPhotoIconProps {
  size?: number;
}

export function SkeletonPhotoIcon({ size = 40 }: SkeletonPhotoIconProps) {
  return (
    <svg
      className="skeleton-photo-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="3"
        y="4.5"
        width="18"
        height="15"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle cx="8.75" cy="9.5" r="1.6" fill="currentColor" />
      <path
        d="M4.5 17L9.2 12.6C9.6 12.22 10.22 12.24 10.6 12.64L13.1 15.25L15.15 13.3C15.54 12.93 16.15 12.94 16.53 13.32L19.5 16.3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

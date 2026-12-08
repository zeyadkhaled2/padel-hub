export function FoundingBusinessBadgeSvg() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="plan-badge-svg"
    >
      <path
        d="M10 1.75L16.5 4.4V9.75C16.5 13.72 13.72 17.02 10 18.25C6.28 17.02 3.5 13.72 3.5 9.75V4.4L10 1.75Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M10 5.35L11.2 8.15L14 9.35L11.2 10.55L10 13.35L8.8 10.55L6 9.35L8.8 8.15L10 5.35Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function FoundingCoachBadgeSvg() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="plan-badge-svg"
    >
      <path
        d="M10 1.75L16.5 4.4V9.75C16.5 13.72 13.72 17.02 10 18.25C6.28 17.02 3.5 13.72 3.5 9.75V4.4L10 1.75Z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <ellipse cx="10" cy="8.1" rx="2.75" ry="3.25" fill="currentColor" />
      <circle cx="9.1" cy="7.3" r="0.48" fill="var(--surface)" />
      <circle cx="10.9" cy="7.3" r="0.48" fill="var(--surface)" />
      <circle cx="10" cy="8.9" r="0.48" fill="var(--surface)" />
      <path
        d="M10 11.25V14.35"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function VerifiedShopBadgeSvg({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="plan-badge-svg"
    >
      <path
        d="M12 1.6L14.55 3.55L17.75 3.3L18.85 6.3L21.65 7.8L21.05 10.95L22.55 13.75L20.4 16.2L20.35 19.4L17.2 20.2L15.3 22.8L12 21.8L8.7 22.8L6.8 20.2L3.65 19.4L3.6 16.2L1.45 13.75L2.95 10.95L2.35 7.8L5.15 6.3L6.25 3.3L9.45 3.55L12 1.6Z"
        fill="currentColor"
      />
      <g transform="translate(4.04 4.16) scale(0.245)">
        <path
          fill="var(--accent-text)"
          fillRule="evenodd"
          clipRule="evenodd"
          d="M10 8 H35.5 C47.5 8 54 14 54 23.5 C54 33 47.5 39 35.5 39 H21.5 V56 H10 V8 Z M21.5 18 V29 H34 C38.8 29 41.5 27 41.5 23.5 C41.5 20 38.8 18 34 18 H21.5 Z"
        />
        <path
          fill="var(--accent-text)"
          fillOpacity="0.78"
          d="M35 42.5 L47.2 42.5 L55 56 H42.8 Z"
        />
      </g>
    </svg>
  );
}

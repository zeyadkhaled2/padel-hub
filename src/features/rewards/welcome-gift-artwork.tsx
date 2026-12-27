'use client';

import { useId } from 'react';

/**
 * Approved Raketna Welcome Gift inline SVG artwork, reproduced verbatim from
 * Raketna-Welcome.html with scoped <defs> IDs to prevent DOM ID collisions.
 */
export function WelcomeGiftArtwork({ className }: { className?: string }) {
  const rawId = useId();
  const p = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const id = (name: string) => `wg-${p}-${name}`;

  return (
    <svg
      className={className}
      viewBox="0 0 384 250"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={id('a')} x2=".8" y2="1">
          <stop offset="0" stopColor="#28364e" />
          <stop offset="0.5" stopColor="#151e31" />
          <stop offset="1" stopColor="#0b101d" />
        </linearGradient>
        <linearGradient id={id('b')} x2="1" y2=".3">
          <stop offset="0" stopColor="#111b2f" />
          <stop offset="0.5" stopColor="#050814" />
          <stop offset="1" stopColor="#19243b" />
        </linearGradient>
        <linearGradient id={id('lid')} x2=".6" y2=".9">
          <stop offset="0" stopColor="#4c5c77" />
          <stop offset="0.5" stopColor="#28344c" />
          <stop offset="1" stopColor="#141d32" />
        </linearGradient>
        <linearGradient id={id('band')}>
          <stop offset="0" stopColor="#142db0" />
          <stop offset="0.25" stopColor="#245bff" />
          <stop offset="0.5" stopColor="#699aff" />
          <stop offset="0.75" stopColor="#3e75ff" />
          <stop offset="1" stopColor="#183dcb" />
        </linearGradient>
        <linearGradient id={id('blue')} x1=".12" y1=".14" x2=".94" y2=".85">
          <stop offset="0" stopColor="#092795" />
          <stop offset="0.2" stopColor="#386cff" />
          <stop offset="0.4" stopColor="#9bbcfa" />
          <stop offset="0.6" stopColor="#427bff" />
          <stop offset="0.8" stopColor="#1c40e4" />
          <stop offset="1" stopColor="#0b1e80" />
        </linearGradient>
        <linearGradient id={id('left')} x1=".04" y1=".4" x2=".88" y2=".08">
          <stop offset="0" stopColor="#152889" />
          <stop offset="0.25" stopColor="#3d73ff" />
          <stop offset="0.5" stopColor="#98c9ff" />
          <stop offset="0.75" stopColor="#3974ff" />
          <stop offset="1" stopColor="#182fa8" />
        </linearGradient>
        <linearGradient id={id('right')} x1=".05" y1=".15" x2="1" y2=".55">
          <stop offset="0" stopColor="#0c2998" />
          <stop offset="0.25" stopColor="#2662f9" />
          <stop offset="0.5" stopColor="#98c5ff" />
          <stop offset="0.75" stopColor="#3464f6" />
          <stop offset="1" stopColor="#142f95" />
        </linearGradient>
        <linearGradient id={id('inner')} x2=".3" y2="1">
          <stop offset="0" stopColor="#071c6e" />
          <stop offset="0.5" stopColor="#223eda" />
          <stop offset="1" stopColor="#071a60" />
        </linearGradient>
        <linearGradient id={id('foil')} x2=".72" y2="1">
          <stop offset="0" stopColor="#8199c7" />
          <stop offset="0.25" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#bcd3fa" />
          <stop offset="0.75" stopColor="#ffffff" />
          <stop offset="1" stopColor="#7e91b5" />
        </linearGradient>
        <filter id={id('blur')} x="-50%" y="-200%" width="200%" height="500%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter id={id('grain')}>
          <feTurbulence type="fractalNoise" baseFrequency=".84" numOctaves={3} stitchTiles="stitch" />
        </filter>
        <radialGradient id={id('ball')} cx=".32" cy=".24" r=".8">
          <stop stopColor="#fbffae" />
          <stop offset=".36" stopColor="#e4ef47" />
          <stop offset=".68" stopColor="#afc315" />
          <stop offset=".9" stopColor="#707c0e" />
          <stop offset="1" stopColor="#414c14" />
        </radialGradient>
        <clipPath id={id('felt')}>
          <circle r="24" />
        </clipPath>
        <clipPath id={id('grainBox')}>
          <path d="M100 93L176 65L290 84V110L286 112V193L211 228L104 204V119L100 118Z" />
        </clipPath>
      </defs>

      <ellipse cx="190" cy="213" rx="132" ry="16" filter={`url(#${id('blur')})`} fill="#02050c" opacity=".85" />
      <path d="M104 111L211 133V228L105 204Z" fill={`url(#${id('a')})`} stroke="#465877" strokeWidth=".65" />
      <path d="M211 133L286 102V193L211 228Z" fill={`url(#${id('b')})`} stroke="#263651" />
      <path d="M104 117L211 139L286 108V117L211 149L104 126Z" fill="#040819" opacity=".78" filter={`url(#${id('blur')})`} />
      <path d="M100 93L176 65L290 84L211 115Z" fill={`url(#${id('lid')})`} stroke="#7185a7" strokeWidth=".8" />
      <path d="M100 93L211 115V140L100 118Z" fill={`url(#${id('a')})`} stroke="#566888" strokeWidth=".7" />
      <path d="M211 115L290 84V109L211 140Z" fill={`url(#${id('b')})`} stroke="#425371" strokeWidth=".65" />
      <path d="M211 115V227" stroke="#627390" strokeWidth=".7" />
      <g clipPath={`url(#${id('grainBox')})`} opacity=".09">
        <rect x="92" y="60" width="210" height="175" filter={`url(#${id('grain')})`} />
      </g>
      <path d="M132 110L154 115V215L132 210Z" fill="#060d24" opacity=".6" />
      <path d="M128 122L150 127V214L128 209Z" fill={`url(#${id('band')})`} />
      <path d="M128 123L150 127V135L128 131Z" fill="#001259" opacity=".5" />
      <path d="M126 98L148 102V128L126 123Z" fill={`url(#${id('band')})`} stroke="#7ea4ff" strokeWidth=".45" />
      <path d="M126 98L204 70L226 73L148 103Z" fill={`url(#${id('blue')})`} />
      <path d="M242 128L258 121V206L242 214Z" fill={`url(#${id('inner')})`} />
      <path d="M242 103L259 96V122L242 128Z" fill={`url(#${id('band')})`} />
      <path d="M242 103L130 82L147 76L259 96Z" fill={`url(#${id('blue')})`} />
      <path d="M100 93L211 115L290 84" stroke="#c9deff" opacity=".55" />
      <g transform="matrix(.52 .11 0 .52 164 151)">
        <path
          fill={`url(#${id('foil')})`}
          fillRule="evenodd"
          d="M10 8 H35.5 C47.5 8 54 14 54 23.5 C54 33 47.5 39 35.5 39 H21.5 V56 H10 V8 Z M21.5 18 V29 H34 C38.8 29 41.5 27 41.5 23.5 C41.5 20 38.8 18 34 18 H21.5 Z"
        />
        <path fill="#608fff" d="M35 42.5L47.2 42.5L55 56H42.8Z" />
      </g>
      <ellipse cx="184" cy="84" rx="56" ry="8" filter={`url(#${id('blur')})`} fill="#000823" />
      <path d="M187 79C160 69 134 85 116 82L125 93L116 99Q163 99 182 85Z" fill={`url(#${id('blue')})`} />
      <path d="M180 80Q209 72 236 84L223 86L228 95Q204 85 176 89Z" fill={`url(#${id('right')})`} />
      <path d="M181 76C163 37 153 28 129 40C100 55 124 92 180 84Z" fill={`url(#${id('left')})`} stroke="#7aa9ff" strokeWidth=".6" />
      <path d="M176 81C150 53 123 49 124 63C125 78 151 84 176 81Z" fill={`url(#${id('inner')})`} stroke="#83a9ff" strokeWidth=".7" />
      <path d="M183 76C193 55 217 16 241 38C268 64 220 84 184 85Z" fill={`url(#${id('right')})`} stroke="#85b2ff" strokeWidth=".8" />
      <path d="M191 80C207 59 244 39 242 54Q240 72 191 80Z" fill={`url(#${id('inner')})`} stroke="#a6ccff" strokeWidth=".75" />
      <path d="M171 72Q182 65 193 72L192 87Q180 91 171 86Z" fill={`url(#${id('band')})`} stroke="#78abfc" strokeWidth=".55" />
      <ellipse cx="101" cy="218" rx="32" ry="6" fill="black" filter={`url(#${id('blur')})`} />
      <g transform="translate(98 193) rotate(-36)" clipPath={`url(#${id('felt')})`}>
        <circle r="24" fill={`url(#${id('ball')})`} />
        <path d="M-23 -12C7 -9 -16 19 10 24M-8 -23C22 -19 -4 10 24 11" stroke="#fffde1" strokeWidth="2.5" opacity=".88" />
        <rect x="-25" y="-25" width="50" height="50" filter={`url(#${id('grain')})`} opacity=".34" />
      </g>
    </svg>
  );
}

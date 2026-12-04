import React from 'react';

/**
 * Bespoke HridyaVayu (हृदयवायु — Heart + Breath) Brand Emblem.
 * Unites stylized twin lungs forming a subtle heart crest with an active
 * respiratory airflow & ECG pulse waveform inside an emerald-teal squircle.
 */
export function HridyaVayuLogo({ size = 40, className = '' }) {
  const uid = React.useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`hv-bg-${uid}`} x1="4" y1="2" x2="44" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#083d38" />
          <stop offset="55%" stopColor="#0d6960" />
          <stop offset="100%" stopColor="#14a396" />
        </linearGradient>
        <linearGradient id={`hv-glow-${uid}`} x1="12" y1="8" x2="36" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
          <stop offset="100%" stopColor="#ccfbf1" stopOpacity="0.88" />
        </linearGradient>
        <linearGradient id={`hv-pulse-${uid}`} x1="10" y1="28" x2="38" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="50%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#99f6e4" />
        </linearGradient>
      </defs>

      {/* Squircle emblem background */}
      <rect x="2" y="2" width="44" height="44" rx="13" fill={`url(#hv-bg-${uid})`} />
      <rect x="2.75" y="2.75" width="42.5" height="42.5" rx="12.25" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />

      {/* Subtle ambient highlight arc */}
      <path
        d="M11 9.5C15.5 6.8 24 6.2 33 8.8"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Central trachea / airflow stem */}
      <path
        d="M24 10.5V20.5"
        stroke={`url(#hv-glow-${uid})`}
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Left sculpted lung-heart lobe */}
      <path
        d="M22.2 18.2C19.8 14.5 14.3 14.8 12.1 19.2C10.1 23.2 10.5 29.8 13.7 33.4C15.9 35.9 19.7 36.2 21.8 34.1C22.4 33.4 22.7 32.3 22.7 30.8V20.4C22.7 19.5 22.5 18.7 22.2 18.2Z"
        fill="rgba(255,255,255,0.16)"
        stroke={`url(#hv-glow-${uid})`}
        strokeWidth="2.15"
        strokeLinejoin="round"
      />

      {/* Right sculpted lung-heart lobe */}
      <path
        d="M25.8 18.2C28.2 14.5 33.7 14.8 35.9 19.2C37.9 23.2 37.5 29.8 34.3 33.4C32.1 35.9 28.3 36.2 26.2 34.1C25.6 33.4 25.3 32.3 25.3 30.8V20.4C25.3 19.5 25.5 18.7 25.8 18.2Z"
        fill="rgba(255,255,255,0.16)"
        stroke={`url(#hv-glow-${uid})`}
        strokeWidth="2.15"
        strokeLinejoin="round"
      />

      {/* Vital ECG / Breath pulse ribbon across the heart-lung core */}
      <path
        d="M11.5 27.2H18.2L20.8 22.8L23.9 31.2L26.8 25.1L29.1 27.2H36.5"
        stroke={`url(#hv-pulse-${uid})`}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Breath sparkle accent dot */}
      <circle cx="36.2" cy="12.2" r="2" fill="#5eead4" />
    </svg>
  );
}

import React, { useId } from 'react';
import { triggerConfetti } from '../lib/celebrate';

interface AwardsTrophy3DProps {
  size?: 'sm' | 'md' | 'lg';
  interactive?: boolean;
  className?: string;
}

export const AwardsTrophy3D: React.FC<AwardsTrophy3DProps> = ({
  size = 'md',
  interactive = true,
  className = '',
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const dims =
    size === 'sm'
      ? 'w-16 h-16'
      : size === 'lg'
        ? 'w-32 h-32 sm:w-36 sm:h-36'
        : 'w-24 h-24 sm:w-28 sm:h-28';

  const handleCelebrate = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    triggerConfetti({
      particleCount: 55,
      origin: {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      },
      colors: ['#F7D774', '#C6A15B', '#FFF3C4', '#17665E', '#2DD4BF', '#103F3D'],
    });
  };

  return (
    <button
      type="button"
      onClick={handleCelebrate}
      disabled={!interactive}
      aria-label={interactive ? 'Celebrate annual awards' : undefined}
      title={interactive ? 'Tap for golden celebration' : undefined}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${dims} ${
        interactive ? 'cursor-pointer group focus-visible:outline-none' : 'cursor-default'
      } ${className}`}
    >
      {/* Warm golden + teal halo disc (radial CSS gradient, zero blur overhead) */}
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-full opacity-90 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(250, 214, 114, 0.36) 0%, rgba(35, 148, 136, 0.24) 48%, rgba(16, 63, 61, 0) 74%)',
        }}
      />

      {/* Orbital sparkle ring */}
      <div
        aria-hidden="true"
        className="absolute inset-1 rounded-full border border-dashed border-[#F7D774]/35 trophy-orbit-ring pointer-events-none"
      />

      {/* 3D Perspective Trophy Stage */}
      <div className="relative w-full h-full flex items-center justify-center overflow-hidden rounded-full trophy-3d-stage group-hover:scale-105 transition-transform duration-200">
        <svg
          viewBox="0 0 120 120"
          className="w-[88%] h-[88%] drop-shadow-[0_10px_14px_rgba(8,28,27,0.45)]"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            {/* Main sculpted 24k gold metallic gradient */}
            <linearGradient id={`goldBody-${uid}`} x1="20" y1="16" x2="100" y2="96" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF7D1" />
              <stop offset="22%" stopColor="#F8D46B" />
              <stop offset="52%" stopColor="#C89B3C" />
              <stop offset="78%" stopColor="#F5CA5C" />
              <stop offset="100%" stopColor="#8A6118" />
            </linearGradient>

            {/* Bright specular gold ridge */}
            <linearGradient id={`goldBright-${uid}`} x1="34" y1="18" x2="72" y2="80" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="35%" stopColor="#FCE79C" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#C6A15B" stopOpacity="0.2" />
            </linearGradient>

            {/* Deep burnished gold edge */}
            <linearGradient id={`goldDark-${uid}`} x1="60" y1="20" x2="96" y2="108" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#DFB14F" />
              <stop offset="55%" stopColor="#9C7121" />
              <stop offset="100%" stopColor="#6E4C10" />
            </linearGradient>

            {/* Glossy Emerald Teal gem / crest */}
            <linearGradient id={`tealGem-${uid}`} x1="46" y1="28" x2="74" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#5EEAD4" />
              <stop offset="38%" stopColor="#1E8E81" />
              <stop offset="75%" stopColor="#104944" />
              <stop offset="100%" stopColor="#092B29" />
            </linearGradient>

            {/* Dark teal architectural pedestal */}
            <linearGradient id={`tealBase-${uid}`} x1="32" y1="92" x2="88" y2="112" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#269A8D" />
              <stop offset="45%" stopColor="#14524C" />
              <stop offset="100%" stopColor="#0A2B29" />
            </linearGradient>
          </defs>

          {/* Left 3D Handle */}
          <path
            d="M34 30 C18 30, 15 49, 25 58 C30 62, 36 62, 40 60"
            stroke={`url(#goldBody-${uid})`}
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <path
            d="M33 32 C21 32, 19 47, 26 55"
            stroke="#FFF7D1"
            strokeOpacity="0.6"
            strokeWidth="1.4"
            strokeLinecap="round"
          />

          {/* Right 3D Handle */}
          <path
            d="M86 30 C102 30, 105 49, 95 58 C90 62, 84 62, 80 60"
            stroke={`url(#goldDark-${uid})`}
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <path
            d="M87 32 C97 32, 99 47, 92 55"
            stroke="#FCE79C"
            strokeOpacity="0.5"
            strokeWidth="1.4"
            strokeLinecap="round"
          />

          {/* Outer Gold Cup Silhouette */}
          <path
            d="M33 22 H87 L83 52 C81 69, 71 78, 60 79 C49 78, 39 69, 37 52 L33 22 Z"
            fill={`url(#goldBody-${uid})`}
            stroke="#FFF6CE"
            strokeOpacity="0.55"
            strokeWidth="1.2"
          />

          {/* 3D Left-Side Specular Highlight Facet */}
          <path
            d="M38 24 H53 L54 53 C55 66, 58 74, 60 77 C50 75, 42 67, 40 52 L38 24 Z"
            fill={`url(#goldBright-${uid})`}
            opacity="0.72"
          />

          {/* 3D Right-Side Shadow Facet for sculptural depth */}
          <path
            d="M72 23 H86 L82 52 C80 67, 71 76, 61 78 C66 72, 69 63, 70 52 L72 23 Z"
            fill={`url(#goldDark-${uid})`}
            opacity="0.55"
          />

          {/* Top Beveled Rim */}
          <ellipse
            cx="60"
            cy="22"
            rx="28"
            ry="4.8"
            fill={`url(#goldBody-${uid})`}
            stroke="#FFFBEB"
            strokeWidth="1.2"
          />
          <ellipse cx="60" cy="22" rx="22" ry="2.6" fill="#7D5813" opacity="0.65" />

          {/* Shiny Emerald-Teal Crest Medallion */}
          <path
            d="M60 32 L71 38 L69 52 L60 59 L51 52 L49 38 Z"
            fill={`url(#tealGem-${uid})`}
            stroke="#FCE79C"
            strokeWidth="1.8"
          />
          {/* Teal Facet Glint */}
          <path
            d="M60 33.5 L69 38.5 L60 46 L51 38.5 Z"
            fill="#5EEAD4"
            opacity="0.45"
          />
          {/* Inner Golden Star on Teal Crest */}
          <path
            d="M60 38.5 L62.1 42.8 L66.8 43.5 L63.4 46.8 L64.2 51.4 L60 49.2 L55.8 51.4 L56.6 46.8 L53.2 43.5 L57.9 42.8 Z"
            fill="#FFF7D6"
          />

          {/* Teal & Gold Collar Band */}
          <rect x="52" y="77" width="16" height="5" rx="2.5" fill={`url(#tealGem-${uid})`} stroke="#FCE79C" strokeWidth="1" />

          {/* Stem */}
          <path
            d="M55 82 H65 L67 93 H53 Z"
            fill={`url(#goldBody-${uid})`}
          />
          <path d="M56 82 H60 L60.5 93 H54 Z" fill="#FFF7D1" opacity="0.55" />

          {/* Tiered Gold & Emerald-Teal Pedestal */}
          <rect
            x="43"
            y="92"
            width="34"
            height="6"
            rx="2.5"
            fill={`url(#goldBody-${uid})`}
            stroke="#FFF4BF"
            strokeWidth="0.9"
          />
          <rect
            x="35"
            y="98"
            width="50"
            height="12"
            rx="3.5"
            fill={`url(#tealBase-${uid})`}
            stroke="#DFB14F"
            strokeWidth="1.5"
          />
          {/* Engraved Gold Plaque */}
          <rect x="45" y="101.5" width="30" height="5" rx="1.5" fill={`url(#goldBody-${uid})`} />
        </svg>

        {/* Moving diagonal glossy highlight sweep (compositor-only translateX) */}
        <div
          aria-hidden="true"
          className="absolute inset-y-0 -left-10 w-10 bg-gradient-to-r from-transparent via-white/60 to-transparent trophy-shine-sweep pointer-events-none"
        />
      </div>

      {/* Crisp Twinkling Golden & Teal Star Sparks */}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="w-3.5 h-3.5 text-[#FFEFA8] absolute top-1.5 right-2 trophy-sparkle-1 pointer-events-none"
        fill="currentColor"
      >
        <path d="M12 1L14.5 9.5L23 12L14.5 14.5L12 23L9.5 14.5L1 12L9.5 9.5L12 1Z" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="w-3 h-3 text-[#5EEAD4] absolute bottom-3 left-1.5 trophy-sparkle-2 pointer-events-none"
        fill="currentColor"
      >
        <path d="M12 1L14.5 9.5L23 12L14.5 14.5L12 23L9.5 14.5L1 12L9.5 9.5L12 1Z" />
      </svg>
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="w-2.5 h-2.5 text-[#F7D774] absolute top-3 left-2.5 trophy-sparkle-3 pointer-events-none"
        fill="currentColor"
      >
        <path d="M12 1L14.5 9.5L23 12L14.5 14.5L12 23L9.5 14.5L1 12L9.5 9.5L12 1Z" />
      </svg>
    </button>
  );
};

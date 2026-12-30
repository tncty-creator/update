import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Images,
  Link2,
  Maximize2,
  Pencil,
  Plus,
  Quote,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BannerSlide, HostelState, Resident, SyncOutcome } from '../types';
import { uid } from '../lib/constants';
import { selectPersonalizedGreetingBatch, type SelectedGreeting } from '../lib/greetings';
import { Button, Field, Modal, inputCls } from './ui';

const MAX_SLIDE_DATA_URL_LEN = 115000;

async function compressBannerImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load the selected image.'));
    el.src = rawUrl;
  });

  // Preserve the image's exact natural aspect ratio — zero cropping or stretching.
  const attempts: Array<{ maxW: number; maxH: number; quality: number }> = [
    { maxW: 1200, maxH: 900, quality: 0.78 },
    { maxW: 1020, maxH: 780, quality: 0.7 },
    { maxW: 880, maxH: 680, quality: 0.62 },
    { maxW: 760, maxH: 600, quality: 0.56 },
    { maxW: 640, maxH: 520, quality: 0.5 },
    { maxW: 520, maxH: 440, quality: 0.44 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image compression is not available in this browser.');

  for (const step of attempts) {
    const scale = Math.min(
      1,
      step.maxW / Math.max(1, img.width),
      step.maxH / Math.max(1, img.height)
    );
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = '#0D2F2D';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL('image/jpeg', step.quality);
    if (out.length <= MAX_SLIDE_DATA_URL_LEN) {
      return out;
    }
  }

  throw new Error('This image is too detailed to compress safely. Please pick a simpler or smaller photo.');
}

/**
 * Displays any uploaded photo (portrait, square, or wide) with ZERO cropping by pairing
 * a soft, color-matched blurred ambient backdrop behind the crisp full-fit image.
 */
export const FittedSlideImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  ambientBlur?: boolean;
  onError?: () => void;
}> = ({ src, alt, className = '', ambientBlur = false, onError }) => (
  <div className={`relative w-full h-full overflow-hidden bg-[#0E2F2D] ${className}`}>
    {ambientBlur ? (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-55 brightness-[0.62] pointer-events-none select-none transform-gpu"
      />
    ) : (
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-[#0D3331] via-[#13544E] to-[#1D7A6E] opacity-80 pointer-events-none"
      />
    )}
    <div
      aria-hidden="true"
      className="absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/25 pointer-events-none"
    />
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={onError}
      className="relative z-[1] w-full h-full object-contain object-center select-none"
    />
  </div>
);

interface BuiltInSlide {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaLabel?: string;
  ctaTab?: string;
  gradientClass: string;
}

const DEFAULT_FALLBACK_SLIDES: BuiltInSlide[] = [
  {
    id: 'builtin_welcome',
    badge: 'TENACITY Hostel',
    title: 'A New Horizon in Premium Student Living',
    subtitle: 'Quiet study spaces, verified room inventory, and instant receipts right from your phone.',
    gradientClass:
      'from-[#0D3331] via-[#13544E] to-[#1D7A6E]',
  },
  {
    id: 'builtin_payments',
    badge: 'Fast & Verified',
    title: 'Track Rent, Receipts & Payment Plans',
    subtitle: 'Submit Airtel Money, TNM Mpamba, or bank transfer proofs and get verified digital receipts.',
    ctaLabel: 'Pay Rent',
    ctaTab: 'pay',
    gradientClass:
      'from-[#112E3C] via-[#154A59] to-[#17665E]',
  },
  {
    id: 'builtin_checkout',
    badge: 'Smooth Handover',
    title: 'Easy Check-In & Room Checkout',
    subtitle: 'Review your saved room checklist anytime and reserve your space for next semester.',
    ctaLabel: 'Room Checkout',
    ctaTab: 'inventory',
    gradientClass:
      'from-[#163834] via-[#1F4F48] to-[#5C5332]',
  },
];

const QUOTE_GRADIENTS = [
  'from-[#0E3130] via-[#134643] to-[#1D635B]',
  'from-[#102B38] via-[#154251] to-[#1A5A60]',
  'from-[#15332E] via-[#1F4A42] to-[#534A2C]',
];

type CarouselItem =
  | { kind: 'builtin'; id: string; slide: BuiltInSlide; builtinIdx: number }
  | { kind: 'custom'; id: string; slide: BannerSlide }
  | { kind: 'quote'; id: string; greeting: SelectedGreeting; paletteIdx: number };

type SlideshowMode = 'all' | 'photos' | 'quotes';

const SLIDE_TRANSITIONS = [
  'crossDissolve',
  'slideLeftParallax',
  'slideRightParallax',
  'pushUp',
  'pushDown',
  'zoomInKenBurns',
  'zoomOutSettle',
  'flip3DY',
  'flip3DX',
  'cubeSwing',
  'diagonalWipe',
  'irisCircle',
  'curtainSplit',
  'shutterSlice',
  'velvetTilt',
] as const;

type SlideTransitionId = (typeof SLIDE_TRANSITIONS)[number];

function pickRandomSlideTransition(prev?: SlideTransitionId): SlideTransitionId {
  const pool = prev
    ? SLIDE_TRANSITIONS.filter((id) => id !== prev)
    : SLIDE_TRANSITIONS;
  return pool[Math.floor(Math.random() * pool.length)] || 'crossDissolve';
}

export const BannerSlideshow: React.FC<{
  slides: BannerSlide[];
  isAdmin?: boolean;
  hostelName?: string;
  slogan?: string;
  state?: Pick<HostelState, 'cfg' | 'greetings'>;
  role?: 'admin' | 'student';
  resident?: Resident | null;
  onManageSlides?: () => void;
  onManageGreetings?: () => void;
  onNavigateTab?: (tab: string) => void;
  compact?: boolean;
}> = ({
  slides,
  isAdmin = false,
  hostelName = 'TENACITY Hostel',
  slogan,
  state,
  role,
  resident,
  onManageSlides,
  onManageGreetings,
  onNavigateTab,
  compact = false,
}) => {
  const activeCustom = useMemo(
    () =>
      (slides || [])
        .filter((s) => s.active && s.image && s.image.trim().length > 0)
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
    [slides]
  );

  const usingDefaults = activeCustom.length === 0;
  const effectiveRole: 'admin' | 'student' = role || (isAdmin ? 'admin' : 'student');

  const [mode, setMode] = useState<SlideshowMode>('all');
  const [quoteSeed, setQuoteSeed] = useState(0);
  const [index, setIndex] = useState(0);
  const [exitingIndex, setExitingIndex] = useState<number | null>(null);
  const [activeTransition, setActiveTransition] = useState<SlideTransitionId>(() =>
    pickRandomSlideTransition()
  );
  const [transitionTick, setTransitionTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
  const [lightboxSlide, setLightboxSlide] = useState<BannerSlide | null>(null);
  const touchStartX = useRef<number | null>(null);

  const photoItems: CarouselItem[] = useMemo(() => {
    if (usingDefaults) {
      return DEFAULT_FALLBACK_SLIDES.map((slide, builtinIdx) => ({
        kind: 'builtin' as const,
        id: slide.id,
        slide,
        builtinIdx,
      }));
    }
    return activeCustom.map((slide) => ({
      kind: 'custom' as const,
      id: slide.id,
      slide,
    }));
  }, [usingDefaults, activeCustom]);

  // Pure, side-effect-free personalized quotes/verses/campaign messages
  const desiredQuoteCount = mode === 'quotes' ? 4 : Math.max(2, Math.min(3, photoItems.length));
  const quoteBatch: SelectedGreeting[] = useMemo(() => {
    if (!state) return [];
    return selectPersonalizedGreetingBatch({
      state,
      role: effectiveRole,
      resident,
      count: desiredQuoteCount,
      seedOffset: quoteSeed,
    });
  }, [state, effectiveRole, resident, desiredQuoteCount, quoteSeed]);

  const hasQuotes = quoteBatch.length > 0;
  const effectiveMode: SlideshowMode = !hasQuotes && mode === 'quotes' ? 'all' : mode;

  const items: CarouselItem[] = useMemo(() => {
    const quoteItems: CarouselItem[] = quoteBatch.map((greeting, qi) => ({
      kind: 'quote' as const,
      id: `quote_${greeting.message.id}_${qi}`,
      greeting,
      paletteIdx: qi % QUOTE_GRADIENTS.length,
    }));

    if (effectiveMode === 'photos' || quoteItems.length === 0) {
      return photoItems;
    }
    if (effectiveMode === 'quotes') {
      return quoteItems;
    }

    // Interleave photos & quotes so residents experience both seamlessly.
    // Whenever Admin has added custom pictures, ALWAYS lead with Slide 1 photo so residents see
    // Admin-posted pictures right away, followed seamlessly by timely quotes/holiday/exam messages.
    // When using built-in default cards, lead with Holiday / Exam / Opening messages first.
    const firstQuote = quoteBatch[0];
    const leadWithPhase =
      usingDefaults &&
      Boolean(firstQuote) &&
      (firstQuote.phase === 'holiday' ||
        firstQuote.phase === 'exams' ||
        (effectiveRole === 'student' &&
          firstQuote.campaignActive &&
          firstQuote.message.isCampaign));

    const merged: CarouselItem[] = [];
    const maxLen = Math.max(photoItems.length, quoteItems.length);
    for (let i = 0; i < maxLen; i++) {
      if (leadWithPhase) {
        if (i < quoteItems.length) merged.push(quoteItems[i]);
        if (i < photoItems.length) merged.push(photoItems[i]);
      } else {
        if (i < photoItems.length) merged.push(photoItems[i]);
        if (i < quoteItems.length) merged.push(quoteItems[i]);
      }
    }
    return merged;
  }, [photoItems, quoteBatch, effectiveMode, effectiveRole, usingDefaults]);

  const totalSlides = items.length;
  const safeIndex = index < totalSlides ? index : 0;
  const currentItem = items[safeIndex];
  const isCurrentQuote = currentItem?.kind === 'quote';

  useEffect(() => {
    if (index >= totalSlides) {
      setIndex(0);
      setExitingIndex(null);
    }
  }, [index, totalSlides]);

  useEffect(() => {
    if (exitingIndex === null) return;
    const clearTimer = window.setTimeout(() => {
      setExitingIndex(null);
    }, 760);
    return () => window.clearTimeout(clearTimer);
  }, [exitingIndex, transitionTick]);

  const commitSlideIndex = useCallback(
    (nextIdx: number) => {
      if (totalSlides <= 0) return;
      const normalized = ((nextIdx % totalSlides) + totalSlides) % totalSlides;
      if (normalized === safeIndex) return;
      setExitingIndex(safeIndex);
      setActiveTransition((prev) => pickRandomSlideTransition(prev));
      setTransitionTick((t) => t + 1);
      setIndex(normalized);
    },
    [totalSlides, safeIndex]
  );

  // Adaptive auto-advance: give quotes slightly longer comfortable reading time
  useEffect(() => {
    if (paused || totalSlides <= 1) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;
    const delayMs = isCurrentQuote ? 7200 : 5200;
    const timer = window.setTimeout(() => {
      commitSlideIndex(safeIndex + 1);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [paused, totalSlides, safeIndex, isCurrentQuote, commitSlideIndex]);

  const goPrev = useCallback(() => {
    commitSlideIndex(safeIndex - 1);
  }, [commitSlideIndex, safeIndex]);

  const goNext = useCallback(() => {
    commitSlideIndex(safeIndex + 1);
  }, [commitSlideIndex, safeIndex]);

  const shuffleQuotes = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    setQuoteSeed((n) => n + 1);
  }, []);

  const handleModeChange = (nextMode: SlideshowMode) => {
    setMode(nextMode);
    setExitingIndex(null);
    setTransitionTick(0);
    setIndex(0);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    setPaused(true);
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartX.current;
    touchStartX.current = null;
    setPaused(false);
    if (startX === null || totalSlides <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    const delta = endX - startX;
    if (Math.abs(delta) > 40) {
      if (delta < 0) goNext();
      else goPrev();
    }
  };

  const heightCls = compact
    ? 'h-[196px] sm:h-[232px] lg:h-[268px]'
    : 'h-[212px] sm:h-[252px] lg:h-[296px]';

  const periodShort = (p: SelectedGreeting['period']) =>
    p === 'morning' ? 'Morning' : p === 'afternoon' ? 'Afternoon' : 'Evening';

  return (
    <section
      aria-label="Hostel highlights, messages, and quotations"
      className="w-full"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Frameless floating hero surface — no outer white border or rigid box */}
      <div
        className={`slideshow-stage relative w-full ${heightCls} rounded-2xl sm:rounded-3xl overflow-hidden bg-[#0E2F2D] shadow-[0_18px_42px_-20px_rgba(12,48,46,0.42)] dark:shadow-[0_20px_46px_-18px_rgba(0,0,0,0.68)] group select-none`}
      >
          {items.map((item, i) => {
            const isActive = i === safeIndex;
            const isExiting = exitingIndex === i && exitingIndex !== safeIndex;
            const prevIndex = (safeIndex - 1 + totalSlides) % totalSlides;
            const nextIndex = (safeIndex + 1) % totalSlides;
            const shouldMount = isActive || isExiting || i === prevIndex || i === nextIndex;
            if (!shouldMount) return null;

            const isTransitioningNow = exitingIndex !== null;
            const txLayerCls = isActive
              ? isTransitioningNow
                ? `z-20 slide-tx-enter slide-tx-${activeTransition}-in`
                : 'z-20 opacity-100'
              : isExiting
                ? `z-10 pointer-events-none slide-tx-exit slide-tx-${activeTransition}-out`
                : 'opacity-0 z-0 pointer-events-none';

            if (item.kind === 'builtin') {
              const s = item.slide;
              const displayBadge = item.builtinIdx === 0 ? hostelName : s.badge;
              const displaySub = item.builtinIdx === 0 && slogan ? slogan : s.subtitle;
              return (
                <div
                  key={item.id}
                  aria-hidden={!isActive}
                  className={`absolute inset-0 bg-gradient-to-br ${s.gradientClass} flex items-end ${txLayerCls}`}
                >
                  <svg
                    aria-hidden="true"
                    className="absolute right-0 top-0 h-full w-3/4 opacity-[0.26] pointer-events-none"
                    viewBox="0 0 460 220"
                    fill="none"
                    preserveAspectRatio="xMaxYMid slice"
                  >
                    <path
                      d="M40 28 C160 -8, 280 94, 470 22"
                      stroke="#F5D06B"
                      strokeWidth="1.4"
                      strokeOpacity="0.7"
                    />
                    <path
                      d="M70 52 C195 104, 305 16, 470 64"
                      stroke="#5EEAD4"
                      strokeWidth="1.25"
                      strokeOpacity="0.65"
                    />
                    <path
                      d="M120 185 C245 128, 340 210, 470 142"
                      stroke="#F5D06B"
                      strokeWidth="1.15"
                      strokeOpacity="0.55"
                    />
                    <path
                      d="M145 204 C270 158, 355 218, 470 166"
                      stroke="#5EEAD4"
                      strokeWidth="1.0"
                      strokeOpacity="0.5"
                    />
                  </svg>
                  <div className="relative z-10 w-full p-4 sm:p-6 flex items-end justify-between gap-4">
                    <div className="max-w-lg min-w-0">
                      <div className="text-[11px] font-medium tracking-wide text-[#E7C983]">
                        {displayBadge}
                      </div>
                      <h3 className="text-lg sm:text-xl lg:text-2xl font-bold text-white leading-tight mt-1">
                        {s.title}
                      </h3>
                      <p className="text-xs sm:text-sm text-white/85 mt-1.5 line-clamp-2 leading-relaxed">
                        {displaySub}
                      </p>
                    </div>
                    {!isAdmin && s.ctaLabel && s.ctaTab && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(s.ctaTab!)}
                        className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C6A15B] text-[#102E2C] text-xs font-semibold hover:brightness-95 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {s.ctaLabel}
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            }

            if (item.kind === 'custom') {
              const s = item.slide;
              const isBroken = brokenIds.has(s.id);
              const hasText = Boolean(s.badge || s.title || s.subtitle || (s.ctaLabel && s.ctaTab));
              return (
                <div
                  key={item.id}
                  aria-hidden={!isActive}
                  className={`absolute inset-0 ${txLayerCls}`}
                >
                  {isBroken ? (
                    <div className="absolute inset-0 bg-gradient-to-br from-[#0D3331] via-[#13544E] to-[#1D7A6E] flex items-center justify-center">
                      <Images className="w-10 h-10 text-white/40" />
                    </div>
                  ) : (
                    <div
                      onClick={() => setLightboxSlide(s)}
                      role="button"
                      tabIndex={isActive ? 0 : -1}
                      aria-label={`View full picture: ${s.title || hostelName}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setLightboxSlide(s);
                        }
                      }}
                      className="w-full h-full cursor-zoom-in"
                    >
                      <FittedSlideImage
                        src={s.image}
                        alt={s.title || hostelName}
                        ambientBlur={isActive}
                        onError={() =>
                          setBrokenIds((prev) => {
                            const next = new Set(prev);
                            next.add(s.id);
                            return next;
                          })
                        }
                      />
                    </div>
                  )}

                  {!isBroken && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxSlide(s);
                      }}
                      aria-label="Expand picture"
                      title="View full picture"
                      className="absolute bottom-3 right-3 z-20 inline-flex items-center justify-center w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white/95 opacity-85 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {hasText && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 via-black/38 to-transparent pt-10 pb-4 px-4 sm:px-6 flex items-end justify-between gap-4">
                      <div className="max-w-lg min-w-0">
                        {s.badge && (
                          <div className="text-[11px] font-medium tracking-wide text-[#F0D38E]">
                            {s.badge}
                          </div>
                        )}
                        {s.title && (
                          <h3 className="text-base sm:text-xl lg:text-2xl font-bold text-white leading-tight mt-0.5 line-clamp-2">
                            {s.title}
                          </h3>
                        )}
                        {s.subtitle && (
                          <p className="text-xs sm:text-sm text-white/85 mt-1 line-clamp-2 leading-relaxed">
                            {s.subtitle}
                          </p>
                        )}
                      </div>
                      {s.ctaLabel && s.ctaTab && onNavigateTab && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onNavigateTab(s.ctaTab!);
                          }}
                          className="pointer-events-auto mr-9 sm:mr-0 inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#C6A15B] text-[#102E2C] text-xs font-semibold hover:brightness-95 transition-all cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {s.ctaLabel}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // Quote / Bible verse / Cultural greeting / Phase-aware message slide
            const g = item.greeting;
            const gradient = QUOTE_GRADIENTS[item.paletteIdx];
            const kickerParts: string[] = [g.message.category];
            if (g.phase === 'holiday' || g.phase === 'exams') {
              kickerParts.push(g.phaseLabel);
            } else if (g.campaignActive && g.message.isCampaign) {
              kickerParts.push(`Welcome · Day ${g.campaignDay}`);
            } else {
              kickerParts.push(periodShort(g.period));
            }
            if (g.yearNickname && effectiveRole === 'student' && g.cohortTagVisible) {
              kickerParts.push(g.yearNickname);
            }

            return (
              <div
                key={item.id}
                aria-hidden={!isActive}
                className={`absolute inset-0 bg-gradient-to-br ${gradient} flex flex-col justify-between p-4 sm:p-6 ${txLayerCls}`}
              >
                {/* Signature TNCTY gold & teal silk filaments */}
                <svg
                  aria-hidden="true"
                  className="absolute right-0 bottom-0 h-full w-3/4 opacity-[0.24] pointer-events-none"
                  viewBox="0 0 440 220"
                  fill="none"
                  preserveAspectRatio="xMaxYMax slice"
                >
                  <path
                    d="M30 198 C165 138, 285 214, 450 132"
                    stroke="#F5D06B"
                    strokeWidth="1.35"
                    strokeOpacity="0.65"
                  />
                  <path
                    d="M75 214 C205 162, 315 224, 450 160"
                    stroke="#5EEAD4"
                    strokeWidth="1.2"
                    strokeOpacity="0.6"
                  />
                  <path
                    d="M150 24 C255 68, 345 10, 450 48"
                    stroke="#F5D06B"
                    strokeWidth="1.05"
                    strokeOpacity="0.45"
                  />
                  <path
                    d="M180 42 C275 84, 365 28, 450 68"
                    stroke="#5EEAD4"
                    strokeWidth="0.95"
                    strokeOpacity="0.42"
                  />
                </svg>
                <Quote
                  aria-hidden="true"
                  className="absolute right-5 bottom-4 w-16 h-16 sm:w-20 sm:h-20 text-[#E7C983]/10 pointer-events-none rotate-180"
                />

                {/* Unboxed metadata kicker */}
                <div className="relative z-10 flex items-center gap-2 pr-28 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-[#E7C983] shrink-0" />
                  <span className="text-[11px] font-semibold tracking-wider uppercase text-[#F0D38E] truncate">
                    {kickerParts.join(' · ')}
                  </span>
                </div>

                {/* Quote / Message copy */}
                <div className="relative z-10 max-w-2xl my-auto py-2 pr-1">
                  <p className="text-[14.5px] sm:text-[17px] lg:text-[20px] font-medium text-white leading-snug sm:leading-relaxed line-clamp-4 sm:line-clamp-3">
                    {g.formattedText}
                  </p>
                </div>

                {/* Attribution & subtle shuffle control */}
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="text-xs sm:text-[13px] italic text-[#F0D38E]/90 truncate min-w-0">
                    {g.formattedAttribution ? `— ${g.formattedAttribution}` : hostelName}
                  </div>
                  <button
                    type="button"
                    onClick={shuffleQuotes}
                    title="Load another quote or message"
                    aria-label="Load another quote or message"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-medium border border-white/15 transition-colors cursor-pointer shrink-0 min-h-[32px]"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>New quote</span>
                  </button>
                </div>
              </div>
            );
          })}

          {isAdmin && (isCurrentQuote && onManageGreetings ? (
            <button
              type="button"
              onClick={onManageGreetings}
              className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/60 hover:bg-black/80 text-white text-xs font-medium border border-white/20 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F0D38E]" />
              <span>Edit quotes</span>
            </button>
          ) : (
            onManageSlides && (
              <button
                type="button"
                onClick={onManageSlides}
                className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/65 hover:bg-black/85 text-white text-xs font-medium border border-white/20 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Images className="w-3.5 h-3.5" />
                <span>Edit slides</span>
              </button>
            )
          ))}

          {totalSlides > 1 && (
            <>
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous slide"
                className="hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/55 hover:bg-black/75 text-white items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next slide"
                className="hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/55 hover:bg-black/75 text-white items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

      {/* Pagination dots & compact All / Photos / Quotes switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 mt-3 px-0.5">
        <div className="hidden sm:flex items-center gap-1.5 min-w-[116px]">
          {usingDefaults && isAdmin && onManageSlides && (
            <button
              type="button"
              onClick={onManageSlides}
              className="text-[11px] text-[var(--ui-accent)] underline underline-offset-2 font-medium cursor-pointer whitespace-nowrap"
            >
              Add banner photos
            </button>
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5 mx-auto">
          {items.map((item, i) => {
            const active = i === safeIndex;
            const dotTone =
              item.kind === 'quote'
                ? 'bg-[#C6A15B]'
                : 'bg-[var(--ui-accent)]';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => commitSlideIndex(i)}
                aria-label={
                  item.kind === 'quote'
                    ? `Show message ${i + 1}: ${item.greeting.message.category}`
                    : `Show slide ${i + 1}`
                }
                aria-current={active ? 'true' : undefined}
                className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                  active
                    ? `w-5 ${dotTone}`
                    : 'w-1.5 bg-[var(--ui-border-strong)] hover:bg-[var(--ui-muted)]'
                }`}
              />
            );
          })}
        </div>

        {hasQuotes ? (
          <div
            role="group"
            aria-label="Filter slideshow content"
            className="inline-flex items-center rounded-lg bg-[var(--ui-surface-subtle)] p-0.5 text-[11px] font-medium mx-auto sm:mx-0"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'photos', label: usingDefaults ? 'Photos' : `Photos (${activeCustom.length})` },
                { id: 'quotes', label: 'Quotes' },
              ] as const
            ).map((opt) => {
              const selected = effectiveMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleModeChange(opt.id)}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    selected
                      ? 'bg-[var(--ui-surface)] text-[var(--ui-accent)] font-semibold shadow-sm'
                      : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="hidden sm:block min-w-[116px]" />
        )}
      </div>

      {/* Full-screen uncropped photo viewer */}
      {lightboxSlide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxSlide.title || 'Full banner photo'}
          onClick={() => setLightboxSlide(null)}
          className="fixed inset-0 z-50 bg-black/92 flex items-center justify-center p-4 sm:p-8"
        >
          <button
            type="button"
            onClick={() => setLightboxSlide(null)}
            aria-label="Close full picture"
            className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full flex flex-col items-center gap-3"
          >
            <img
              src={lightboxSlide.image}
              alt={lightboxSlide.title || hostelName}
              referrerPolicy="no-referrer"
              className="max-h-[78vh] w-auto max-w-full rounded-2xl object-contain shadow-2xl"
            />
            {(lightboxSlide.badge || lightboxSlide.title || lightboxSlide.subtitle) && (
              <div className="text-center max-w-2xl px-2">
                {lightboxSlide.badge && (
                  <div className="text-[11px] font-medium text-[#F0D38E] tracking-wide">
                    {lightboxSlide.badge}
                  </div>
                )}
                {lightboxSlide.title && (
                  <div className="text-base sm:text-lg font-semibold text-white mt-0.5">
                    {lightboxSlide.title}
                  </div>
                )}
                {lightboxSlide.subtitle && (
                  <div className="text-xs sm:text-sm text-white/80 mt-0.5">
                    {lightboxSlide.subtitle}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};

const RESIDENT_CTA_OPTIONS = [
  { value: '', label: 'None (image / text only)' },
  { value: 'payments', label: 'Pay Rent & Schedule' },
  { value: 'inventory', label: 'Room Checkout & Checklist' },
  { value: 'damages', label: 'Damages' },
  { value: 'receipts', label: 'Receipts' },
  { value: 'planner', label: 'Planner & Calendar' },
  { value: 'awards', label: 'Awards & Reviews' },
  { value: 'profile', label: 'My Profile' },
];

export const SlideshowManagerContent: React.FC<{
  slides: BannerSlide[];
  onSaveSlides: (nextSlides: BannerSlide[]) => Promise<SyncOutcome | void> | SyncOutcome | void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  resetTrigger?: boolean;
  columns?: 2 | 3;
}> = ({ slides, onSaveSlides, notify, resetTrigger = true, columns = 2 }) => {
  const sorted = useMemo(
    () => [...(slides || [])].sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
    [slides]
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [image, setImage] = useState('');
  const [urlDraft, setUrlDraft] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [badge, setBadge] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [ctaTab, setCtaTab] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const quickUploadRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!resetTrigger) {
      setShowForm(false);
      setEditingId(null);
    }
  }, [resetTrigger]);

  const resetForm = () => {
    setEditingId(null);
    setImage('');
    setUrlDraft('');
    setTitle('');
    setSubtitle('');
    setBadge('');
    setCtaLabel('');
    setCtaTab('');
    setActive(true);
  };

  const openAdd = () => {
    resetForm();
    setShowForm(true);
  };

  const openEdit = (s: BannerSlide) => {
    setEditingId(s.id);
    setImage(s.image || '');
    setUrlDraft(s.image?.startsWith('http') ? s.image : '');
    setTitle(s.title || '');
    setSubtitle(s.subtitle || '');
    setBadge(s.badge || '');
    setCtaLabel(s.ctaLabel || '');
    setCtaTab(s.ctaTab || '');
    setActive(Boolean(s.active));
    setShowForm(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const compressed = await compressBannerImage(file);
      setImage(compressed);
      setUrlDraft('');
      notify('Photo resized to fit without cropping and ready to save.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not process image.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const notifySaveOutcome = (outcome: SyncOutcome | void, syncedMsg: string, infoTone: 'success' | 'info' = 'success') => {
    if (!outcome) {
      notify(syncedMsg, infoTone);
      return;
    }
    if (!outcome.localOk || outcome.cloudStatus === 'error') {
      notify(outcome.message || 'Could not sync slideshow update.', 'error');
      return;
    }
    if (outcome.cloudStatus === 'conflict') {
      notify('Saved locally, but a cloud conflict needs your review.', 'error');
      return;
    }
    if (outcome.cloudStatus === 'local_only') {
      notify(
        'Saved on this device only. Sign in with Google Admin Sync so residents on other devices see these pictures.',
        'info'
      );
      return;
    }
    if (outcome.cloudStatus === 'queued') {
      notify('Saved locally and queued to sync to resident portals when online.', 'info');
      return;
    }
    notify(syncedMsg, infoTone);
  };

  const handleQuickMultiUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const added: BannerSlide[] = [];
      let failed = 0;
      for (const file of files) {
        try {
          const compressed = await compressBannerImage(file);
          added.push({
            id: `sl_${uid()}`,
            image: compressed,
            active: true,
            order: sorted.length + added.length,
            updatedAt: now,
          });
        } catch {
          failed++;
        }
      }
      if (added.length > 0) {
        const next = [...sorted, ...added].map((s, idx) => ({ ...s, order: idx }));
        const outcome = await onSaveSlides(next);
        notifySaveOutcome(
          outcome,
          `Added ${added.length} picture${added.length === 1 ? '' : 's'} and synced to resident portals.${failed > 0 ? ` ${failed} could not be processed.` : ''}`
        );
      } else {
        notify('Could not process the selected image(s). Please try JPG, PNG, or WebP files.', 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const applyUrl = () => {
    const trimmed = urlDraft.trim();
    if (!trimmed) return;
    if (!/^https:\/\//i.test(trimmed)) {
      notify('Image link must start with https://', 'error');
      return;
    }
    setImage(trimmed);
  };

  const saveForm = async () => {
    const finalImg = image.trim() || urlDraft.trim();
    if (!finalImg) {
      notify('Please upload a picture or paste an https:// image link.', 'error');
      return;
    }
    if (!finalImg.startsWith('data:image/') && !/^https:\/\//i.test(finalImg)) {
      notify('Please use a valid uploaded image or an https:// URL.', 'error');
      return;
    }
    if (finalImg.length > 120000) {
      notify('Image is too large for cloud sync. Please upload a smaller photo.', 'error');
      return;
    }

    setBusy(true);
    try {
      const now = new Date().toISOString();
      let next: BannerSlide[];
      if (editingId) {
        next = sorted.map((s) =>
          s.id === editingId
            ? {
                ...s,
                image: finalImg,
                title: title.trim() || undefined,
                subtitle: subtitle.trim() || undefined,
                badge: badge.trim() || undefined,
                ctaLabel: ctaTab && ctaLabel.trim() ? ctaLabel.trim() : undefined,
                ctaTab: ctaTab || undefined,
                active,
                updatedAt: now,
              }
            : s
        );
      } else {
        const newSlide: BannerSlide = {
          id: `sl_${uid()}`,
          image: finalImg,
          title: title.trim() || undefined,
          subtitle: subtitle.trim() || undefined,
          badge: badge.trim() || undefined,
          ctaLabel: ctaTab && ctaLabel.trim() ? ctaLabel.trim() : undefined,
          ctaTab: ctaTab || undefined,
          active,
          order: sorted.length,
          updatedAt: now,
        };
        next = [...sorted, newSlide];
      }

      const outcome = await onSaveSlides(next.map((s, idx) => ({ ...s, order: idx })));
      notifySaveOutcome(
        outcome,
        editingId
          ? 'Slide updated and synced to resident portals.'
          : 'Picture added and synced to resident portals.'
      );
      if (!outcome || outcome.localOk) {
        resetForm();
        setShowForm(false);
      }
    } finally {
      setBusy(false);
    }
  };

  const removeSlide = async (id: string) => {
    const next = sorted.filter((s) => s.id !== id).map((s, idx) => ({ ...s, order: idx }));
    const outcome = await onSaveSlides(next);
    notifySaveOutcome(outcome, 'Picture removed from slideshow.', 'info');
  };

  const toggleActive = async (id: string) => {
    const next = sorted.map((s) =>
      s.id === id ? { ...s, active: !s.active, updatedAt: new Date().toISOString() } : s
    );
    const outcome = await onSaveSlides(next);
    if (outcome && (!outcome.localOk || outcome.cloudStatus === 'error' || outcome.cloudStatus === 'local_only')) {
      notifySaveOutcome(outcome, 'Slideshow visibility updated.', 'info');
    }
  };

  const reorderSlide = async (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= sorted.length || fromIdx < 0 || fromIdx >= sorted.length) {
      return;
    }
    const copy = [...sorted];
    const [item] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, item);
    const outcome = await onSaveSlides(
      copy.map((s, i) => ({ ...s, order: i, updatedAt: new Date().toISOString() }))
    );
    if (outcome && (!outcome.localOk || outcome.cloudStatus === 'error' || outcome.cloudStatus === 'local_only')) {
      notifySaveOutcome(outcome, 'Slideshow order updated.', 'info');
    }
  };

  const gridCls =
    columns === 3
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
      : 'grid grid-cols-1 sm:grid-cols-2 gap-3.5';

  return (
    <div className="space-y-4">
      {!showForm ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-medium text-[var(--ui-heading)]">
                {sorted.length === 0
                  ? 'Showing built-in welcome slides'
                  : `${sorted.filter((s) => s.active).length} active · ${sorted.length} saved`}
              </div>
              <p className="text-[11px] text-[var(--ui-muted)]">
                Photos auto-resize to fit without cropping and rotate alongside your Quotes &amp; Messages. Drag or use arrows to arrange order.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={quickUploadRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleQuickMultiUpload}
                className="hidden"
              />
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => quickUploadRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5" />
                {busy ? 'Resizing...' : 'Quick upload'}
              </Button>
              <Button variant="primary" size="sm" onClick={openAdd}>
                <Plus className="w-3.5 h-3.5" />
                Add with details
              </Button>
            </div>
          </div>

          {sorted.length === 0 ? (
            <button
              type="button"
              onClick={() => quickUploadRef.current?.click()}
              className="w-full rounded-2xl border border-dashed border-[var(--ui-border-strong)] hover:border-[var(--ui-accent)] bg-[var(--ui-surface-subtle)] p-7 text-center space-y-2 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-8 h-8 mx-auto text-[var(--ui-accent)]" />
              <p className="text-sm font-semibold text-[var(--ui-heading)]">
                Upload your first slideshow picture
              </p>
              <p className="text-xs text-[var(--ui-muted)] max-w-md mx-auto">
                Choose one or multiple photos or flyers from your phone or computer. Portrait, square, and wide images fit cleanly with nothing cropped out.
              </p>
            </button>
          ) : (
            <div className={gridCls}>
              {sorted.map((s, idx) => {
                const isDragging = dragIndex === idx;
                const isDragOver = dragOverIndex === idx && dragIndex !== idx;
                return (
                  <div
                    key={s.id}
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(idx);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(idx));
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverIndex !== idx) setDragOverIndex(idx);
                    }}
                    onDragLeave={() => {
                      if (dragOverIndex === idx) setDragOverIndex(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = dragIndex ?? Number(e.dataTransfer.getData('text/plain'));
                      if (!Number.isNaN(from)) reorderSlide(from, idx);
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDragOverIndex(null);
                    }}
                    className={`rounded-xl overflow-hidden bg-[var(--ui-surface)] border transition-all flex flex-col ${
                      isDragOver
                        ? 'border-[var(--ui-accent)] ring-2 ring-[var(--ui-accent)]/35 scale-[1.01]'
                        : 'border-[var(--ui-border)]'
                    } ${isDragging ? 'opacity-50' : ''} ${!s.active ? 'opacity-70' : ''}`}
                  >
                    {/* Uncropped live preview matching exact slideshow appearance */}
                    <div className="relative h-36 w-full bg-[#0E2F2D] overflow-hidden">
                      <FittedSlideImage src={s.image} alt={s.title || `Slide ${idx + 1}`} />
                      <div className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/70 text-white text-[11px] font-medium tabular-nums">
                        <GripVertical className="w-3 h-3 text-white/75" />
                        <span>#{idx + 1}</span>
                      </div>
                      {!s.active && (
                        <div className="absolute inset-0 z-10 bg-black/45 flex items-center justify-center">
                          <span className="text-[11px] font-semibold text-white tracking-wide">
                            Hidden
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Info + Order & Actions */}
                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--ui-heading)] truncate">
                          {s.title || `Picture ${idx + 1}`}
                        </div>
                        <div className="text-[11px] text-[var(--ui-muted)] truncate mt-0.5">
                          {s.active ? 'Active' : 'Hidden'}
                          {s.badge ? ` · ${s.badge}` : s.subtitle ? ` · ${s.subtitle}` : ' · Auto-fit'}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-2 border-t border-[var(--ui-divider)]">
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => reorderSlide(idx, idx - 1)}
                            disabled={idx === 0}
                            aria-label={`Move slide ${idx + 1} earlier`}
                            title="Move earlier"
                            className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:bg-[var(--ui-surface-subtle)] hover:text-[var(--ui-heading)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => reorderSlide(idx, idx + 1)}
                            disabled={idx === sorted.length - 1}
                            aria-label={`Move slide ${idx + 1} later`}
                            title="Move later"
                            className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:bg-[var(--ui-surface-subtle)] hover:text-[var(--ui-heading)] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => toggleActive(s.id)}
                            aria-label={s.active ? 'Hide picture' : 'Show picture'}
                            title={s.active ? 'Hide picture' : 'Show picture'}
                            className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:bg-[var(--ui-surface-subtle)] hover:text-[var(--ui-heading)] cursor-pointer"
                          >
                            {s.active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            aria-label="Edit picture details"
                            title="Edit caption & link"
                            className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:bg-[var(--ui-surface-subtle)] hover:text-[var(--ui-accent)] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSlide(s.id)}
                            aria-label="Remove picture"
                            title="Remove picture"
                            className="p-1.5 rounded-lg text-[#B84B46] hover:bg-[#FAE9E8] dark:hover:bg-[#3A1E1D] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          {/* Live zero-crop preview */}
          <div className="rounded-2xl overflow-hidden bg-[#0E2F2D] h-48 sm:h-52 relative flex items-center justify-center shadow-[0_12px_28px_-16px_rgba(12,48,46,0.45)]">
            {image ? (
              <>
                <FittedSlideImage src={image} alt="Slide preview" />
                {(title || subtitle || badge) && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 via-black/35 to-transparent pt-8 pb-4 px-4">
                    {badge && (
                      <div className="text-[11px] font-medium text-[#F0D38E]">{badge}</div>
                    )}
                    {title && (
                      <div className="text-base font-bold text-white leading-tight">
                        {title}
                      </div>
                    )}
                    {subtitle && (
                      <div className="text-xs text-white/85 line-clamp-1 mt-0.5">
                        {subtitle}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="text-center text-white/75 text-xs px-4">
                <ImagePlus className="w-7 h-7 mx-auto mb-1.5 opacity-75" />
                Upload any photo or flyer — it automatically resizes to fit without cropping
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="w-3.5 h-3.5" />
              {busy ? 'Resizing...' : 'Upload photo'}
            </Button>
            {image && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setImage('');
                  setUrlDraft('');
                }}
              >
                Clear photo
              </Button>
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="Or paste https:// image URL"
              className={inputCls}
            />
            <Button variant="secondary" size="sm" onClick={applyUrl}>
              <Link2 className="w-3.5 h-3.5" />
              Use URL
            </Button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Short label (optional)" hint="e.g. New Semester, Hostel Notice">
              <input
                value={badge}
                onChange={(e) => setBadge(e.target.value)}
                maxLength={32}
                placeholder="Optional label"
                className={inputCls}
              />
            </Field>
            <Field label="Headline (optional)">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={80}
                placeholder="Leave blank for photo-only slide"
                className={inputCls}
              />
            </Field>
          </div>

          <Field label="Subtitle (optional)">
            <input
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              maxLength={160}
              placeholder="Short supporting message"
              className={inputCls}
            />
          </Field>

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Tap button destination (optional)">
              <select
                value={ctaTab}
                onChange={(e) => {
                  const v = e.target.value;
                  setCtaTab(v);
                  if (v && !ctaLabel) {
                    const opt = RESIDENT_CTA_OPTIONS.find((o) => o.value === v);
                    if (opt) setCtaLabel(opt.label.split('&')[0].trim());
                  }
                }}
                className={inputCls}
              >
                {RESIDENT_CTA_OPTIONS.map((o) => (
                  <option key={o.value || 'none'} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Button text (optional)">
              <input
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                maxLength={32}
                disabled={!ctaTab}
                placeholder="e.g. Pay now"
                className={inputCls}
              />
            </Field>
          </div>

          <label className="flex items-center gap-2 text-sm text-[var(--ui-ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="accent-[var(--ui-accent)] w-4 h-4"
            />
            Show this picture in the slideshow
          </label>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ui-border)]">
            <Button
              variant="secondary"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
            >
              Back to pictures
            </Button>
            <Button variant="primary" onClick={saveForm} disabled={busy}>
              {editingId ? 'Save changes' : 'Add picture'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export const SlideshowManagerModal: React.FC<{
  open: boolean;
  onClose: () => void;
  slides: BannerSlide[];
  onSaveSlides: (nextSlides: BannerSlide[]) => Promise<SyncOutcome | void> | SyncOutcome | void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}> = ({ open, onClose, slides, onSaveSlides, notify }) => (
  <Modal
    open={open}
    onClose={onClose}
    title="Home Slideshow Pictures"
    subtitle="Add, arrange, hide, or remove the pictures shown at the top of Resident & Admin portals. Pictures auto-resize to fit without cropping."
    maxWidth="max-w-3xl"
  >
    <SlideshowManagerContent
      slides={slides}
      onSaveSlides={onSaveSlides}
      notify={notify}
      resetTrigger={open}
      columns={2}
    />
  </Modal>
);

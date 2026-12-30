import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  MessageCircle,
  Pause,
  Play,
  Quote,
  Star,
  X,
} from 'lucide-react';
import { fmtMoney, today, uid } from '../lib/constants';
import {
  DEFAULT_SHOWCASE_SERVICES,
  SHOWCASE_RATING_METRICS,
  buildPublicInquiryWhatsAppUrl,
  buildShowcaseSnapshotFromState,
  fetchPublicShowcase,
  fetchPublicSlides,
  mergeShowcaseSlides,
  normalizeReferralCode,
  submitPublicBooking,
} from '../lib/showcase';
import type {
  HostelState,
  PublicBookingInquiry,
  PublicShowcaseSnapshot,
  ShowcaseSlide,
} from '../types';
import { BrandLogo, Button, Field, inputCls } from './ui';

interface ShowcaseViewProps {
  state: HostelState;
  initialReferralCode?: string | null;
  onGoToLogin: (opts?: { openRegistration?: boolean; referralCode?: string | null }) => void;
  onLocalBooking?: (booking: PublicBookingInquiry) => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  previewMode?: boolean;
  onClosePreview?: () => void;
}

export const ShowcaseView: React.FC<ShowcaseViewProps> = ({
  state,
  initialReferralCode = null,
  onGoToLogin,
  onLocalBooking,
  notify,
  previewMode = false,
  onClosePreview,
}) => {
  const [cloudSnapshot, setCloudSnapshot] = useState<PublicShowcaseSnapshot | null>(null);
  const [cloudSlides, setCloudSlides] = useState<ShowcaseSlide[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(!previewMode);

  // Slideshow controls
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [lightbox, setLightbox] = useState<ShowcaseSlide | null>(null);
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
  const touchStartX = useRef<number | null>(null);

  // Booking / waitlist form state
  const bookingSectionRef = useRef<HTMLElement | null>(null);
  const [bookName, setBookName] = useState('');
  const [bookPhone, setBookPhone] = useState('');
  const [bookEmail, setBookEmail] = useState('');
  const [bookCat, setBookCat] = useState<'Student' | 'Non-student resident'>('Student');
  const [bookRoomPref, setBookRoomPref] = useState<'Single' | 'Shared' | 'Monthly' | 'Waitlist'>('Single');
  const [bookTerm, setBookTerm] = useState('');
  const [bookNotes, setBookNotes] = useState('');
  const [bookRefCode, setBookRefCode] = useState(
    () => normalizeReferralCode(initialReferralCode) || ''
  );
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<PublicBookingInquiry | null>(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const clean = normalizeReferralCode(initialReferralCode);
    if (clean) setBookRefCode(clean);
  }, [initialReferralCode]);

  useEffect(() => {
    if (previewMode) return;
    let active = true;
    setLoadingCloud(true);
    Promise.all([fetchPublicShowcase(), fetchPublicSlides(false)])
      .then(([snap, slides]) => {
        if (!active) return;
        if (snap) setCloudSnapshot(snap);
        if (slides.length > 0) setCloudSlides(slides);
      })
      .finally(() => {
        if (active) setLoadingCloud(false);
      });
    return () => {
      active = false;
    };
  }, [previewMode]);

  const localFallbackSnapshot = useMemo(
    () => buildShowcaseSnapshotFromState(state),
    [state]
  );

  // Prefer live published cloud snapshot for unauthenticated visitors; fall back cleanly to local state
  const snapshot: PublicShowcaseSnapshot = useMemo(() => {
    if (previewMode) return localFallbackSnapshot;
    if (cloudSnapshot) return cloudSnapshot;
    return localFallbackSnapshot;
  }, [previewMode, cloudSnapshot, localFallbackSnapshot]);

  const activeSlides: ShowcaseSlide[] = useMemo(() => {
    const source = previewMode
      ? state.publicSlides || []
      : cloudSnapshot
        ? cloudSlides
        : cloudSlides.length > 0
          ? cloudSlides
          : state.publicSlides || [];
    return mergeShowcaseSlides(source, snapshot.hiddenDefaultSlideIds, false);
  }, [previewMode, cloudSnapshot, cloudSlides, state.publicSlides, snapshot.hiddenDefaultSlideIds]);

  const services = useMemo(
    () => (snapshot.services && snapshot.services.length > 0 ? snapshot.services : DEFAULT_SHOWCASE_SERVICES),
    [snapshot.services]
  );

  const safeSlideIdx = slideIdx < activeSlides.length ? slideIdx : 0;
  const currentSlide = activeSlides[safeSlideIdx];

  const goToSlide = useCallback(
    (next: number) => {
      if (activeSlides.length <= 1) return;
      setSlideIdx(((next % activeSlides.length) + activeSlides.length) % activeSlides.length);
    },
    [activeSlides.length]
  );

  useEffect(() => {
    if (paused || lightbox || activeSlides.length <= 1) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % activeSlides.length);
    }, 5800);
    return () => window.clearInterval(timer);
  }, [paused, lightbox, activeSlides.length]);

  const scrollToBooking = (pref?: 'Single' | 'Shared' | 'Monthly' | 'Waitlist') => {
    if (pref) setBookRoomPref(pref);
    bookingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    const cleanName = bookName.trim();
    const cleanPhone = bookPhone.trim();
    const cleanEmail = bookEmail.trim().toLowerCase();
    const cleanRef = bookRefCode.trim() ? normalizeReferralCode(bookRefCode) : null;

    if (cleanName.length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 7) {
      setFormError('Please enter a valid WhatsApp or phone number.');
      return;
    }
    if (cleanEmail && !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (bookRefCode.trim() && !cleanRef) {
      setFormError('Referral code may only contain letters, numbers, and hyphens (3–24 characters).');
      return;
    }

    setSubmitting(true);
    try {
      let saved: PublicBookingInquiry;
      if (previewMode) {
        saved = {
          id: `bk_${uid()}`,
          name: cleanName,
          phone: cleanPhone,
          ...(cleanEmail ? { email: cleanEmail } : {}),
          cat: bookCat,
          roomPref: bookRoomPref,
          ...(bookTerm.trim() ? { moveInTerm: bookTerm.trim().slice(0, 80) } : {}),
          ...(bookNotes.trim() ? { notes: bookNotes.trim().slice(0, 800) } : {}),
          ...(cleanRef ? { referralCode: cleanRef } : {}),
          source: 'showcase',
          date: today(),
          st: 'New',
          createdAt: new Date().toISOString(),
        };
        onLocalBooking?.(saved);
      } else {
        try {
          saved = await submitPublicBooking({
            name: cleanName,
            phone: cleanPhone,
            email: cleanEmail || undefined,
            cat: bookCat,
            roomPref: bookRoomPref,
            moveInTerm: bookTerm || undefined,
            notes: bookNotes || undefined,
            referralCode: cleanRef,
          });
          onLocalBooking?.(saved);
        } catch {
          // Graceful offline/local fallback if visitor device is offline
          saved = {
            id: `bk_${uid()}`,
            name: cleanName,
            phone: cleanPhone,
            ...(cleanEmail ? { email: cleanEmail } : {}),
            cat: bookCat,
            roomPref: bookRoomPref,
            ...(bookTerm.trim() ? { moveInTerm: bookTerm.trim().slice(0, 80) } : {}),
            ...(bookNotes.trim() ? { notes: bookNotes.trim().slice(0, 800) } : {}),
            ...(cleanRef ? { referralCode: cleanRef } : {}),
            source: 'showcase',
            date: today(),
            st: 'New',
            createdAt: new Date().toISOString(),
          };
          onLocalBooking?.(saved);
          notify('Saved your inquiry locally. You can also message the hostel on WhatsApp.', 'info');
        }
      }
      setSubmittedRef(saved);
      notify('Booking inquiry submitted. Our hostel team will reach out shortly.', 'success');
    } finally {
      setSubmitting(false);
    }
  };

  const showReviewsSection = snapshot.showReviewsSection !== false;
  const visibleMetrics = useMemo(() => {
    const hidden = new Set(snapshot.hiddenRatingMetrics || []);
    return SHOWCASE_RATING_METRICS.filter((m) => !hidden.has(m.key));
  }, [snapshot.hiddenRatingMetrics]);
  const hasReviews = showReviewsSection && snapshot.reviewSummary.count > 0;
  const activeRefCode = normalizeReferralCode(initialReferralCode);
  const waHref = snapshot.contactWa
    ? buildPublicInquiryWhatsAppUrl(snapshot.contactWa, snapshot.name, state.cfg.cc || '265')
    : '';
  const wordmark = (snapshot.shortName || 'TNCTY').trim();
  const cur = snapshot.currency || state.cfg.cur || 'MK';

  const onTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    setPaused(true);
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartX.current;
    touchStartX.current = null;
    setPaused(false);
    if (startX === null || activeSlides.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    const delta = endX - startX;
    if (Math.abs(delta) > 40) {
      goToSlide(delta < 0 ? safeSlideIdx + 1 : safeSlideIdx - 1);
    }
  };

  const featuredServices = services.slice(0, 2);
  const secondaryServices = services.slice(2);

  return (
    <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)]">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[var(--ui-canvas)]/92 backdrop-blur-md border-b border-[var(--ui-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <a
            href="#gallery"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-lg font-bold tracking-tight text-[var(--ui-heading)] whitespace-nowrap shrink-0"
          >
            {wordmark}
          </a>

          {/* Zone 2: 4 clean single-line text links */}
          <nav
            aria-label="Showcase sections"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--ui-muted)]"
          >
            <a
              href="#gallery"
              className="hover:text-[var(--ui-heading)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Gallery
            </a>
            <a
              href="#services"
              className="hover:text-[var(--ui-heading)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Services
            </a>
            {showReviewsSection && (
              <a
                href="#reviews"
                className="hover:text-[var(--ui-heading)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                Reviews
              </a>
            )}
            <a
              href="#rooms"
              className="hover:text-[var(--ui-heading)] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Rooms
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            {previewMode && onClosePreview ? (
              <Button variant="secondary" size="sm" onClick={onClosePreview} className="whitespace-nowrap shrink-0">
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Admin
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onGoToLogin({ referralCode: bookRefCode || activeRefCode })}
                className="whitespace-nowrap shrink-0"
              >
                Sign in
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-8 pt-6 pb-20 space-y-16 sm:space-y-24">
        {/* Hero Customizable Photo Slideshow */}
        <section id="gallery" aria-label="Life at TNCTY photo showcase" className="space-y-4">
          <div
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
            className="relative w-full aspect-[16/11] sm:aspect-[16/9] lg:h-[580px] lg:aspect-auto rounded-3xl overflow-hidden bg-[#0E2F2D] shadow-[0_24px_60px_-28px_rgba(16,63,61,0.45)] dark:shadow-[0_24px_60px_-24px_rgba(0,0,0,0.7)] group select-none"
          >
            {activeSlides.length === 0 ? (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-br from-[#0B2A28] via-[#124944] to-[#1A635B]"
              >
                <div className="absolute -right-24 -top-24 w-96 h-96 rounded-full bg-[#C6A15B]/12 blur-3xl" />
                <div className="absolute -left-20 -bottom-24 w-80 h-80 rounded-full bg-[#4DB8A8]/12 blur-3xl" />
              </div>
            ) : (
              activeSlides.map((slide, idx) => {
                const isActive = idx === safeSlideIdx;
                const isBroken = brokenIds.has(slide.id);
                return (
                  <div
                    key={slide.id}
                    aria-hidden={!isActive}
                    className={`absolute inset-0 transition-[opacity,transform] duration-700 ease-out ${
                      isActive
                        ? 'opacity-100 scale-100 z-10'
                        : 'opacity-0 scale-[1.03] z-0 pointer-events-none'
                    }`}
                  >
                    {isBroken ? (
                      <div className="w-full h-full bg-gradient-to-br from-[#0D3331] via-[#13544E] to-[#1D7A6E] flex items-center justify-center">
                        <BedDouble className="w-12 h-12 text-white/40" />
                      </div>
                    ) : (
                      <img
                        src={slide.image}
                        alt={slide.title || snapshot.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenIds((prev) => {
                            const next = new Set(prev);
                            next.add(slide.id);
                            return next;
                          })
                        }
                        className="w-full h-full object-cover object-center"
                      />
                    )}
                  </div>
                );
              })
            )}

            {/* Measured gradient scrim for WCAG AA contrast */}
            <div
              aria-hidden="true"
              className="absolute inset-0 z-20 bg-gradient-to-t from-black/82 via-black/38 to-black/15 pointer-events-none"
            />

            {/* Top-right subtle slide utility controls */}
            <div className="absolute top-4 right-4 z-30 flex items-center gap-2">
              {activeSlides.length > 1 && (
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Resume slideshow' : 'Pause slideshow'}
                  className="w-9 h-9 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                </button>
              )}
              {currentSlide && !brokenIds.has(currentSlide.id) && (
                <button
                  type="button"
                  onClick={() => setLightbox(currentSlide)}
                  aria-label="Expand current photo"
                  className="w-9 h-9 rounded-full bg-black/50 hover:bg-black/75 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Prev / Next arrows on hover (desktop) */}
            {activeSlides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => goToSlide(safeSlideIdx - 1)}
                  aria-label="Previous photo"
                  className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 text-white items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => goToSlide(safeSlideIdx + 1)}
                  aria-label="Next photo"
                  className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 text-white items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            {/* Foreground editorial copy & primary CTA */}
            <div className="relative z-30 h-full flex flex-col justify-end p-6 sm:p-10 lg:p-14">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div className="max-w-2xl space-y-3">
                  <div className="text-xs sm:text-sm font-medium text-[#EBD08F] tracking-wide">
                    <span>Life at {wordmark}</span>
                    {snapshot.location && (
                      <>
                        <span className="mx-2 opacity-70" aria-hidden="true">·</span>
                        <span>{snapshot.location}</span>
                      </>
                    )}
                    {currentSlide?.tag && (
                      <>
                        <span className="mx-2 opacity-70" aria-hidden="true">·</span>
                        <span>{currentSlide.tag}</span>
                      </>
                    )}
                  </div>
                  <h1
                    className="font-display font-bold text-white tracking-tight leading-[1.08]"
                    style={{ fontSize: 'clamp(1.85rem, 3.8vw, 3.5rem)' }}
                  >
                    {currentSlide?.title || snapshot.headline}
                  </h1>
                  <p className="text-sm sm:text-base text-white/86 max-w-xl leading-relaxed line-clamp-2 sm:line-clamp-3">
                    {currentSlide?.subtitle || snapshot.subheadline}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => scrollToBooking(snapshot.openBeds > 0 ? 'Single' : 'Waitlist')}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C6A15B] hover:bg-[#D2B06F] text-[#102E2C] font-semibold text-sm px-6 py-3 transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
                  >
                    <span>{snapshot.openBeds > 0 ? 'Book a Room' : 'Join Waitlist'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onGoToLogin({ referralCode: bookRefCode || activeRefCode })}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/14 hover:bg-white/24 text-white border border-white/25 font-medium text-sm px-5 py-3 transition-colors cursor-pointer whitespace-nowrap min-h-[44px]"
                  >
                    Resident Sign In
                  </button>
                </div>
              </div>

              {/* Minimal slide progress bars */}
              {activeSlides.length > 1 && (
                <div className="mt-6 flex items-center gap-2">
                  {activeSlides.map((s, idx) => {
                    const active = idx === safeSlideIdx;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => goToSlide(idx)}
                        aria-label={`View slide ${idx + 1}: ${s.title || s.tag || 'Hostel photo'}`}
                        aria-current={active ? 'true' : undefined}
                        className={`h-1 rounded-full transition-all duration-300 cursor-pointer ${
                          active ? 'w-12 bg-[#EBD08F]' : 'w-6 bg-white/40 hover:bg-white/70'
                        }`}
                      />
                    );
                  })}
                  <span className="ml-2 text-xs text-white/75 font-mono tabular-nums">
                    {String(safeSlideIdx + 1).padStart(2, '0')} / {String(activeSlides.length).padStart(2, '0')}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Subtle referral notice (only when visitor arrived via ?ref=CODE) */}
          {activeRefCode && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] px-5 py-3.5 text-sm">
              <div className="text-[var(--ui-ink)]">
                <span className="font-semibold text-[var(--ui-heading)]">Invited by a {wordmark} resident</span>
                <span className="mx-2 text-[var(--ui-muted)]" aria-hidden="true">·</span>
                <span className="text-[var(--ui-muted)]">
                  Referral code <span className="font-mono font-semibold text-[var(--ui-heading)]">{activeRefCode}</span> is applied to your booking or registration.
                </span>
              </div>
              <button
                type="button"
                onClick={() => scrollToBooking()}
                className="text-sm font-semibold text-[var(--ui-accent)] hover:underline cursor-pointer whitespace-nowrap"
              >
                Claim room inquiry
              </button>
            </div>
          )}

          {/* Full-width Proof & Rates Summary Strip */}
          <div
            className={`grid border-y border-[var(--ui-border)] divide-y lg:divide-y-0 lg:divide-x divide-[var(--ui-border)] ${
              showReviewsSection ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-3'
            }`}
          >
            {showReviewsSection ? (
              <>
                <div className="py-5 px-3 sm:px-6">
                  <div className="text-xs text-[var(--ui-muted)]">Verified Resident Score</div>
                  <div className="mt-1 flex items-baseline gap-1.5 font-display text-2xl sm:text-3xl font-bold text-[var(--ui-heading)] tabular-nums">
                    {hasReviews ? snapshot.reviewSummary.overallAvg.toFixed(1) : '—'}
                    {hasReviews && <span className="text-sm font-normal text-[var(--ui-muted)]">/ 5.0</span>}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--ui-muted)] tabular-nums">
                    {hasReviews
                      ? `From ${snapshot.reviewSummary.count} yearly ${snapshot.reviewSummary.count === 1 ? 'review' : 'reviews'}`
                      : 'Survey collecting responses'}
                  </div>
                </div>

                <div className="py-5 px-3 sm:px-6">
                  <div className="text-xs text-[var(--ui-muted)]">Would Recommend</div>
                  <div className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[var(--ui-heading)] tabular-nums">
                    {hasReviews ? `${snapshot.reviewSummary.recommendPercent}%` : '—'}
                  </div>
                  <div className="mt-0.5 text-xs text-[var(--ui-muted)]">
                    {hasReviews ? 'Students who recommend us' : 'Verified after semester survey'}
                  </div>
                </div>
              </>
            ) : (
              <div className="py-5 px-3 sm:px-6">
                <div className="text-xs text-[var(--ui-muted)]">Resident Services</div>
                <div className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[var(--ui-heading)] tabular-nums">
                  {services.length} included
                </div>
                <div className="mt-0.5 text-xs text-[var(--ui-muted)]">
                  Practical essentials for your stay
                </div>
              </div>
            )}

            <div className="py-5 px-3 sm:px-6">
              <div className="text-xs text-[var(--ui-muted)]">Current Availability</div>
              <div className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[var(--ui-heading)] tabular-nums">
                {snapshot.openBeds > 0 ? `${snapshot.openBeds} open` : 'Waitlist'}
              </div>
              <div className="mt-0.5 text-xs text-[var(--ui-muted)] tabular-nums">
                Across {snapshot.totalRooms} rooms · {snapshot.semesterLabel}
              </div>
            </div>

            <div className="py-5 px-3 sm:px-6">
              <div className="text-xs text-[var(--ui-muted)]">Starting Semester Rate</div>
              <div className="mt-1 font-display text-2xl sm:text-3xl font-bold text-[var(--ui-heading)] tabular-nums">
                {snapshot.rateShared > 0 || snapshot.rateSingle > 0
                  ? fmtMoney(
                      Math.min(
                        ...[snapshot.rateShared, snapshot.rateSingle].filter((n) => n > 0)
                      ),
                      cur
                    )
                  : 'On inquiry'}
              </div>
              <div className="mt-0.5 text-xs text-[var(--ui-muted)]">
                Transparent receipts included
              </div>
            </div>
          </div>
        </section>

        {/* TNCTY Services (Asymmetric Bento Grid with Editorial Numbering) */}
        <section id="services" className="scroll-mt-24 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--ui-border)] pb-5">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-medium text-[var(--ui-accent)]">
                Included with every stay
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-[var(--ui-heading)] tracking-tight">
                {wordmark} Services
              </h2>
            </div>
            <p className="text-sm text-[var(--ui-muted)] max-w-sm">
              Practical essentials designed around academic focus, resident safety, and clear family reporting.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4 sm:gap-5">
            {featuredServices.map((srv, idx) => (
              <article
                key={srv.id}
                className="lg:col-span-3 rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-6 sm:p-8 flex flex-col justify-between gap-6"
              >
                <div className="space-y-3">
                  <div className="text-xs font-mono text-[var(--ui-accent)] tabular-nums">
                    {String(idx + 1).padStart(2, '0')}. {srv.detail || 'Core service'}
                  </div>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[var(--ui-heading)] tracking-tight">
                    {srv.title}
                  </h3>
                  <p className="text-sm sm:text-[15px] text-[var(--ui-muted)] leading-relaxed max-w-[60ch]">
                    {srv.description}
                  </p>
                </div>
              </article>
            ))}

            {secondaryServices.map((srv, idx) => (
              <article
                key={srv.id}
                className={`rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-6 flex flex-col justify-between gap-4 ${
                  secondaryServices.length === 4 ? 'lg:col-span-3' : 'lg:col-span-2'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="text-xs font-mono text-[var(--ui-muted)] tabular-nums">
                    {String(featuredServices.length + idx + 1).padStart(2, '0')}. {srv.detail || 'Hostel service'}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-[var(--ui-heading)] tracking-tight">
                    {srv.title}
                  </h3>
                  <p className="text-sm text-[var(--ui-muted)] leading-relaxed">
                    {srv.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Verified Yearly Service Review Scores & Highlights */}
        {showReviewsSection && (
          <section id="reviews" className="scroll-mt-24 space-y-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
              {/* Left summary */}
              <div className={`${visibleMetrics.length > 0 ? 'lg:col-span-4' : 'lg:col-span-12'} space-y-4`}>
                <p className="text-xs font-medium text-[var(--ui-accent)]">
                  Verified Yearly Service Review
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-bold text-[var(--ui-heading)] tracking-tight">
                  Rated directly by current residents
                </h2>
                <p className="text-sm text-[var(--ui-muted)] leading-relaxed max-w-2xl">
                  At the end of each semester, residents score key hostel areas inside their portal. Averages update from published submissions.
                </p>

                {hasReviews ? (
                  <div className="pt-4 border-t border-[var(--ui-border)] flex items-end gap-4">
                    <div>
                      <div className="font-display text-5xl font-bold text-[var(--ui-heading)] tabular-nums leading-none">
                        {snapshot.reviewSummary.overallAvg.toFixed(1)}
                      </div>
                      <div className="mt-2 flex items-center gap-1 text-[#C6A15B]" aria-label={`${snapshot.reviewSummary.overallAvg.toFixed(1)} out of 5 stars`}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-4 h-4 ${
                              star <= Math.round(snapshot.reviewSummary.overallAvg)
                                ? 'fill-current'
                                : 'opacity-30'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="text-xs text-[var(--ui-muted)] pb-1 space-y-0.5 tabular-nums">
                      <div>Out of 5.0 overall</div>
                      <div>{snapshot.reviewSummary.count} verified {snapshot.reviewSummary.count === 1 ? 'review' : 'reviews'}</div>
                      <div>{snapshot.reviewSummary.recommendPercent}% would recommend</div>
                    </div>
                  </div>
                ) : (
                  <div className="pt-4 border-t border-[var(--ui-border)] text-sm text-[var(--ui-muted)]">
                    {loadingCloud
                      ? 'Loading verified review scores...'
                      : 'No public review scores have been published yet. Scores appear once residents complete their yearly survey.'}
                  </div>
                )}
              </div>

              {/* Right category meter breakdown */}
              {visibleMetrics.length > 0 && (
                <div className="lg:col-span-8 rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-6 sm:p-8">
                  <div
                    className={`grid grid-cols-1 gap-x-10 gap-y-6 ${
                      visibleMetrics.length > 1 ? 'sm:grid-cols-2' : ''
                    }`}
                  >
                    {visibleMetrics.map((metric) => {
                      const val = Number(snapshot.reviewSummary[metric.key]) || 0;
                      const pct = Math.max(0, Math.min(100, (val / 5) * 100));
                      return (
                        <div key={metric.key} className="space-y-2">
                          <div className="flex items-baseline justify-between gap-2 text-sm">
                            <span className="font-medium text-[var(--ui-heading)]">
                              {metric.label}
                            </span>
                            <span className="font-mono text-xs font-semibold text-[var(--ui-heading)] tabular-nums">
                              {hasReviews ? `${val.toFixed(1)} / 5` : 'Pending'}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[var(--ui-surface-subtle)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--ui-accent)] transition-all duration-500"
                              style={{ width: hasReviews ? `${pct}%` : '0%' }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Selected Positive Resident Highlights */}
            {snapshot.highlights.length > 0 && (
              <div className="space-y-5">
                <h3 className="font-display text-lg font-semibold text-[var(--ui-heading)]">
                  Selected resident highlights
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {snapshot.highlights.map((item) => (
                    <blockquote
                      key={item.id}
                      className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-6 flex flex-col justify-between gap-5"
                    >
                      <div className="space-y-3">
                        <Quote className="w-5 h-5 text-[#C6A15B]" aria-hidden="true" />
                        <p className="text-sm text-[var(--ui-ink)] leading-relaxed">
                          &ldquo;{item.quote}&rdquo;
                        </p>
                      </div>
                      <footer className="pt-3 border-t border-[var(--ui-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ui-muted)]">
                        <span className="font-medium text-[var(--ui-heading)]">
                          {item.authorLabel}
                        </span>
                        <span className="font-mono tabular-nums">
                          {item.overallScore.toFixed(1)} / 5
                          {item.semesterLabel ? ` · ${item.semesterLabel}` : ''}
                        </span>
                      </footer>
                    </blockquote>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Rooms & Live Book a Room / Join Waitlist */}
        <section id="rooms" ref={bookingSectionRef} className="scroll-mt-24 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--ui-border)] pb-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--ui-accent)]">
                Room options &amp; rates
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-[var(--ui-heading)] tracking-tight">
                Reserve your space for the semester
              </h2>
            </div>
            <div className="text-sm text-[var(--ui-muted)] tabular-nums">
              {snapshot.openBeds > 0
                ? `${snapshot.openBeds} bed(s) currently open across ${snapshot.totalRooms} rooms`
                : 'Currently full — join the priority waitlist'}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Room Rate Tiers */}
            <div className="lg:col-span-5 space-y-4">
              {[
                {
                  pref: 'Single' as const,
                  title: 'Single Room',
                  rate: snapshot.rateSingle,
                  unit: 'per semester',
                  detail: 'Private study space, single bed, wardrobe, and full access to hostel utilities and quiet lounge.',
                },
                {
                  pref: 'Shared' as const,
                  title: 'Shared Room',
                  rate: snapshot.rateShared,
                  unit: 'per resident / semester',
                  detail: 'Paired spacious room designed for focused students looking for a balanced semester rate.',
                },
                {
                  pref: 'Monthly' as const,
                  title: 'Monthly Plan',
                  rate: snapshot.rateMonthly,
                  unit: 'per month',
                  detail: 'Flexible monthly billing for interns, short stays, or non-student residents subject to availability.',
                },
              ].map((tier) => {
                const selected = bookRoomPref === tier.pref;
                return (
                  <button
                    key={tier.pref}
                    type="button"
                    onClick={() => setBookRoomPref(tier.pref)}
                    className={`w-full text-left rounded-2xl border p-5 sm:p-6 transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[var(--ui-surface)] border-[var(--ui-accent)]'
                        : 'bg-[var(--ui-surface)] border-[var(--ui-border)] hover:border-[var(--ui-border-strong)]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="font-display text-lg font-semibold text-[var(--ui-heading)]">
                        {tier.title}
                      </h3>
                      <div className="font-mono text-base font-bold text-[var(--ui-heading)] tabular-nums whitespace-nowrap">
                        {tier.rate > 0 ? fmtMoney(tier.rate, cur) : 'Ask team'}
                      </div>
                    </div>
                    <div className="mt-1 text-xs text-[var(--ui-muted)]">
                      {tier.unit}
                    </div>
                    <p className="mt-2.5 text-sm text-[var(--ui-muted)] leading-relaxed">
                      {tier.detail}
                    </p>
                  </button>
                );
              })}

              {snapshot.referralEnabled && (
                <div className="pt-2 text-xs text-[var(--ui-muted)] leading-relaxed">
                  <span className="font-semibold text-[var(--ui-heading)]">Referred by a friend?</span>{' '}
                  Enter their code in the inquiry form so management links your referral when your room is approved.
                </div>
              )}
            </div>

            {/* Live Book a Room / Join Waitlist Form */}
            <div className="lg:col-span-7 rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-6 sm:p-8">
              {submittedRef ? (
                <div className="py-8 text-center space-y-4">
                  <CheckCircle2 className="w-11 h-11 mx-auto text-[#287B58] dark:text-[#7AD3A8]" />
                  <h3 className="font-display text-2xl font-bold text-[var(--ui-heading)]">
                    Request received
                  </h3>
                  <p className="text-sm text-[var(--ui-muted)] max-w-md mx-auto leading-relaxed">
                    Thank you, <span className="font-semibold text-[var(--ui-heading)]">{submittedRef.name}</span>. Our hostel team has received your{' '}
                    <span className="font-medium text-[var(--ui-heading)]">{submittedRef.roomPref}</span> inquiry and will reach out via{' '}
                    <span className="font-mono">{submittedRef.phone}</span>.
                  </p>
                  <div className="text-xs text-[var(--ui-muted)] font-mono tabular-nums">
                    Reference: {submittedRef.id}
                    {submittedRef.referralCode ? ` · Referral: ${submittedRef.referralCode}` : ''}
                  </div>
                  <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-[#226B4C] hover:bg-[#1B573D] text-white text-sm font-medium px-4 py-2.5 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Message on WhatsApp
                      </a>
                    )}
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSubmittedRef(null);
                        setBookName('');
                        setBookPhone('');
                        setBookEmail('');
                        setBookNotes('');
                      }}
                    >
                      Submit another inquiry
                    </Button>
                    <Button
                      variant="primary"
                      onClick={() => onGoToLogin({ openRegistration: true, referralCode: submittedRef.referralCode || null })}
                    >
                      Complete full application
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleBookingSubmit} className="space-y-4">
                  <div className="space-y-1 pb-2 border-b border-[var(--ui-border)]">
                    <h3 className="font-display text-xl font-bold text-[var(--ui-heading)]">
                      {snapshot.openBeds > 0 ? 'Book a Room / Join Waitlist' : 'Join the Waitlist'}
                    </h3>
                    <p className="text-sm text-[var(--ui-muted)]">
                      No account needed. Tell us what you need and our team will confirm room availability directly.
                    </p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Full name *">
                      <input
                        value={bookName}
                        onChange={(e) => setBookName(e.target.value)}
                        placeholder="e.g. Chiko Banda"
                        maxLength={140}
                        className={inputCls}
                      />
                    </Field>
                    <Field label="WhatsApp / phone number *">
                      <input
                        type="tel"
                        value={bookPhone}
                        onChange={(e) => setBookPhone(e.target.value)}
                        placeholder="e.g. 0991234567"
                        maxLength={32}
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Email address (optional)">
                      <input
                        type="email"
                        value={bookEmail}
                        onChange={(e) => setBookEmail(e.target.value)}
                        placeholder="name@email.com"
                        maxLength={160}
                        className={inputCls}
                      />
                    </Field>
                    <Field label="Resident category">
                      <select
                        value={bookCat}
                        onChange={(e) =>
                          setBookCat(e.target.value as 'Student' | 'Non-student resident')
                        }
                        className={inputCls}
                      >
                        <option value="Student">Student</option>
                        <option value="Non-student resident">Non-student resident</option>
                      </select>
                    </Field>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Room preference">
                      <select
                        value={bookRoomPref}
                        onChange={(e) =>
                          setBookRoomPref(
                            e.target.value as 'Single' | 'Shared' | 'Monthly' | 'Waitlist'
                          )
                        }
                        className={inputCls}
                      >
                        <option value="Single">Single Room</option>
                        <option value="Shared">Shared Room</option>
                        <option value="Monthly">Monthly Plan</option>
                        <option value="Waitlist">Waitlist (next available)</option>
                      </select>
                    </Field>
                    <Field label="Preferred move-in term">
                      <input
                        value={bookTerm}
                        onChange={(e) => setBookTerm(e.target.value)}
                        placeholder={snapshot.semesterLabel || 'e.g. Next semester'}
                        maxLength={80}
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <Field label="Referral code (optional)">
                      <input
                        value={bookRefCode}
                        onChange={(e) => setBookRefCode(e.target.value.toUpperCase())}
                        placeholder="e.g. TNC-0001"
                        maxLength={24}
                        className={`${inputCls} font-mono uppercase`}
                      />
                    </Field>
                    <Field label="Questions or notes (optional)">
                      <input
                        value={bookNotes}
                        onChange={(e) => setBookNotes(e.target.value)}
                        placeholder="Roommate request, arrival date, parent call"
                        maxLength={800}
                        className={inputCls}
                      />
                    </Field>
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3.5 py-2.5 text-xs font-medium text-[#A23B36] dark:text-[#F49B96]"
                    >
                      {formError}
                    </div>
                  )}

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                    <Button type="submit" variant="primary" size="lg" disabled={submitting}>
                      <span>{submitting ? 'Submitting...' : 'Send Room Inquiry'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                    <button
                      type="button"
                      onClick={() => onGoToLogin({ openRegistration: true, referralCode: normalizeReferralCode(bookRefCode) })}
                      className="text-xs font-medium text-[var(--ui-muted)] hover:text-[var(--ui-heading)] underline underline-offset-4 cursor-pointer"
                    >
                      Ready with your ID? Fill full application
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[var(--ui-border)] bg-[var(--ui-surface)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-3.5">
            <div className="dark:bg-white dark:rounded-lg dark:p-1 shrink-0">
              <BrandLogo className="h-9 w-auto" />
            </div>
            <div>
              <div className="font-display font-bold text-sm text-[var(--ui-heading)]">
                {snapshot.name}
              </div>
              <div className="text-xs text-[var(--ui-muted)]">
                {snapshot.location} · {snapshot.semesterLabel}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-[var(--ui-muted)]">
            <a href="#gallery" className="hover:text-[var(--ui-heading)]">Gallery</a>
            <a href="#services" className="hover:text-[var(--ui-heading)]">Services</a>
            <a href="#reviews" className="hover:text-[var(--ui-heading)]">Reviews</a>
            <a href="#rooms" className="hover:text-[var(--ui-heading)]">Rooms</a>
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--ui-accent)] hover:underline"
              >
                WhatsApp Inquiry
              </a>
            )}
            <button
              type="button"
              onClick={() => onGoToLogin({ referralCode: bookRefCode || activeRefCode })}
              className="text-[var(--ui-heading)] hover:text-[var(--ui-accent)] font-semibold cursor-pointer"
            >
              Sign in
            </button>
          </div>
        </div>
      </footer>

      {/* Uncropped Full-Screen Photo Lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title || snapshot.name}
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-50 bg-black/92 flex items-center justify-center p-4 sm:p-8"
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="Close photo viewer"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-5xl w-full flex flex-col items-center gap-3"
          >
            <img
              src={lightbox.image}
              alt={lightbox.title || snapshot.name}
              referrerPolicy="no-referrer"
              className="max-h-[80vh] w-auto max-w-full rounded-2xl object-contain"
            />
            {(lightbox.title || lightbox.subtitle) && (
              <div className="text-center max-w-2xl px-2">
                {lightbox.title && (
                  <div className="text-base sm:text-lg font-semibold text-white">
                    {lightbox.title}
                  </div>
                )}
                {lightbox.subtitle && (
                  <div className="text-xs sm:text-sm text-white/80 mt-0.5">
                    {lightbox.subtitle}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

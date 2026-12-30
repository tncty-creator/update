import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import heroExteriorImg from '../assets/images/tncty_hero_exterior_1798542063552.jpg';
import studyLoungeImg from '../assets/images/tncty_study_lounge_1798542065380.jpg';
import bedroomSuiteImg from '../assets/images/tncty_bedroom_suite_1798542063814.jpg';
import courtyardLifeImg from '../assets/images/tncty_courtyard_life_1798542066081.jpg';
import { today, uid, waLink } from './constants';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  HostelState,
  PublicBookingInquiry,
  PublicShowcaseSnapshot,
  Resident,
  ServiceReview,
  ShowcaseHighlight,
  ShowcaseRatingMetricKey,
  ShowcaseReviewSummary,
  ShowcaseServiceItem,
  ShowcaseSlide,
} from '../types';

export const SHOWCASE_RATING_METRICS: Array<{ key: ShowcaseRatingMetricKey; label: string }> = [
  { key: 'wifi', label: 'WiFi & Connectivity' },
  { key: 'security', label: 'Security & Access' },
  { key: 'studyEnvironment', label: 'Study Space & Quiet' },
  { key: 'cleanliness', label: 'Cleanliness' },
  { key: 'powerWater', label: 'Power & Water' },
  { key: 'managementSupport', label: 'Management Support' },
  { key: 'facilities', label: 'Room & Facilities' },
  { key: 'community', label: 'Resident Community' },
];

const RATING_METRIC_KEY_SET = new Set<ShowcaseRatingMetricKey>(
  SHOWCASE_RATING_METRICS.map((m) => m.key)
);

export const DEFAULT_REFERRAL_REWARD_TEXT =
  'Priority room selection badge for next semester when your referred friend moves in.';

export const DEFAULT_SHOWCASE_SERVICES: ShowcaseServiceItem[] = [
  {
    id: 'srv_wifi',
    title: 'Campus-Grade WiFi & Study Connectivity',
    description:
      'Reliable high-speed coverage across bedrooms and shared study spaces so lectures, submissions, and research stay uninterrupted.',
    detail: 'Included in semester rent',
    featured: true,
  },
  {
    id: 'srv_security',
    title: '24/7 Controlled Access & Residence Security',
    description:
      'Perimeter security, monitored entry, and on-site caretaker support giving students and families genuine peace of mind.',
    detail: 'Night & weekend coverage',
    featured: true,
  },
  {
    id: 'srv_power_water',
    title: 'Backup Power & Consistent Water Supply',
    description:
      'Planned backup utilities and dedicated water storage keep study hours, lighting, and daily routines steady.',
    detail: 'Resilient utility setup',
  },
  {
    id: 'srv_study',
    title: 'Dedicated Quiet Study Spaces',
    description:
      'Bright oak study desks, focused quiet hours, and calm reading areas built specifically for exam preparation.',
    detail: 'Open daily',
  },
  {
    id: 'srv_portal',
    title: 'Transparent Digital Receipts & Sponsor Links',
    description:
      'Every payment produces an official numbered receipt, room inventory checklist, and shareable semester statement for parents.',
    detail: 'Instant resident portal',
  },
  {
    id: 'srv_community',
    title: 'Moderated Noticeboard & Community Life',
    description:
      'Connect with fellow residents for study groups, town rideshares, moving-out textbooks, and annual service awards.',
    detail: 'Admin-moderated',
  },
];

export const DEFAULT_SHOWCASE_SLIDES: ShowcaseSlide[] = [
  {
    id: 'default_hero',
    image: heroExteriorImg,
    tag: 'Residence',
    title: 'Calm, modern student living built for focus',
    subtitle:
      'Bright sunlit rooms, landscaped courtyards, and transparent digital management for students and families.',
    active: true,
    order: 0,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'default_study',
    image: studyLoungeImg,
    tag: 'Study Lounge',
    title: 'Quiet spaces designed for deep exam preparation',
    subtitle:
      'Long oak study desks, natural daylight, and steady connectivity throughout the semester.',
    active: true,
    order: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'default_bedroom',
    image: bedroomSuiteImg,
    tag: 'Rooms',
    title: 'Clean, well-kept single and shared suites',
    subtitle:
      'Move in with a documented room inventory checklist and reserve your preferred room ahead of each term.',
    active: true,
    order: 2,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'default_courtyard',
    image: courtyardLifeImg,
    tag: 'Courtyard',
    title: 'Shaded outdoor spaces to unwind and connect',
    subtitle:
      'Meet study partners, enjoy fresh air after lectures, and settle into a welcoming hostel community.',
    active: true,
    order: 3,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export const DEFAULT_SHOWCASE_SLIDE_IDS = DEFAULT_SHOWCASE_SLIDES.map((s) => s.id);
const DEFAULT_SLIDE_ID_SET = new Set(DEFAULT_SHOWCASE_SLIDE_IDS);

export function isBuiltInShowcaseSlideId(id?: string): boolean {
  return Boolean(id && DEFAULT_SLIDE_ID_SET.has(id));
}

export function mergeShowcaseSlides(
  customSlides: ShowcaseSlide[] = [],
  hiddenDefaultSlideIds: string[] = [],
  includeInactive = false
): ShowcaseSlide[] {
  const hiddenSet = new Set(hiddenDefaultSlideIds || []);
  const customValid = (customSlides || []).filter(
    (s) => s && isSafeShowcaseImageUrl(s.image)
  );
  const customIdSet = new Set(customValid.map((s) => s.id));
  const defaults = DEFAULT_SHOWCASE_SLIDES.filter(
    (s) => !hiddenSet.has(s.id) && !customIdSet.has(s.id)
  );
  const combined = [...customValid, ...defaults].sort(
    (a, b) => (a.order ?? 999) - (b.order ?? 999)
  );
  return includeInactive ? combined : combined.filter((s) => s.active);
}

export const MAX_SHOWCASE_SLIDE_BYTES = 115000;

export function isSafeShowcaseImageUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.length > 125000) return false;
  if (/^https:\/\/[^\s]+$/i.test(trimmed)) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) return true;
  // Allow Vite-bundled static local assets (never javascript: or data:image/svg+xml)
  if (/^\/(?!\/)(assets|src\/assets)\/[^\s"'<>]+\.(jpg|jpeg|png|webp)(\?[^\s"'<>]*)?$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export async function compressShowcaseImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPG, PNG, or WebP).');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected photo.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load the selected photo.'));
    el.src = rawUrl;
  });

  const attempts = [
    { maxW: 1280, maxH: 800, quality: 0.78 },
    { maxW: 1120, maxH: 720, quality: 0.7 },
    { maxW: 960, maxH: 640, quality: 0.62 },
    { maxW: 820, maxH: 560, quality: 0.56 },
    { maxW: 680, maxH: 480, quality: 0.48 },
    { maxW: 540, maxH: 380, quality: 0.42 },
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
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    ctx.fillStyle = '#0E2F2D';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL('image/jpeg', step.quality);
    if (out.length <= MAX_SHOWCASE_SLIDE_BYTES) {
      return out;
    }
  }

  throw new Error('This photo is too large to optimize cleanly. Please choose a smaller image.');
}

/** Converts a bundled built-in slide asset URL into a compact JPEG data URL for Firestore persistence. */
export async function compressShowcaseImageFromUrl(url: string): Promise<string> {
  if (/^https:\/\/[^\s]+$/i.test(url.trim())) return url.trim();
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url.trim())) {
    if (url.trim().length <= 125000) return url.trim();
  }
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not prepare built-in photo for saving.'));
    el.src = url;
  });

  const attempts = [
    { maxW: 1200, maxH: 760, quality: 0.76 },
    { maxW: 1024, maxH: 640, quality: 0.68 },
    { maxW: 880, maxH: 560, quality: 0.6 },
    { maxW: 720, maxH: 480, quality: 0.52 },
  ];

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image processing is not available in this browser.');

  for (const step of attempts) {
    const scale = Math.min(
      1,
      step.maxW / Math.max(1, img.width),
      step.maxH / Math.max(1, img.height)
    );
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    ctx.fillStyle = '#0E2F2D';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL('image/jpeg', step.quality);
    if (out.length <= MAX_SHOWCASE_SLIDE_BYTES) {
      return out;
    }
  }

  throw new Error('Could not optimize the built-in photo under the storage limit.');
}

export function normalizeReferralCode(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!/^[A-Z0-9-]{3,24}$/.test(cleaned)) return null;
  return cleaned;
}

export function getResidentReferralCode(resident: Pick<Resident, 'id' | 'un' | 'referralCode'>): string {
  const fromField = normalizeReferralCode(resident.referralCode);
  if (fromField) return fromField;
  const fromUn = normalizeReferralCode(resident.un);
  if (fromUn) return fromUn;
  const fallback = `TNC-${resident.id.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase()}`;
  return normalizeReferralCode(fallback) || 'TNCTY-RES';
}

export function findReferrerByCode(
  students: Resident[],
  code?: string | null
): Resident | undefined {
  const normalized = normalizeReferralCode(code);
  if (!normalized) return undefined;
  return students.find(
    (s) => !s.former && getResidentReferralCode(s) === normalized
  );
}

export function buildReferralUrl(code: string): string {
  const normalized = normalizeReferralCode(code) || code;
  if (typeof window === 'undefined') return `?view=showcase&ref=${encodeURIComponent(normalized)}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('view', 'showcase');
  url.searchParams.set('ref', normalized);
  return url.toString();
}

export function buildShowcaseUrl(): string {
  if (typeof window === 'undefined') return '?view=showcase';
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('view', 'showcase');
  return url.toString();
}

export function buildReferralWhatsAppUrl(
  code: string,
  hostelName: string,
  rewardText?: string
): string {
  const link = buildReferralUrl(code);
  const rewardLine = rewardText?.trim()
    ? `\n\nUse my code ${code} when applying so I can earn credit too!`
    : `\n\nUse my referral code: ${code}`;
  const msg = `Hey! Check out ${hostelName} — verified student reviews, room photos, and services are all here:\n${link}${rewardLine}`;
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export function buildPublicInquiryWhatsAppUrl(
  phone: string,
  hostelName: string,
  cc = '265'
): string {
  return waLink(
    phone,
    cc,
    `Hello ${hostelName}, I viewed the Life at TNCTY showcase and would like to inquire about room availability.`
  );
}

const round1 = (val: number): number => Math.round(val * 10) / 10;

export function computeReviewSummary(
  reviews: ServiceReview[],
  options?: {
    hiddenMetrics?: ShowcaseRatingMetricKey[];
    excludedReviewIds?: string[];
  }
): ShowcaseReviewSummary {
  const excludedSet = new Set(options?.excludedReviewIds || []);
  const hiddenSet = new Set(options?.hiddenMetrics || []);
  const valid = (reviews || []).filter(
    (r) =>
      r &&
      !excludedSet.has(r.id) &&
      r.ratings &&
      typeof r.overallScore === 'number' &&
      Number.isFinite(r.overallScore)
  );
  if (valid.length === 0) {
    return {
      count: 0,
      overallAvg: 0,
      recommendPercent: 0,
      wifi: 0,
      cleanliness: 0,
      security: 0,
      powerWater: 0,
      studyEnvironment: 0,
      managementSupport: 0,
      facilities: 0,
      community: 0,
    };
  }
  const avg = (fn: (r: ServiceReview) => number) =>
    round1(valid.reduce((sum, r) => sum + (Number(fn(r)) || 0), 0) / valid.length);
  const recommendCount = valid.filter(
    (r) => r.wouldRecommend === 'Definitely' || r.wouldRecommend === 'Probably'
  ).length;
  const metricsSummary = {
    wifi: avg((r) => r.ratings.wifi),
    cleanliness: avg((r) => r.ratings.cleanliness),
    security: avg((r) => r.ratings.security),
    powerWater: avg((r) => r.ratings.powerWater),
    studyEnvironment: avg((r) => r.ratings.studyEnvironment),
    managementSupport: avg((r) => r.ratings.managementSupport),
    facilities: avg((r) => r.ratings.facilities),
    community: avg((r) => r.ratings.community),
  };
  const visibleKeys = SHOWCASE_RATING_METRICS.map((m) => m.key).filter((k) => !hiddenSet.has(k));
  const overallAvg =
    visibleKeys.length > 0 && hiddenSet.size > 0
      ? round1(
          visibleKeys.reduce((sum, k) => sum + (metricsSummary[k] || 0), 0) / visibleKeys.length
        )
      : avg((r) => r.overallScore);

  return {
    count: valid.length,
    overallAvg,
    recommendPercent: Math.round((recommendCount / valid.length) * 100),
    ...metricsSummary,
  };
}

export function extractPublicHighlights(
  reviews: ServiceReview[],
  hiddenIds: string[] = [],
  excludedReviewIds: string[] = []
): ShowcaseHighlight[] {
  const hiddenSet = new Set([...(hiddenIds || []), ...(excludedReviewIds || [])]);
  return (reviews || [])
    .filter(
      (r) =>
        !hiddenSet.has(r.id) &&
        typeof r.highlightText === 'string' &&
        r.highlightText.trim().length >= 16 &&
        r.overallScore >= 4
    )
    .sort((a, b) => b.overallScore - a.overallScore || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6)
    .map((r) => {
      // Zero-PII author label: anonymous or first name + study year only
      const firstName = !r.isAnonymous
        ? (r.residentName || '').trim().split(/\s+/)[0]?.slice(0, 28)
        : '';
      const yearText = r.academicYear ? `Year ${r.academicYear} Resident` : 'Verified Resident';
      const authorLabel = firstName ? `${firstName} · ${yearText}` : yearText;
      return {
        id: r.id,
        quote: r.highlightText!.trim().slice(0, 320),
        authorLabel: authorLabel.slice(0, 60),
        overallScore: round1(r.overallScore),
        ...(r.semesterLabel ? { semesterLabel: r.semesterLabel.slice(0, 48) } : {}),
      };
    });
}

export function buildShowcaseSnapshotFromState(
  state: HostelState,
  overrides?: Partial<
    Pick<
      PublicShowcaseSnapshot,
      | 'headline'
      | 'subheadline'
      | 'contactWa'
      | 'referralEnabled'
      | 'referralRewardText'
      | 'referralPriorityEnabled'
      | 'services'
      | 'hiddenReviewIds'
      | 'hiddenDefaultSlideIds'
      | 'showReviewsSection'
      | 'hiddenRatingMetrics'
      | 'excludedReviewIds'
    >
  >
): PublicShowcaseSnapshot {
  const prev = state.showcase;
  const activeRooms = state.rooms || [];
  const totalCapacity = activeRooms.reduce((sum, rm) => sum + Math.max(0, rm.cap || 0), 0);
  const occupiedCount = (state.students || []).filter((s) => !s.former && !s.suspended).length;
  const openBeds = Math.max(0, totalCapacity - occupiedCount);
  const hiddenReviewIds = (overrides?.hiddenReviewIds ?? prev?.hiddenReviewIds ?? []).slice(0, 200);
  const hiddenDefaultSlideIds = Array.from(
    new Set(
      (overrides?.hiddenDefaultSlideIds ?? prev?.hiddenDefaultSlideIds ?? [])
        .filter((id) => DEFAULT_SLIDE_ID_SET.has(id))
    )
  ).slice(0, 20);
  const showReviewsSection =
    overrides?.showReviewsSection ?? prev?.showReviewsSection ?? true;
  const hiddenRatingMetrics = Array.from(
    new Set(
      (overrides?.hiddenRatingMetrics ?? prev?.hiddenRatingMetrics ?? [])
        .filter((k): k is ShowcaseRatingMetricKey => RATING_METRIC_KEY_SET.has(k))
    )
  ).slice(0, 8);
  const excludedReviewIds = Array.from(
    new Set(overrides?.excludedReviewIds ?? prev?.excludedReviewIds ?? [])
  ).slice(0, 200);
  const reviews = state.serviceReviews || [];
  const services = (
    overrides?.services ??
    (prev?.services && prev.services.length > 0 ? prev.services : DEFAULT_SHOWCASE_SERVICES)
  )
    .slice(0, 12)
    .map((s) => ({
      id: (s.id || `srv_${uid()}`).slice(0, 60),
      title: String(s.title || '').trim().slice(0, 90),
      description: String(s.description || '').trim().slice(0, 260),
      ...(s.detail?.trim() ? { detail: s.detail.trim().slice(0, 60) } : {}),
      ...(s.featured ? { featured: true } : {}),
    }))
    .filter((s) => s.title.length > 0);

  const contactWa = (
    overrides?.contactWa ??
    prev?.contactWa ??
    state.cfg.showcaseContactWa ??
    ''
  )
    .trim()
    .slice(0, 32);

  const referralRewardText = (
    overrides?.referralRewardText ??
    prev?.referralRewardText ??
    state.cfg.referralRewardText ??
    DEFAULT_REFERRAL_REWARD_TEXT
  )
    .trim()
    .slice(0, 240);

  return {
    id: 'main',
    name: (state.cfg.name || 'TNCTY Hostel').slice(0, 120),
    shortName: (state.cfg.shortName || 'TNCTY').slice(0, 32),
    location: (state.cfg.location || 'Blantyre, Malawi').slice(0, 120),
    slogan: (state.cfg.slogan || 'Focused student living with transparent management.').slice(0, 200),
    headline: (
      overrides?.headline ??
      prev?.headline ??
      'Quiet rooms, steady utilities, and a community built for your degree'
    )
      .trim()
      .slice(0, 160),
    subheadline: (
      overrides?.subheadline ??
      prev?.subheadline ??
      'Browse verified yearly resident scores, explore our spaces and services, and reserve a room before the next semester begins.'
    )
      .trim()
      .slice(0, 320),
    semesterLabel: (state.cfg.sem || 'Current Semester').slice(0, 80),
    currency: (state.cfg.cur || 'MK').slice(0, 16),
    rateSingle: Math.max(0, Number(state.cfg.rS) || 0),
    rateShared: Math.max(0, Number(state.cfg.rD) || 0),
    rateMonthly: Math.max(0, Number(state.cfg.rM) || 0),
    totalRooms: activeRooms.length,
    openBeds,
    ...(contactWa ? { contactWa } : {}),
    referralEnabled: overrides?.referralEnabled ?? prev?.referralEnabled ?? true,
    ...(referralRewardText ? { referralRewardText } : {}),
    referralPriorityEnabled:
      overrides?.referralPriorityEnabled ??
      prev?.referralPriorityEnabled ??
      state.cfg.referralPriorityEnabled ??
      true,
    services,
    reviewSummary: computeReviewSummary(reviews, {
      hiddenMetrics: hiddenRatingMetrics,
      excludedReviewIds,
    }),
    highlights: extractPublicHighlights(reviews, hiddenReviewIds, excludedReviewIds),
    ...(hiddenReviewIds.length > 0 ? { hiddenReviewIds } : {}),
    ...(hiddenDefaultSlideIds.length > 0 ? { hiddenDefaultSlideIds } : {}),
    showReviewsSection,
    ...(hiddenRatingMetrics.length > 0 ? { hiddenRatingMetrics } : {}),
    ...(excludedReviewIds.length > 0 ? { excludedReviewIds } : {}),
    updatedAt: new Date().toISOString().slice(0, 40),
  };
}

export function sanitizeShowcaseSlide(slide: ShowcaseSlide): ShowcaseSlide {
  return {
    id: String(slide.id || `ssl_${uid()}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
    image: String(slide.image || '').trim().slice(0, 125000),
    ...(slide.title?.trim() ? { title: slide.title.trim().slice(0, 120) } : {}),
    ...(slide.subtitle?.trim() ? { subtitle: slide.subtitle.trim().slice(0, 260) } : {}),
    ...(slide.tag?.trim() ? { tag: slide.tag.trim().slice(0, 60) } : {}),
    active: Boolean(slide.active),
    order: Math.max(0, Math.min(500, Math.round(Number(slide.order) || 0))),
    updatedAt: (slide.updatedAt || new Date().toISOString()).slice(0, 40),
  };
}

export async function fetchPublicShowcase(): Promise<PublicShowcaseSnapshot | null> {
  try {
    const snap = await getDoc(doc(db, 'publicShowcase', 'main'));
    if (!snap.exists()) return null;
    const data = snap.data() as PublicShowcaseSnapshot;
    if (!data || data.id !== 'main') return null;
    return data;
  } catch (err) {
    // Public showcase falls back gracefully to local/default view when offline or not yet published
    console.warn('Could not load public showcase snapshot:', err);
    return null;
  }
}

export async function publishPublicShowcase(snapshot: PublicShowcaseSnapshot): Promise<void> {
  try {
    await setDoc(doc(db, 'publicShowcase', 'main'), snapshot);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'publicShowcase/main');
    throw err;
  }
}

export async function fetchPublicSlides(includeInactive = false): Promise<ShowcaseSlide[]> {
  try {
    const col = collection(db, 'publicSlides');
    const q = includeInactive
      ? query(col, limit(40))
      : query(col, where('active', '==', true), limit(24));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ShowcaseSlide)
      .filter((s) => s && isSafeShowcaseImageUrl(s.image))
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  } catch (err) {
    console.warn('Could not load public showcase slides:', err);
    return [];
  }
}

export async function savePublicSlide(slide: ShowcaseSlide): Promise<ShowcaseSlide> {
  const clean = sanitizeShowcaseSlide(slide);
  if (!isSafeShowcaseImageUrl(clean.image)) {
    throw new Error('Slide image must be a valid compressed photo or https:// link.');
  }
  try {
    await setDoc(doc(db, 'publicSlides', clean.id), clean);
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicSlides/${clean.id}`);
    throw err;
  }
}

export async function deletePublicSlide(slideId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'publicSlides', slideId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `publicSlides/${slideId}`);
    throw err;
  }
}

export async function submitPublicBooking(input: {
  name: string;
  phone: string;
  email?: string;
  cat: 'Student' | 'Non-student resident';
  roomPref: 'Single' | 'Shared' | 'Monthly' | 'Waitlist';
  moveInTerm?: string;
  notes?: string;
  referralCode?: string | null;
}): Promise<PublicBookingInquiry> {
  const cleanName = input.name.trim().slice(0, 140);
  const cleanPhone = input.phone.trim().slice(0, 32);
  const cleanEmail = input.email?.trim().toLowerCase().slice(0, 160);
  const cleanMoveIn = input.moveInTerm?.trim().slice(0, 80);
  const cleanNotes = input.notes?.trim().slice(0, 800);
  const cleanRef = normalizeReferralCode(input.referralCode);

  if (cleanName.length < 2) throw new Error('Please enter your full name.');
  if (cleanPhone.replace(/\D/g, '').length < 7) {
    throw new Error('Please enter a valid WhatsApp or phone number.');
  }
  if (cleanEmail && !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  const nowIso = new Date().toISOString().slice(0, 40);
  const docData: PublicBookingInquiry = {
    id: `bk_${uid()}`,
    name: cleanName,
    phone: cleanPhone,
    ...(cleanEmail ? { email: cleanEmail } : {}),
    cat: input.cat === 'Non-student resident' ? 'Non-student resident' : 'Student',
    roomPref: input.roomPref,
    ...(cleanMoveIn ? { moveInTerm: cleanMoveIn } : {}),
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    ...(cleanRef ? { referralCode: cleanRef } : {}),
    source: 'showcase',
    date: today(),
    st: 'New',
    createdAt: nowIso,
  };

  try {
    await setDoc(doc(db, 'publicBookings', docData.id), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `publicBookings/${docData.id}`);
    throw err;
  }
  return docData;
}

export async function fetchPublicBookings(): Promise<PublicBookingInquiry[]> {
  try {
    const snap = await getDocs(query(collection(db, 'publicBookings'), limit(200)));
    return snap.docs
      .map((d) => d.data() as PublicBookingInquiry)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'publicBookings');
    return [];
  }
}

export async function updatePublicBooking(booking: PublicBookingInquiry): Promise<void> {
  try {
    await setDoc(doc(db, 'publicBookings', booking.id), booking);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicBookings/${booking.id}`);
    throw err;
  }
}

export async function deletePublicBooking(bookingId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'publicBookings', bookingId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `publicBookings/${bookingId}`);
    throw err;
  }
}

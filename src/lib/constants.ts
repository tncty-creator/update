import type { AccountCode, AccountDef, AwardCategory, PaymentMethod, RentalPlan } from '../types';

export const LOGO_SRC = '/assets/aistudio/file_000000002bcc8211bcc061595433848f_c7643a65.png';

export const DEFAULT_TERMS = `1. Rentals must be paid on the agreed dates according to your rental agreement.
2. Damage to hostel property beyond reasonable wear and tear is charged separately to the resident responsible. Paying damage charges does not reduce your rental balance.
3. Strictly monthly residents who have been allocated a room are charged in full for the semester opening month, even if they arrive late. A room is only charged once it has been allocated and made available to the resident.
4. Strictly monthly residents must give at least one full month's notice before leaving, and any month started is charged in full with no pro-rating.
5. Residents leaving at the end of a semester must settle all outstanding rentals and damage charges. Residents continuing into the next semester must renew or extend their rental agreement.
6. Submitted payment proofs remain pending verification until approved by the administrator and reflected on an official TENACITY Hostel receipt.
7. Respect other residents, keep shared spaces clean, and cooperate with hostel staff.`;

export const CHART_OF_ACCOUNTS: Record<AccountCode, AccountDef> = {
  '1000': {
    code: '1000',
    name: 'Cash & Mobile Money',
    type: 'Asset',
    normalBalance: 'debit',
    description: 'Approved receipts in cash, Airtel Money, TNM Mpamba, or bank transfer.',
  },
  '1100': {
    code: '1100',
    name: 'Rental Receivables',
    type: 'Asset',
    normalBalance: 'debit',
    description: 'Unpaid rental charges owed by residents under active agreements.',
  },
  '1200': {
    code: '1200',
    name: 'Damage Receivables',
    type: 'Asset',
    normalBalance: 'debit',
    description: 'Unpaid property damage charges tracked separately from rentals.',
  },
  '2000': {
    code: '2000',
    name: 'Advance Rental Payments',
    type: 'Liability',
    normalBalance: 'credit',
    description: 'Rentals received ahead of future billing periods (unallocated credit).',
  },
  '2100': {
    code: '2100',
    name: 'Refundable Security Deposits',
    type: 'Liability',
    normalBalance: 'credit',
    description: 'Holiday and short-stay deposits held in trust (not income).',
  },
  '4000': {
    code: '4000',
    name: 'Rental Income',
    type: 'Revenue',
    normalBalance: 'credit',
    description: 'Semester and monthly accommodation rental income.',
  },
  '4100': {
    code: '4100',
    name: 'Damage Recovery Income',
    type: 'Revenue',
    normalBalance: 'credit',
    description: 'Assessed property damage charges and verified deposit deductions.',
  },
  '4200': {
    code: '4200',
    name: 'Holiday & Short-Stay Income',
    type: 'Revenue',
    normalBalance: 'credit',
    description: 'Holiday accommodation and supplementary exam short-stay rentals.',
  },
  '4300': {
    code: '4300',
    name: 'Room Reservation Fees (Non-Refundable)',
    type: 'Revenue',
    normalBalance: 'credit',
    description: 'Non-refundable room reservation fees, tracked separately from rental fees.',
  },
  '5000': {
    code: '5000',
    name: 'Operating Expenses',
    type: 'Expense',
    normalBalance: 'debit',
    description: 'Paid security, cleaning, utilities, maintenance, and supplies.',
  },
};

export const PLAN_LABELS: Record<RentalPlan, string> = {
  full: 'Semester · Full upfront',
  twice: 'Semester · Two instalments',
  monthly: 'Semester · Monthly instalments',
  strict: 'Strictly monthly (full month billed)',
  special: 'Special negotiated rental agreement',
};

export const PLAN_SHORT: Record<RentalPlan, string> = {
  full: 'Full upfront',
  twice: 'Two instalments',
  monthly: 'Monthly instalments',
  strict: 'Strictly monthly',
  special: 'Special agreement',
};

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Airtel Money',
  'TNM Mpamba',
  'Bank transfer',
  'Cash',
  'Other',
];

export const EXPENSE_CATEGORIES = [
  'Security',
  'Cleaning',
  'Maintenance',
  'Utilities',
  'Supplies',
  'Other',
] as const;

export const EDU_LEVELS = [
  'Certificate',
  'Diploma',
  'Undergraduate',
  'Postgraduate Diploma',
  "Master's Degree",
  'Doctoral Degree (PhD)',
  'Other',
];

export const STUDY_STAGES = [
  'Year 1',
  'Year 2',
  'Year 3',
  'Year 4',
  'Year 5 (Honours)',
  'Research/Thesis Stage',
  'Other',
];

export const parseAcademicYearFromStage = (
  stg?: string
): 1 | 2 | 3 | 4 | 5 | undefined => {
  if (!stg) return undefined;
  const s = stg.trim().toLowerCase();
  if (s.startsWith('year 1')) return 1;
  if (s.startsWith('year 2')) return 2;
  if (s.startsWith('year 3')) return 3;
  if (s.startsWith('year 4')) return 4;
  if (s.startsWith('year 5') || s.includes('honours')) return 5;
  return undefined;
};

export const stageFromAcademicYear = (year: 1 | 2 | 3 | 4 | 5): string =>
  year === 5 ? 'Year 5 (Honours)' : `Year ${year}`;

export const getPreferredFirstName = (resident: {
  preferredName?: string;
  name: string;
}): string => {
  const pref = (resident.preferredName || '').trim();
  if (pref) return pref;
  const first = (resident.name || '').trim().split(/\s+/)[0];
  return first || 'Resident';
};

export const FUNDING_SOURCES = [
  'Self-sponsored',
  'Parent',
  'Guardian',
  'Organisation',
  'Scholarship',
  'Other',
];

export const ID_TYPES = [
  'Student ID',
  'National ID',
  'Passport',
  'Driver licence',
];

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);

export const today = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Blantyre' });

export const addDays = (dateStr: string, days: number): string => {
  const base = dateStr || today();
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export const addMonths = (dateStr: string, months: number): string => {
  const base = dateStr || today();
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};

export const dayDiff = (targetDate: string): number => {
  const a = new Date(`${targetDate}T00:00:00Z`).getTime();
  const b = new Date(`${today()}T00:00:00Z`).getTime();
  return Math.round((a - b) / 86400000);
};

export const monthLabel = (ym: string): string => {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

export const hashPw = (s: string): string => {
  let h = 2166136261;
  const salt = 'tenacity_hostel_secure_salt_2027_v2#';
  const salted = salt + s + salt + s.length;
  for (let i = 0; i < salted.length; i++) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const hex = (h >>> 0).toString(16);
  let h2 = 3735928559;
  for (let i = 0; i < salted.length; i++) {
    h2 ^= salted.charCodeAt(salted.length - 1 - i);
    h2 = Math.imul(h2, 2654435761);
  }
  return hex + '-' + (h2 >>> 0).toString(16) + '-' + s.length.toString(36);
};

export const genTempPassword = (): string => {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const buf = new Uint8Array(9);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  return [...buf].map((x, i) => (i < 8 ? chars[x % chars.length] : String(x % 10))).join('');
};

export const genActivationCode = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  const raw = [...buf].map((x) => chars[x % chars.length]).join('');
  return `ACT-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
};

export const genOtp = (): string => {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return String(100000 + (buf[0] % 900000));
  }
  return String(100000 + Math.floor(Math.random() * 900000));
};

export const fmtMoney = (n: number, cur = 'MK'): string => {
  const safe = Number.isFinite(n) ? n : 0;
  const rounded = Math.round(safe);
  const abs = Math.abs(rounded).toLocaleString('en-US');
  return rounded < 0 ? `-${cur} ${abs}` : `${cur} ${abs}`;
};

export const waLink = (phone: string, text: string, cc = '265'): string => {
  let p = (phone || '').replace(/\D/g, '');
  if (p.startsWith('0')) p = cc + p.slice(1);
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
};

export const getPortalUrl = (): string => {
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin.replace('://ais-dev-', '://ais-pre-');
  return `${origin}${window.location.pathname}`;
};

export const isPwStrong = (p: string): boolean =>
  p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

export const initials = (name: string): string =>
  (name || '?')
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export const DEFAULT_AWARD_CATEGORIES: AwardCategory[] = [
  {
    id: 'best_dressed',
    title: 'Best Dressed Resident',
    description: 'Always looking sharp, fashionable, and well-groomed across the hostel and campus.',
    icon: '👔',
    active: true,
    order: 1,
  },
  {
    id: 'best_personality',
    title: 'Best Personality (Mr/Ms Congeniality)',
    description: 'Warmest smile, most approachable, respectful, and brings positive energy to everyone.',
    icon: '✨',
    active: true,
    order: 2,
  },
  {
    id: 'academic_titan',
    title: 'Academic Titan & Night Owl',
    description: 'Most disciplined scholar, always studying with dedication and inspiring academic focus.',
    icon: '📚',
    active: true,
    order: 3,
  },
  {
    id: 'neatest_space',
    title: 'Neatest & Cleanest Living Space',
    description: 'Maintains an immaculate, fresh, and orderly living room and personal space.',
    icon: '🧹',
    active: true,
    order: 4,
  },
  {
    id: 'hostel_hero',
    title: 'Good Samaritan & Hostel Hero',
    description: 'Always first to lend a helping hand, share resources, or support fellow residents.',
    icon: '🤝',
    active: true,
    order: 5,
  },
  {
    id: 'resident_comedian',
    title: 'Resident Comedian & Morale Booster',
    description: 'Brings laughter, humor, and joy to the corridors and everyday hostel life.',
    icon: '🎭',
    active: true,
    order: 6,
  },
  {
    id: 'sports_fitness',
    title: 'Fitness & Sports Champion',
    description: 'Dedicated to staying fit, energizing workouts, and active campus sports.',
    icon: '🏃',
    active: true,
    order: 7,
  },
  {
    id: 'early_bird',
    title: 'The Early Bird',
    description: 'Productive before sunrise, setting the pace for discipline and daily purpose.',
    icon: '⚡',
    active: true,
    order: 8,
  },
];

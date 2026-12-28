import { addDays, addMonths, monthLabel, today } from './constants';
import { anchorDate, getResidentFinancials, strictStartDate } from './ledger';
import type {
  HostelConfig,
  HostelState,
  PaymentPlanTimeframesConfig,
  RentalPlan,
  Resident,
} from '../types';

export const DEFAULT_PLAN_TIMEFRAMES: PaymentPlanTimeframesConfig = {
  full: {
    dueDaysAfterStart: 0,
    graceDays: 7,
  },
  twice: {
    firstDueDaysAfterStart: 0,
    secondDueMonthsAfterStart: 2,
    graceDays: 7,
  },
  monthly: {
    dueDayOfMonth: 5,
    graceDays: 5,
  },
  strict: {
    dueDayOfMonth: 5,
    graceDays: 5,
  },
  special: {
    dueDaysAfterStart: 0,
    graceDays: 7,
  },
  repeatReminderDays: 7,
};

const clampInt = (val: unknown, fallback: number, min: number, max: number): number => {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
};

const round2 = (n: number) => Math.round(n * 100) / 100;

const daysBetween = (fromDate: string, toDate: string): number => {
  const a = new Date(`${fromDate}T00:00:00Z`).getTime();
  const b = new Date(`${toDate}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
};

const ordinal = (n: number): string => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

const withDayOfMonth = (dateStr: string, dayOfMonth: number): string => {
  if (dayOfMonth <= 0) return dateStr;
  const base = dateStr || today();
  const [y, m] = base.slice(0, 7).split('-').map(Number);
  if (!y || !m) return base;
  const maxDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const clampedDay = Math.min(Math.max(1, dayOfMonth), maxDay);
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
};

export function normalizePlanTimeframes(
  raw?: Partial<PaymentPlanTimeframesConfig> | null
): PaymentPlanTimeframesConfig {
  const d = DEFAULT_PLAN_TIMEFRAMES;
  return {
    full: {
      dueDaysAfterStart: clampInt(raw?.full?.dueDaysAfterStart, d.full.dueDaysAfterStart, 0, 90),
      graceDays: clampInt(raw?.full?.graceDays, d.full.graceDays, 0, 60),
    },
    twice: {
      firstDueDaysAfterStart: clampInt(
        raw?.twice?.firstDueDaysAfterStart,
        d.twice.firstDueDaysAfterStart,
        0,
        60
      ),
      secondDueMonthsAfterStart: clampInt(
        raw?.twice?.secondDueMonthsAfterStart,
        d.twice.secondDueMonthsAfterStart,
        1,
        8
      ),
      graceDays: clampInt(raw?.twice?.graceDays, d.twice.graceDays, 0, 60),
    },
    monthly: {
      dueDayOfMonth: clampInt(raw?.monthly?.dueDayOfMonth, d.monthly.dueDayOfMonth, 0, 28),
      graceDays: clampInt(raw?.monthly?.graceDays, d.monthly.graceDays, 0, 31),
    },
    strict: {
      dueDayOfMonth: clampInt(raw?.strict?.dueDayOfMonth, d.strict.dueDayOfMonth, 0, 28),
      graceDays: clampInt(raw?.strict?.graceDays, d.strict.graceDays, 0, 31),
    },
    special: {
      dueDaysAfterStart: clampInt(
        raw?.special?.dueDaysAfterStart,
        d.special.dueDaysAfterStart,
        0,
        120
      ),
      graceDays: clampInt(raw?.special?.graceDays, d.special.graceDays, 0, 60),
    },
    repeatReminderDays: clampInt(raw?.repeatReminderDays, d.repeatReminderDays, 1, 60),
  };
}

export function sanitizePlanTimeframesForCloud(
  raw?: Partial<PaymentPlanTimeframesConfig> | null
): PaymentPlanTimeframesConfig {
  return normalizePlanTimeframes(raw);
}

export function formatPlanTimeframeSummary(
  plan: RentalPlan,
  cfg: Pick<HostelConfig, 'planTimeframes'>
): string {
  const tf = normalizePlanTimeframes(cfg.planTimeframes);
  const graceNote = (g: number) =>
    g === 0 ? 'Marked late the day after due date' : `${g}-day grace period before late`;

  if (plan === 'full') {
    const rule = tf.full;
    const duePart =
      rule.dueDaysAfterStart === 0
        ? 'Due at semester start / move-in'
        : `Due within ${rule.dueDaysAfterStart} day(s) of semester start`;
    return `${duePart} · ${graceNote(rule.graceDays)}`;
  }

  if (plan === 'twice') {
    const rule = tf.twice;
    const p1 =
      rule.firstDueDaysAfterStart === 0
        ? 'Part 1 at start'
        : `Part 1 within ${rule.firstDueDaysAfterStart} day(s) of start`;
    const p2 = `Part 2 after ${rule.secondDueMonthsAfterStart} month(s)`;
    return `${p1}, ${p2} · ${graceNote(rule.graceDays)}`;
  }

  if (plan === 'monthly') {
    const rule = tf.monthly;
    const duePart =
      rule.dueDayOfMonth === 0
        ? 'Due monthly on semester-start anniversary'
        : `Due on the ${ordinal(rule.dueDayOfMonth)} of each month`;
    return `${duePart} · ${graceNote(rule.graceDays)}`;
  }

  if (plan === 'strict') {
    const rule = tf.strict;
    const duePart =
      rule.dueDayOfMonth === 0
        ? 'Due monthly on room-allocation anniversary'
        : `Due on the ${ordinal(rule.dueDayOfMonth)} of each month`;
    return `${duePart} · ${graceNote(rule.graceDays)}`;
  }

  const rule = tf.special;
  const duePart =
    rule.dueDaysAfterStart === 0
      ? 'Due per agreed date / semester start'
      : `Due within ${rule.dueDaysAfterStart} day(s) of semester start`;
  return `${duePart} · ${graceNote(rule.graceDays)}`;
}

export interface TimeframedScheduleItem {
  date: string; // Due date YYYY-MM-DD
  graceEndDate: string; // Last day before marked Late YYYY-MM-DD
  graceDays: number;
  period: string;
  monthLabel: string;
  label: string;
  amount: number;
}

export type ScheduleItemStatus =
  | 'Paid'
  | 'Part paid'
  | 'Upcoming'
  | 'Due soon'
  | 'Grace period'
  | 'Late';

export interface EvaluatedScheduleItem extends TimeframedScheduleItem {
  amountCovered: number;
  amountRemaining: number;
  covered: boolean;
  partial: boolean;
  status: ScheduleItemStatus;
  /** Positive = days in future, 0 = due today, negative = days past due date */
  daysUntilDue: number;
  /** Positive when today > graceEndDate */
  daysPastGrace: number;
}

export interface LatePaymentStatus {
  timeframe: PaymentPlanTimeframesConfig;
  timeframeSummary: string;
  repeatReminderDays: number;
  items: EvaluatedScheduleItem[];
  missedItems: EvaluatedScheduleItem[];
  missedMonthLabels: string[];
  graceItems: EvaluatedScheduleItem[];
  upcomingItems: EvaluatedScheduleItem[];
  nextUnpaid: EvaluatedScheduleItem | null;
  totalLateAmount: number;
  maxDaysLate: number;
}

/**
 * Builds the resident's payment schedule with configured timeframe due dates
 * and grace windows, without modifying core ledger balances or journal entries.
 */
export function getTimeframedSchedule(
  state: HostelState,
  s: Resident,
  todayStr?: string
): TimeframedScheduleItem[] {
  const tf = normalizePlanTimeframes(state.cfg.planTimeframes);
  const now = todayStr || today();
  const items: TimeframedScheduleItem[] = [];

  const getGraceDaysForPlan = (plan: RentalPlan): number => {
    if (plan === 'full') return tf.full.graceDays;
    if (plan === 'twice') return tf.twice.graceDays;
    if (plan === 'monthly') return tf.monthly.graceDays;
    if (plan === 'strict') return tf.strict.graceDays;
    return tf.special.graceDays;
  };

  const planGrace = getGraceDaysForPlan(s.plan);

  if (s.carry && s.carry > 0) {
    const d = s.carryDue || state.cfg.start || now;
    items.push({
      date: d,
      graceEndDate: addDays(d, planGrace),
      graceDays: planGrace,
      period: 'Arrears',
      monthLabel: 'Previous arrears',
      label: 'Balance carried forward',
      amount: round2(s.carry),
    });
  }

  const rate = Number(s.rentalRate) || 0;
  if (rate <= 0 || s.former) return items;

  if (s.plan === 'strict') {
    const start = strictStartDate(state, s);
    const endCap = s.leave || now;
    for (let k = 0; k < 60; k++) {
      const baseMonth = addMonths(start, k);
      let dueDate = withDayOfMonth(baseMonth, tf.strict.dueDayOfMonth);
      if (dueDate < start) dueDate = start;
      // Include up to current month (matching strict monthly billing cadence)
      if (baseMonth > endCap && dueDate > endCap && k > 0) break;
      const ym = baseMonth.slice(0, 7);
      const mLabel = monthLabel(ym);
      items.push({
        date: dueDate,
        graceEndDate: addDays(dueDate, tf.strict.graceDays),
        graceDays: tf.strict.graceDays,
        period: ym,
        monthLabel: mLabel,
        label: `Month ${k + 1} (${mLabel})`,
        amount: round2(rate),
      });
    }
    return items;
  }

  const st = anchorDate(state, s);
  const en = state.cfg.end || addMonths(st, 4);

  if (s.plan === 'full' || s.plan === 'special') {
    const rule = s.plan === 'special' ? tf.special : tf.full;
    const dueDate = addDays(st, rule.dueDaysAfterStart);
    items.push({
      date: dueDate,
      graceEndDate: addDays(dueDate, rule.graceDays),
      graceDays: rule.graceDays,
      period: state.cfg.sem,
      monthLabel: state.cfg.sem,
      label: s.plan === 'special' ? 'Special agreement rental' : 'Full semester rental',
      amount: round2(rate),
    });
    return items;
  }

  if (s.plan === 'twice') {
    const rule = tf.twice;
    const half = round2(rate / 2);
    const d1 = addDays(st, rule.firstDueDaysAfterStart);
    const d2 = addMonths(st, rule.secondDueMonthsAfterStart);
    items.push({
      date: d1,
      graceEndDate: addDays(d1, rule.graceDays),
      graceDays: rule.graceDays,
      period: `${state.cfg.sem}-P1`,
      monthLabel: `Part 1 (${monthLabel(d1.slice(0, 7))})`,
      label:
        rule.firstDueDaysAfterStart === 0
          ? 'Instalment 1 of 2 (semester start)'
          : `Instalment 1 of 2 (day ${rule.firstDueDaysAfterStart} of stay)`,
      amount: half,
    });
    items.push({
      date: d2,
      graceEndDate: addDays(d2, rule.graceDays),
      graceDays: rule.graceDays,
      period: `${state.cfg.sem}-P2`,
      monthLabel: `Part 2 (${monthLabel(d2.slice(0, 7))})`,
      label: `Instalment 2 of 2 (after ${rule.secondDueMonthsAfterStart} month${rule.secondDueMonthsAfterStart === 1 ? '' : 's'})`,
      amount: round2(rate - half),
    });
    return items;
  }

  // monthly (semester monthly instalments)
  const diffMs = new Date(`${en}T00:00:00Z`).getTime() - new Date(`${st}T00:00:00Z`).getTime();
  const months = Math.max(1, Math.round(diffMs / (30.44 * 86400000)));
  const each = Math.floor(rate / months);
  for (let k = 0; k < months; k++) {
    const baseMonth = addMonths(st, k);
    let dueDate = withDayOfMonth(baseMonth, tf.monthly.dueDayOfMonth);
    if (dueDate < st) dueDate = st;
    const ym = baseMonth.slice(0, 7);
    const mLabel = monthLabel(ym);
    const amt = k === months - 1 ? round2(rate - each * (months - 1)) : each;
    items.push({
      date: dueDate,
      graceEndDate: addDays(dueDate, tf.monthly.graceDays),
      graceDays: tf.monthly.graceDays,
      period: ym,
      monthLabel: mLabel,
      label: `Instalment ${k + 1} of ${months} (${mLabel})`,
      amount: amt,
    });
  }

  return items;
}

/**
 * Evaluates a resident's payment status against their payment plan's configured
 * due timeframe and grace period, returning exact missed months/instalments.
 */
export function getLatePaymentStatus(
  state: HostelState,
  s: Resident,
  todayStr?: string
): LatePaymentStatus {
  const t = todayStr || today();
  const tf = normalizePlanTimeframes(state.cfg.planTimeframes);
  const leadDays = Math.max(1, Number(state.cfg.lead) || 3);
  const fin = getResidentFinancials(state, s);
  const schedule = getTimeframedSchedule(state, s, t);

  let cumulative = 0;
  const items: EvaluatedScheduleItem[] = schedule.map((item) => {
    const prevCum = cumulative;
    cumulative = round2(cumulative + item.amount);
    const amountCovered = round2(
      Math.max(0, Math.min(item.amount, fin.totalReceived - prevCum))
    );
    const amountRemaining = round2(Math.max(0, item.amount - amountCovered));
    const covered = amountRemaining <= 0.5;
    const partial = !covered && amountCovered > 0.5;
    const daysUntilDue = daysBetween(t, item.date);
    const daysPastGrace = daysBetween(item.graceEndDate, t);

    let status: ScheduleItemStatus;
    if (covered) {
      status = 'Paid';
    } else if (daysPastGrace > 0) {
      status = 'Late';
    } else if (daysUntilDue < 0) {
      status = 'Grace period';
    } else if (daysUntilDue <= leadDays) {
      status = 'Due soon';
    } else if (partial) {
      status = 'Part paid';
    } else {
      status = 'Upcoming';
    }

    return {
      ...item,
      amountCovered,
      amountRemaining,
      covered,
      partial,
      status,
      daysUntilDue,
      daysPastGrace: Math.max(0, daysPastGrace),
    };
  });

  const missedItems = s.former ? [] : items.filter((it) => it.status === 'Late');
  const missedMonthLabels = Array.from(new Set(missedItems.map((it) => it.monthLabel)));
  const graceItems = s.former ? [] : items.filter((it) => it.status === 'Grace period');
  const upcomingItems = s.former ? [] : items.filter((it) => it.status === 'Due soon');
  const nextUnpaid = s.former ? null : items.find((it) => !it.covered) || null;
  const totalLateAmount = round2(missedItems.reduce((acc, it) => acc + it.amountRemaining, 0));
  const maxDaysLate = missedItems.reduce((max, it) => Math.max(max, it.daysPastGrace), 0);

  return {
    timeframe: tf,
    timeframeSummary: formatPlanTimeframeSummary(s.plan, state.cfg),
    repeatReminderDays: tf.repeatReminderDays,
    items,
    missedItems,
    missedMonthLabels,
    graceItems,
    upcomingItems,
    nextUnpaid,
    totalLateAmount,
    maxDaysLate,
  };
}

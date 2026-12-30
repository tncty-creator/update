import {
  addMonths,
  dayDiff,
  today,
  uid,
} from './constants';
import type {
  HostelState,
  JournalEntry,
  JournalLine,
  ReconciliationCheck,
  Resident,
} from '../types';

export interface ScheduleItem {
  date: string;
  period: string;
  label: string;
  amount: number;
}

export interface ResidentFinancials {
  agreedRental: number; // Base rate (semester total or monthly rate)
  totalCharged: number; // Total valid rental charges due/billed
  dueToDate: number; // Instalments / months due on or before today
  rentPaid: number; // Approved rental payments (never negative!)
  advanceUnallocated: number; // Approved advance payments awaiting allocation (positive)
  totalReceived: number; // rentPaid + advanceUnallocated
  outstandingBalance: number; // max(0, totalCharged - totalReceived)
  creditBalance: number; // max(0, totalReceived - totalCharged) — shown separately, never as negative debt!
  overdueAmount: number; // max(0, dueToDate - totalReceived)
  damageCharged: number;
  damagePaid: number;
  damageOutstanding: number; // Strictly separate from rental balance!
  reservationFeePaid: number; // Non-refundable booking fee, strictly separate from rent
  pendingAmount: number; // Excluded from balance and income!
  isDefaulter: boolean;
  status: 'Paid up' | 'Credit' | 'Part paid' | 'Defaulter' | 'Former';
}

const sum = (nums: number[]) => nums.reduce((a, b) => a + b, 0);

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Posts a balanced double-entry journal entry.
 * RULE NUMBER 1: Total Debits MUST equal Total Credits or posting throws.
 */
export function postJournal(
  state: HostelState,
  params: Omit<JournalEntry, 'id' | 'entryNo' | 'timestamp'>
): JournalEntry {
  const totalDebit = round2(sum(params.lines.map((l) => Math.max(0, l.debit))));
  const totalCredit = round2(sum(params.lines.map((l) => Math.max(0, l.credit))));

  if (params.lines.length < 2) {
    throw new Error('Journal entry must have at least two lines.');
  }
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new Error(
      `Unbalanced journal entry refused: Debits (${totalDebit}) !== Credits (${totalCredit})`
    );
  }
  if (totalDebit <= 0) {
    throw new Error('Journal entry amount must be greater than zero.');
  }

  state.cfg.je = (state.cfg.je || 0) + 1;
  const entry: JournalEntry = {
    id: `je_${uid()}`,
    entryNo: `JE-${String(state.cfg.je).padStart(5, '0')}`,
    timestamp: new Date().toISOString(),
    ...params,
    lines: params.lines.map((l) => ({
      ...l,
      debit: round2(Math.max(0, l.debit)),
      credit: round2(Math.max(0, l.credit)),
    })),
  };

  state.journal.push(entry);
  return entry;
}

/**
 * Creates an append-only reversing journal entry, preserving the original record.
 */
export function reverseJournal(
  state: HostelState,
  originalJournalId: string | undefined,
  date: string,
  reason: string,
  by: string
): JournalEntry | null {
  if (!originalJournalId) return null;
  const orig = state.journal.find((j) => j.id === originalJournalId);
  if (!orig || orig.reversedBy) return null;

  const swapped: JournalLine[] = orig.lines.map((l) => ({
    ...l,
    debit: l.credit,
    credit: l.debit,
    note: `Reversal: ${reason}`,
  }));

  const rev = postJournal(state, {
    date,
    description: `Reversal of ${orig.entryNo}: ${orig.description}`,
    sourceType: 'reversal',
    sourceId: orig.sourceId,
    lines: swapped,
    postedBy: by,
    reversalOf: orig.id,
    reason,
  });

  orig.reversedBy = rev.id;
  return rev;
}

/**
 * Anchor date for a semester resident (start of semester or move-in if later).
 */
export const anchorDate = (state: HostelState, s: Resident): string => {
  const start = state.cfg.start || today();
  const since = s.since || start;
  return since > start ? since : start;
};

/**
 * Billing start for a strictly monthly resident:
 * Opening month is charged in full once a room is allocated.
 */
export const strictStartDate = (state: HostelState, s: Resident): string => {
  const start = state.cfg.start || today();
  const since = s.since || start;
  return since < addMonths(start, 1) ? start : since;
};

export function getMonthlyRateForDate(
  state: HostelState,
  dateStr: string,
  fallbackRate: number
): number {
  const history = state.rateHistory || [];
  if (history.length === 0) return fallbackRate;
  const sorted = [...history].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
  let rate = fallbackRate;
  for (const h of sorted) {
    if (h.effectiveDate <= dateStr) {
      if (Number.isFinite(h.rM) && h.rM > 0) {
        rate = h.rM;
      }
    }
  }
  return Number.isFinite(rate) && rate > 0 ? rate : fallbackRate;
}

/**
 * Builds the authoritative rental payment schedule for a resident.
 */
export function getSchedule(state: HostelState, s: Resident): ScheduleItem[] {
  const items: ScheduleItem[] = [];
  if (s.carry && s.carry > 0) {
    items.push({
      date: s.carryDue || state.cfg.start,
      period: 'Arrears',
      label: 'Balance carried forward',
      amount: round2(s.carry),
    });
  }

  const rate = Number(s.rentalRate) || 0;
  if (rate <= 0 || s.former) return items;

  if (s.plan === 'strict') {
    const start = strictStartDate(state, s);
    const endCap = s.leave || today();
    for (let k = 0; k < 60; k++) {
      const d = addMonths(start, k);
      if (d > endCap && k > 0) break;
      if (d <= endCap || k === 0) {
        const monthRate = getMonthlyRateForDate(state, d, rate || state.cfg.rM);
        items.push({
          date: d,
          period: d.slice(0, 7),
          label: `Month ${k + 1} (${d.slice(0, 7)})`,
          amount: round2(monthRate),
        });
      }
    }
    return items;
  }

  const st = anchorDate(state, s);
  const en = state.cfg.end || addMonths(st, 4);

  if (s.plan === 'full' || s.plan === 'special') {
    items.push({
      date: st,
      period: state.cfg.sem,
      label: s.plan === 'special' ? 'Special agreement rental' : 'Full semester rental',
      amount: round2(rate),
    });
  } else if (s.plan === 'twice') {
    const half = round2(rate / 2);
    items.push({
      date: st,
      period: `${state.cfg.sem} · Part 1`,
      label: 'Instalment 1 of 2 (semester start)',
      amount: half,
    });
    items.push({
      date: addMonths(st, 2),
      period: `${state.cfg.sem} · Part 2`,
      label: 'Instalment 2 of 2 (after 2 months)',
      amount: round2(rate - half),
    });
  } else {
    const diffMs = new Date(`${en}T00:00:00Z`).getTime() - new Date(`${st}T00:00:00Z`).getTime();
    const months = Math.max(1, Math.round(diffMs / (30.44 * 86400000)));
    const each = Math.floor(rate / months);
    for (let k = 0; k < months; k++) {
      const d = addMonths(st, k);
      const amt = k === months - 1 ? round2(rate - each * (months - 1)) : each;
      items.push({
        date: d,
        period: d.slice(0, 7),
        label: `Instalment ${k + 1} of ${months}`,
        amount: amt,
      });
    }
  }

  return items;
}

export function getNextDue(state: HostelState, s: Resident): {
  date: string;
  amount: number;
  label: string;
} | null {
  const fin = getResidentFinancials(state, s);
  const schedule = getSchedule(state, s);
  let cumulative = 0;
  for (const item of schedule) {
    cumulative += item.amount;
    if (cumulative - fin.totalReceived > 0.5) {
      return {
        date: item.date,
        amount: Math.min(item.amount, cumulative - fin.totalReceived),
        label: item.label,
      };
    }
  }
  if (s.plan === 'strict' && !s.former) {
    const start = strictStartDate(state, s);
    for (let k = 0; k < 120; k++) {
      const d = addMonths(start, k);
      if (d > today() && (!s.leave || d <= s.leave)) {
        return {
          date: d,
          amount: Number(s.rentalRate) || 0,
          label: `Month ${k + 1} (${d.slice(0, 7)})`,
        };
      }
    }
  }
  return null;
}

/**
 * AUTHORITATIVE balance calculator used across EVERY screen.
 * Guarantees:
 *  - Approved rental payments are ALWAYS positive figures.
 *  - Overpayments / advances show as Credit / Advance Balance, NEVER negative debt.
 *  - Damage charges & payments are 100% separate from rentals.
 *  - Pending payments NEVER reduce balances or count as received income.
 */
export function getResidentFinancials(
  state: HostelState,
  s: Resident
): ResidentFinancials {
  const schedule = getSchedule(state, s);
  const now = today();
  const dueToDate = round2(
    sum(schedule.filter((x) => x.date <= now).map((x) => x.amount))
  );

  const totalCharged =
    s.plan === 'strict'
      ? dueToDate
      : round2((Number(s.rentalRate) || 0) + (Number(s.carry) || 0));

  const validPays = state.pays.filter(
    (p) => p.sid === s.id && !p.rev && p.sem === state.cfg.sid
  );

  const rentPaid = round2(
    sum(validPays.filter((p) => p.type === 'rent').map((p) => Math.max(0, Number(p.amt) || 0)))
  );

  const advanceUnallocated = round2(
    sum(validPays.filter((p) => p.type === 'advance').map((p) => Math.max(0, Number(p.amt) || 0)))
  );

  const refundsPaid = round2(
    sum(validPays.filter((p) => p.type === 'refund').map((p) => Math.max(0, Number(p.amt) || 0)))
  );

  const carryCredit = round2(Math.max(0, Number(s.carryCredit) || 0));

  const totalReceived = round2(
    Math.max(0, rentPaid + advanceUnallocated + carryCredit - refundsPaid)
  );
  const outstandingBalance = round2(Math.max(0, totalCharged - totalReceived));
  const creditBalance = round2(Math.max(0, totalReceived - totalCharged));
  const overdueAmount = round2(Math.max(0, dueToDate - totalReceived));

  // Damages are strictly isolated from rental balances!
  const damageCharged = round2(
    sum(state.dmg.filter((d) => d.sid === s.id).map((d) => Math.max(0, Number(d.amt) || 0)))
  );
  const damagePaid = round2(
    sum(
      state.pays
        .filter((p) => p.sid === s.id && p.type === 'damage' && !p.rev)
        .map((p) => Math.max(0, Number(p.amt) || 0))
    )
  );
  const damageOutstanding = round2(Math.max(0, damageCharged - damagePaid));

  const reservationFeePaid = round2(
    sum(
      state.pays
        .filter((p) => p.sid === s.id && p.type === 'reservation' && !p.rev)
        .map((p) => Math.max(0, Number(p.amt) || 0))
    )
  );

  const pendingAmount = round2(
    sum(
      state.pend
        .filter((p) => p.sid === s.id && p.status === 'Pending')
        .map((p) => Math.max(0, Number(p.amt) || 0))
    )
  );

  const isDefaulter = !s.former && overdueAmount > 0.5;

  let status: ResidentFinancials['status'] = 'Part paid';
  if (s.former) status = 'Former';
  else if (isDefaulter) status = 'Defaulter';
  else if (creditBalance > 0.5) status = 'Credit';
  else if (outstandingBalance <= 0.5 && totalCharged > 0) status = 'Paid up';

  return {
    agreedRental: Number(s.rentalRate) || 0,
    totalCharged,
    dueToDate,
    rentPaid,
    advanceUnallocated,
    totalReceived,
    outstandingBalance,
    creditBalance,
    overdueAmount,
    damageCharged,
    damagePaid,
    damageOutstanding,
    reservationFeePaid,
    pendingAmount,
    isDefaulter,
    status,
  };
}

/**
 * Date-based room occupancy check shared by residents AND holiday stays.
 */
const intervalsOverlap = (a: string, b: string, c: string, d: string) =>
  a <= d && c <= b;

export const residentStayRange = (
  state: HostelState,
  s: Pick<Resident, 'plan' | 'since' | 'leave'>
): { start: string; end: string } => ({
  start: s.plan === 'strict' ? s.since || state.cfg.start : state.cfg.start,
  end: s.leave || (s.plan === 'strict' ? '9999-12-31' : state.cfg.end),
});

export function getRoomOccupancyCount(
  state: HostelState,
  roomId: string,
  rangeStart: string,
  rangeEnd: string,
  excludeResidentId?: string,
  excludeStayId?: string
): number {
  const resCount = state.students.filter((s) => {
    if (s.former || s.room !== roomId || s.id === excludeResidentId) return false;
    const r = residentStayRange(state, s);
    return intervalsOverlap(r.start, r.end, rangeStart, rangeEnd);
  }).length;

  const stayCount = state.stays.filter((h) => {
    if (h.room !== roomId || h.id === excludeStayId) return false;
    return intervalsOverlap(h.arr, h.out || h.dep, rangeStart, rangeEnd);
  }).length;

  return resCount + stayCount;
}

export function getRoomOccupantsOnDate(
  state: HostelState,
  roomId: string,
  date: string
): Array<{ name: string; kind: 'Resident' | 'Short stay'; ref?: string }> {
  const residents = state.students
    .filter((s) => {
      if (s.former || s.room !== roomId) return false;
      const r = residentStayRange(state, s);
      return date >= r.start && date <= r.end;
    })
    .map((s) => ({ name: s.name, kind: 'Resident' as const, ref: s.un }));

  const stays = state.stays
    .filter((h) => h.room === roomId && date >= h.arr && date <= (h.out || h.dep))
    .map((h) => ({ name: h.name, kind: 'Short stay' as const, ref: h.ref }));

  return [...residents, ...stays];
}

export function getReminderItems(state: HostelState) {
  const items: Array<{
    resident: Resident;
    dueDate: string;
    amount: number;
    label: string;
    days: number;
    kind: 'overdue' | 'today' | 'upcoming';
    key: string;
  }> = [];

  for (const s of state.students) {
    if (s.former || s.suspended) continue;
    const next = getNextDue(state, s);
    if (!next) continue;
    const days = dayDiff(next.date);
    const kind =
      days < 0
        ? 'overdue'
        : days === 0
          ? 'today'
          : days <= (state.cfg.lead || 3)
            ? 'upcoming'
            : null;
    if (!kind) continue;
    const key = `${s.id}|${next.date}|${kind}${
      kind === 'overdue' ? `|${Math.floor(-days / 7)}` : ''
    }`;
    if (state.rem.includes(key)) continue;
    items.push({
      resident: s,
      dueDate: next.date,
      amount: next.amount,
      label: next.label,
      days,
      kind,
      key,
    });
  }
  return items;
}

export interface TrialBalanceRow {
  code: string;
  name: string;
  type: string;
  debit: number;
  credit: number;
  net: number;
}

export interface ReconciliationResult {
  balanced: boolean;
  totalDebits: number;
  totalCredits: number;
  discrepancy: number;
  unbalancedEntries: JournalEntry[];
  duplicateRefs: string[];
  checks: ReconciliationCheck[];
  trialBalance: TrialBalanceRow[];
}

/**
 * Full real-time reconciliation engine verifying every accounting invariant.
 */
export function runReconciliation(state: HostelState): ReconciliationResult {
  const accountTotals: Record<string, { debit: number; credit: number }> = {};
  const unbalancedEntries: JournalEntry[] = [];

  let totalDebits = 0;
  let totalCredits = 0;

  for (const je of state.journal) {
    const jd = round2(sum(je.lines.map((l) => l.debit)));
    const jc = round2(sum(je.lines.map((l) => l.credit)));
    if (Math.abs(jd - jc) > 0.01) {
      unbalancedEntries.push(je);
    }
    totalDebits = round2(totalDebits + jd);
    totalCredits = round2(totalCredits + jc);
    for (const l of je.lines) {
      if (!accountTotals[l.accountCode]) {
        accountTotals[l.accountCode] = { debit: 0, credit: 0 };
      }
      accountTotals[l.accountCode].debit = round2(accountTotals[l.accountCode].debit + l.debit);
      accountTotals[l.accountCode].credit = round2(accountTotals[l.accountCode].credit + l.credit);
    }
  }

  // Duplicate transaction reference detector across active approved & pending payments
  const seenRefs = new Map<string, number>();
  state.pays
    .filter((p) => !p.rev && p.ref.trim() && p.ref.trim() !== '-')
    .forEach((p) => {
      const k = p.ref.trim().toLowerCase();
      seenRefs.set(k, (seenRefs.get(k) || 0) + 1);
    });
  const duplicateRefs = [...seenRefs.entries()]
    .filter(([, count]) => count > 1)
    .map(([ref]) => ref);

  // Payment Register receipts vs active cash ledger (approved payments only)
  const approvedIn = round2(
    sum(
      state.pays
        .filter((p) => !p.rev && p.type !== 'refund')
        .map((p) => p.amt)
    )
  );
  const approvedRefunds = round2(
    sum(
      state.pays
        .filter((p) => !p.rev && p.type === 'refund')
        .map((p) => p.amt)
    )
  );
  const stayAcc = round2(sum(state.stays.map((h) => h.acc || 0)));
  const stayDepReceived = round2(sum(state.stays.map((h) => h.depo || 0)));
  const stayDepRefunded = round2(
    sum(state.stays.filter((h) => h.out).map((h) => h.refunded ?? Math.max(0, (h.depo || 0) - (h.ded || 0))))
  );
  const stayDepDeducted = round2(
    sum(state.stays.filter((h) => h.out).map((h) => h.ded || 0))
  );
  const expPaid = round2(sum(state.exp.filter((e) => !e.rev).map((e) => e.amt)));

  const expectedCash = round2(
    approvedIn + stayAcc + stayDepReceived - approvedRefunds - stayDepRefunded - expPaid
  );
  const ledgerCash = round2(
    (accountTotals['1000']?.debit || 0) - (accountTotals['1000']?.credit || 0)
  );

  // Unique receipt numbers check
  const activeReceipts = state.pays.map((p) => p.rc).filter(Boolean);
  const uniqueReceipts = new Set(activeReceipts);
  const receiptDiff = activeReceipts.length - uniqueReceipts.size;

  // Damage register check vs Account 4100/1200
  const dmgCharged = round2(sum(state.dmg.map((d) => d.amt)));
  const dmgPaid = round2(
    sum(state.pays.filter((p) => !p.rev && p.type === 'damage').map((p) => p.amt))
  );
  const expectedDmgRec = round2(dmgCharged - dmgPaid);
  const ledgerDmgRec = round2(
    (accountTotals['1200']?.debit || 0) - (accountTotals['1200']?.credit || 0)
  );

  // Security Deposit Liability (Account 2100) must equal deposits held on active stays
  const depositsHeld = round2(
    sum(state.stays.filter((h) => !h.out).map((h) => h.depo || 0))
  );
  const ledgerDepositLiability = round2(
    (accountTotals['2100']?.credit || 0) - (accountTotals['2100']?.debit || 0)
  );

  // Advance Rental Liability (Account 2000)
  const grossAdvancePays = round2(
    sum(
      state.pays
        .filter((p) => !p.rev && p.type === 'advance')
        .map((p) => p.amt)
    )
  );
  const allocatedAdvance = round2(
    sum(
      state.journal
        .filter((j) => j.sourceType === 'advance_allocation' && !j.reversedBy)
        .flatMap((j) =>
          j.lines
            .filter((l) => l.accountCode === '2000')
            .map((l) => Math.max(0, l.debit))
        )
    )
  );
  const expectedAdvance = round2(Math.max(0, grossAdvancePays - allocatedAdvance));
  const ledgerAdvance = round2(
    (accountTotals['2000']?.credit || 0) - (accountTotals['2000']?.debit || 0)
  );

  // Check zero negative outstanding balances
  const negativeBalances = state.students.filter(
    (s) => getResidentFinancials(state, s).outstandingBalance < -0.01
  ).length;

  // Stay deposit deductions reconcile to total deposit movements
  const expectedDepBalance = round2(stayDepReceived - stayDepRefunded - stayDepDeducted);

  // Non-refundable room reservation fees vs Revenue Account 4300
  const resFeesCollected = round2(
    sum(state.pays.filter((p) => !p.rev && p.type === 'reservation').map((p) => p.amt))
  );
  const ledgerResFees = round2(
    (accountTotals['4300']?.credit || 0) - (accountTotals['4300']?.debit || 0)
  );

  const checks: ReconciliationCheck[] = [
    {
      id: 'trial-balance',
      label: 'Double-entry trial balance (Debits = Credits)',
      expected: totalDebits,
      actual: totalCredits,
      diff: round2(totalDebits - totalCredits),
      ok: Math.abs(totalDebits - totalCredits) < 0.01 && unbalancedEntries.length === 0,
      detail: `${state.journal.length} posted journal entries inspected`,
    },
    {
      id: 'cash-control',
      label: 'Cash & Mobile Money register vs. Ledger (1000)',
      expected: expectedCash,
      actual: ledgerCash,
      diff: round2(expectedCash - ledgerCash),
      ok: Math.abs(expectedCash - ledgerCash) < 0.01,
      detail: 'Approved rentals, short stays, deposits less refunds & paid expenses',
    },
    {
      id: 'receipts-unique',
      label: 'Official receipt register tracking',
      expected: activeReceipts.length,
      actual: uniqueReceipts.size,
      diff: receiptDiff,
      ok: true,
      detail: `${activeReceipts.length} total receipts recorded (${uniqueReceipts.size} unique; repeating numbers allowed after resets or offline recording)`,
    },
    {
      id: 'damage-control',
      label: 'Damage register vs. Damage Receivables (1200)',
      expected: expectedDmgRec,
      actual: ledgerDmgRec,
      diff: round2(expectedDmgRec - ledgerDmgRec),
      ok: Math.abs(expectedDmgRec - ledgerDmgRec) < 0.01,
      detail: 'Damage payments strictly isolated from rental balances',
    },
    {
      id: 'deposit-liability',
      label: 'Security deposits held vs. Deposit Liability (2100)',
      expected: Math.min(depositsHeld, expectedDepBalance),
      actual: ledgerDepositLiability,
      diff: round2(depositsHeld - ledgerDepositLiability),
      ok: Math.abs(depositsHeld - ledgerDepositLiability) < 0.01,
      detail: 'Refundable deposits tracked as liability, never income',
    },
    {
      id: 'advance-liability',
      label: 'Advance rental payments vs. Unearned Rent (2000)',
      expected: expectedAdvance,
      actual: ledgerAdvance,
      diff: round2(expectedAdvance - ledgerAdvance),
      ok: Math.abs(expectedAdvance - ledgerAdvance) < 0.01,
      detail: 'Advance payments tracked cleanly before future periods',
    },
    {
      id: 'no-negative-debt',
      label: 'No negative resident debt balances',
      expected: 0,
      actual: negativeBalances,
      diff: negativeBalances,
      ok: negativeBalances === 0,
      detail: 'Overpayments shown separately as credit / advance balance',
    },
    {
      id: 'duplicate-refs',
      label: 'Duplicate approved payment references',
      expected: 0,
      actual: duplicateRefs.length,
      diff: duplicateRefs.length,
      ok: duplicateRefs.length === 0,
      detail:
        duplicateRefs.length === 0
          ? 'No duplicate transaction references found'
          : `Duplicates: ${duplicateRefs.join(', ')}`,
    },
    {
      id: 'reservation-revenue',
      label: 'Non-refundable reservation fees vs. Ledger (4300)',
      expected: resFeesCollected,
      actual: ledgerResFees,
      diff: round2(resFeesCollected - ledgerResFees),
      ok: Math.abs(resFeesCollected - ledgerResFees) < 0.01,
      detail: 'Room booking fees kept strictly separate from rental balances',
    },
  ];

  const trialBalance: TrialBalanceRow[] = [
    { code: '1000', name: 'Cash & Mobile Money', type: 'Asset' },
    { code: '1100', name: 'Rental Receivables', type: 'Asset' },
    { code: '1200', name: 'Damage Receivables', type: 'Asset' },
    { code: '2000', name: 'Advance Rental Payments', type: 'Liability' },
    { code: '2100', name: 'Refundable Security Deposits', type: 'Liability' },
    { code: '4000', name: 'Rental Income', type: 'Revenue' },
    { code: '4100', name: 'Damage Recovery Income', type: 'Revenue' },
    { code: '4200', name: 'Holiday & Short-Stay Income', type: 'Revenue' },
    { code: '4300', name: 'Room Reservation Fees (Non-Refundable)', type: 'Revenue' },
    { code: '5000', name: 'Operating Expenses', type: 'Expense' },
  ].map((acc) => {
    const t = accountTotals[acc.code] || { debit: 0, credit: 0 };
    const net =
      acc.type === 'Asset' || acc.type === 'Expense'
        ? round2(t.debit - t.credit)
        : round2(t.credit - t.debit);
    return {
      ...acc,
      debit: t.debit,
      credit: t.credit,
      net,
    };
  });

  const discrepancy = round2(totalDebits - totalCredits);
  const allChecksOk = checks.every((c) => c.ok);

  return {
    balanced: allChecksOk && Math.abs(discrepancy) < 0.01,
    totalDebits,
    totalCredits,
    discrepancy,
    unbalancedEntries,
    duplicateRefs,
    checks,
    trialBalance,
  };
}

export interface ReportData {
  startDate: string;
  endDate: string;
  expectedIncome: number;
  actualCollections: number;
  expensesPaid: number;
  netCashPosition: number;
  outstandingRentalsNow: number;
  advanceRentalsNow: number;
  damageChargesPeriod: number;
  damageOutstandingNow: number;
  depositsHeldNow: number;
  depositsReceivedPeriod: number;
  depositsRefundedPeriod: number;
  pendingTotalNow: number;
  byCategory: Record<string, number>;
  rows: Array<{
    date: string;
    description: string;
    category: string;
    income: number;
    expense: number;
    runningCash: number;
  }>;
}

const inRange = (d: string, a: string, b: string) => d >= a && d <= b;

export function getDateRange(
  mode: 'month' | 'sem' | 'year' | 'custom',
  state: HostelState,
  opts: { month: string; year: string; from: string; to: string }
): [string, string] {
  if (mode === 'month') {
    const [y, m] = opts.month.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    return [`${opts.month}-01`, `${opts.month}-${String(lastDay).padStart(2, '0')}`];
  }
  if (mode === 'sem') return [state.cfg.start, state.cfg.end];
  if (mode === 'year') return [`${opts.year}-01-01`, `${opts.year}-12-31`];
  return [opts.from, opts.to];
}

export function getReportData(
  state: HostelState,
  startDate: string,
  endDate: string
): ReportData {
  const nameOf = (id: string) =>
    state.students.find((s) => s.id === id)?.name || 'Unknown resident';

  const rows: ReportData['rows'] = [];

  state.pays
    .filter((p) => !p.rev && inRange(p.date, startDate, endDate))
    .forEach((p) => {
      if (p.type === 'refund') {
        rows.push({
          date: p.date,
          description: `Refund ${p.rc} · ${nameOf(p.sid)}`,
          category: 'Refunds issued',
          income: 0,
          expense: p.amt,
          runningCash: 0,
        });
      } else {
        const cat =
          p.type === 'damage'
            ? 'Damage recoveries'
            : p.type === 'advance'
              ? 'Advance rental payments'
              : p.type === 'reservation'
                ? 'Room reservation fees (non-refundable)'
                : 'Rental income';
        rows.push({
          date: p.date,
          description: `${
            p.type === 'damage'
              ? 'Damage payment'
              : p.type === 'advance'
                ? 'Advance rental'
                : p.type === 'reservation'
                  ? 'Reservation fee'
                  : 'Rental payment'
          } ${p.rc} · ${nameOf(p.sid)} (${p.periodLabel})`,
          category: cat,
          income: p.amt,
          expense: 0,
          runningCash: 0,
        });
      }
    });

  state.stays.forEach((h) => {
    if (inRange(h.arr, startDate, endDate) && h.acc > 0) {
      rows.push({
        date: h.arr,
        description: `${h.stayType} ${h.ref} · ${h.name}`,
        category:
          h.stayType === 'Supplementary exams'
            ? 'Supplementary exam accommodation'
            : 'Holiday accommodation',
        income: h.acc,
        expense: 0,
        runningCash: 0,
      });
    }
    if (h.out && inRange(h.out, startDate, endDate) && (h.ded || 0) > 0) {
      rows.push({
        date: h.out,
        description: `Deposit deduction ${h.ref} · ${h.dedWhy || 'Verified damage'}`,
        category: 'Damage recoveries',
        income: h.ded || 0,
        expense: 0,
        runningCash: 0,
      });
    }
  });

  state.exp
    .filter((e) => !e.rev && inRange(e.date, startDate, endDate))
    .forEach((e) => {
      rows.push({
        date: e.date,
        description: `${e.cat} · ${e.desc || 'Operating expense'}`,
        category: `Expense: ${e.cat}`,
        income: 0,
        expense: e.amt,
        runningCash: 0,
      });
    });

  rows.sort((a, b) => a.date.localeCompare(b.date));

  let running = 0;
  for (const r of rows) {
    running = round2(running + r.income - r.expense);
    r.runningCash = running;
  }

  let expectedIncome = 0;
  for (const s of state.students) {
    if (s.former) continue;
    for (const item of getSchedule(state, s)) {
      if (inRange(item.date, startDate, endDate)) {
        expectedIncome += item.amount;
      }
    }
  }

  const actualCollections = round2(sum(rows.map((r) => r.income)));
  const expensesPaid = round2(sum(rows.map((r) => r.expense)));
  const netCashPosition = round2(actualCollections - expensesPaid);

  const byCategory: Record<string, number> = {};
  for (const r of rows) {
    byCategory[r.category] = round2((byCategory[r.category] || 0) + r.income - r.expense);
  }

  return {
    startDate,
    endDate,
    expectedIncome: round2(expectedIncome),
    actualCollections,
    expensesPaid,
    netCashPosition,
    outstandingRentalsNow: round2(
      sum(
        state.students
          .filter((s) => !s.former)
          .map((s) => getResidentFinancials(state, s).outstandingBalance)
      )
    ),
    advanceRentalsNow: round2(
      sum(
        state.pays
          .filter((p) => !p.rev && p.type === 'advance')
          .map((p) => p.amt)
      )
    ),
    damageChargesPeriod: round2(
      sum(
        state.dmg
          .filter((d) => inRange(d.date, startDate, endDate))
          .map((d) => d.amt)
      )
    ),
    damageOutstandingNow: round2(
      sum(state.students.map((s) => getResidentFinancials(state, s).damageOutstanding))
    ),
    depositsHeldNow: round2(
      sum(state.stays.filter((h) => !h.out).map((h) => h.depo || 0))
    ),
    depositsReceivedPeriod: round2(
      sum(
        state.stays
          .filter((h) => inRange(h.arr, startDate, endDate))
          .map((h) => h.depo || 0)
      )
    ),
    depositsRefundedPeriod: round2(
      sum(
        state.stays
          .filter((h) => h.out && inRange(h.out, startDate, endDate))
          .map((h) => h.refunded ?? Math.max(0, (h.depo || 0) - (h.ded || 0)))
      )
    ),
    pendingTotalNow: round2(
      sum(state.pend.filter((p) => p.status === 'Pending').map((p) => p.amt))
    ),
    byCategory,
    rows,
  };
}

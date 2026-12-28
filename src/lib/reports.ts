import {
  CHART_OF_ACCOUNTS,
  PLAN_LABELS,
  addMonths,
  fmtMoney,
  monthLabel,
  today,
} from './constants';
import {
  getReportData,
  getResidentFinancials,
  runReconciliation,
  type ReportData,
  type ResidentFinancials,
} from './ledger';
import { getLatePaymentStatus, type LatePaymentStatus } from './paymentTimeframes';
import type {
  AccountCode,
  AuditLogEntry,
  ChangeRequest,
  DamageCharge,
  Expense,
  HolidayStay,
  HostelState,
  InventoryInspection,
  MaintenanceTask,
  Payment,
  PendingPayment,
  Resident,
  SemesterArchive,
} from '../types';

const round2 = (n: number) => Math.round(n * 100) / 100;
const sum = (nums: number[]) => nums.reduce((a, b) => a + b, 0);
const inRange = (date: string | undefined, start: string, end: string): boolean => {
  if (!date) return false;
  const d = date.slice(0, 10);
  return d >= start && d <= end;
};

export interface SemesterDescriptor {
  sid: number;
  name: string;
  start: string;
  end: string;
  year: string;
  closed?: string;
  isCurrent: boolean;
}

export function getAvailableSemesters(state: HostelState): SemesterDescriptor[] {
  const bySid = new Map<number, SemesterDescriptor>();
  for (const s of state.sems || []) {
    bySid.set(s.sid, {
      sid: s.sid,
      name: s.name,
      start: s.start,
      end: s.end,
      year: (s.start || today()).slice(0, 4),
      closed: s.closed,
      isCurrent: false,
    });
  }
  bySid.set(state.cfg.sid, {
    sid: state.cfg.sid,
    name: state.cfg.sem,
    start: state.cfg.start,
    end: state.cfg.end,
    year: (state.cfg.start || today()).slice(0, 4),
    isCurrent: true,
  });
  return Array.from(bySid.values()).sort((a, b) => b.sid - a.sid);
}

export function getAvailableYears(state: HostelState): string[] {
  const years = new Set<string>();
  const add = (d?: string) => {
    if (d && /^\d{4}/.test(d)) years.add(d.slice(0, 4));
  };
  add(today());
  add(state.cfg.start);
  add(state.cfg.end);
  (state.sems || []).forEach((s) => {
    add(s.start);
    add(s.end);
  });
  state.students.forEach((s) => {
    add(s.since);
    add(s.departureDate);
    add(s.createdAt);
    (s.stayHistory || []).forEach((h) => {
      add(h.startDate);
      add(h.endDate);
    });
  });
  state.pays.forEach((p) => add(p.date));
  state.dmg.forEach((d) => add(d.date));
  state.exp.forEach((e) => add(e.date));
  state.stays.forEach((h) => {
    add(h.arr);
    add(h.dep);
    add(h.out);
  });
  state.journal.forEach((j) => add(j.date));
  state.log.forEach((l) => add(l.t));
  (state.assets || []).forEach((a) => add(a.purchaseDate));
  (state.stockMovements || []).forEach((m) => add(m.date));
  (state.maintenanceTasks || []).forEach((m) => add(m.createdAt));
  (state.inventoryInspections || []).forEach((i) => add(i.submittedAt));
  return Array.from(years).sort((a, b) => b.localeCompare(a));
}

function monthBounds(ym: string): [string, string] {
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${ym}-01`, `${ym}-${String(lastDay).padStart(2, '0')}`];
}

function listMonthsInRange(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const startYm = startDate.slice(0, 7);
  const endYm = endDate.slice(0, 7);
  const out: string[] = [];
  let cursor = `${startYm}-01`;
  for (let i = 0; i < 60; i++) {
    const ym = cursor.slice(0, 7);
    if (ym > endYm) break;
    out.push(ym);
    cursor = addMonths(cursor, 1);
  }
  return out;
}

function residentActiveWindow(
  state: HostelState,
  s: Resident
): Array<{ start: string; end: string; semId: number; semName: string }> {
  const windows: Array<{ start: string; end: string; semId: number; semName: string }> = [];
  if (s.stayHistory && s.stayHistory.length > 0) {
    for (const h of s.stayHistory) {
      windows.push({
        start: h.startDate || state.cfg.start,
        end: h.departureDate || h.endDate || '9999-12-31',
        semId: h.semId,
        semName: h.semName,
      });
    }
  }
  // Always ensure current/recorded primary stay is represented if not covered by stayHistory
  const hasCurrent = windows.some((w) => w.semId === state.cfg.sid);
  if (!hasCurrent && (!s.former || s.departureDate || s.leave)) {
    const end = s.former
      ? s.departureDate || s.leave || state.cfg.end || today()
      : s.leave || (s.plan === 'strict' ? '9999-12-31' : state.cfg.end || '9999-12-31');
    windows.push({
      start: s.since || state.cfg.start,
      end,
      semId: state.cfg.sid,
      semName: state.cfg.sem,
    });
  }
  return windows;
}

function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export interface MonthlyHeadcountRow {
  ym: string;
  label: string;
  activeResidents: number;
  newMoveIns: number;
  departures: number;
  holidayGuests: number;
  totalBeds: number;
  occupancyPct: number;
  rentCollected: number;
  holidayRevenue: number;
  expensesPaid: number;
  netCash: number;
}

export function buildMonthlyHeadcount(
  state: HostelState,
  startDate: string,
  endDate: string
): MonthlyHeadcountRow[] {
  const months = listMonthsInRange(startDate, endDate);
  const totalBeds = sum(state.rooms.map((r) => Math.max(0, r.cap || 0)));

  return months.map((ym) => {
    const [mStart, mEnd] = monthBounds(ym);
    let activeResidents = 0;
    let newMoveIns = 0;
    let departures = 0;

    for (const s of state.students) {
      const wins = residentActiveWindow(state, s);
      const active = wins.some((w) => overlaps(w.start, w.end, mStart, mEnd));
      if (active) activeResidents += 1;

      if (inRange(s.since, mStart, mEnd)) newMoveIns += 1;
      const depDate = s.departureDate || (s.former ? s.leave : undefined);
      if (inRange(depDate, mStart, mEnd)) departures += 1;
    }

    const holidayGuests = state.stays.filter((h) =>
      overlaps(h.arr, h.out || h.dep, mStart, mEnd)
    ).length;

    const occupiedUnits = Math.min(totalBeds || activeResidents + holidayGuests, activeResidents + holidayGuests);
    const occupancyPct = totalBeds > 0 ? Math.min(100, Math.round((occupiedUnits / totalBeds) * 100)) : 0;

    const rentCollected = round2(
      sum(
        state.pays
          .filter(
            (p) => !p.rev && p.type !== 'refund' && inRange(p.date, mStart, mEnd)
          )
          .map((p) => p.amt)
      )
    );
    const refunds = round2(
      sum(
        state.pays
          .filter((p) => !p.rev && p.type === 'refund' && inRange(p.date, mStart, mEnd))
          .map((p) => p.amt)
      )
    );
    const holidayRevenue = round2(
      sum(state.stays.filter((h) => inRange(h.arr, mStart, mEnd)).map((h) => h.acc || 0)) +
        sum(
          state.stays
            .filter((h) => h.out && inRange(h.out, mStart, mEnd))
            .map((h) => h.ded || 0)
        )
    );
    const expensesPaid = round2(
      sum(state.exp.filter((e) => !e.rev && inRange(e.date, mStart, mEnd)).map((e) => e.amt))
    );

    return {
      ym,
      label: monthLabel(ym),
      activeResidents,
      newMoveIns,
      departures,
      holidayGuests,
      totalBeds,
      occupancyPct,
      rentCollected,
      holidayRevenue,
      expensesPaid,
      netCash: round2(rentCollected + holidayRevenue - refunds - expensesPaid),
    };
  });
}

export interface SemesterSummaryRow {
  sid: number;
  name: string;
  year: string;
  start: string;
  end: string;
  isCurrent: boolean;
  residentCount: number;
  clearedCount: number;
  outstandingCount: number;
  holidayCount: number;
  rentCollected: number;
  damageCollected: number;
  holidayRevenue: number;
  depositsHeldOrReceived: number;
  expensesPaid: number;
  netCash: number;
}

export function buildSemesterSummaries(state: HostelState): SemesterSummaryRow[] {
  const semesters = getAvailableSemesters(state);

  return semesters.map((sem) => {
    const matchedResidents = new Set<string>();
    let clearedCount = 0;
    let outstandingCount = 0;

    for (const s of state.students) {
      const histEntry = (s.stayHistory || []).find((h) => h.semId === sem.sid);
      if (histEntry) {
        matchedResidents.add(s.id);
        if (histEntry.clearanceStatus === 'Cleared') clearedCount += 1;
        else if (histEntry.clearanceStatus === 'Outstanding Balance') outstandingCount += 1;
        else if (sem.isCurrent) {
          const fin = getResidentFinancials(state, s);
          if (fin.outstandingBalance <= 0.5 && fin.damageOutstanding <= 0.5) clearedCount += 1;
          else outstandingCount += 1;
        }
      } else if (sem.isCurrent) {
        if (!s.former) {
          matchedResidents.add(s.id);
          const fin = getResidentFinancials(state, s);
          if (fin.outstandingBalance <= 0.5 && fin.damageOutstanding <= 0.5) clearedCount += 1;
          else outstandingCount += 1;
        }
      } else {
        // Fallback date overlap for archived semesters without stayHistory rows
        const end = s.departureDate || (s.former ? s.leave : '9999-12-31') || '9999-12-31';
        if (overlaps(s.since || sem.start, end, sem.start, sem.end)) {
          matchedResidents.add(s.id);
        }
      }
    }

    const semPays = state.pays.filter(
      (p) => !p.rev && (p.sem ? p.sem === sem.sid : inRange(p.date, sem.start, sem.end))
    );
    const rentCollected = round2(
      sum(
        semPays
          .filter((p) => p.type === 'rent' || p.type === 'advance')
          .map((p) => p.amt)
      )
    );
    const refunds = round2(
      sum(semPays.filter((p) => p.type === 'refund').map((p) => p.amt))
    );
    const damageCollected = round2(
      sum(semPays.filter((p) => p.type === 'damage').map((p) => p.amt))
    );
    const reservationCollected = round2(
      sum(semPays.filter((p) => p.type === 'reservation').map((p) => p.amt))
    );

    const semStays = state.stays.filter((h) => overlaps(h.arr, h.out || h.dep, sem.start, sem.end));
    const holidayRevenue = round2(
      sum(semStays.filter((h) => inRange(h.arr, sem.start, sem.end)).map((h) => h.acc || 0)) +
        sum(
          semStays
            .filter((h) => h.out && inRange(h.out, sem.start, sem.end))
            .map((h) => h.ded || 0)
        )
    );
    const depositsHeldOrReceived = round2(
      sum(semStays.filter((h) => inRange(h.arr, sem.start, sem.end)).map((h) => h.depo || 0))
    );
    const expensesPaid = round2(
      sum(state.exp.filter((e) => !e.rev && inRange(e.date, sem.start, sem.end)).map((e) => e.amt))
    );

    return {
      sid: sem.sid,
      name: sem.name,
      year: sem.year,
      start: sem.start,
      end: sem.end,
      isCurrent: sem.isCurrent,
      residentCount: matchedResidents.size,
      clearedCount,
      outstandingCount,
      holidayCount: semStays.length,
      rentCollected,
      damageCollected,
      holidayRevenue,
      depositsHeldOrReceived,
      expensesPaid,
      netCash: round2(
        rentCollected + damageCollected + reservationCollected + holidayRevenue - refunds - expensesPaid
      ),
    };
  });
}

export interface AccountMovementRow {
  code: AccountCode;
  name: string;
  type: 'Asset' | 'Liability' | 'Revenue' | 'Expense';
  debit: number;
  credit: number;
  net: number;
  lineCount: number;
}

export interface PaymentMethodBreakdownRow {
  method: string;
  inflowCount: number;
  inflowTotal: number;
  outflowCount: number;
  outflowTotal: number;
  net: number;
}

export interface HolidayBusinessSummary {
  totalStays: number;
  activeStays: number;
  departedStays: number;
  accommodationIncome: number;
  supplementaryIncome: number;
  holidayIncome: number;
  shortStayIncome: number;
  depositsReceived: number;
  depositsRefunded: number;
  depositDeductions: number;
  depositsHeldNow: number;
  stays: HolidayStay[];
}

export interface AdminOperationsSummary {
  registrationsReceived: number;
  registrationsApproved: number;
  registrationsPending: number;
  applicationsReceived: number;
  changeRequestsOpen: number;
  changeRequestsTotal: number;
  damagesChargedCount: number;
  damagesChargedAmount: number;
  inspectionsTotal: number;
  inspectionsWithIssues: number;
  maintenanceOpen: number;
  maintenanceCompleted: number;
  assetsCount: number;
  assetsTotalValue: number;
  consumablesLowStock: number;
  stockMovementsCount: number;
  reconciliationsCount: number;
  rateChangesCount: number;
  auditEntriesCount: number;
  auditByCategory: Record<string, number>;
}

export interface ComprehensivePeriodReport {
  title: string;
  periodLabel: string;
  startDate: string;
  endDate: string;
  financial: ReportData;
  reconciliationBalanced: boolean;
  reconciliationDiscrepancy: number;
  accountMovements: AccountMovementRow[];
  paymentMethods: PaymentMethodBreakdownRow[];
  holiday: HolidayBusinessSummary;
  monthlyHeadcount: MonthlyHeadcountRow[];
  operations: AdminOperationsSummary;
  totalActiveResidentsNow: number;
  totalFormerResidentsNow: number;
  totalBeds: number;
}

export function buildPeriodReport(
  state: HostelState,
  opts: {
    mode: 'semester' | 'year' | 'month' | 'custom';
    sid?: number;
    year?: string;
    month?: string;
    from?: string;
    to?: string;
  }
): ComprehensivePeriodReport {
  const semesters = getAvailableSemesters(state);
  let title = 'Comprehensive Financial & Register Report';
  let startDate = state.cfg.start;
  let endDate = state.cfg.end;
  let periodLabel = `${state.cfg.sem} (${startDate} to ${endDate})`;

  if (opts.mode === 'semester') {
    const sem = semesters.find((s) => s.sid === opts.sid) || semesters[0];
    if (sem) {
      startDate = sem.start;
      endDate = sem.end;
      title = `${sem.name} Report (${sem.year})`;
      periodLabel = `${sem.name} · ${sem.start} to ${sem.end}${sem.isCurrent ? ' (Current)' : ' (Archived)'}`;
    }
  } else if (opts.mode === 'year') {
    const y = opts.year || today().slice(0, 4);
    startDate = `${y}-01-01`;
    endDate = `${y}-12-31`;
    title = `Annual Hostel Report — ${y}`;
    periodLabel = `Calendar year ${y} (${startDate} to ${endDate})`;
  } else if (opts.mode === 'month') {
    const ym = opts.month || today().slice(0, 7);
    const [mStart, mEnd] = monthBounds(ym);
    startDate = mStart;
    endDate = mEnd;
    title = `Monthly Hostel Report — ${monthLabel(ym)}`;
    periodLabel = `${monthLabel(ym)} (${startDate} to ${endDate})`;
  } else {
    startDate = opts.from || state.cfg.start;
    endDate = opts.to || today();
    if (endDate < startDate) endDate = startDate;
    title = 'Custom Period Report';
    periodLabel = `${startDate} to ${endDate}`;
  }

  const financial = getReportData(state, startDate, endDate);
  const recon = runReconciliation(state);

  // Account-level journal movements strictly inside period
  const codes: AccountCode[] = ['1000', '1100', '1200', '2000', '2100', '4000', '4100', '4200', '4300', '5000'];
  const accMap: Record<AccountCode, { debit: number; credit: number; lineCount: number }> = {
    '1000': { debit: 0, credit: 0, lineCount: 0 },
    '1100': { debit: 0, credit: 0, lineCount: 0 },
    '1200': { debit: 0, credit: 0, lineCount: 0 },
    '2000': { debit: 0, credit: 0, lineCount: 0 },
    '2100': { debit: 0, credit: 0, lineCount: 0 },
    '4000': { debit: 0, credit: 0, lineCount: 0 },
    '4100': { debit: 0, credit: 0, lineCount: 0 },
    '4200': { debit: 0, credit: 0, lineCount: 0 },
    '4300': { debit: 0, credit: 0, lineCount: 0 },
    '5000': { debit: 0, credit: 0, lineCount: 0 },
  };
  for (const je of state.journal) {
    if (!inRange(je.date, startDate, endDate)) continue;
    for (const line of je.lines) {
      const bucket = accMap[line.accountCode];
      if (!bucket) continue;
      bucket.debit = round2(bucket.debit + (line.debit || 0));
      bucket.credit = round2(bucket.credit + (line.credit || 0));
      bucket.lineCount += 1;
    }
  }
  const accountMovements: AccountMovementRow[] = codes.map((code) => {
    const def = CHART_OF_ACCOUNTS[code];
    const m = accMap[code];
    const net =
      def.normalBalance === 'debit'
        ? round2(m.debit - m.credit)
        : round2(m.credit - m.debit);
    return {
      code,
      name: def.name,
      type: def.type,
      debit: m.debit,
      credit: m.credit,
      net,
      lineCount: m.lineCount,
    };
  });

  // Payment methods breakdown
  const pmMap = new Map<
    string,
    { inflowCount: number; inflowTotal: number; outflowCount: number; outflowTotal: number }
  >();
  const ensurePm = (method: string) => {
    const key = (method || 'Unspecified').trim() || 'Unspecified';
    if (!pmMap.has(key)) {
      pmMap.set(key, { inflowCount: 0, inflowTotal: 0, outflowCount: 0, outflowTotal: 0 });
    }
    return pmMap.get(key)!;
  };
  state.pays
    .filter((p) => !p.rev && inRange(p.date, startDate, endDate))
    .forEach((p) => {
      const b = ensurePm(p.method);
      if (p.type === 'refund') {
        b.outflowCount += 1;
        b.outflowTotal = round2(b.outflowTotal + p.amt);
      } else {
        b.inflowCount += 1;
        b.inflowTotal = round2(b.inflowTotal + p.amt);
      }
    });
  state.stays
    .filter((h) => inRange(h.arr, startDate, endDate))
    .forEach((h) => {
      if ((h.acc || 0) > 0) {
        const b = ensurePm(h.method);
        b.inflowCount += 1;
        b.inflowTotal = round2(b.inflowTotal + h.acc);
      }
    });
  state.exp
    .filter((e) => !e.rev && inRange(e.date, startDate, endDate))
    .forEach((e) => {
      const b = ensurePm(e.method);
      b.outflowCount += 1;
      b.outflowTotal = round2(b.outflowTotal + e.amt);
    });
  const paymentMethods: PaymentMethodBreakdownRow[] = Array.from(pmMap.entries())
    .map(([method, v]) => ({
      method,
      ...v,
      net: round2(v.inflowTotal - v.outflowTotal),
    }))
    .sort((a, b) => b.inflowTotal - a.inflowTotal);

  // Holiday business summary
  const periodStays = state.stays.filter((h) =>
    overlaps(h.arr, h.out || h.dep, startDate, endDate)
  );
  const accInPeriod = periodStays.filter((h) => inRange(h.arr, startDate, endDate));
  const outInPeriod = periodStays.filter((h) => h.out && inRange(h.out, startDate, endDate));
  const holiday: HolidayBusinessSummary = {
    totalStays: periodStays.length,
    activeStays: periodStays.filter((h) => !h.out).length,
    departedStays: periodStays.filter((h) => Boolean(h.out)).length,
    accommodationIncome: round2(sum(accInPeriod.map((h) => h.acc || 0))),
    supplementaryIncome: round2(
      sum(accInPeriod.filter((h) => h.stayType === 'Supplementary exams').map((h) => h.acc || 0))
    ),
    holidayIncome: round2(
      sum(accInPeriod.filter((h) => h.stayType === 'Holiday accommodation').map((h) => h.acc || 0))
    ),
    shortStayIncome: round2(
      sum(accInPeriod.filter((h) => h.stayType === 'Short stay').map((h) => h.acc || 0))
    ),
    depositsReceived: round2(sum(accInPeriod.map((h) => h.depo || 0))),
    depositsRefunded: round2(
      sum(outInPeriod.map((h) => h.refunded ?? Math.max(0, (h.depo || 0) - (h.ded || 0))))
    ),
    depositDeductions: round2(sum(outInPeriod.map((h) => h.ded || 0))),
    depositsHeldNow: round2(sum(state.stays.filter((h) => !h.out).map((h) => h.depo || 0))),
    stays: periodStays.sort((a, b) => b.arr.localeCompare(a.arr)),
  };

  // Monthly headcount
  const monthlyHeadcount = buildMonthlyHeadcount(state, startDate, endDate);

  // Administrative & operations summary across all registers
  const periodRegs = state.regs.filter((r) => inRange(r.date, startDate, endDate));
  const periodApps = state.apps.filter((a) => inRange(a.date, startDate, endDate));
  const periodReq = state.req.filter((r) => inRange(r.date, startDate, endDate));
  const periodDmg = state.dmg.filter((d) => inRange(d.date, startDate, endDate));
  const periodInsp = (state.inventoryInspections || []).filter((i) =>
    inRange(i.submittedAt, startDate, endDate)
  );
  const inspectionsWithIssues = periodInsp.filter((i) =>
    i.items.some((it) => it.declaration === 'Present but damaged' || it.declaration === 'Missing')
  ).length;
  const periodMaint = (state.maintenanceTasks || []).filter((m) =>
    inRange(m.createdAt, startDate, endDate)
  );
  const periodLogs = state.log.filter((l) => inRange(l.t, startDate, endDate));
  const auditByCategory: Record<string, number> = {};
  for (const l of periodLogs) {
    auditByCategory[l.cat] = (auditByCategory[l.cat] || 0) + 1;
  }

  const operations: AdminOperationsSummary = {
    registrationsReceived: periodRegs.length,
    registrationsApproved: periodRegs.filter((r) => r.st === 'Approved').length,
    registrationsPending: state.regs.filter((r) => r.st === 'Awaiting approval').length,
    applicationsReceived: periodApps.length,
    changeRequestsOpen: periodReq.filter((r) => r.st === 'Open').length,
    changeRequestsTotal: periodReq.length,
    damagesChargedCount: periodDmg.length,
    damagesChargedAmount: round2(sum(periodDmg.map((d) => d.amt || 0))),
    inspectionsTotal: periodInsp.length,
    inspectionsWithIssues,
    maintenanceOpen: periodMaint.filter((m) => m.status === 'Open' || m.status === 'In Progress').length,
    maintenanceCompleted: periodMaint.filter((m) => m.status === 'Completed').length,
    assetsCount: (state.assets || []).length,
    assetsTotalValue: round2(sum((state.assets || []).map((a) => (a.purchasePrice || 0) * (a.qty || 1)))),
    consumablesLowStock: (state.consumables || []).filter((c) => c.currentStock <= c.reorderThreshold).length,
    stockMovementsCount: (state.stockMovements || []).filter((m) => inRange(m.date, startDate, endDate)).length,
    reconciliationsCount: state.reconciliations.filter((r) => inRange(r.date, startDate, endDate)).length,
    rateChangesCount: state.rateHistory.filter((r) => inRange(r.effectiveDate, startDate, endDate)).length,
    auditEntriesCount: periodLogs.length,
    auditByCategory,
  };

  return {
    title,
    periodLabel,
    startDate,
    endDate,
    financial,
    reconciliationBalanced: recon.balanced,
    reconciliationDiscrepancy: recon.discrepancy,
    accountMovements,
    paymentMethods,
    holiday,
    monthlyHeadcount,
    operations,
    totalActiveResidentsNow: state.students.filter((s) => !s.former).length,
    totalFormerResidentsNow: state.students.filter((s) => s.former).length,
    totalBeds: sum(state.rooms.map((r) => Math.max(0, r.cap || 0))),
  };
}

export interface ResidentReportDossier {
  resident: Resident;
  roomName: string;
  scopeLabel: string;
  financials: ResidentFinancials;
  lateStatus: LatePaymentStatus;
  stayHistory: Array<{
    semId: number;
    semName: string;
    year: string;
    roomName: string;
    planLabel: string;
    rentalRate: number;
    startDate: string;
    endDate: string;
    clearanceStatus: string;
    paidForSemester: number;
  }>;
  payments: Payment[];
  pendingPayments: PendingPayment[];
  damages: DamageCharge[];
  inspections: InventoryInspection[];
  maintenanceTasks: MaintenanceTask[];
  changeRequests: ChangeRequest[];
  auditLogs: AuditLogEntry[];
  periodRentPaid: number;
  periodAdvancePaid: number;
  periodDamagePaid: number;
  periodRefundsIssued: number;
  periodDamageCharged: number;
}

export function buildResidentReport(
  state: HostelState,
  residentId: string,
  filter?: { mode: 'all' | 'semester' | 'year'; sid?: number; year?: string }
): ResidentReportDossier | null {
  const resident = state.students.find((s) => s.id === residentId);
  if (!resident) return null;

  const mode = filter?.mode || 'all';
  const semesters = getAvailableSemesters(state);
  const selectedSem = mode === 'semester' ? semesters.find((s) => s.sid === filter?.sid) : undefined;
  const selectedYear = mode === 'year' ? filter?.year : undefined;

  const dateMatches = (d?: string) => {
    if (mode === 'all') return true;
    if (!d) return false;
    if (selectedSem) return inRange(d, selectedSem.start, selectedSem.end);
    if (selectedYear) return d.slice(0, 4) === selectedYear;
    return true;
  };

  const payMatches = (p: Payment) => {
    if (mode === 'all') return true;
    if (selectedSem) return p.sem === selectedSem.sid || inRange(p.date, selectedSem.start, selectedSem.end);
    if (selectedYear) return p.date.slice(0, 4) === selectedYear;
    return true;
  };

  const roomName = state.rooms.find((r) => r.id === resident.room)?.name || 'Not assigned';
  const financials = getResidentFinancials(state, resident);
  const lateStatus = getLatePaymentStatus(state, resident);

  const payments = state.pays
    .filter((p) => p.sid === resident.id && payMatches(p))
    .sort((a, b) => b.date.localeCompare(a.date));

  const pendingPayments = state.pend
    .filter((p) => p.sid === resident.id && dateMatches(p.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  const damages = state.dmg
    .filter((d) => d.sid === resident.id && dateMatches(d.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  const inspections = (state.inventoryInspections || [])
    .filter((i) => i.sid === resident.id && dateMatches(i.submittedAt))
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

  const maintenanceTasks = (state.maintenanceTasks || [])
    .filter((m) => m.sid === resident.id && dateMatches(m.createdAt))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const changeRequests = state.req
    .filter((r) => r.sid === resident.id && dateMatches(r.date))
    .sort((a, b) => b.date.localeCompare(a.date));

  const needleName = resident.name.toLowerCase();
  const needleUn = resident.un.toLowerCase();
  const auditLogs = state.log
    .filter((l) => {
      if (!dateMatches(l.t)) return false;
      const msg = (l.m || '').toLowerCase();
      return msg.includes(needleName) || (needleUn.length > 2 && msg.includes(needleUn));
    })
    .slice()
    .reverse();

  // Stay history
  const histRaw = [...(resident.stayHistory || [])];
  if (!histRaw.some((h) => h.semId === state.cfg.sid) && !resident.former) {
    histRaw.push({
      id: `cur_${state.cfg.sid}`,
      semId: state.cfg.sid,
      semName: state.cfg.sem,
      roomId: resident.room,
      roomName,
      plan: resident.plan,
      rentalRate: resident.rentalRate,
      startDate: resident.since || state.cfg.start,
      endDate: resident.leave || state.cfg.end,
      clearanceStatus: 'Active',
    });
  }
  const stayHistory = histRaw
    .map((h) => {
      const paidForSemester = round2(
        sum(
          state.pays
            .filter(
              (p) =>
                p.sid === resident.id &&
                !p.rev &&
                (p.type === 'rent' || p.type === 'advance') &&
                p.sem === h.semId
            )
            .map((p) => p.amt)
        )
      );
      return {
        semId: h.semId,
        semName: h.semName,
        year: (h.startDate || state.cfg.start).slice(0, 4),
        roomName: h.roomName || roomName,
        planLabel: PLAN_LABELS[h.plan] || h.plan,
        rentalRate: h.rentalRate,
        startDate: h.startDate,
        endDate: h.departureDate || h.endDate || 'Ongoing',
        clearanceStatus: h.clearanceStatus,
        paidForSemester,
      };
    })
    .filter((h) => {
      if (mode === 'all') return true;
      if (selectedSem) return h.semId === selectedSem.sid;
      if (selectedYear) return h.year === selectedYear;
      return true;
    })
    .sort((a, b) => b.semId - a.semId);

  const validPays = payments.filter((p) => !p.rev);
  const scopeLabel =
    mode === 'semester' && selectedSem
      ? `${selectedSem.name} (${selectedSem.start} to ${selectedSem.end})`
      : mode === 'year' && selectedYear
        ? `Year ${selectedYear}`
        : 'Complete history (all semesters)';

  return {
    resident,
    roomName,
    scopeLabel,
    financials,
    lateStatus,
    stayHistory,
    payments,
    pendingPayments,
    damages,
    inspections,
    maintenanceTasks,
    changeRequests,
    auditLogs,
    periodRentPaid: round2(sum(validPays.filter((p) => p.type === 'rent').map((p) => p.amt))),
    periodAdvancePaid: round2(sum(validPays.filter((p) => p.type === 'advance').map((p) => p.amt))),
    periodDamagePaid: round2(sum(validPays.filter((p) => p.type === 'damage').map((p) => p.amt))),
    periodRefundsIssued: round2(sum(validPays.filter((p) => p.type === 'refund').map((p) => p.amt))),
    periodDamageCharged: round2(sum(damages.map((d) => d.amt))),
  };
}

// ---------- CSV & MULTI-PAGE PDF EXPORT UTILITIES ----------

const csvEsc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportRowsToCsv(filename: string, rows: unknown[][]) {
  const csv = rows.map((r) => r.map(csvEsc).join(',')).join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename);
}

/**
 * Generates a clean multi-page PDF 1.4 statement client-side.
 */
function buildMultiPagePdf(lines: Array<[string, number, boolean]>): Blob {
  const pageHeight = 842;
  const startY = 788;
  const minY = 50;

  const pages: string[] = [];
  let current = '';
  let y = startY;

  for (const [text, size, bold] of lines) {
    const step = size + 7;
    if (y - step < minY && current.length > 0) {
      pages.push(current);
      current = '';
      y = startY;
    }
    const safe = String(text)
      .slice(0, 105)
      .replace(/[^\x20-\x7E]/g, '?')
      .replace(/([\\()])/g, '\\$1');
    current += `BT /F${bold ? 2 : 1} ${size} Tf 48 ${y} Td (${safe}) Tj ET\n`;
    y -= step;
  }
  if (current.length > 0 || pages.length === 0) pages.push(current);

  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold
  objects[1] = '<</Type/Catalog/Pages 2 0 R>>';
  const pageRefs: string[] = [];
  let nextObj = 5;
  for (const pageContent of pages) {
    const pageObjId = nextObj++;
    const contentObjId = nextObj++;
    pageRefs.push(`${pageObjId} 0 R`);
    objects[pageObjId] =
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 ${pageHeight}]/Contents ${contentObjId} 0 R/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>>>`;
    objects[contentObjId] = `<</Length ${pageContent.length}>>\nstream\n${pageContent}endstream`;
  }
  objects[2] = `<</Type/Pages/Kids[${pageRefs.join(' ')}]/Count ${pages.length}>>`;
  objects[3] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>';
  objects[4] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>';

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 1; i < nextObj; i++) {
    offsets[i] = pdf.length;
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${nextObj}\n0000000000 65535 f \n`;
  for (let i = 1; i < nextObj; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<</Size ${nextObj}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

export function downloadPeriodReportCsv(state: HostelState, r: ComprehensivePeriodReport) {
  const rows: unknown[][] = [
    [state.cfg.name, r.title],
    ['Period', r.periodLabel],
    ['Generated', today()],
    ['Reconciliation Status', r.reconciliationBalanced ? 'Balanced' : 'Discrepancy Found'],
    [],
    ['KEY FINANCIAL SUMMARY'],
    ['Expected Rental Income', r.financial.expectedIncome],
    ['Actual Total Collections', r.financial.actualCollections],
    ['Operating Expenses Paid', r.financial.expensesPaid],
    ['Net Cash Position', r.financial.netCashPosition],
    ['Holiday & Short-Stay Income', r.holiday.accommodationIncome],
    ['Holiday Deposit Deductions', r.holiday.depositDeductions],
    ['Deposits Held Now (Liability)', r.holiday.depositsHeldNow],
    ['Outstanding Rentals Now', r.financial.outstandingRentalsNow],
    ['Advance Rentals Liability', r.financial.advanceRentalsNow],
    ['Unpaid Damages Now', r.financial.damageOutstandingNow],
    ['Pending Payments (Excluded)', r.financial.pendingTotalNow],
    [],
    ['ACCOUNT MOVEMENTS IN PERIOD'],
    ['Code', 'Account', 'Type', 'Debits', 'Credits', 'Net Movement', 'Lines'],
    ...r.accountMovements.map((a) => [a.code, a.name, a.type, a.debit, a.credit, a.net, a.lineCount]),
    [],
    ['MONTHLY HEADCOUNT & CASH'],
    ['Month', 'Active Residents', 'New Move-ins', 'Departures', 'Holiday Guests', 'Occupancy %', 'Rent Collected', 'Holiday Income', 'Expenses', 'Net Cash'],
    ...r.monthlyHeadcount.map((m) => [
      m.label,
      m.activeResidents,
      m.newMoveIns,
      m.departures,
      m.holidayGuests,
      m.occupancyPct,
      m.rentCollected,
      m.holidayRevenue,
      m.expensesPaid,
      m.netCash,
    ]),
    [],
    ['CASH TRANSACTION REGISTER'],
    ['Date', 'Description', 'Category', 'Income', 'Expense', 'Running Cash'],
    ...r.financial.rows.map((x) => [x.date, x.description, x.category, x.income || '', x.expense || '', x.runningCash]),
  ];
  exportRowsToCsv(`tncty-report-${r.startDate}-to-${r.endDate}.csv`, rows);
}

export function downloadResidentReportCsv(state: HostelState, d: ResidentReportDossier) {
  const rows: unknown[][] = [
    [state.cfg.name, 'Individual Resident Report'],
    ['Resident', d.resident.name],
    ['Account ID', d.resident.un],
    ['Scope', d.scopeLabel],
    ['Room', d.roomName],
    ['Plan', PLAN_LABELS[d.resident.plan]],
    ['Status', d.financials.status],
    ['Generated', today()],
    [],
    ['CURRENT FINANCIAL POSITION'],
    ['Total Charged', d.financials.totalCharged],
    ['Rent Paid', d.financials.rentPaid],
    ['Advance / Credit Unallocated', d.financials.advanceUnallocated],
    ['Outstanding Rental Balance', d.financials.outstandingBalance],
    ['Credit Balance', d.financials.creditBalance],
    ['Separate Damage Charged', d.financials.damageCharged],
    ['Separate Damage Paid', d.financials.damagePaid],
    ['Separate Damage Outstanding', d.financials.damageOutstanding],
    ['Pending Payments Excluded', d.financials.pendingAmount],
    [],
    ['SEMESTER STAY HISTORY'],
    ['Semester', 'Year', 'Room', 'Plan', 'Rate', 'Start', 'End', 'Clearance', 'Paid'],
    ...d.stayHistory.map((h) => [
      h.semName,
      h.year,
      h.roomName,
      h.planLabel,
      h.rentalRate,
      h.startDate,
      h.endDate,
      h.clearanceStatus,
      h.paidForSemester,
    ]),
    [],
    ['PAYMENTS & RECEIPTS'],
    ['Date', 'Receipt', 'Type', 'Period', 'Method', 'Reference', 'Amount', 'Status'],
    ...d.payments.map((p) => [
      p.date,
      p.rc,
      p.type,
      p.periodLabel,
      p.method,
      p.ref,
      p.amt,
      p.rev ? `Reversed (${p.rev.why})` : 'Approved',
    ]),
    [],
    ['DAMAGES REGISTER (SEPARATE FROM RENT)'],
    ['Date', 'Description', 'Amount', 'Recorded By'],
    ...d.damages.map((x) => [x.date, x.desc, x.amt, x.recordedBy]),
    [],
    ['RELATED AUDIT LOG'],
    ['Timestamp', 'Category', 'Actor', 'Event'],
    ...d.auditLogs.map((l) => [l.t, l.cat, l.actor, l.m]),
  ];
  exportRowsToCsv(`tncty-resident-${d.resident.un || d.resident.id}.csv`, rows);
}

export function downloadResidentReportPdf(state: HostelState, d: ResidentReportDossier) {
  const cur = state.cfg.cur;
  const lines: Array<[string, number, boolean]> = [
    [state.cfg.name, 16, true],
    [`INDIVIDUAL RESIDENT REPORT  |  ${d.scopeLabel}`, 10, true],
    [`Generated: ${today()}  |  Location: ${state.cfg.location || 'Blantyre'}`, 8, false],
    ['--------------------------------------------------------------------------------------------', 8, false],
    [`Resident: ${d.resident.name} (${d.resident.un})`, 11, true],
    [`Room: ${d.roomName}  |  Plan: ${PLAN_LABELS[d.resident.plan]}`, 9, false],
    [`Category: ${d.resident.cat || 'Student'}  |  Status: ${d.financials.status}  |  ID: ${d.resident.idStatus || 'Pending'}`, 9, false],
    [`Contact: ${d.resident.phone || '-'}  |  Email: ${d.resident.email || '-'}`, 9, false],
    ['', 6, false],
    ['FINANCIAL SUMMARY', 10, true],
    [`Rental Charged: ${fmtMoney(d.financials.totalCharged, cur)}  |  Received: ${fmtMoney(d.financials.totalReceived, cur)}`, 9, false],
    [`Rental Balance Due: ${fmtMoney(d.financials.outstandingBalance, cur)}  |  Credit: ${fmtMoney(d.financials.creditBalance, cur)}`, 9, false],
    [`Separate Damage Balance: ${fmtMoney(d.financials.damageOutstanding, cur)}  |  Pending: ${fmtMoney(d.financials.pendingAmount, cur)}`, 9, false],
    [`Late Periods: ${d.lateStatus.missedItems.length}  |  Timeframe: ${d.lateStatus.timeframeSummary}`, 8, false],
    ['', 6, false],
    ['SEMESTER STAY HISTORY', 10, true],
    ...d.stayHistory.map((h): [string, number, boolean] => [
      `${h.semName} (${h.year}) | ${h.roomName} | ${h.startDate} to ${h.endDate} | ${h.clearanceStatus} | Paid: ${fmtMoney(h.paidForSemester, cur)}`,
      8,
      false,
    ]),
    ['', 6, false],
    [`PAYMENTS & RECEIPTS (${d.payments.length})`, 10, true],
    ...(d.payments.length === 0
      ? ([['No payments recorded in this scope.', 8, false]] as Array<[string, number, boolean]>)
      : d.payments.map((p): [string, number, boolean] => [
          `${p.date} | ${p.rc} | ${p.type} | ${fmtMoney(p.amt, cur)} | ${p.method} | ${p.rev ? 'REVERSED' : 'Approved'}`,
          8,
          false,
        ])),
    ['', 6, false],
    [`DAMAGES REGISTER (${d.damages.length})`, 10, true],
    ...(d.damages.length === 0
      ? ([['No damage charges in this scope.', 8, false]] as Array<[string, number, boolean]>)
      : d.damages.map((x): [string, number, boolean] => [
          `${x.date} | ${fmtMoney(x.amt, cur)} | ${x.desc}`,
          8,
          false,
        ])),
  ];

  downloadBlob(
    buildMultiPagePdf(lines),
    `tncty-resident-report-${d.resident.un || d.resident.id}.pdf`
  );
}

export function downloadMasterRegistersCsv(state: HostelState) {
  const recon = runReconciliation(state);
  const sems: SemesterArchive[] = state.sems || [];
  const rows: unknown[][] = [
    [`${state.cfg.name} — MASTER REGISTERS PACK`, `Generated ${today()}`],
    ['Active Semester', `${state.cfg.sem} (${state.cfg.start} to ${state.cfg.end})`],
    ['Trial Balance Check', recon.balanced ? 'BALANCED' : 'DISCREPANCY'],
    [],
    ['=== 1. RESIDENTS REGISTER ==='],
    ['ID', 'Name', 'Status', 'Category', 'Room', 'Plan', 'Rate', 'Since', 'Departure', 'Rental Balance', 'Damage Balance'],
    ...state.students.map((s) => {
      const f = getResidentFinancials(state, s);
      const rm = state.rooms.find((r) => r.id === s.room)?.name || '';
      return [
        s.un,
        s.name,
        f.status,
        s.cat || 'Student',
        rm,
        PLAN_LABELS[s.plan],
        s.rentalRate,
        s.since,
        s.departureDate || s.leave || '',
        f.outstandingBalance,
        f.damageOutstanding,
      ];
    }),
    [],
    ['=== 2. PAYMENTS & RECEIPTS REGISTER ==='],
    ['Date', 'Receipt', 'Semester #', 'Resident', 'Type', 'Period', 'Method', 'Reference', 'Amount', 'Status'],
    ...state.pays.map((p) => [
      p.date,
      p.rc,
      p.sem,
      state.students.find((s) => s.id === p.sid)?.name || p.sid,
      p.type,
      p.periodLabel,
      p.method,
      p.ref,
      p.amt,
      p.rev ? `Reversed: ${p.rev.why}` : 'Approved',
    ]),
    [],
    ['=== 3. DAMAGES REGISTER ==='],
    ['Date', 'Resident', 'Description', 'Amount', 'Recorded By'],
    ...state.dmg.map((d) => [
      d.date,
      state.students.find((s) => s.id === d.sid)?.name || d.sid,
      d.desc,
      d.amt,
      d.recordedBy,
    ]),
    [],
    ['=== 4. OPERATING EXPENSES REGISTER ==='],
    ['Date', 'Category', 'Description', 'Method', 'Ref', 'Amount', 'Status'],
    ...state.exp.map((e) => [e.date, e.cat, e.desc, e.method, e.ref || '', e.amt, e.rev ? 'Reversed' : 'Posted']),
    [],
    ['=== 5. HOLIDAY & SHORT-STAY REGISTER ==='],
    ['Ref', 'Guest', 'Type', 'Room', 'Arrival', 'Departure', 'Accommodation', 'Deposit', 'Deducted', 'Refunded', 'Status'],
    ...state.stays.map((h) => [
      h.ref,
      h.name,
      h.stayType,
      state.rooms.find((r) => r.id === h.room)?.name || '',
      h.arr,
      h.out || h.dep,
      h.acc,
      h.depo,
      h.ded || 0,
      h.out ? h.refunded ?? Math.max(0, h.depo - (h.ded || 0)) : 0,
      h.out ? 'Departed' : 'Active',
    ]),
    [],
    ['=== 6. SEMESTER ARCHIVES ==='],
    ['Semester #', 'Name', 'Start', 'End', 'Closed'],
    ...sems.map((sm) => [sm.sid, sm.name, sm.start, sm.end, sm.closed]),
    [state.cfg.sid, state.cfg.sem, state.cfg.start, state.cfg.end, 'ACTIVE'],
    [],
    ['=== 7. HOSTEL ASSETS ==='],
    ['Asset No', 'Name', 'Category', 'Qty', 'Location', 'Condition', 'Status', 'Purchase Price'],
    ...(state.assets || []).map((a) => [a.assetNo, a.name, a.category, a.qty, a.location, a.condition, a.status, a.purchasePrice]),
    [],
    ['=== 8. CONSUMABLES ==='],
    ['Name', 'Category', 'Unit', 'Opening', 'Current', 'Reorder At'],
    ...(state.consumables || []).map((c) => [c.name, c.category, c.unit, c.openingStock, c.currentStock, c.reorderThreshold]),
    [],
    ['=== 9. MAINTENANCE TASKS ==='],
    ['Date', 'Title', 'Category', 'Priority', 'Status', 'Reported By'],
    ...(state.maintenanceTasks || []).map((m) => [m.createdAt.slice(0, 10), m.title, m.category, m.priority, m.status, m.reportedBy]),
    [],
    ['=== 10. AUDIT LOG ==='],
    ['Timestamp', 'Category', 'Actor', 'Event'],
    ...state.log.map((l) => [l.t, l.cat, l.actor, l.m]),
  ];
  exportRowsToCsv(`tncty-all-registers-${today()}.csv`, rows);
}

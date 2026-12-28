import {
  addDays,
  addMonths,
  fmtMoney,
  parseAcademicYearFromStage,
  today,
  uid,
} from './constants';
import { buildAwardNominees, isSecondSemester } from './awards';
import { isPostgraduateLevel } from './greetings';
import { getResidentFinancials, postJournal } from './ledger';
import type { AppNotification, HostelConfig, HostelState, Resident } from '../types';

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface ResolvedTermInfo {
  academicYearLabel: string;
  semesterNumberInYear: 1 | 2;
}

export function deriveAcademicYearLabelFromDate(dateStr?: string): string {
  const clean = (dateStr || '').trim();
  const yr = Number(clean.slice(0, 4));
  const mo = Number(clean.slice(5, 7));
  if (!Number.isFinite(yr) || yr < 2000) {
    const nowYr = new Date().getFullYear();
    return `${nowYr}/${nowYr + 1}`;
  }
  if (Number.isFinite(mo) && mo >= 1 && mo <= 6) {
    return `${yr - 1}/${yr}`;
  }
  return `${yr}/${yr + 1}`;
}

export function resolveCurrentTermInfo(
  cfg: Pick<
    HostelConfig,
    'sem' | 'sid' | 'start' | 'end' | 'academicYearLabel' | 'semesterNumberInYear'
  >
): ResolvedTermInfo {
  const sem = (cfg.sem || '').trim();
  let academicYearLabel = (cfg.academicYearLabel || '').trim();
  if (!academicYearLabel) {
    const spanMatch = sem.match(/(\d{4}\s*[\/-]\s*\d{4})/);
    if (spanMatch) {
      academicYearLabel = spanMatch[1].replace(/\s+/g, '');
    } else {
      academicYearLabel = deriveAcademicYearLabelFromDate(cfg.start || cfg.end);
    }
  }

  let semesterNumberInYear: 1 | 2 =
    cfg.semesterNumberInYear === 1 || cfg.semesterNumberInYear === 2
      ? cfg.semesterNumberInYear
      : isSecondSemester(cfg)
        ? 2
        : 1;

  if (!cfg.semesterNumberInYear) {
    if (/(semester\s*1\b|sem\s*1\b|first\s*semester|1st\s*semester)/i.test(sem)) {
      semesterNumberInYear = 1;
    }
  }

  return {
    academicYearLabel,
    semesterNumberInYear,
  };
}

export function incrementAcademicYearLabel(
  currentLabel: string,
  fallbackStartDate?: string
): string {
  const clean = (currentLabel || '').trim();
  const slashMatch = clean.match(/^(\d{4})\s*\/\s*(\d{4})$/);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    return `${a + 1}/${b + 1}`;
  }
  const dashMatch = clean.match(/^(\d{4})\s*-\s*(\d{4})$/);
  if (dashMatch) {
    const a = Number(dashMatch[1]);
    const b = Number(dashMatch[2]);
    return `${a + 1}-${b + 1}`;
  }
  const singleYearMatch = clean.match(/^(\d{4})$/);
  if (singleYearMatch) {
    const a = Number(singleYearMatch[1]);
    return `${a + 1}/${a + 2}`;
  }
  return deriveAcademicYearLabelFromDate(fallbackStartDate);
}

export interface NextSemesterDraft {
  nextSid: number;
  nextSemName: string;
  nextAcademicYearLabel: string;
  nextSemesterNumberInYear: 1 | 2;
  nextStart: string;
  nextEnd: string;
  advancesAcademicYear: boolean;
}

export function computeNextSemesterDraft(
  cfg: Pick<
    HostelConfig,
    'sem' | 'sid' | 'start' | 'end' | 'academicYearLabel' | 'semesterNumberInYear'
  >
): NextSemesterDraft {
  const cur = resolveCurrentTermInfo(cfg);
  const advancesAcademicYear = cur.semesterNumberInYear === 2;
  const nextSemesterNumberInYear: 1 | 2 = advancesAcademicYear ? 1 : 2;
  const nextAcademicYearLabel = advancesAcademicYear
    ? incrementAcademicYearLabel(cur.academicYearLabel, cfg.end)
    : cur.academicYearLabel;
  const nextSid = (Number(cfg.sid) || 1) + 1;
  const nextSemName = `${nextAcademicYearLabel} · Semester ${nextSemesterNumberInYear}`;
  const nextStart = addDays(cfg.end || today(), 14);
  const nextEnd = addMonths(nextStart, 4);

  return {
    nextSid,
    nextSemName,
    nextAcademicYearLabel,
    nextSemesterNumberInYear,
    nextStart,
    nextEnd,
    advancesAcademicYear,
  };
}

export interface ReservationGraceStatus {
  active: boolean;
  activatedAt: string;
  graceDays: number;
  deadlineDate: string;
  daysElapsed: number;
  daysRemaining: number;
  isExpired: boolean;
}

export function getReservationGraceStatus(
  cfg: Pick<HostelConfig, 'semesterStatus' | 'holidayActivatedAt' | 'reservationGraceDays'>,
  todayStr?: string
): ReservationGraceStatus {
  const graceDays = Math.max(1, Math.min(90, Number(cfg.reservationGraceDays) || 20));
  if (cfg.semesterStatus !== 'holiday') {
    return {
      active: false,
      activatedAt: '',
      graceDays,
      deadlineDate: '',
      daysElapsed: 0,
      daysRemaining: graceDays,
      isExpired: false,
    };
  }
  const nowStr = (todayStr || today()).slice(0, 10);
  const activatedAt = (cfg.holidayActivatedAt || '').trim().slice(0, 10) || nowStr;
  const deadlineDate = addDays(activatedAt, graceDays);
  const startMs = Date.parse(`${activatedAt}T00:00:00Z`);
  const nowMs = Date.parse(`${nowStr}T00:00:00Z`);
  const rawElapsed =
    Number.isFinite(startMs) && Number.isFinite(nowMs)
      ? Math.floor((nowMs - startMs) / 86400000)
      : 0;
  const daysElapsed = Math.max(0, rawElapsed);
  const isExpired = daysElapsed > graceDays;
  const daysRemaining = Math.max(0, graceDays - daysElapsed);
  return {
    active: true,
    activatedAt,
    graceDays,
    deadlineDate,
    daysElapsed,
    daysRemaining,
    isExpired,
  };
}

export function isResidentReserved(
  s: Pick<Resident, 'ren' | 'reservationFeePaidSemId'>,
  targetSemId?: number
): boolean {
  const st = s.ren?.st || '';
  if (
    st === 'Space reserved' ||
    st === 'Renewal approved' ||
    st === 'Space reservation requested' ||
    st === 'Renewal requested' ||
    st === 'Reservation fee pending verification'
  ) {
    return true;
  }
  if (typeof targetSemId === 'number' && s.reservationFeePaidSemId === targetSemId) {
    return true;
  }
  return false;
}

export function isResidentConfirmedReserved(
  s: Pick<Resident, 'ren' | 'reservationFeePaidSemId'>,
  targetSemId?: number
): boolean {
  const st = s.ren?.st || '';
  if (st === 'Space reserved' || st === 'Renewal approved') return true;
  if (typeof targetSemId === 'number' && s.reservationFeePaidSemId === targetSemId) {
    return true;
  }
  return false;
}

export function getExpiredUnreservedResidents(
  state: Pick<HostelState, 'cfg' | 'students'>,
  todayStr?: string
): Resident[] {
  const grace = getReservationGraceStatus(state.cfg, todayStr);
  if (!grace.isExpired) return [];
  const targetSemId = (Number(state.cfg.sid) || 1) + 1;
  return (state.students || []).filter(
    (s) => !s.former && Boolean(s.room) && !isResidentReserved(s, targetSemId)
  );
}

export function releaseExpiredUnreservedRooms(
  d: HostelState,
  residentIds?: string[],
  todayStr?: string
): { releasedCount: number; releasedNames: string[] } {
  const nowStr = (todayStr || today()).slice(0, 10);
  const targetSet = residentIds ? new Set(residentIds) : null;
  const targetSemId = (Number(d.cfg.sid) || 1) + 1;
  const grace = getReservationGraceStatus(d.cfg, nowStr);
  const releasedNames: string[] = [];

  d.students.forEach((s) => {
    if (s.former || !s.room) return;
    if (targetSet && !targetSet.has(s.id)) return;
    if (isResidentReserved(s, targetSemId)) return;

    const fin = getResidentFinancials(d, s);
    const owed = fin.outstandingBalance > 0.5 || fin.damageOutstanding > 0.5;
    const clearance: 'Cleared' | 'Outstanding Balance' = owed
      ? 'Outstanding Balance'
      : 'Cleared';
    const roomName = d.rooms.find((r) => r.id === s.room)?.name || s.room;

    const hist = [...(s.stayHistory || [])];
    const activeIdx = hist.findIndex((h) => h.semId === d.cfg.sid && !h.departureDate);
    if (activeIdx >= 0) {
      hist[activeIdx] = {
        ...hist[activeIdx],
        endDate: nowStr,
        departureDate: nowStr,
        clearanceStatus: clearance,
        note: `Room ${roomName} released after ${grace.graceDays}-day holiday reservation grace expired.`,
      };
    } else {
      hist.push({
        id: uid(),
        semId: d.cfg.sid,
        semName: d.cfg.sem,
        roomId: s.room,
        roomName,
        plan: s.plan,
        rentalRate: s.rentalRate,
        startDate: s.since || d.cfg.start,
        endDate: nowStr,
        departureDate: nowStr,
        clearanceStatus: clearance,
        note: `Room ${roomName} released after ${grace.graceDays}-day holiday reservation grace expired.`,
      });
    }

    s.stayHistory = hist;
    s.room = '';
    s.ren = { st: 'Grace expired - room released', at: nowStr };
    s.departureDate = nowStr;
    s.clearanceStatus = clearance;
    s.rentalRate = 0;
    s.carryCredit = 0;
    if (owed) {
      s.leaving = true;
      s.leave = nowStr;
      s.carry = round2(fin.outstandingBalance);
    } else {
      s.former = true;
      s.carry = 0;
    }

    d.notifications = [
      ...(d.notifications || []),
      {
        id: `notif_${uid()}`,
        recipientRole: 'resident',
        sid: s.id,
        ...(s.ownerUid ? { ownerUid: s.ownerUid } : {}),
        ...(s.email ? { ownerEmail: s.email } : {}),
        title: `Room ${roomName} released after ${grace.graceDays}-day grace`,
        body: `Your room reservation grace period expired on ${grace.deadlineDate} without a room reservation, so ${roomName} has been released for new applicants.`,
        category: 'Account',
        linkTab: 'home',
        read: false,
        createdAt: new Date().toISOString(),
        dedupeKey: `res_grace_rel_${s.id}_${d.cfg.sid}`.slice(0, 180),
      },
    ];
    releasedNames.push(`${s.name} (${roomName})`);
  });

  if (releasedNames.length > 0) {
    d.log.push({
      t: new Date().toISOString(),
      m: `Released ${releasedNames.length} unreserved room(s) after ${grace.graceDays}-day holiday grace: ${releasedNames.join(', ')}`.slice(
        0,
        500
      ),
      actor: 'Administrator',
      cat: 'System',
    });
  }

  return { releasedCount: releasedNames.length, releasedNames };
}

export type RolloverResidentDecision = 'continue' | 'leaving';

export function getDefaultRolloverDecision(
  s: Pick<Resident, 'ren' | 'leaving' | 'reservationFeePaidSemId'>,
  cfg?: Pick<HostelConfig, 'sid' | 'semesterStatus' | 'holidayActivatedAt' | 'reservationGraceDays'>
): RolloverResidentDecision {
  if (
    s.ren?.st === 'Leaving' ||
    s.ren?.st === 'Left' ||
    s.ren?.st === 'Grace expired - room released' ||
    Boolean(s.leaving)
  ) {
    return 'leaving';
  }
  const targetSemId = cfg ? (Number(cfg.sid) || 1) + 1 : undefined;
  if (targetSemId && isResidentReserved(s, targetSemId)) {
    return 'continue';
  }
  if (cfg) {
    const grace = getReservationGraceStatus(cfg);
    if (grace.isExpired && !isResidentReserved(s, targetSemId)) {
      return 'leaving';
    }
  }
  return 'continue';
}

export function getResidentUnallocatedAdvance2000(
  state: Pick<HostelState, 'journal'>,
  residentId: string
): number {
  let net = 0;
  for (const j of state.journal || []) {
    if (j.reversedBy) continue;
    for (const l of j.lines || []) {
      if (l.accountCode === '2000' && l.residentId === residentId) {
        net += (Number(l.credit) || 0) - (Number(l.debit) || 0);
      }
    }
  }
  return round2(Math.max(0, net));
}

export function isEligibleForAnnualAcademicPromotion(
  s: Pick<Resident, 'cat' | 'lvl' | 'stg' | 'academicYear'>
): { eligible: boolean; fromYear?: 1 | 2 | 3 | 4; toYear?: 2 | 3 | 4 | 5 } {
  if ((s.cat || 'Student') !== 'Student') return { eligible: false };
  if (isPostgraduateLevel(s.lvl)) return { eligible: false };
  const yr = s.academicYear ?? parseAcademicYearFromStage(s.stg);
  if (!yr || yr < 1 || yr >= 5) return { eligible: false };
  return {
    eligible: true,
    fromYear: yr as 1 | 2 | 3 | 4,
    toYear: (yr + 1) as 2 | 3 | 4 | 5,
  };
}

export interface SemesterRolloverParams {
  nextSemName: string;
  academicYearLabel: string;
  semesterNumberInYear: 1 | 2;
  start: string;
  end: string;
  semesterStatus: 'active' | 'holiday';
  holidayNotice: string;
  rS: number;
  rD: number;
  rM: number;
  rentalAdjustmentNotice: string;
  decisions: Record<string, RolloverResidentDecision>;
  promoteAcademicYears: boolean;
  promoteIds: Record<string, boolean>;
  notifyResidents: boolean;
  reservationGraceDays?: number;
  reservationFeeAmount?: number;
}

export interface SemesterRolloverSummary {
  continuingCount: number;
  leavingCount: number;
  promotedCount: number;
  newYearPlusCount: number;
  totalBilled: number;
  totalAdvanceApplied: number;
  notifiedCount: number;
}

export function executeSemesterRollover(
  d: HostelState,
  params: SemesterRolloverParams
): SemesterRolloverSummary {
  const closedSemName = d.cfg.sem;
  const closedSid = d.cfg.sid;
  const closedTerm = resolveCurrentTermInfo(d.cfg);
  const nextSid = closedSid + 1;
  const nextSemName = params.nextSemName.trim().slice(0, 80) || `Semester ${nextSid}`;
  const cleanHolidayNotice = params.holidayNotice.trim().slice(0, 300);
  const cleanAdjustmentNotice = params.rentalAdjustmentNotice.trim().slice(0, 600);

  // Archive closing semester metadata
  d.sems.push({
    sid: closedSid,
    name: closedSemName,
    start: d.cfg.start,
    end: d.cfg.end,
    closed: today(),
    academicYearLabel: closedTerm.academicYearLabel,
    semesterNumberInYear: closedTerm.semesterNumberInYear,
  });

  // Update rental rates & record history if changed
  const ratesChanged =
    params.rS !== d.cfg.rS || params.rD !== d.cfg.rD || params.rM !== d.cfg.rM;
  if (ratesChanged) {
    d.cfg.rS = params.rS;
    d.cfg.rD = params.rD;
    d.cfg.rM = params.rM;
    d.cfg.rateEffectiveDate = today();
    d.rateHistory.unshift({
      id: uid(),
      effectiveDate: today(),
      sem: nextSemName,
      rS: params.rS,
      rD: params.rD,
      rM: params.rM,
      changedBy: 'Administrator',
      note:
        cleanAdjustmentNotice ||
        `Standard rental rates updated upon rollover to ${nextSemName}.`,
    });
  }

  let continuingCount = 0;
  let leavingCount = 0;
  let promotedCount = 0;
  let totalBilled = 0;
  let totalAdvanceApplied = 0;
  const continuingResidents: Resident[] = [];

  d.students
    .filter((s) => !s.former)
    .forEach((s) => {
      const fin = getResidentFinancials(d, s);
      const rm = d.rooms.find((r) => r.id === s.room);
      const owed = fin.outstandingBalance > 0.5 || fin.damageOutstanding > 0.5;
      const clearance: 'Cleared' | 'Outstanding Balance' = owed
        ? 'Outstanding Balance'
        : 'Cleared';
      const decision: RolloverResidentDecision =
        params.decisions[s.id] || getDefaultRolloverDecision(s);

      // Close out current semester record in resident's stayHistory
      const hist = [...(s.stayHistory || [])];
      const existingIdx = hist.findIndex(
        (h) => h.semId === closedSid && !h.departureDate
      );
      if (existingIdx >= 0) {
        hist[existingIdx] = {
          ...hist[existingIdx],
          endDate: d.cfg.end || today(),
          ...(decision === 'leaving' ? { departureDate: today() } : {}),
          clearanceStatus: clearance,
        };
      } else {
        hist.push({
          id: uid(),
          semId: closedSid,
          semName: closedSemName,
          roomId: s.room,
          roomName: rm?.name || s.room,
          plan: s.plan,
          rentalRate: s.rentalRate,
          startDate: s.since || d.cfg.start,
          endDate: d.cfg.end || today(),
          ...(decision === 'leaving' ? { departureDate: today() } : {}),
          clearanceStatus: clearance,
        });
      }

      if (decision === 'continue') {
        continuingCount += 1;
        const newRate =
          s.plan === 'strict' || s.plan === 'special'
            ? s.rentalRate
            : rm && rm.cap > 1
              ? params.rD
              : params.rS;

        hist.push({
          id: uid(),
          semId: nextSid,
          semName: nextSemName,
          roomId: s.room,
          roomName: rm?.name || s.room,
          plan: s.plan,
          rentalRate: newRate,
          startDate: params.start,
          clearanceStatus: 'Active',
        });

        s.stayHistory = hist;
        s.carry = fin.outstandingBalance > 0.01 ? round2(fin.outstandingBalance) : 0;
        if (s.carry > 0) {
          s.carryDue = params.start;
        } else {
          delete s.carryDue;
        }
        s.carryCredit = fin.creditBalance > 0.01 ? round2(fin.creditBalance) : 0;
        s.rentalRate = newRate;
        s.leaving = false;
        delete s.notice;
        delete s.leave;
        delete s.ren;

        // Queue student self-confirmation of academic year change (protects repeating students from premature cohort tags/finale messages)
        if (params.promoteAcademicYears) {
          const promo = isEligibleForAnnualAcademicPromotion(s);
          if (promo.eligible && promo.fromYear && promo.toYear) {
            if (params.promoteIds[s.id] !== false) {
              s.yearConfirmationPending = true;
              s.yearRolloverFromYear = promo.fromYear;
              s.yearRolloverToYear = promo.toYear;
              s.yearConfirmationStatus = 'pending';
              promotedCount += 1;
            } else {
              s.yearConfirmationPending = false;
              s.yearRolloverFromYear = promo.fromYear;
              s.yearRolloverToYear = promo.toYear;
              s.yearConfirmationStatus = 'repeating';
            }
          }
        }

        // Automatic Double-Entry Ledger Sync for new semester billing & advance credit allocation
        if (newRate > 0) {
          postJournal(d, {
            date: params.start,
            description: `Semester rental charge · ${s.name} (${nextSemName})`,
            sourceType: 'rental_charge',
            sourceId: `${s.id}_sem_${nextSid}`,
            postedBy: 'Administrator',
            lines: [
              { accountCode: '1100', debit: newRate, credit: 0, residentId: s.id },
              { accountCode: '4000', debit: 0, credit: newRate, residentId: s.id },
            ],
          });
          totalBilled = round2(totalBilled + newRate);
        }

        if ((s.carryCredit || 0) > 0.01) {
          const adv2000Avail = getResidentUnallocatedAdvance2000(d, s.id);
          const allocAmt = round2(
            Math.min(
              adv2000Avail,
              s.carryCredit || 0,
              newRate > 0 ? newRate : s.carryCredit || 0
            )
          );
          if (allocAmt > 0.01) {
            postJournal(d, {
              date: params.start,
              description: `Advance credit applied · ${s.name} (${nextSemName})`,
              sourceType: 'advance_allocation',
              sourceId: `${s.id}_sem_${nextSid}`,
              postedBy: 'Administrator',
              lines: [
                { accountCode: '2000', debit: allocAmt, credit: 0, residentId: s.id },
                { accountCode: '1100', debit: 0, credit: allocAmt, residentId: s.id },
              ],
            });
            totalAdvanceApplied = round2(totalAdvanceApplied + allocAmt);
          }
        }

        continuingResidents.push(s);
      } else {
        leavingCount += 1;
        s.stayHistory = hist;
        s.leave = today();
        s.departureDate = today();
        s.clearanceStatus = clearance;
        s.ren = { st: 'Left', at: today() };
        s.rentalRate = 0;
        s.carryCredit = 0;
        if (owed) {
          s.leaving = true;
          s.carry = round2(fin.outstandingBalance);
        } else {
          s.former = true;
          s.carry = 0;
        }
      }
    });

  // Advance hostel configuration to the new semester & academic year
  d.cfg.sem = nextSemName;
  d.cfg.start = params.start;
  d.cfg.end = params.end;
  d.cfg.sid = nextSid;
  d.cfg.academicYearLabel = params.academicYearLabel.trim().slice(0, 32);
  d.cfg.semesterNumberInYear = params.semesterNumberInYear;
  d.cfg.semesterStatus = params.semesterStatus;
  if (params.semesterStatus === 'holiday') {
    d.cfg.holidayActivatedAt = today();
  } else {
    delete d.cfg.holidayActivatedAt;
  }
  if (typeof params.reservationGraceDays === 'number' && params.reservationGraceDays > 0) {
    d.cfg.reservationGraceDays = Math.max(1, Math.min(90, Math.round(params.reservationGraceDays)));
  }
  if (typeof params.reservationFeeAmount === 'number' && params.reservationFeeAmount >= 0) {
    d.cfg.reservationFeeAmount = Math.max(0, Math.round(params.reservationFeeAmount * 100) / 100);
  }
  d.cfg.holidayNotice = cleanHolidayNotice;
  d.cfg.rentalAdjustmentNotice = cleanAdjustmentNotice;
  d.rem = [];

  // Automatically link semester and year rollover with official calendar events
  d.hostelEvents = d.hostelEvents || [];
  d.hostelEvents.push({
    id: `ev_${uid()}`,
    title: `${nextSemName} Opening`,
    category: 'Semester Opening',
    date: params.start,
    location: 'TENACITY Hostel',
    description: `Official opening date for ${nextSemName}. All resident accounts and portals active.`,
    createdBy: 'System Rollover',
    updatedAt: new Date().toISOString(),
  });
  d.hostelEvents.push({
    id: `ev_${uid()}`,
    title: `${nextSemName} Closing`,
    category: 'Semester Closing',
    date: params.end,
    location: 'TENACITY Hostel',
    description: `Official closing date for ${nextSemName}.`,
    createdBy: 'System Rollover',
    updatedAt: new Date().toISOString(),
  });

  // Automatically compute & refresh 1-Year+ / 2-semester award qualification roster (zero manual verification needed!)
  d.awardNominees = buildAwardNominees(d, d.awardNominees);
  const newYearPlusCount = d.awardNominees.filter((n) => n.qualified).length;

  let notifiedCount = 0;
  if (params.notifyResidents && continuingResidents.length > 0) {
    const batchTag = Date.now().toString(36);
    const notifTitle = `${nextSemName} Started · Account Updated`;
    const baseMsg =
      cleanAdjustmentNotice ||
      `Welcome to ${nextSemName} (${params.start} to ${params.end}). Standard rates: Single ${fmtMoney(params.rS, d.cfg.cur)}, Shared ${fmtMoney(params.rD, d.cfg.cur)}, Monthly ${fmtMoney(params.rM, d.cfg.cur)}.`;

    const createdNotifs: AppNotification[] = continuingResidents.map((s) => {
      const yrExtra = s.yearConfirmationPending
        ? ` Please open your Home dashboard to confirm whether you moved to Year ${s.yearRolloverToYear} or are repeating Year ${s.yearRolloverFromYear}.`
        : '';
      return {
        id: uid(),
        recipientRole: 'resident',
        sid: s.id,
        ...(s.ownerUid ? { ownerUid: s.ownerUid } : {}),
        ...(s.email ? { ownerEmail: s.email } : {}),
        title: notifTitle.slice(0, 200),
        body: `${baseMsg}${yrExtra}`.slice(0, 600),
        category: 'System',
        linkTab: s.yearConfirmationPending ? 'home' : 'payments',
        read: false,
        createdAt: new Date().toISOString(),
        dedupeKey: `sem_roll_${nextSid}_${batchTag}_${s.id}`.slice(0, 180),
      };
    });
    d.notifications = [...(d.notifications || []), ...createdNotifs];
    notifiedCount = createdNotifs.length;
  }

  d.log.push({
    t: new Date().toISOString(),
    m: `Rolled to ${nextSemName} (${params.start}–${params.end}): ${continuingCount} continuing, ${leavingCount} departed, ${promotedCount} queued for year confirmation, ${newYearPlusCount} auto-verified 1 Year+, billed ${fmtMoney(totalBilled, d.cfg.cur)}`.slice(
      0,
      500
    ),
    actor: 'Administrator',
    cat: 'System',
  });

  return {
    continuingCount,
    leavingCount,
    promotedCount,
    newYearPlusCount,
    totalBilled,
    totalAdvanceApplied,
    notifiedCount,
  };
}

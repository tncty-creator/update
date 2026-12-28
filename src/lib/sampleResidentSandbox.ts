import {
  addDays,
  addMonths,
  hashPw,
  monthLabel,
  today,
  uid,
} from './constants';
import { getResidentFinancials, postJournal } from './ledger';
import { buildDefaultRoomTemplate } from './inventory';
import { getLatePaymentStatus } from './paymentTimeframes';
import type { HostelState, Resident, Room } from '../types';

export const SAMPLE_SANDBOX_KEY = 'tncty_sample_resident_sandbox_v1';
export const SAMPLE_RESIDENT_ID = '__sample_resident__';
export const SAMPLE_RESIDENT_UN = 'TNC-SAMPLE';

export type SampleScenario = 'overdue' | 'ontime' | 'damage' | 'notice';

export interface SampleScenarioMeta {
  id: SampleScenario;
  label: string;
  shortLabel: string;
  description: string;
}

export const SAMPLE_SCENARIOS: SampleScenarioMeta[] = [
  {
    id: 'overdue',
    label: 'Overdue payment test',
    shortLabel: 'Overdue',
    description: 'Resident with an overdue monthly installment and late reminder alert.',
  },
  {
    id: 'ontime',
    label: 'Paid in full (good standing)',
    shortLabel: 'Paid in full',
    description: 'Resident with cleared semester rent, receipt history, and clean balance.',
  },
  {
    id: 'damage',
    label: 'Damage charge & pending payment',
    shortLabel: 'Damage & pending',
    description: 'Triggers the damage warning popup plus a pending payment waiting for review.',
  },
  {
    id: 'notice',
    label: 'Departure notice & change request',
    shortLabel: 'Notice & request',
    description: 'Resident with a submitted departure notice and an open profile update request.',
  },
];

export interface SampleSandboxData {
  version: 1;
  scenario: SampleScenario;
  updatedAt: string;
  state: HostelState;
}

export interface SampleSandboxSummary {
  scenario: SampleScenario;
  scenarioMeta: SampleScenarioMeta;
  residentName: string;
  username: string;
  roomName: string;
  plan: Resident['plan'];
  rentalBalance: number;
  damageOutstanding: number;
  advanceCredit: number;
  overdueCount: number;
  pendingPayments: number;
  openRequests: number;
  unreadNotifications: number;
  hasNotice: boolean;
  leaveDate?: string;
  lastAction?: string;
  lastActionAt?: string;
  updatedAt: string;
}

function getSampleRoom(liveState: HostelState): Room {
  const firstRoom = liveState.rooms[0];
  if (firstRoom) {
    return { ...firstRoom };
  }
  return {
    id: 'sample_room_1',
    name: 'Sample Room 01',
    cap: 1,
    type: 'Single',
  };
}

function mergeLiveConfig(sandboxState: HostelState, liveState: HostelState): HostelState {
  return {
    ...sandboxState,
    cfg: {
      ...liveState.cfg,
      // Keep sample sequence counters isolated from real counters
      rc: sandboxState.cfg.rc,
      un: sandboxState.cfg.un,
      je: sandboxState.cfg.je,
    },
    rateHistory: liveState.rateHistory || [],
    hostelEvents: liveState.hostelEvents || [],
    greetings: liveState.greetings || [],
    slides: liveState.slides || [],
    awardCategories: liveState.awardCategories ?? sandboxState.awardCategories,
    awardWinners: liveState.awardWinners ?? sandboxState.awardWinners,
    inventoryTemplates:
      liveState.inventoryTemplates && liveState.inventoryTemplates.length > 0
        ? liveState.inventoryTemplates
        : [buildDefaultRoomTemplate(today())],
  };
}

export function buildSampleResidentState(
  liveState: HostelState,
  scenario: SampleScenario = 'overdue'
): HostelState {
  const baseDate = today();
  const sampleRoom = getSampleRoom(liveState);
  const start =
    liveState.cfg.start && liveState.cfg.start <= baseDate
      ? liveState.cfg.start
      : addMonths(baseDate, -2);
  const end =
    liveState.cfg.end && liveState.cfg.end >= baseDate
      ? liveState.cfg.end
      : addMonths(baseDate, 2);

  const semesterRate =
    sampleRoom.type === 'Shared'
      ? Math.max(1000, Number(liveState.cfg.rD || 300000))
      : Math.max(1000, Number(liveState.cfg.rS || 450000));
  const monthlyRate = Math.max(1000, Number(liveState.cfg.rM || 120000));

  const isStrict = scenario === 'notice';
  const plan: Resident['plan'] =
    scenario === 'overdue'
      ? 'monthly'
      : scenario === 'ontime'
        ? 'full'
        : scenario === 'damage'
          ? 'twice'
          : 'strict';

  const residentRate = isStrict ? monthlyRate : semesterRate;
  const startDate =
    scenario === 'overdue'
      ? addMonths(baseDate, -2)
      : start;

  const sampleResident: Resident = {
    id: SAMPLE_RESIDENT_ID,
    un: SAMPLE_RESIDENT_UN,
    name: 'Chikondi Sample',
    preferredName: 'Chikondi',
    phone: '0990000000',
    email: 'sample.resident@example.com',
    pref: 'WhatsApp',
    room: sampleRoom.id,
    rentalRate: residentRate,
    plan,
    since: startDate,
    pin: hashPw('sample123'),
    must: false,
    activated: true,
    terms: {
      v: liveState.cfg.termsV,
      at: baseDate,
    },
    cat: 'Student',
    inst: 'Sample University',
    prog: 'BSc Demonstration Programme',
    stg: 'Year 2',
    academicYear: 2,
    idt: 'Student ID',
    idn: 'SAMPLE-2026-001',
    idStatus: 'Verified',
    nn: 'Grace Sample',
    nrel: 'Guardian',
    np1: '0880000000',
    notice: scenario === 'notice' ? addDays(baseDate, -5) : undefined,
    leave: scenario === 'notice' ? addDays(baseDate, 30) : undefined,
    ren: scenario === 'notice' ? { st: 'Leaving', at: addDays(baseDate, -5) } : undefined,
    createdAt: startDate,
  };

  const sandbox: HostelState = {
    version: 2,
    cfg: {
      ...liveState.cfg,
      start,
      end,
      rc: 10,
      un: 1,
      je: 0,
    },
    rateHistory: liveState.rateHistory || [],
    rooms: [sampleRoom],
    students: [sampleResident],
    pays: [],
    pend: [],
    dmg: [],
    exp: [],
    stays: [],
    journal: [],
    reconciliations: [],
    req: [],
    apps: [],
    regs: [],
    rem: [],
    sems: [],
    log: [
      {
        t: new Date().toISOString(),
        m: `Sample sandbox initialized (${SAMPLE_SCENARIOS.find((s) => s.id === scenario)?.label || scenario})`,
        actor: 'Sample Sandbox',
        cat: 'System',
      },
    ],
    greetings: liveState.greetings || [],
    slides: liveState.slides || [],
    awardCategories: liveState.awardCategories,
    awardWinners: liveState.awardWinners,
    inventoryTemplates:
      liveState.inventoryTemplates && liveState.inventoryTemplates.length > 0
        ? liveState.inventoryTemplates
        : [buildDefaultRoomTemplate(baseDate)],
    inventoryInspections: [],
    assets: [],
    consumables: [],
    stockMovements: [],
    maintenanceTasks: [],
    notifications: [],
    hostelEvents: liveState.hostelEvents || [],
    plannerItems: [],
  };

  // Post initial rental charge in sandbox memory only
  const rentalChargeAmount = isStrict ? monthlyRate * 2 : semesterRate;
  postJournal(sandbox, {
    date: startDate,
    description: `Sample rental agreement charge — ${sampleResident.name}`,
    sourceType: 'rental_charge',
    sourceId: sampleResident.id,
    postedBy: 'Sample Sandbox',
    lines: [
      { accountCode: '1100', debit: rentalChargeAmount, credit: 0, residentId: sampleResident.id },
      { accountCode: '4000', debit: 0, credit: rentalChargeAmount, residentId: sampleResident.id },
    ],
  });

  if (scenario === 'ontime') {
    const payId = `sample_pay_${uid()}`;
    const receiptNo = `${sandbox.cfg.shortName || 'TNCTY'}-SMP-0001`;
    sandbox.pays.push({
      id: payId,
      rc: receiptNo,
      sid: sampleResident.id,
      sem: sandbox.cfg.sid,
      type: 'rent',
      date: addDays(baseDate, -14),
      amt: semesterRate,
      method: 'Airtel Money',
      ref: 'SMP-AM-10029',
      note: 'Sample verified payment',
      periodLabel: `${sandbox.cfg.sem} full payment`,
      by: 'Sample Sandbox',
    });
    postJournal(sandbox, {
      date: addDays(baseDate, -14),
      description: `Sample rental payment — ${receiptNo}`,
      sourceType: 'rental_payment',
      sourceId: payId,
      postedBy: 'Sample Sandbox',
      lines: [
        { accountCode: '1000', debit: semesterRate, credit: 0, residentId: sampleResident.id },
        { accountCode: '1100', debit: 0, credit: semesterRate, residentId: sampleResident.id },
      ],
    });
  } else if (scenario === 'overdue') {
    // Only 1 small installment paid so later months show clearly overdue
    const partialAmt = Math.round(semesterRate / 4);
    const payId = `sample_pay_${uid()}`;
    const receiptNo = `${sandbox.cfg.shortName || 'TNCTY'}-SMP-0001`;
    sandbox.pays.push({
      id: payId,
      rc: receiptNo,
      sid: sampleResident.id,
      sem: sandbox.cfg.sid,
      type: 'rent',
      date: addDays(startDate, 2),
      amt: partialAmt,
      method: 'TNM Mpamba',
      ref: 'SMP-MP-44102',
      note: 'Initial sample installment',
      periodLabel: monthLabel(startDate.slice(0, 7)),
      by: 'Sample Sandbox',
    });
    postJournal(sandbox, {
      date: addDays(startDate, 2),
      description: `Sample rental installment — ${receiptNo}`,
      sourceType: 'rental_payment',
      sourceId: payId,
      postedBy: 'Sample Sandbox',
      lines: [
        { accountCode: '1000', debit: partialAmt, credit: 0, residentId: sampleResident.id },
        { accountCode: '1100', debit: 0, credit: partialAmt, residentId: sampleResident.id },
      ],
    });
    sandbox.notifications = [
      ...(sandbox.notifications || []),
      {
        id: `sample_notif_${uid()}`,
        recipientRole: 'resident',
        sid: sampleResident.id,
        category: 'Rent Reminder',
        title: 'Sample late payment reminder',
        body: 'This is a sample overdue reminder so you can check how late payment alerts appear to students.',
        linkTab: 'payments',
        createdAt: new Date().toISOString(),
        read: false,
        dedupeKey: `sample_overdue_${scenario}`,
      },
    ];
  } else if (scenario === 'damage') {
    const firstHalf = Math.round(semesterRate / 2);
    const payId = `sample_pay_${uid()}`;
    const receiptNo = `${sandbox.cfg.shortName || 'TNCTY'}-SMP-0001`;
    sandbox.pays.push({
      id: payId,
      rc: receiptNo,
      sid: sampleResident.id,
      sem: sandbox.cfg.sid,
      type: 'rent',
      date: addDays(baseDate, -20),
      amt: firstHalf,
      method: 'Bank transfer',
      ref: 'SMP-BNK-7782',
      note: 'Sample verified installment',
      periodLabel: 'First half installment',
      by: 'Sample Sandbox',
    });
    postJournal(sandbox, {
      date: addDays(baseDate, -20),
      description: `Sample rental installment — ${receiptNo}`,
      sourceType: 'rental_payment',
      sourceId: payId,
      postedBy: 'Sample Sandbox',
      lines: [
        { accountCode: '1000', debit: firstHalf, credit: 0, residentId: sampleResident.id },
        { accountCode: '1100', debit: 0, credit: firstHalf, residentId: sampleResident.id },
      ],
    });

    const dmgAmt = 25000;
    const dmgId = `sample_dmg_${uid()}`;
    sandbox.dmg.push({
      id: dmgId,
      sid: sampleResident.id,
      date: addDays(baseDate, -6),
      desc: 'Sample window latch repair',
      amt: dmgAmt,
      evidenceNote: 'Sample damage item to test resident damage popup & payment flow.',
      recordedBy: 'Sample Sandbox',
    });
    postJournal(sandbox, {
      date: addDays(baseDate, -6),
      description: `Sample damage charge — window latch repair`,
      sourceType: 'damage_charge',
      sourceId: dmgId,
      postedBy: 'Sample Sandbox',
      lines: [
        { accountCode: '1200', debit: dmgAmt, credit: 0, residentId: sampleResident.id },
        { accountCode: '4100', debit: 0, credit: dmgAmt, residentId: sampleResident.id },
      ],
    });

    sandbox.pend.push({
      id: `sample_pend_${uid()}`,
      sid: sampleResident.id,
      type: 'rent',
      date: addDays(baseDate, -1),
      amt: semesterRate - firstHalf,
      method: 'Airtel Money',
      ref: 'SMP-PEND-9910',
      note: 'Sample submitted payment awaiting verification',
      periodLabel: 'Second half installment',
      by: 'resident',
      status: 'Pending',
      submittedAt: new Date().toISOString(),
    });
  } else if (scenario === 'notice') {
    const payId = `sample_pay_${uid()}`;
    const receiptNo = `${sandbox.cfg.shortName || 'TNCTY'}-SMP-0001`;
    sandbox.pays.push({
      id: payId,
      rc: receiptNo,
      sid: sampleResident.id,
      sem: sandbox.cfg.sid,
      type: 'rent',
      date: addDays(startDate, 3),
      amt: monthlyRate,
      method: 'Cash',
      ref: 'SMP-CSH-001',
      note: 'Month 1 sample payment',
      periodLabel: monthLabel(startDate.slice(0, 7)),
      by: 'Sample Sandbox',
    });
    postJournal(sandbox, {
      date: addDays(startDate, 3),
      description: `Sample monthly rental — ${receiptNo}`,
      sourceType: 'rental_payment',
      sourceId: payId,
      postedBy: 'Sample Sandbox',
      lines: [
        { accountCode: '1000', debit: monthlyRate, credit: 0, residentId: sampleResident.id },
        { accountCode: '1100', debit: 0, credit: monthlyRate, residentId: sampleResident.id },
      ],
    });
    sandbox.req.push({
      id: `sample_req_${uid()}`,
      sid: sampleResident.id,
      sec: 'Phone number',
      text: 'Sample request: Please update my secondary phone number to 0881112233.',
      date: addDays(baseDate, -2),
      st: 'Open',
    });
  }

  return sandbox;
}

export function loadSampleSandbox(liveState: HostelState): SampleSandboxData {
  try {
    const raw = window.localStorage.getItem(SAMPLE_SANDBOX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SampleSandboxData;
      if (
        parsed &&
        parsed.version === 1 &&
        parsed.state &&
        Array.isArray(parsed.state.students) &&
        parsed.state.students.some((s) => s.id === SAMPLE_RESIDENT_ID)
      ) {
        return {
          ...parsed,
          state: mergeLiveConfig(parsed.state, liveState),
        };
      }
    }
  } catch {
    // Ignore corrupted sandbox cache and rebuild cleanly
  }

  const fresh: SampleSandboxData = {
    version: 1,
    scenario: 'overdue',
    updatedAt: new Date().toISOString(),
    state: buildSampleResidentState(liveState, 'overdue'),
  };
  saveSampleSandbox(fresh);
  return fresh;
}

export function saveSampleSandbox(data: SampleSandboxData): void {
  try {
    window.localStorage.setItem(SAMPLE_SANDBOX_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues; sandbox still runs in memory
  }
}

export function resetSampleSandbox(
  liveState: HostelState,
  scenario: SampleScenario
): SampleSandboxData {
  const next: SampleSandboxData = {
    version: 1,
    scenario,
    updatedAt: new Date().toISOString(),
    state: buildSampleResidentState(liveState, scenario),
  };
  saveSampleSandbox(next);
  return next;
}

export function getSampleSandboxSummary(data: SampleSandboxData): SampleSandboxSummary {
  const scenarioMeta =
    SAMPLE_SCENARIOS.find((s) => s.id === data.scenario) || SAMPLE_SCENARIOS[0];
  const resident =
    data.state.students.find((s) => s.id === SAMPLE_RESIDENT_ID) || data.state.students[0];
  const room = data.state.rooms.find((r) => r.id === resident?.room);

  const fin = resident
    ? getResidentFinancials(data.state, resident)
    : { outstandingBalance: 0, damageOutstanding: 0, creditBalance: 0 };
  const late = resident
    ? getLatePaymentStatus(data.state, resident)
    : { missedItems: [] };
  const lastLog =
    data.state.log.length > 0 ? data.state.log[data.state.log.length - 1] : undefined;

  return {
    scenario: data.scenario,
    scenarioMeta,
    residentName: resident?.name || 'Chikondi Sample',
    username: resident?.un || SAMPLE_RESIDENT_UN,
    roomName: room?.name || 'Sample Room 01',
    plan: resident?.plan || 'monthly',
    rentalBalance: fin.outstandingBalance,
    damageOutstanding: fin.damageOutstanding,
    advanceCredit: fin.creditBalance,
    overdueCount: late.missedItems.length,
    pendingPayments: data.state.pend.filter((p) => p.status === 'Pending').length,
    openRequests: data.state.req.filter((r) => r.st === 'Open').length,
    unreadNotifications: (data.state.notifications || []).filter(
      (n) => n.recipientRole === 'resident' && !n.read
    ).length,
    hasNotice: Boolean(resident?.notice),
    leaveDate: resident?.leave,
    lastAction: lastLog?.m,
    lastActionAt: lastLog?.t,
    updatedAt: data.updatedAt,
  };
}

export function approveSamplePendingPayment(
  data: SampleSandboxData,
  liveState: HostelState
): SampleSandboxData {
  const cloned: HostelState = JSON.parse(JSON.stringify(data.state));
  const pendingIndex = cloned.pend.findIndex((p) => p.status === 'Pending');
  if (pendingIndex === -1) return data;
  const [pending] = cloned.pend.splice(pendingIndex, 1);

  cloned.cfg.rc += 1;
  const rc = `${cloned.cfg.shortName || 'TNCTY'}-SMP-${String(cloned.cfg.rc).padStart(4, '0')}`;
  const payId = `sample_pay_${uid()}`;
  cloned.pays.push({
    id: payId,
    rc,
    sid: pending.sid,
    sem: cloned.cfg.sid,
    type: pending.type,
    date: pending.date,
    amt: pending.amt,
    method: pending.method,
    ref: pending.ref,
    note: 'Approved in sample sandbox',
    periodLabel: pending.periodLabel,
    by: 'Administrator (Sample)',
  });

  if (pending.type === 'damage') {
    postJournal(cloned, {
      date: pending.date,
      description: `Sample damage payment approved — ${rc}`,
      sourceType: 'damage_payment',
      sourceId: payId,
      postedBy: 'Administrator (Sample)',
      lines: [
        { accountCode: '1000', debit: pending.amt, credit: 0, residentId: pending.sid },
        { accountCode: '1200', debit: 0, credit: pending.amt, residentId: pending.sid },
      ],
    });
  } else if (pending.type === 'reservation') {
    postJournal(cloned, {
      date: pending.date,
      description: `Sample reservation fee (non-refundable) — ${rc}`,
      sourceType: 'reservation_fee',
      sourceId: payId,
      postedBy: 'Administrator (Sample)',
      lines: [
        { accountCode: '1000', debit: pending.amt, credit: 0, residentId: pending.sid },
        { accountCode: '4300', debit: 0, credit: pending.amt, residentId: pending.sid },
      ],
    });
    const resTarget = cloned.students.find((x) => x.id === pending.sid);
    if (resTarget) {
      resTarget.ren = { st: 'Space reserved', at: pending.date };
      resTarget.reservationFeePaidSemId = (Number(cloned.cfg.sid) || 1) + 1;
      resTarget.reservationFeeAmount = pending.amt;
      resTarget.reservationFeePaidAt = pending.date;
    }
  } else {
    postJournal(cloned, {
      date: pending.date,
      description: `Sample rental payment approved — ${rc}`,
      sourceType: 'rental_payment',
      sourceId: payId,
      postedBy: 'Administrator (Sample)',
      lines: [
        { accountCode: '1000', debit: pending.amt, credit: 0, residentId: pending.sid },
        { accountCode: '1100', debit: 0, credit: pending.amt, residentId: pending.sid },
      ],
    });
  }

  cloned.notifications = [
    ...(cloned.notifications || []),
    {
      id: `sample_notif_${uid()}`,
      recipientRole: 'resident',
      sid: pending.sid,
      category: 'Payment',
      title: 'Sample payment verified',
      body: `Your sample payment (${pending.ref}) has been approved with receipt ${rc}.`,
      linkTab: 'receipts',
      createdAt: new Date().toISOString(),
      read: false,
      dedupeKey: `sample_approved_${payId}`,
    },
  ];

  cloned.log.push({
    t: new Date().toISOString(),
    m: `Sample payment approved (${rc}, ${pending.amt.toLocaleString()})`,
    actor: 'Administrator (Sample)',
    cat: 'Finance',
  });

  const next: SampleSandboxData = {
    ...data,
    updatedAt: new Date().toISOString(),
    state: mergeLiveConfig(cloned, liveState),
  };
  saveSampleSandbox(next);
  return next;
}

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { PLAN_LABELS, fmtMoney } from './constants';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getResidentFinancials, getSchedule } from './ledger';
import { stripUndefined } from './syncStore';
import type {
  HostelState,
  Resident,
  SponsorStatementDamageItem,
  SponsorStatementReceipt,
  SponsorStatementScheduleItem,
  SponsorStatementSnapshot,
} from '../types';

export type SponsorExpiryOption = '7d' | '30d' | '90d' | 'semester_end';

const TOKEN_REGEX = /^[a-zA-Z0-9_-]{20,128}$/;

/**
 * Generates an unguessable URL-safe share token (`st_` + 32 hex chars = 128 bits of entropy).
 */
export function generateStatementToken(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto === 'undefined' || typeof globalThis.crypto.getRandomValues !== 'function') {
    throw new Error('Secure random generator is unavailable on this browser.');
  }
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `st_${hex}`;
}

export function isValidStatementToken(token: string | null | undefined): token is string {
  return typeof token === 'string' && TOKEN_REGEX.test(token.trim());
}

export function getStatementShareUrl(token: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('statement', token);
  return url.toString();
}

export function computeExpiryIso(
  option: SponsorExpiryOption,
  semesterEnd?: string
): { expiresAt: string; expiresAtMs: number } {
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  let targetMs = now + 30 * dayMs;

  if (option === '7d') {
    targetMs = now + 7 * dayMs;
  } else if (option === '30d') {
    targetMs = now + 30 * dayMs;
  } else if (option === '90d') {
    targetMs = now + 90 * dayMs;
  } else if (option === 'semester_end') {
    const endParsed = semesterEnd ? new Date(`${semesterEnd}T23:59:59Z`).getTime() : NaN;
    if (Number.isFinite(endParsed) && endParsed > now + dayMs) {
      targetMs = endParsed;
    } else {
      targetMs = now + 120 * dayMs;
    }
  }

  return {
    expiresAt: new Date(targetMs).toISOString(),
    expiresAtMs: targetMs,
  };
}

const cleanNum = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
};

/**
 * Builds a strictly zero-PII semester statement snapshot for parents/sponsors.
 * Excludes email, phone, address, DOB, national/student ID, and password fields.
 */
export function buildSponsorStatementSnapshot(
  state: HostelState,
  resident: Resident,
  options: {
    token?: string;
    expiry?: SponsorExpiryOption;
    showDamages?: boolean;
    showPaymentInstructions?: boolean;
    noteToSponsor?: string;
    generatedBy: 'resident' | 'admin';
    ownerUid?: string;
  }
): SponsorStatementSnapshot {
  const fin = getResidentFinancials(state, resident);
  const room = state.rooms.find((r) => r.id === resident.room);
  const scheduleRaw = getSchedule(state, resident);
  const nowIso = new Date().toISOString();
  const { expiresAt, expiresAtMs } = computeExpiryIso(
    options.expiry || '30d',
    state.cfg.end
  );
  const token = options.token && isValidStatementToken(options.token)
    ? options.token
    : generateStatementToken();

  const schedule: SponsorStatementScheduleItem[] = scheduleRaw.slice(0, 24).map((item) => ({
    date: String(item.date || '').slice(0, 20),
    period: String(item.period || '').slice(0, 80),
    label: String(item.label || '').slice(0, 120),
    amount: cleanNum(item.amount),
  }));

  const receipts: SponsorStatementReceipt[] = state.pays
    .filter((p) => p.sid === resident.id)
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.rc || '').localeCompare(a.rc || ''))
    .slice(0, 60)
    .map((p) =>
      stripUndefined({
        rc: String(p.rc || 'TNCTY-RECEIPT').slice(0, 40),
        date: String(p.date || '').slice(0, 20),
        type: p.type,
        periodLabel: String(p.periodLabel || state.cfg.sem || 'Rental period').slice(0, 120),
        amt: cleanNum(p.amt),
        method: String(p.method || 'Payment').slice(0, 60),
        ...(p.ref ? { ref: String(p.ref).slice(0, 120) } : {}),
        by: String(p.by || 'Administrator').slice(0, 80),
        ...(Array.isArray(p.allocations) && p.allocations.length > 0
          ? {
              allocations: p.allocations.slice(0, 12).map((a) => ({
                period: String(a.period || '').slice(0, 80),
                amount: cleanNum(a.amount),
              })),
            }
          : {}),
        ...(p.rev
          ? {
              reversed: true,
              reversedDate: String(p.rev.date || '').slice(0, 20),
            }
          : {}),
      })
    );

  const showDamages = options.showDamages !== false;
  const damages: SponsorStatementDamageItem[] = showDamages
    ? (() => {
        const sortedChrono = state.dmg
          .filter((d) => d.sid === resident.id)
          .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
        let remainingDamagePaid = cleanNum(fin.damagePaid);
        return sortedChrono
          .map((d) => {
            const amt = cleanNum(d.amt);
            let status = 'Unpaid';
            if (remainingDamagePaid >= amt - 0.01 && amt > 0) {
              status = 'Paid';
              remainingDamagePaid = Math.max(0, remainingDamagePaid - amt);
            } else if (remainingDamagePaid > 0.01) {
              status = 'Part paid';
              remainingDamagePaid = 0;
            }
            return {
              date: String(d.date || '').slice(0, 20),
              item: String(d.desc || 'Damage charge').slice(0, 160),
              amount: amt,
              status,
            };
          })
          .reverse()
          .slice(0, 30);
      })()
    : [];

  const cleanOwnerUid = (options.ownerUid || resident.ownerUid || '').trim().slice(0, 128);
  const cleanNote = (options.noteToSponsor || '').trim().slice(0, 240);

  return stripUndefined({
    id: token,
    sid: String(resident.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128),
    ...(cleanOwnerUid ? { ownerUid: cleanOwnerUid } : {}),
    hostelName: (state.cfg.name || 'TENACITY Hostel').trim().slice(0, 140),
    hostelSlogan: (state.cfg.slogan || '').trim().slice(0, 200),
    hostelLocation: (state.cfg.location || '').trim().slice(0, 200),
    currency: (state.cfg.cur || 'MWK').trim().slice(0, 16),
    semesterLabel: (state.cfg.sem || 'Current Semester').trim().slice(0, 100),
    semesterStart: String(state.cfg.start || '').slice(0, 20),
    semesterEnd: String(state.cfg.end || '').slice(0, 20),
    ...(state.cfg.receiptFooter
      ? { receiptFooter: String(state.cfg.receiptFooter).trim().slice(0, 280) }
      : {}),
    ...(options.showPaymentInstructions && state.cfg.paymentInstructions
      ? { paymentInstructions: String(state.cfg.paymentInstructions).trim().slice(0, 600) }
      : {}),
    residentName: (resident.name || 'Resident').trim().slice(0, 140),
    residentCode: (resident.un || 'TNC').trim().slice(0, 40),
    roomName: (room ? room.name : 'Not assigned').trim().slice(0, 80),
    planLabel: (PLAN_LABELS[resident.plan] || resident.plan || 'Standard').slice(0, 80),
    status: fin.status,
    since: String(resident.since || '').slice(0, 20),
    ...(resident.leave ? { stayPeriodNote: `Expected departure: ${resident.leave}`.slice(0, 120) } : {}),
    financials: {
      agreedRental: cleanNum(fin.agreedRental),
      totalCharged: cleanNum(fin.totalCharged),
      dueToDate: cleanNum(fin.dueToDate),
      rentPaid: cleanNum(fin.rentPaid),
      advanceUnallocated: cleanNum(fin.advanceUnallocated),
      totalReceived: cleanNum(fin.totalReceived),
      outstandingBalance: cleanNum(fin.outstandingBalance),
      creditBalance: cleanNum(fin.creditBalance),
      overdueAmount: cleanNum(fin.overdueAmount),
      damageCharged: cleanNum(fin.damageCharged),
      damagePaid: cleanNum(fin.damagePaid),
      damageOutstanding: cleanNum(fin.damageOutstanding),
      reservationFeePaid: cleanNum(fin.reservationFeePaid),
    },
    schedule,
    receipts,
    damages,
    showDamages,
    showPaymentInstructions: Boolean(options.showPaymentInstructions),
    ...(cleanNote ? { noteToSponsor: cleanNote } : {}),
    generatedBy: options.generatedBy,
    generatedAt: nowIso,
    expiresAt,
    expiresAtMs,
    revoked: false,
    updatedAt: nowIso,
  });
}

export function buildSponsorWhatsAppSummary(
  snapshot: SponsorStatementSnapshot,
  shareUrl?: string
): string {
  const cur = snapshot.currency;
  const f = snapshot.financials;
  const activeReceipts = snapshot.receipts.filter((r) => !r.reversed);
  const lines = [
    `${snapshot.hostelName} — Official Semester Statement`,
    `Resident: ${snapshot.residentName} (${snapshot.residentCode})`,
    `Room: ${snapshot.roomName} · ${snapshot.semesterLabel}`,
    `Status: ${snapshot.status}`,
    '',
    `Total Rental Charged: ${fmtMoney(f.totalCharged, cur)}`,
    `Official Payments Verified: ${fmtMoney(f.totalReceived, cur)} (${activeReceipts.length} receipt${activeReceipts.length === 1 ? '' : 's'})`,
    `Rental Balance Remaining: ${fmtMoney(f.outstandingBalance, cur)}`,
  ];
  if (f.creditBalance > 0) {
    lines.push(`Advance / Credit Balance: ${fmtMoney(f.creditBalance, cur)}`);
  }
  if (snapshot.showDamages && f.damageOutstanding > 0) {
    lines.push(`Separate Damage Balance Owed: ${fmtMoney(f.damageOutstanding, cur)}`);
  }
  if (f.reservationFeePaid > 0) {
    lines.push(`Room Reservation Fee (non-refundable): ${fmtMoney(f.reservationFeePaid, cur)}`);
  }
  if (shareUrl) {
    lines.push('');
    lines.push(`Read-only verified statement & receipts link (valid until ${snapshot.expiresAt.slice(0, 10)}):`);
    lines.push(shareUrl);
  }
  return lines.join('\n');
}

export async function publishSponsorStatement(
  snapshot: SponsorStatementSnapshot
): Promise<void> {
  if (!isValidStatementToken(snapshot.id)) {
    throw new Error('Invalid statement link token.');
  }
  try {
    await setDoc(doc(db, 'sponsorStatements', snapshot.id), snapshot);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sponsorStatements/${snapshot.id}`);
  }
}

export async function fetchSponsorStatementByToken(
  token: string
): Promise<
  | { status: 'ok'; snapshot: SponsorStatementSnapshot }
  | { status: 'invalid' }
  | { status: 'unavailable' }
> {
  const clean = token.trim();
  if (!isValidStatementToken(clean)) {
    return { status: 'invalid' };
  }
  try {
    const snap = await getDoc(doc(db, 'sponsorStatements', clean));
    if (!snap.exists()) {
      return { status: 'unavailable' };
    }
    const data = snap.data() as SponsorStatementSnapshot;
    if (data.revoked || Date.now() > Number(data.expiresAtMs || 0)) {
      return { status: 'unavailable' };
    }
    return { status: 'ok', snapshot: data };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('permission') || msg.includes('denied')) {
      return { status: 'unavailable' };
    }
    handleFirestoreError(err, OperationType.GET, `sponsorStatements/${clean}`);
    return { status: 'unavailable' };
  }
}

export async function listSponsorStatementsForResident(params: {
  sid: string;
  isAdmin: boolean;
  ownerUid?: string | null;
}): Promise<SponsorStatementSnapshot[]> {
  try {
    const q = params.isAdmin
      ? query(
          collection(db, 'sponsorStatements'),
          where('sid', '==', params.sid),
          limit(25)
        )
      : query(
          collection(db, 'sponsorStatements'),
          where('ownerUid', '==', params.ownerUid || '__none__'),
          where('sid', '==', params.sid),
          limit(25)
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as SponsorStatementSnapshot)
      .sort((a, b) => (b.generatedAt || '').localeCompare(a.generatedAt || ''));
  } catch {
    return [];
  }
}

export async function revokeSponsorStatement(token: string): Promise<void> {
  if (!isValidStatementToken(token)) return;
  try {
    await updateDoc(doc(db, 'sponsorStatements', token), {
      revoked: true,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sponsorStatements/${token}`);
  }
}

export async function deleteSponsorStatement(token: string): Promise<void> {
  if (!isValidStatementToken(token)) return;
  try {
    await deleteDoc(doc(db, 'sponsorStatements', token));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sponsorStatements/${token}`);
  }
}

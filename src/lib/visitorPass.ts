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
import { today, uid, waLink } from './constants';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AppNotification,
  HostelState,
  StaffAccount,
  StaffPermission,
  StaffRolePreset,
  VisitorPass,
  VisitorPassCategory,
  VisitorPassStatus,
} from '../types';

export const STAFF_PERMISSIONS: Array<{
  key: StaffPermission;
  label: string;
  description: string;
}> = [
  {
    key: 'gate_scanner',
    label: 'Gate QR Scanner & Visitor Log',
    description: 'Scan or enter one-off visitor QR passes to check guests in and out once.',
  },
  {
    key: 'noticeboard',
    label: 'Noticeboard Moderation',
    description: 'Review, approve, or hide resident marketplace and noticeboard posts.',
  },
  {
    key: 'inventory_maintenance',
    label: 'Maintenance & Repairs',
    description: 'View reported repair issues and update maintenance task progress.',
  },
  {
    key: 'rooms_directory',
    label: 'Rooms & Occupancy Lookup',
    description: 'Read-only room capacity and status directory (no fee or financial records).',
  },
  {
    key: 'calendar',
    label: 'Calendar & Events',
    description: 'View official hostel meetings, cleaning schedules, and announcements.',
  },
];

export const STAFF_ROLE_PRESETS: Record<StaffRolePreset, StaffPermission[]> = {
  'Security Guard': ['gate_scanner', 'calendar'],
  Caretaker: ['gate_scanner', 'inventory_maintenance', 'rooms_directory', 'calendar'],
  Maintenance: ['inventory_maintenance', 'rooms_directory', 'calendar'],
  'Front Desk': ['gate_scanner', 'noticeboard', 'rooms_directory', 'calendar'],
  Custom: ['gate_scanner'],
};

export const VISITOR_PASS_CATEGORIES: VisitorPassCategory[] = [
  'Male Visitor',
  'Female Visitor',
  'Family / Parent',
  'Delivery',
  'Service / Technician',
  'Other',
];

export const VISITOR_RELATIONSHIPS: string[] = [
  'Friend',
  'Brother / Sister',
  'Parent / Guardian',
  'Cousin / Relative',
  'Classmate / Study Partner',
  'Partner',
  'Delivery Courier',
  'Technician / Contractor',
  'Other',
];

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateVisitorPassCode(): string {
  let suffix = '';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  for (let i = 0; i < 6; i++) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `VP-${suffix}`;
}

export function passIdFromCode(code: string): string {
  return `vp_${code.replace(/^VP-/i, '').toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
}

export function normalizeVisitorPassCode(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let candidate = raw.trim();
  // Support full URL containing ?gatepass=VP-XXXXXX
  if (candidate.includes('gatepass=')) {
    try {
      const url = new URL(candidate);
      const qp = url.searchParams.get('gatepass');
      if (qp) candidate = qp;
    } catch {
      const m = candidate.match(/gatepass=(VP-?[A-Z0-9]{6})/i);
      if (m) candidate = m[1];
    }
  }
  // Support TNCTY-PASS:VP-XXXXXX
  candidate = candidate.replace(/^TNCTY-PASS:/i, '').trim().toUpperCase();
  const compact = candidate.replace(/[^A-Z0-9]/g, '');
  if (/^VP[A-Z0-9]{6}$/.test(compact)) {
    return `VP-${compact.slice(2)}`;
  }
  if (/^[A-Z0-9]{6}$/.test(compact)) {
    return `VP-${compact}`;
  }
  return null;
}

export function buildVisitorQrPayload(code: string): string {
  const clean = normalizeVisitorPassCode(code) || code;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/?gatepass=${encodeURIComponent(clean)}`;
  }
  return `TNCTY-PASS:${clean}`;
}

export function buildVisitorPassWhatsAppUrl(
  pass: VisitorPass,
  hostelName: string,
  cc = '265'
): string {
  const timeRange =
    pass.validFrom || pass.validUntil
      ? ` (${pass.validFrom || '00:00'} – ${pass.validUntil || '23:59'})`
      : '';
  const relLine = pass.visitorRelationship
    ? `Relationship: ${pass.visitorRelationship}\n`
    : '';
  const hostLine = `${pass.hostName}${pass.hostCode ? ` (${pass.hostCode})` : ''}${
    pass.hostRoom ? ` · Room ${pass.hostRoom}` : ''
  }`;
  const msg =
    `One-Off Gate Pass for ${hostelName}\n` +
    `Code: ${pass.code}\n` +
    `Visitor: ${pass.visitorName} (${pass.visitorCategory})\n` +
    relLine +
    `Responsible Resident: ${hostLine}\n` +
    `Valid on: ${pass.validDate}${timeRange}\n\n` +
    `Show this code or the QR image at the security gate. It allows ONE entry and ONE exit only.`;
  if (pass.visitorPhone && pass.visitorPhone.replace(/\D/g, '').length >= 7) {
    return waLink(pass.visitorPhone, cc, msg);
  }
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export function buildStaffCredentialsWhatsAppUrl(
  staff: StaffAccount,
  hostelName: string,
  cc = '265'
): string {
  const portalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/` : 'the hostel portal';
  const msg =
    `Hello ${staff.name}, your ${staff.roleLabel} portal for ${hostelName} is ready.\n\n` +
    `1. Open: ${portalUrl}\n` +
    `2. Tap "Continue with Google"\n` +
    `3. Select your linked Google account: ${staff.email || ''}\n\n` +
    `You will automatically enter your assigned staff workspace.`;
  if (staff.phone && staff.phone.replace(/\D/g, '').length >= 7) {
    return waLink(staff.phone, cc, msg);
  }
  return `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

export function computeEffectivePassStatus(pass: VisitorPass): VisitorPassStatus {
  if (pass.status !== 'Active') return pass.status;
  const now = new Date();
  const todayStr = today();
  if (pass.validDate < todayStr) return 'Expired';
  if (pass.validDate === todayStr && pass.validUntil && /^\d{2}:\d{2}$/.test(pass.validUntil)) {
    const [hh, mm] = pass.validUntil.split(':').map(Number);
    const expiry = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 59);
    if (now.getTime() > expiry.getTime()) return 'Expired';
  }
  return 'Active';
}

export function formatGateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatVisitDuration(checkInAt?: string, checkOutAt?: string): string {
  if (!checkInAt) return '—';
  const start = new Date(checkInAt).getTime();
  const end = checkOutAt ? new Date(checkOutAt).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—';
  const totalMins = Math.floor((end - start) / 60000);
  if (totalMins < 1) return checkOutAt ? '< 1 min' : 'Just entered';
  const days = Math.floor(totalMins / 1440);
  const hours = Math.floor((totalMins % 1440) / 60);
  const mins = totalMins % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 && days === 0) parts.push(`${mins}m`);
  const label = parts.join(' ');
  return checkOutAt ? label : `${label} inside`;
}

/* ---------------- Firestore CRUD: Staff Accounts ---------------- */

export function sanitizeStaffForCloud(staff: StaffAccount): StaffAccount {
  return {
    id: staff.id,
    name: staff.name.trim().slice(0, 120),
    roleLabel: staff.roleLabel,
    username: staff.username.trim().toLowerCase().slice(0, 60),
    passwordHash: staff.passwordHash,
    ...(staff.phone?.trim() ? { phone: staff.phone.trim().slice(0, 32) } : {}),
    ...(staff.email?.trim() ? { email: staff.email.trim().toLowerCase().slice(0, 200) } : {}),
    ...(staff.ownerUid?.trim() ? { ownerUid: staff.ownerUid.trim().slice(0, 128) } : {}),
    permissions: Array.from(new Set(staff.permissions)).slice(0, 10),
    active: Boolean(staff.active),
    ...(staff.mustChangePassword !== undefined
      ? { mustChangePassword: Boolean(staff.mustChangePassword) }
      : {}),
    ...(staff.lastLoginAt ? { lastLoginAt: staff.lastLoginAt.slice(0, 40) } : {}),
    createdAt: (staff.createdAt || new Date().toISOString()).slice(0, 40),
    updatedAt: new Date().toISOString().slice(0, 40),
  };
}

export async function fetchAllStaffAccounts(): Promise<StaffAccount[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staffAccounts'), limit(100)));
    return snap.docs
      .map((d) => d.data() as StaffAccount)
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staffAccounts');
    return [];
  }
}

export async function saveStaffAccount(staff: StaffAccount): Promise<StaffAccount> {
  const clean = sanitizeStaffForCloud(staff);
  try {
    await setDoc(doc(db, 'staffAccounts', clean.id), clean);
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staffAccounts/${clean.id}`);
    throw err;
  }
}

export async function deleteStaffAccount(staff: StaffAccount): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staffAccounts', staff.id));
    if (staff.ownerUid) {
      await deleteDoc(doc(db, 'staffLinks', staff.ownerUid)).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staffAccounts/${staff.id}`);
    throw err;
  }
}

export async function fetchStaffAccountByGoogleUser(user: {
  uid: string;
  email?: string | null;
}): Promise<StaffAccount | null> {
  try {
    const byUidSnap = await getDocs(
      query(collection(db, 'staffAccounts'), where('ownerUid', '==', user.uid), limit(1))
    );
    if (!byUidSnap.empty) {
      return byUidSnap.docs[0].data() as StaffAccount;
    }
    const email = (user.email || '').trim().toLowerCase();
    if (!email) return null;
    const byEmailSnap = await getDocs(
      query(collection(db, 'staffAccounts'), where('email', '==', email), limit(1))
    );
    if (!byEmailSnap.empty) {
      return byEmailSnap.docs[0].data() as StaffAccount;
    }
    return null;
  } catch (err) {
    console.warn('Could not check staff account for Google user:', err);
    return null;
  }
}

export async function bindStaffGoogleAccount(
  staff: StaffAccount,
  user: { uid: string; email?: string | null }
): Promise<void> {
  const email = (user.email || '').trim().toLowerCase();
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'staffLinks', user.uid), {
      uid: user.uid,
      staffId: staff.id,
      email,
      updatedAt: nowIso,
    });
    await updateDoc(doc(db, 'staffAccounts', staff.id), {
      ownerUid: user.uid,
      lastLoginAt: nowIso,
      updatedAt: nowIso,
    });
  } catch (err) {
    console.warn('Could not bind staff Google link:', err);
  }
}

/* ---------------- Firestore CRUD: Visitor Passes ---------------- */

export function sanitizeVisitorPass(pass: VisitorPass): VisitorPass {
  return {
    id: pass.id,
    code: pass.code.toUpperCase(),
    sid: pass.sid,
    ...(pass.ownerUid ? { ownerUid: pass.ownerUid } : {}),
    ...(pass.ownerEmail ? { ownerEmail: pass.ownerEmail.toLowerCase() } : {}),
    hostName: pass.hostName.trim().slice(0, 140),
    ...(pass.hostCode?.trim() ? { hostCode: pass.hostCode.trim().slice(0, 40) } : {}),
    ...(pass.hostRoom?.trim() ? { hostRoom: pass.hostRoom.trim().slice(0, 60) } : {}),
    visitorName: pass.visitorName.trim().slice(0, 140),
    visitorCategory: pass.visitorCategory,
    ...(pass.visitorRelationship?.trim()
      ? { visitorRelationship: pass.visitorRelationship.trim().slice(0, 60) }
      : {}),
    ...(pass.visitorPhone?.trim() ? { visitorPhone: pass.visitorPhone.trim().slice(0, 32) } : {}),
    ...(pass.purpose?.trim() ? { purpose: pass.purpose.trim().slice(0, 240) } : {}),
    validDate: pass.validDate,
    ...(pass.validFrom?.trim() ? { validFrom: pass.validFrom.trim().slice(0, 10) } : {}),
    ...(pass.validUntil?.trim() ? { validUntil: pass.validUntil.trim().slice(0, 10) } : {}),
    status: pass.status,
    ...(pass.checkInAt ? { checkInAt: pass.checkInAt.slice(0, 40) } : {}),
    ...(pass.checkInByStaffId ? { checkInByStaffId: pass.checkInByStaffId.slice(0, 128) } : {}),
    ...(pass.checkInByName ? { checkInByName: pass.checkInByName.slice(0, 120) } : {}),
    ...(pass.checkOutAt ? { checkOutAt: pass.checkOutAt.slice(0, 40) } : {}),
    ...(pass.checkOutByStaffId ? { checkOutByStaffId: pass.checkOutByStaffId.slice(0, 128) } : {}),
    ...(pass.checkOutByName ? { checkOutByName: pass.checkOutByName.slice(0, 120) } : {}),
    ...(pass.gateNote?.trim() ? { gateNote: pass.gateNote.trim().slice(0, 400) } : {}),
    ...(pass.revokedAt ? { revokedAt: pass.revokedAt.slice(0, 40) } : {}),
    createdAt: (pass.createdAt || new Date().toISOString()).slice(0, 40),
    updatedAt: (pass.updatedAt || new Date().toISOString()).slice(0, 40),
  };
}

export async function saveVisitorPassCloud(pass: VisitorPass): Promise<VisitorPass> {
  const clean = sanitizeVisitorPass(pass);
  try {
    await setDoc(doc(db, 'visitorPasses', clean.id), clean);
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `visitorPasses/${clean.id}`);
    throw err;
  }
}

export async function fetchVisitorPassesForResident(params: {
  ownerUid?: string | null;
  ownerEmail?: string | null;
}): Promise<VisitorPass[]> {
  try {
    const col = collection(db, 'visitorPasses');
    const q = params.ownerUid
      ? query(col, where('ownerUid', '==', params.ownerUid), limit(100))
      : params.ownerEmail
        ? query(col, where('ownerEmail', '==', params.ownerEmail.toLowerCase()), limit(100))
        : null;
    if (!q) return [];
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as VisitorPass)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'visitorPasses');
    return [];
  }
}

export async function fetchAllVisitorPasses(): Promise<VisitorPass[]> {
  try {
    const snap = await getDocs(query(collection(db, 'visitorPasses'), limit(250)));
    return snap.docs
      .map((d) => d.data() as VisitorPass)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'visitorPasses');
    return [];
  }
}

export async function lookupVisitorPassByCode(rawCode: string): Promise<VisitorPass | null> {
  const code = normalizeVisitorPassCode(rawCode);
  if (!code) return null;
  const passId = passIdFromCode(code);
  try {
    const snap = await getDoc(doc(db, 'visitorPasses', passId));
    if (!snap.exists()) return null;
    return snap.data() as VisitorPass;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `visitorPasses/${passId}`);
    return null;
  }
}

export async function revokeVisitorPassCloud(pass: VisitorPass): Promise<VisitorPass> {
  const nowIso = new Date().toISOString();
  const updated: VisitorPass = { ...pass, status: 'Revoked', revokedAt: nowIso, updatedAt: nowIso };
  try {
    await updateDoc(doc(db, 'visitorPasses', pass.id), {
      status: 'Revoked',
      revokedAt: nowIso,
      updatedAt: nowIso,
    });
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `visitorPasses/${pass.id}`);
    throw err;
  }
}

export async function appendSecurityGateAuditLog(params: {
  action: 'CHECK-IN' | 'CHECK-OUT';
  pass: VisitorPass;
  actorName: string;
  timestamp: string;
  gateNote?: string;
}): Promise<void> {
  const { action, pass, actorName, timestamp, gateNote } = params;
  const rel = pass.visitorRelationship ? ` (${pass.visitorRelationship})` : '';
  const hostMeta = `${pass.hostName}${pass.hostCode ? ` ${pass.hostCode}` : ''}${
    pass.hostRoom ? ` / Room ${pass.hostRoom}` : ''
  }`;
  const durationPart =
    action === 'CHECK-OUT' && pass.checkInAt
      ? ` · Duration: ${formatVisitDuration(pass.checkInAt, timestamp)}`
      : '';
  const notePart = gateNote?.trim() ? ` · Note: ${gateNote.trim()}` : '';
  const message =
    `Gate ${action}: ${pass.visitorName}${rel} [${pass.visitorCategory}] · Pass ${pass.code} · Responsible resident: ${hostMeta}${durationPart}${notePart}`.slice(
      0,
      500
    );
  const logId = `gate_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'auditLog', logId), {
      id: logId,
      t: timestamp.slice(0, 40),
      m: message,
      actor: (actorName || 'Gate Staff').slice(0, 120),
      cat: 'Security',
    });
  } catch (err) {
    console.warn('Could not append gate security audit log entry:', err);
  }
}

export async function checkInVisitorPassCloud(params: {
  pass: VisitorPass;
  actorId: string;
  actorName: string;
  gateNote?: string;
}): Promise<VisitorPass> {
  const nowIso = new Date().toISOString();
  const patch: Record<string, string> = {
    status: 'Checked In',
    checkInAt: nowIso,
    checkInByStaffId: params.actorId.slice(0, 128),
    checkInByName: params.actorName.slice(0, 120),
    updatedAt: nowIso,
  };
  if (params.gateNote?.trim()) {
    patch.gateNote = params.gateNote.trim().slice(0, 400);
  }
  try {
    await updateDoc(doc(db, 'visitorPasses', params.pass.id), patch);
    const updated: VisitorPass = { ...params.pass, ...patch, status: 'Checked In' };
    await appendSecurityGateAuditLog({
      action: 'CHECK-IN',
      pass: updated,
      actorName: params.actorName,
      timestamp: nowIso,
      gateNote: params.gateNote,
    });
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `visitorPasses/${params.pass.id}`);
    throw err;
  }
}

export async function checkOutVisitorPassCloud(params: {
  pass: VisitorPass;
  actorId: string;
  actorName: string;
  gateNote?: string;
}): Promise<VisitorPass> {
  const nowIso = new Date().toISOString();
  const patch: Record<string, string> = {
    status: 'Used',
    checkOutAt: nowIso,
    checkOutByStaffId: params.actorId.slice(0, 128),
    checkOutByName: params.actorName.slice(0, 120),
    updatedAt: nowIso,
  };
  if (params.gateNote?.trim()) {
    patch.gateNote = params.gateNote.trim().slice(0, 400);
  }
  try {
    await updateDoc(doc(db, 'visitorPasses', params.pass.id), patch);
    const updated: VisitorPass = { ...params.pass, ...patch, status: 'Used' };
    await appendSecurityGateAuditLog({
      action: 'CHECK-OUT',
      pass: updated,
      actorName: params.actorName,
      timestamp: nowIso,
      gateNote: params.gateNote,
    });
    return updated;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `visitorPasses/${params.pass.id}`);
    throw err;
  }
}

export interface OverstayInfo {
  isOverstayed: boolean;
  minutesOverdue: number;
  reason: 'curfew' | 'duration' | 'date_expired';
  description: string;
}

export function getPassOverstayInfo(
  pass: VisitorPass,
  curfewTime = '21:00',
  maxDurationHours = 4,
  now = new Date()
): OverstayInfo {
  if (pass.status !== 'Checked In') {
    return { isOverstayed: false, minutesOverdue: 0, reason: 'curfew', description: '' };
  }

  const todayDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Blantyre' });

  // 1. Multi-day overstay: Pass was valid for an earlier date but visitor never checked out
  if (pass.validDate < todayDateStr) {
    const checkInMs = pass.checkInAt ? new Date(pass.checkInAt).getTime() : new Date(pass.validDate).getTime();
    const elapsedMinutes = Math.max(1, Math.floor((now.getTime() - checkInMs) / (60 * 1000)));
    return {
      isOverstayed: true,
      minutesOverdue: elapsedMinutes,
      reason: 'date_expired',
      description: `Visitor has remained inside past pass valid date (${pass.validDate}). Urgent gate departure required.`,
    };
  }

  // 2. Curfew time limit: Current time has exceeded hostel curfew (or pass-specific validUntil)
  const effectiveCurfew = pass.validUntil || curfewTime || '21:00';
  const [curfH, curfM] = effectiveCurfew.split(':').map((v) => Number(v) || 0);
  const curfewDate = new Date(now);
  curfewDate.setHours(curfH, curfM, 0, 0);

  if (now.getTime() > curfewDate.getTime()) {
    const overdueMinutes = Math.max(1, Math.floor((now.getTime() - curfewDate.getTime()) / (60 * 1000)));
    return {
      isOverstayed: true,
      minutesOverdue: overdueMinutes,
      reason: 'curfew',
      description: `Exceeded hostel closing curfew (${effectiveCurfew}) by ${overdueMinutes} min. Immediate departure required.`,
    };
  }

  // 3. Max visit duration check (e.g. 4 hours)
  if (pass.checkInAt && maxDurationHours > 0) {
    const checkInMs = new Date(pass.checkInAt).getTime();
    if (!isNaN(checkInMs)) {
      const elapsedMinutes = Math.floor((now.getTime() - checkInMs) / (60 * 1000));
      const maxMinutes = maxDurationHours * 60;
      if (elapsedMinutes > maxMinutes) {
        const overdueMinutes = elapsedMinutes - maxMinutes;
        return {
          isOverstayed: true,
          minutesOverdue: overdueMinutes,
          reason: 'duration',
          description: `Exceeded maximum visit duration (${maxDurationHours}h limit) by ${overdueMinutes} min.`,
        };
      }
    }
  }

  return { isOverstayed: false, minutesOverdue: 0, reason: 'curfew', description: '' };
}

export function buildHostOverstayWhatsAppUrl(
  pass: VisitorPass,
  hostelName: string,
  curfewTime = '21:00',
  recipientPhone?: string,
  cc = '265'
): string {
  const phone = (recipientPhone || '').trim();
  const relStr = pass.visitorRelationship ? ` (${pass.visitorRelationship})` : '';
  const timeIn = pass.checkInAt ? formatGateTime(pass.checkInAt) : 'earlier';
  const msg =
    `*URGENT: Gate Security Curfew Notice*\n` +
    `Hostel: ${hostelName}\n` +
    `Responsible Resident: ${pass.hostName} (Room ${pass.hostRoom || 'N/A'})\n\n` +
    `Your visitor *${pass.visitorName}*${relStr} checked in at ${timeIn} and is currently inside past the closing curfew (${curfewTime}).\n\n` +
    `Hostel regulations strictly prohibit unauthorized overnight visitors. Please escort your guest to the security gate immediately for exit check-out.\n\n` +
    `Pass Code: ${pass.code}`;

  return waLink(phone, msg, cc);
}

export async function sendHostOverstayNotification(params: {
  pass: VisitorPass;
  curfewTime: string;
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  actorName: string;
  cloudLinked?: boolean;
}): Promise<{ ok: boolean; notificationId: string }> {
  const { pass, curfewTime, state, updateState, actorName, cloudLinked = false } = params;
  const resident = state.students.find(
    (s) => s.id === pass.sid || s.un === pass.sid || s.un === pass.hostCode
  );

  const notifId = `notif_overstay_${pass.id}_${Date.now()}`;
  const nowIso = new Date().toISOString();
  const relStr = pass.visitorRelationship ? ` (${pass.visitorRelationship})` : '';
  const inTimeStr = pass.checkInAt ? formatGateTime(pass.checkInAt) : 'today';

  const newNotif: AppNotification = {
    id: notifId,
    recipientRole: 'resident',
    sid: pass.sid,
    ownerUid: resident?.ownerUid,
    ownerEmail: resident?.email,
    title: `🚨 Curfew Overstay: ${pass.visitorName}`,
    body: `Your guest ${pass.visitorName}${relStr} checked in at ${inTimeStr} and is inside past curfew (${curfewTime}). Please escort them to the security gate immediately.`,
    category: 'Security',
    dedupeKey: `overstay_${pass.id}_${today()}`,
    read: false,
    createdAt: nowIso,
    linkTab: 'passes',
  };

  // 1. Update local state
  updateState((d) => {
    if (!Array.isArray(d.notifications)) d.notifications = [];
    // Deduplicate if already exists today
    const exists = d.notifications.some((n) => n.dedupeKey === newNotif.dedupeKey);
    if (!exists) {
      d.notifications.unshift(newNotif);
    }
    // Add audit log entry
    d.log.push({
      t: nowIso,
      m: `Curfew Overstay Notice dispatched to resident ${pass.hostName} for guest ${pass.visitorName}${relStr} (Pass ${pass.code})`,
      actor: actorName,
      cat: 'Security',
    });
  });

  // 2. Cloud write if linked
  if (cloudLinked) {
    try {
      await setDoc(doc(db, 'notifications', notifId), newNotif);
    } catch (err) {
      console.warn('Could not persist overstay notification to Firestore:', err);
    }
  }

  return { ok: true, notificationId: notifId };
}

let audioContextCache: AudioContext | null = null;

export function playOverstayAlertChime(): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    if (!audioContextCache) {
      audioContextCache = new AudioContextClass();
    }
    if (audioContextCache.state === 'suspended') {
      void audioContextCache.resume();
    }

    const ctx = audioContextCache;
    const now = ctx.currentTime;

    // First beep (880Hz - A5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(880, now);
    gain1.gain.setValueAtTime(0.15, now);
    gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.16);

    // Second beep (660Hz - E5)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(660, now + 0.18);
    gain2.gain.setValueAtTime(0.18, now + 0.18);
    gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.38);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.18);
    osc2.stop(now + 0.4);
  } catch {
    // Ignore audio permission/context errors
  }
}


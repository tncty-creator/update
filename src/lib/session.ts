import { today } from './constants';
import type {
  AuthSession,
  BannerSlide,
  HostelConfig,
  HostelState,
  PersistedSession,
} from '../types';

export const SESSION_STORAGE_KEY = 'tncty_session_v1';
export const PENDING_RESIDENT_SYNC_KEY = 'tncty_pending_resident_sync_v1';
export const PENDING_ADMIN_CFG_KEY = 'tncty_pending_admin_cfg_v1';
export const PENDING_ADMIN_SLIDES_KEY = 'tncty_pending_admin_slides_v1';

const ACTIVITY_TOUCH_INTERVAL_MS = 15_000;
let lastTouchWriteMs = 0;

export function loadPersistedSession(): PersistedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedSession>;
    if (parsed.role !== 'admin' && parsed.role !== 'student' && parsed.role !== 'staff') return null;
    if (parsed.role === 'student' && !parsed.id) return null;
    if (parsed.role === 'staff' && !parsed.staffId) return null;
    return {
      role: parsed.role,
      id: parsed.id,
      staffId: parsed.staffId,
      permissions: Array.isArray(parsed.permissions) ? parsed.permissions : undefined,
      damagePopupShown: Boolean(parsed.damagePopupShown),
      verifiedFactors: parsed.verifiedFactors ?? 1,
      authMethod: parsed.authMethod === 'google' ? 'google' : 'local',
      cloudUid: parsed.cloudUid,
      cloudEmail: parsed.cloudEmail,
      lastActivityAt:
        typeof parsed.lastActivityAt === 'number'
          ? parsed.lastActivityAt
          : Date.now(),
      createdAt:
        typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function savePersistedSession(session: PersistedSession): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    lastTouchWriteMs = Date.now();
  } catch {
    // Ignore storage quota errors for session token
  }
}

export function clearPersistedSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    lastTouchWriteMs = 0;
  } catch {
    // Ignore storage errors
  }
}

export function touchPersistedSessionActivity(): void {
  const now = Date.now();
  if (now - lastTouchWriteMs < ACTIVITY_TOUCH_INTERVAL_MS) return;
  const current = loadPersistedSession();
  if (!current) return;
  savePersistedSession({ ...current, lastActivityAt: now });
}

export function getRequiredAdminFactors(
  security?: HostelState['security']
): number {
  let req = 1;
  if (security?.totpEnabled && security?.totpSecret) req += 1;
  if (security?.factor3Enabled && security?.factor3Hash) req += 1;
  return req;
}

export type SessionRestoreResult =
  | { status: 'none' }
  | { status: 'needs_admin_verify'; authMethod: 'local' | 'google' }
  | { status: 'restored'; session: AuthSession }
  | { status: 'expired'; reason: string };

export function validateAndRestoreSession(params: {
  persisted: PersistedSession | null;
  state: HostelState;
  cloudUser: { uid: string; email?: string | null; emailVerified: boolean } | null;
  cloudIsAdmin: boolean;
}): SessionRestoreResult {
  const { persisted, state, cloudUser, cloudIsAdmin } = params;
  if (!persisted) return { status: 'none' };

  if (persisted.role === 'admin') {
    if (persisted.authMethod === 'google') {
      if (!cloudUser || !cloudUser.emailVerified || !cloudIsAdmin) {
        return {
          status: 'expired',
          reason: 'Your Google administrator session expired. Sign in again to continue.',
        };
      }
      if (persisted.cloudUid && persisted.cloudUid !== cloudUser.uid) {
        return {
          status: 'expired',
          reason: 'Signed-in Google account changed. Please sign in again.',
        };
      }
    }

    const mins = state.security?.autoLockMinutes ?? 15;
    if (mins > 0 && Date.now() - persisted.lastActivityAt > mins * 60 * 1000) {
      return {
        status: 'expired',
        reason: `Admin session locked after ${mins} minutes of inactivity.`,
      };
    }

    const requiredFactors = getRequiredAdminFactors(state.security);
    if (requiredFactors > 1 && (persisted.verifiedFactors ?? 1) < requiredFactors) {
      return {
        status: 'needs_admin_verify',
        authMethod: persisted.authMethod,
      };
    }

    return {
      status: 'restored',
      session: {
        role: 'admin',
        verifiedFactors: persisted.verifiedFactors ?? 1,
        authMethod: persisted.authMethod,
      },
    };
  }

  if (persisted.role === 'staff') {
    const staff = (state.staffAccounts || []).find((st) => st.id === persisted.staffId);
    if (staff && !staff.active) {
      return {
        status: 'expired',
        reason: 'Your staff account has been deactivated. Contact the hostel administrator.',
      };
    }
    if (!cloudUser || !cloudUser.emailVerified) {
      return {
        status: 'expired',
        reason: 'Your Google staff session ended. Tap Continue with Google to sign in again.',
      };
    }
    return {
      status: 'restored',
      session: {
        role: 'staff',
        staffId: staff?.id || persisted.staffId,
        permissions: staff?.permissions || persisted.permissions || [],
        verifiedFactors: 1,
        authMethod: 'google',
      },
    };
  }

  // Resident session restoration & validation
  const resident = state.students.find((s) => s.id === persisted.id);
  if (!resident) {
    return {
      status: 'expired',
      reason: 'Resident account could not be found. Please sign in again.',
    };
  }
  if (resident.suspended) {
    return {
      status: 'expired',
      reason: 'Your portal access is currently suspended. Contact the administrator.',
    };
  }
  if (resident.must && resident.tmpExp && today() > resident.tmpExp) {
    return {
      status: 'expired',
      reason: 'Your temporary password has expired. Ask the administrator for a new one.',
    };
  }

  if (persisted.authMethod === 'google') {
    if (!cloudUser || !cloudUser.emailVerified) {
      return {
        status: 'expired',
        reason: 'Your Google session ended. Sign in again to restore access.',
      };
    }
    const cloudEmail = (cloudUser.email || '').toLowerCase();
    const emailMatch = (resident.email || '').toLowerCase() === cloudEmail;
    const uidMatch = Boolean(resident.ownerUid && resident.ownerUid === cloudUser.uid);
    if (!emailMatch && !uidMatch) {
      return {
        status: 'expired',
        reason: 'Signed-in Google account does not match this resident profile.',
      };
    }
  }

  return {
    status: 'restored',
    session: {
      role: 'student',
      id: resident.id,
      verifiedFactors: 1,
      authMethod: persisted.authMethod,
    },
  };
}

export interface PendingResidentLocalEdit {
  residentId: string;
  fields: Partial<{
    pin: string;
    must: boolean;
    terms: { v: number; at: string };
    notice: string;
    leave: string;
    leaving: boolean;
    ren: { st: string; at: string };
    idt: string;
    idn: string;
    idStatus: 'Pending' | 'Verified' | 'Rejected' | 'Replacement requested';
    photo: string;
    theme: {
      mode: 'light' | 'dark';
      accent: string;
      secondary: string;
      sidebar: string;
      canvas: string;
      surface: string;
      presetId?: string;
    };
  }>;
  updatedAt: string;
}

export function loadPendingResidentLocalEdits(): Record<string, PendingResidentLocalEdit> {
  try {
    const raw = localStorage.getItem(PENDING_RESIDENT_SYNC_KEY);
    return raw ? (JSON.parse(raw) as Record<string, PendingResidentLocalEdit>) : {};
  } catch {
    return {};
  }
}

export function recordPendingResidentLocalEdit(
  residentId: string,
  fields: PendingResidentLocalEdit['fields']
): void {
  try {
    const all = loadPendingResidentLocalEdits();
    const prev = all[residentId]?.fields || {};
    all[residentId] = {
      residentId,
      fields: { ...prev, ...fields },
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(PENDING_RESIDENT_SYNC_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPendingResidentLocalEdit(residentId?: string): void {
  try {
    if (!residentId) {
      localStorage.removeItem(PENDING_RESIDENT_SYNC_KEY);
      return;
    }
    const all = loadPendingResidentLocalEdits();
    delete all[residentId];
    if (Object.keys(all).length === 0) {
      localStorage.removeItem(PENDING_RESIDENT_SYNC_KEY);
    } else {
      localStorage.setItem(PENDING_RESIDENT_SYNC_KEY, JSON.stringify(all));
    }
  } catch {
    // Ignore storage errors
  }
}

export type PendingAdminConfigPatch = Partial<Omit<HostelConfig, 'ah'>>;

export function loadPendingAdminLocalConfig(): PendingAdminConfigPatch | null {
  try {
    const raw = localStorage.getItem(PENDING_ADMIN_CFG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingAdminConfigPatch;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function recordPendingAdminLocalConfigEdit(
  patch: PendingAdminConfigPatch
): void {
  if (!patch || Object.keys(patch).length === 0) return;
  try {
    const prev = loadPendingAdminLocalConfig() || {};
    const merged: PendingAdminConfigPatch = { ...prev, ...patch };
    localStorage.setItem(PENDING_ADMIN_CFG_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPendingAdminLocalConfigEdit(): void {
  try {
    localStorage.removeItem(PENDING_ADMIN_CFG_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadPendingAdminLocalSlides(): BannerSlide[] | null {
  try {
    const raw = localStorage.getItem(PENDING_ADMIN_SLIDES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BannerSlide[]) : null;
  } catch {
    return null;
  }
}

export function recordPendingAdminLocalSlidesEdit(slides: BannerSlide[]): void {
  try {
    localStorage.setItem(PENDING_ADMIN_SLIDES_KEY, JSON.stringify(slides || []));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearPendingAdminLocalSlidesEdit(): void {
  try {
    localStorage.removeItem(PENDING_ADMIN_SLIDES_KEY);
  } catch {
    // Ignore storage errors
  }
}

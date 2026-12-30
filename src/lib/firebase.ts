import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { seedEmptyState } from './storage';
import { sanitizePlanTimeframesForCloud } from './paymentTimeframes';
import { loadPendingAdminLocalSlides } from './session';
import {
  computeResidentSelfServicePatch,
  docBaselineKey,
  doesRemoteMatchOp,
  enqueueSyncOps,
  loadCloudBaseline,
  loadSyncQueue,
  normalizeComparable,
  recordsDiffer,
  saveCloudBaseline,
  saveSyncQueue,
  shallowJsonEq,
  stripUndefined,
  type CloudBaselineMap,
  type SyncOp,
} from './syncStore';
import { buildAwardNominees } from './awards';
import type {
  ApplicationRecord,
  AppNotification,
  AuditLogEntry,
  AwardCategory,
  AwardNominee,
  AwardVote,
  AwardWinner,
  BannerSlide,
  ChangeRequest,
  ConsumableItem,
  DamageCharge,
  Expense,
  GreetingMessage,
  HolidayStay,
  HostelAsset,
  HostelConfig,
  HostelEvent,
  HostelState,
  InventoryInspection,
  JournalEntry,
  MaintenanceTask,
  Payment,
  PendingPayment,
  PlannerItem,
  PortalMessage,
  ReconciliationRecord,
  RegistrationRequest,
  Resident,
  Room,
  RoomInventoryTemplate,
  ServiceReview,
  StockMovement,
  SyncConflict,
} from '../types';

export const ADMIN_BOOTSTRAP_EMAIL = 'm.phixy@gmail.com';
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

const app = initializeApp(firebaseConfig);

let firestoreDb: Firestore;
try {
  // Enable persistent IndexedDB offline cache so the app keeps working even when
  // servers are unreachable or the device goes offline.
  firestoreDb = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreDb = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

export const db = firestoreDb;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Dedicated Workspace OAuth provider (only requested when Admin connects Google Sheets/Drive).
// Access token is strictly cached in memory — NEVER written to localStorage or sessionStorage.
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
] as const;

export const workspaceProvider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => workspaceProvider.addScope(scope));
workspaceProvider.setCustomParameters({
  prompt: 'select_account',
  include_granted_scopes: 'true',
});

let cachedWorkspaceToken: string | null = null;

export const getWorkspaceAccessToken = (): string | null => cachedWorkspaceToken;

export const clearWorkspaceAccessToken = () => {
  cachedWorkspaceToken = null;
};

export async function connectGoogleWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  const result = await signInWithPopup(auth, workspaceProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Google Workspace access token. Please try again.');
  }
  cachedWorkspaceToken = credential.accessToken;
  return { user: result.user, accessToken: cachedWorkspaceToken };
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  details?: string
): never {
  const baseMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: details ? `${baseMessage} [${details}]` : baseMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isQuotaExceededError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes('quota exceeded');
}

export function isTransientNetworkError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code: unknown }).code).toLowerCase()
      : '';
  return (
    !navigator.onLine ||
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('network-request-failed') ||
    msg.includes('client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('failed to fetch') ||
    msg.includes('network')
  );
}

export function humanizeSyncError(raw: unknown): string {
  if (!raw) return 'Saved on this device.';
  const msg = typeof raw === 'string' ? raw : raw instanceof Error ? raw.message : String(raw);
  const trimmed = msg.trim();

  let innerMsg = trimmed;
  if (trimmed.includes('{"error"') || (trimmed.startsWith('{') && trimmed.includes('"error"'))) {
    try {
      const startIdx = trimmed.indexOf('{');
      const parsed = JSON.parse(trimmed.slice(startIdx));
      if (parsed && typeof parsed === 'object' && parsed.error) {
        innerMsg = String(parsed.error);
      }
    } catch {
      // Fall through to plain text parsing
    }
  }

  const lower = innerMsg.toLowerCase();
  if (
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission_denied') ||
    lower.includes('permission-denied')
  ) {
    return 'Cloud security rules are syncing. Your changes are safely stored on this device and ready to sync.';
  }
  if (lower.includes('quota exceeded') || lower.includes('resource_exhausted')) {
    return 'Cloud free-tier daily write limit reached. Your changes are safely preserved on this device.';
  }
  if (
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('deadline-exceeded') ||
    lower.includes('client is offline') ||
    lower.includes('failed to fetch')
  ) {
    return 'Offline or network reconnecting. Your changes are safely preserved on this device and will sync automatically.';
  }

  return innerMsg;
}

export function getUpgradeConsoleUrl(): string {
  return `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
}

export function getPendingSyncCount(): number {
  return loadSyncQueue().length;
}

// Promise queue serializing read-baseline-write sync operations so rapid typing
// or multi-action clicks never race on Firestore baselines or sync queues.
let syncMutexChain: Promise<void> = Promise.resolve();

function withSyncLock<T>(task: () => Promise<T>): Promise<T> {
  const run = syncMutexChain.then(task, task);
  syncMutexChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/**
 * Startup connectivity check per Firebase skill guidance.
 * Never fails hard if offline or blocked by security rules.
 */
export async function testConnection(): Promise<'online' | 'offline'> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return 'online';
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration or network connection.');
      return 'offline';
    }
    // Permission denied means we successfully reached Firestore servers.
    return 'online';
  }
}

export async function checkIsAdminUser(user: User): Promise<boolean> {
  const isOwner =
    user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL ||
    user.uid === 'SMCbLd8iNQb9zFj6LAJMmeec7HQ2';
  if (isOwner) {
    try {
      const snap = await getDoc(doc(db, 'admins', user.uid));
      if (!snap.exists()) {
        await setDoc(doc(db, 'admins', user.uid), {
          uid: user.uid,
          email: (user.email || ADMIN_BOOTSTRAP_EMAIL).toLowerCase(),
          displayName: (user.displayName || 'Administrator').slice(0, 120),
          createdAt: new Date().toISOString(),
        });
      }
    } catch {
      // Non-blocking bootstrap
    }
    return true;
  }
  if (!user.emailVerified) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

function sanitizeThemeForCloud(
  theme?: HostelConfig['adminTheme'] | Resident['theme'] | null
): Record<string, unknown> | undefined {
  if (!theme || typeof theme !== 'object') return undefined;
  const out: Record<string, unknown> = {};
  if (theme.mode === 'light' || theme.mode === 'dark') out.mode = theme.mode;
  if (typeof theme.accent === 'string' && theme.accent) out.accent = theme.accent.slice(0, 24);
  if (typeof theme.secondary === 'string' && theme.secondary) out.secondary = theme.secondary.slice(0, 24);
  if (typeof theme.sidebar === 'string' && theme.sidebar) out.sidebar = theme.sidebar.slice(0, 24);
  if (typeof theme.canvas === 'string' && theme.canvas) out.canvas = theme.canvas.slice(0, 24);
  if (typeof theme.surface === 'string' && theme.surface) out.surface = theme.surface.slice(0, 24);
  if (typeof theme.presetId === 'string' && theme.presetId) out.presetId = theme.presetId.slice(0, 40);
  return Object.keys(out).length > 0 ? out : undefined;
}

function nonNegNum(val: unknown, fallback = 0): number {
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function isoDateOr(val: unknown, fallback: string): string {
  const s = typeof val === 'string' ? val.trim().slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
}

export function sanitizeConfigForCloud(cfg: HostelConfig): Record<string, unknown> {
  // Never store admin password hash (`ah`) or unallowlisted legacy keys in shared cloud config doc.
  const defaults = seedEmptyState().cfg;
  const cohortNames =
    cfg.cohortNames && typeof cfg.cohortNames === 'object'
      ? stripUndefined({
          ...(typeof cfg.cohortNames.y1 === 'string' && cfg.cohortNames.y1
            ? { y1: cfg.cohortNames.y1.slice(0, 60) }
            : {}),
          ...(typeof cfg.cohortNames.y2 === 'string' && cfg.cohortNames.y2
            ? { y2: cfg.cohortNames.y2.slice(0, 60) }
            : {}),
          ...(typeof cfg.cohortNames.y3 === 'string' && cfg.cohortNames.y3
            ? { y3: cfg.cohortNames.y3.slice(0, 60) }
            : {}),
          ...(typeof cfg.cohortNames.y4 === 'string' && cfg.cohortNames.y4
            ? { y4: cfg.cohortNames.y4.slice(0, 60) }
            : {}),
          ...(typeof cfg.cohortNames.y5 === 'string' && cfg.cohortNames.y5
            ? { y5: cfg.cohortNames.y5.slice(0, 60) }
            : {}),
          ...(typeof cfg.cohortNames.pgDiploma === 'string' && cfg.cohortNames.pgDiploma
            ? { pgDiploma: cfg.cohortNames.pgDiploma.slice(0, 60) }
            : {}),
          ...(typeof cfg.cohortNames.masters === 'string' && cfg.cohortNames.masters
            ? { masters: cfg.cohortNames.masters.slice(0, 60) }
            : {}),
          ...(typeof cfg.cohortNames.phd === 'string' && cfg.cohortNames.phd
            ? { phd: cfg.cohortNames.phd.slice(0, 60) }
            : {}),
        })
      : undefined;

  const cleanAdminTheme = sanitizeThemeForCloud(cfg.adminTheme);
  const customSettings = Array.isArray(cfg.customSettings)
    ? cfg.customSettings
        .filter((x) => x && typeof x === 'object')
        .slice(0, 30)
        .map((x) => ({
          id: String(x.id || '').slice(0, 80),
          key: String(x.key || '').slice(0, 120),
          value: String(x.value || '').slice(0, 500),
        }))
    : undefined;

  const freq =
    cfg.greetingFrequency === 'every_login' ||
    cfg.greetingFrequency === 'once_per_day' ||
    cfg.greetingFrequency === 'off'
      ? cfg.greetingFrequency
      : undefined;

  return stripUndefined({
    name: String(cfg.name || defaults.name).trim().slice(0, 120) || defaults.name,
    shortName: String(cfg.shortName || defaults.shortName).trim().slice(0, 24) || defaults.shortName,
    slogan: String(cfg.slogan ?? '').slice(0, 200),
    location: String(cfg.location ?? '').slice(0, 120),
    cur: String(cfg.cur || defaults.cur).trim().slice(0, 12) || defaults.cur,
    sem: String(cfg.sem || defaults.sem).trim().slice(0, 80) || defaults.sem,
    start: isoDateOr(cfg.start, defaults.start),
    end: isoDateOr(cfg.end, defaults.end),
    sid: nonNegNum(cfg.sid, 1),
    rS: nonNegNum(cfg.rS, defaults.rS),
    rD: nonNegNum(cfg.rD, defaults.rD),
    rM: nonNegNum(cfg.rM, defaults.rM),
    ...(typeof cfg.rateEffectiveDate === 'string'
      ? { rateEffectiveDate: cfg.rateEffectiveDate.slice(0, 20) }
      : {}),
    ...(typeof cfg.cc === 'string' ? { cc: cfg.cc.slice(0, 10) } : {}),
    ...(typeof cfg.form === 'string' ? { form: cfg.form.slice(0, 500) } : {}),
    terms: String(cfg.terms ?? '').slice(0, 12000),
    termsV: Math.max(1, nonNegNum(cfg.termsV, 1)),
    ...(typeof cfg.termsPublishedAt === 'string'
      ? { termsPublishedAt: cfg.termsPublishedAt.slice(0, 20) }
      : {}),
    lead: nonNegNum(cfg.lead, defaults.lead),
    rc: nonNegNum(cfg.rc, 0),
    un: nonNegNum(cfg.un, 0),
    je: nonNegNum(cfg.je, 0),
    ...(typeof cfg.lastDl === 'string' ? { lastDl: cfg.lastDl.slice(0, 20) } : {}),
    paymentMethods: Array.isArray(cfg.paymentMethods)
      ? cfg.paymentMethods.map((m) => String(m ?? '').trim().slice(0, 60)).filter(Boolean).slice(0, 20)
      : defaults.paymentMethods,
    expenseCategories: Array.isArray(cfg.expenseCategories)
      ? cfg.expenseCategories.map((c) => String(c ?? '').trim().slice(0, 80)).filter(Boolean).slice(0, 30)
      : defaults.expenseCategories,
    paymentInstructions: String(cfg.paymentInstructions ?? '').slice(0, 2000),
    receiptFooter: String(cfg.receiptFooter ?? '').slice(0, 400),
    ...(customSettings ? { customSettings } : {}),
    ...(typeof cfg.adminName === 'string' && cfg.adminName
      ? { adminName: cfg.adminName.slice(0, 120) }
      : {}),
    ...(typeof cfg.adminPhoto === 'string' && cfg.adminPhoto
      ? { adminPhoto: cfg.adminPhoto.slice(0, 65000) }
      : {}),
    ...(cleanAdminTheme ? { adminTheme: cleanAdminTheme } : {}),
    ...(typeof cfg.honoursNickname === 'string' && cfg.honoursNickname
      ? { honoursNickname: cfg.honoursNickname.slice(0, 60) }
      : {}),
    ...(cohortNames && Object.keys(cohortNames).length > 0 ? { cohortNames } : {}),
    ...(typeof cfg.bibleTranslation === 'string' && cfg.bibleTranslation
      ? { bibleTranslation: cfg.bibleTranslation.slice(0, 32) }
      : {}),
    ...(freq ? { greetingFrequency: freq } : {}),
    ...(typeof cfg.welcomeCampaignEnabled === 'boolean'
      ? { welcomeCampaignEnabled: cfg.welcomeCampaignEnabled }
      : {}),
    ...(typeof cfg.semesterWelcomeDays === 'number' &&
    Number.isFinite(cfg.semesterWelcomeDays) &&
    cfg.semesterWelcomeDays >= 0
      ? { semesterWelcomeDays: cfg.semesterWelcomeDays }
      : {}),
    ...(Array.isArray(cfg.disabledGreetingIds) && cfg.disabledGreetingIds.length > 0
      ? {
          disabledGreetingIds: cfg.disabledGreetingIds
            .map((id) => String(id ?? '').trim().slice(0, 128))
            .filter(Boolean)
            .slice(0, 300),
        }
      : {}),
    ...(cfg.cohortTagMode === 'auto' ||
    cfg.cohortTagMode === 'always' ||
    cfg.cohortTagMode === 'off'
      ? { cohortTagMode: cfg.cohortTagMode }
      : {}),
    ...(cfg.planTimeframes && typeof cfg.planTimeframes === 'object'
      ? { planTimeframes: sanitizePlanTimeframesForCloud(cfg.planTimeframes) }
      : {}),
    ...(typeof cfg.awardsEnabled === 'boolean' ? { awardsEnabled: cfg.awardsEnabled } : {}),
    ...(typeof cfg.awardsTitle === 'string' && cfg.awardsTitle
      ? { awardsTitle: cfg.awardsTitle.slice(0, 120) }
      : {}),
    ...(typeof cfg.awardsWelcomeMessage === 'string' && cfg.awardsWelcomeMessage.trim()
      ? { awardsWelcomeMessage: cfg.awardsWelcomeMessage.trim().slice(0, 600) }
      : {}),
    ...(typeof cfg.awardsDeadline === 'string' && cfg.awardsDeadline.trim()
      ? { awardsDeadline: cfg.awardsDeadline.trim().slice(0, 32) }
      : {}),
    ...(typeof cfg.winnersPublished === 'boolean'
      ? { winnersPublished: cfg.winnersPublished }
      : {}),
    ...(typeof cfg.serviceReviewsEnabled === 'boolean'
      ? { serviceReviewsEnabled: cfg.serviceReviewsEnabled }
      : {}),
    ...(typeof cfg.serviceReviewsTitle === 'string' && cfg.serviceReviewsTitle
      ? { serviceReviewsTitle: cfg.serviceReviewsTitle.slice(0, 120) }
      : {}),
    ...(cfg.semesterStatus === 'active' || cfg.semesterStatus === 'holiday'
      ? { semesterStatus: cfg.semesterStatus }
      : {}),
    ...(typeof cfg.holidayActivatedAt === 'string' && cfg.holidayActivatedAt.trim()
      ? { holidayActivatedAt: cfg.holidayActivatedAt.trim().slice(0, 20) }
      : {}),
    ...(typeof cfg.reservationGraceDays === 'number' &&
    Number.isFinite(cfg.reservationGraceDays) &&
    cfg.reservationGraceDays >= 0
      ? { reservationGraceDays: Math.max(1, Math.min(90, Math.round(cfg.reservationGraceDays))) }
      : {}),
    ...(typeof cfg.reservationFeeAmount === 'number' &&
    Number.isFinite(cfg.reservationFeeAmount) &&
    cfg.reservationFeeAmount >= 0
      ? { reservationFeeAmount: nonNegNum(cfg.reservationFeeAmount, 0) }
      : {}),
    ...(typeof cfg.holidayNotice === 'string' && cfg.holidayNotice.trim()
      ? { holidayNotice: cfg.holidayNotice.trim().slice(0, 300) }
      : {}),
    ...(typeof cfg.rentalAdjustmentNotice === 'string' && cfg.rentalAdjustmentNotice.trim()
      ? { rentalAdjustmentNotice: cfg.rentalAdjustmentNotice.trim().slice(0, 600) }
      : {}),
    ...(typeof cfg.academicYearLabel === 'string' && cfg.academicYearLabel.trim()
      ? { academicYearLabel: cfg.academicYearLabel.trim().slice(0, 32) }
      : {}),
    ...(cfg.semesterNumberInYear === 1 || cfg.semesterNumberInYear === 2
      ? { semesterNumberInYear: cfg.semesterNumberInYear }
      : {}),
    ...(typeof cfg.visitorCurfewTime === 'string' && cfg.visitorCurfewTime.trim()
      ? { visitorCurfewTime: cfg.visitorCurfewTime.trim().slice(0, 10) }
      : {}),
    ...(typeof cfg.visitorMaxDurationHours === 'number' &&
    Number.isFinite(cfg.visitorMaxDurationHours) &&
    cfg.visitorMaxDurationHours >= 0
      ? { visitorMaxDurationHours: Math.max(0.5, Math.min(24, cfg.visitorMaxDurationHours)) }
      : {}),
    ...(typeof cfg.securityModeEnabled === 'boolean'
      ? { securityModeEnabled: cfg.securityModeEnabled }
      : {}),
    ...(typeof cfg.backupReminderDays === 'number' &&
    Number.isFinite(cfg.backupReminderDays) &&
    cfg.backupReminderDays >= 1
      ? { backupReminderDays: Math.max(1, Math.min(90, Math.round(cfg.backupReminderDays))) }
      : {}),
    ...(typeof cfg.lastBackupDate === 'string' && cfg.lastBackupDate.trim()
      ? { lastBackupDate: cfg.lastBackupDate.trim().slice(0, 24) }
      : {}),
    updatedAt: new Date().toISOString().slice(0, 40),
  });
}

const ALLOWED_RESIDENT_CLOUD_KEYS = new Set([
  'id',
  'ownerUid',
  'un',
  'name',
  'preferredName',
  'phone',
  'phone2',
  'email',
  'address',
  'dob',
  'pref',
  'room',
  'rentalRate',
  'plan',
  'specialNote',
  'since',
  'carry',
  'carryDue',
  'carryCredit',
  'notice',
  'leave',
  'leaving',
  'former',
  'departureDate',
  'clearanceStatus',
  'stayHistory',
  'suspended',
  'suspendReason',
  'ren',
  'activated',
  'actTokenHash',
  'actExp',
  'pin',
  'must',
  'tmpExp',
  'terms',
  'cat',
  'inst',
  'prog',
  'lvl',
  'stg',
  'academicYear',
  'academicYearUpdatedAt',
  'yearConfirmationPending',
  'yearRolloverFromYear',
  'yearRolloverToYear',
  'yearConfirmationStatus',
  'reservationFeePaidSemId',
  'reservationFeeAmount',
  'reservationFeePaidAt',
  'reg',
  'idt',
  'idn',
  'idStatus',
  'idReason',
  'sn',
  'srel',
  'sp1',
  'sp2',
  'se',
  'fund',
  'sorg',
  'nn',
  'nrel',
  'np1',
  'np2',
  'ne',
  'consent',
  'photo',
  'theme',
  'referralCode',
  'referredByCode',
  'referredBySid',
  'referredCount',
  'referralAdmittedCount',
  'referralPriorityBadge',
  'referralRewardNote',
  'createdAt',
]);

function sanitizeResidentForCloud(r: Resident): Record<string, unknown> {
  // Omit base64 `idimg` and any unallowlisted keys so docs comply strictly with firestore.rules.
  const picked: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r as unknown as Record<string, unknown>)) {
    if (ALLOWED_RESIDENT_CLOUD_KEYS.has(k) && v !== undefined && v !== null) {
      picked[k] = v;
    }
  }
  const cleanTheme = sanitizeThemeForCloud(r.theme);
  const validPlan =
    r.plan === 'full' ||
    r.plan === 'twice' ||
    r.plan === 'monthly' ||
    r.plan === 'strict' ||
    r.plan === 'special'
      ? r.plan
      : 'full';
  if (typeof r.carry === 'number') {
    if (Number.isFinite(r.carry) && r.carry >= 0) picked.carry = r.carry;
    else delete picked.carry;
  }
  if (typeof r.carryCredit === 'number') {
    if (Number.isFinite(r.carryCredit) && r.carryCredit >= 0) picked.carryCredit = r.carryCredit;
    else delete picked.carryCredit;
  }
  if (
    r.clearanceStatus !== 'Cleared' &&
    r.clearanceStatus !== 'Outstanding Balance' &&
    (r.clearanceStatus as string | undefined) !== 'Outstanding balance'
  ) {
    delete picked.clearanceStatus;
  }
  if (
    r.yearConfirmationStatus !== 'pending' &&
    r.yearConfirmationStatus !== 'confirmed' &&
    r.yearConfirmationStatus !== 'repeating'
  ) {
    delete picked.yearConfirmationStatus;
  }
  for (const numKey of [
    'academicYear',
    'yearRolloverFromYear',
    'yearRolloverToYear',
    'reservationFeePaidSemId',
    'reservationFeeAmount',
  ]) {
    if (numKey in picked) {
      const num = Number(picked[numKey]);
      if (Number.isFinite(num) && num >= 0) picked[numKey] = num;
      else delete picked[numKey];
    }
  }
  return stripUndefined({
    ...picked,
    id: String(r.id || '').slice(0, 128),
    un: String(r.un || '').slice(0, 32) || 'TNC',
    name: String(r.name || '').slice(0, 140) || 'Resident',
    phone: String(r.phone || '').slice(0, 40),
    room: String(r.room || '').slice(0, 128),
    plan: validPlan,
    email: r.email ? String(r.email).toLowerCase().slice(0, 200) : '',
    rentalRate: nonNegNum(r.rentalRate, 0),
    ...(typeof r.carryCredit === 'number' && r.carryCredit > 0
      ? { carryCredit: nonNegNum(r.carryCredit, 0) }
      : {}),
    since: String(r.since || '').slice(0, 20),
    createdAt: String(r.createdAt || new Date().toISOString()).slice(0, 40),
    ...(typeof r.dob === 'string' && r.dob.trim()
      ? { dob: r.dob.trim().slice(0, 20) }
      : {}),
    ...(typeof r.preferredName === 'string'
      ? { preferredName: r.preferredName.slice(0, 80) }
      : {}),
    ...(typeof r.academicYearUpdatedAt === 'string'
      ? { academicYearUpdatedAt: r.academicYearUpdatedAt.slice(0, 20) }
      : {}),
    ...(typeof r.reservationFeePaidAt === 'string' && r.reservationFeePaidAt
      ? { reservationFeePaidAt: r.reservationFeePaidAt.slice(0, 20) }
      : {}),
    ...(typeof r.photo === 'string' ? { photo: r.photo.slice(0, 65000) } : {}),
    ...(Array.isArray(r.stayHistory) ? { stayHistory: r.stayHistory.slice(-30) } : {}),
    ...(r.terms && typeof r.terms === 'object'
      ? {
          terms: {
            v: Math.max(1, nonNegNum(r.terms.v, 1)),
            at: String(r.terms.at || '').slice(0, 40),
          },
        }
      : { terms: undefined }),
    ...(r.ren && typeof r.ren === 'object'
      ? {
          ren: {
            st: String(r.ren.st || '').slice(0, 60),
            at: String(r.ren.at || '').slice(0, 20),
          },
        }
      : { ren: undefined }),
    ...(cleanTheme ? { theme: cleanTheme } : { theme: undefined }),
  });
}

const ALLOWED_REG_CLOUD_KEYS = new Set([
  'id',
  'ownerUid',
  'name',
  'preferredName',
  'email',
  'wa',
  'dob',
  'address',
  'cat',
  'inst',
  'prog',
  'lvl',
  'stg',
  'academicYear',
  'reg',
  'idt',
  'idn',
  'sn',
  'srel',
  'sp1',
  'sp2',
  'se',
  'fund',
  'sorg',
  'nn',
  'nrel',
  'np1',
  'np2',
  'ne',
  'consent',
  'pref',
  'emailVerified',
  'waVerified',
  'date',
  'st',
  'reason',
  'reviewedAt',
  'reviewedBy',
  'history',
  'referralCode',
  'referredBySid',
  'referredByName',
]);

function sanitizeRegForCloud(r: RegistrationRequest): Record<string, unknown> {
  const picked: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r as unknown as Record<string, unknown>)) {
    if (ALLOWED_REG_CLOUD_KEYS.has(k) && v !== undefined && v !== null) {
      picked[k] = v;
    }
  }
  return stripUndefined({
    ...picked,
    name: String(r.name || '').slice(0, 140),
    email: String(r.email || '').toLowerCase().slice(0, 200),
    wa: String(r.wa || '').slice(0, 40),
    ...(Array.isArray(r.history) ? { history: r.history.slice(-20) } : {}),
  });
}

function auditDocId(entry: AuditLogEntry, index: number): string {
  const safeTime = (entry.t || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
  return `log_${safeTime}_${index}`;
}

function enrichOwner<T extends { sid: string; ownerUid?: string; ownerEmail?: string }>(
  item: T,
  studentsById: Map<string, Resident>
): T {
  const res = studentsById.get(item.sid);
  if (!res) return item;
  return {
    ...item,
    ...(res.ownerUid ? { ownerUid: res.ownerUid } : {}),
    ...(res.email ? { ownerEmail: res.email.toLowerCase() } : {}),
  };
}

function sanitizePaymentForCloud(
  p: Payment,
  studentsById?: Map<string, Resident>
): Record<string, unknown> {
  const enriched = studentsById ? enrichOwner(p, studentsById) : p;
  const amtNum = Number(enriched.amt);
  const safeType =
    enriched.type === 'rent' ||
    enriched.type === 'advance' ||
    enriched.type === 'damage' ||
    enriched.type === 'refund' ||
    enriched.type === 'reservation'
      ? enriched.type
      : 'rent';
  const cleanAllocs = Array.isArray(enriched.allocations)
    ? enriched.allocations
        .filter((a) => a && typeof a === 'object')
        .slice(0, 24)
        .map((a) => ({
          period: String(a.period || '').slice(0, 80),
          amount: Number(a.amount) || 0,
        }))
    : undefined;
  const cleanRev =
    enriched.rev && typeof enriched.rev === 'object'
      ? stripUndefined({
          date: String(enriched.rev.date || '').slice(0, 20),
          why: String(enriched.rev.why || '').slice(0, 300),
          by: String(enriched.rev.by || 'Administrator').slice(0, 80),
          ...(enriched.rev.reversalJournalId
            ? { reversalJournalId: String(enriched.rev.reversalJournalId).slice(0, 128) }
            : {}),
        })
      : undefined;

  return stripUndefined({
    id: String(enriched.id || '').slice(0, 128),
    rc: String(enriched.rc || 'TNCTY-00001').slice(0, 40) || 'TNCTY-00001',
    sid: String(enriched.sid || '').slice(0, 128),
    ...(enriched.ownerUid ? { ownerUid: String(enriched.ownerUid).slice(0, 128) } : {}),
    ...(enriched.ownerEmail
      ? { ownerEmail: String(enriched.ownerEmail).toLowerCase().slice(0, 200) }
      : {}),
    sem: Math.max(1, Number(enriched.sem) || 1),
    type: safeType,
    date: String(enriched.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
    amt: Number.isFinite(amtNum) && amtNum > 0 ? Math.round(amtNum * 100) / 100 : 1,
    method: String(enriched.method || 'Mobile Money').trim().slice(0, 60) || 'Mobile Money',
    ref: typeof enriched.ref === 'string' ? enriched.ref.slice(0, 120) : '',
    note: typeof enriched.note === 'string' ? enriched.note.slice(0, 500) : '',
    periodLabel:
      String(enriched.periodLabel || 'Rental payment').trim().slice(0, 120) || 'Rental payment',
    ...(cleanAllocs && cleanAllocs.length > 0 ? { allocations: cleanAllocs } : {}),
    ...(enriched.journalId ? { journalId: String(enriched.journalId).slice(0, 128) } : {}),
    by: String(enriched.by || 'Administrator').slice(0, 80) || 'Administrator',
    ...(cleanRev ? { rev: cleanRev } : {}),
  });
}

function sanitizePendingPaymentForCloud(
  p: PendingPayment,
  studentsById?: Map<string, Resident>
): Record<string, unknown> {
  const enriched = studentsById ? enrichOwner(p, studentsById) : p;
  const amtNum = Number(enriched.amt);
  const safeType =
    enriched.type === 'rent' ||
    enriched.type === 'advance' ||
    enriched.type === 'damage' ||
    enriched.type === 'refund' ||
    enriched.type === 'reservation'
      ? enriched.type
      : 'rent';
  const cleanAllocs = Array.isArray(enriched.allocations)
    ? enriched.allocations
        .filter((a) => a && typeof a === 'object')
        .slice(0, 24)
        .map((a) => ({
          period: String(a.period || '').slice(0, 80),
          amount: Number(a.amount) || 0,
        }))
    : undefined;
  return stripUndefined({
    id: String(enriched.id || '').slice(0, 128),
    sid: String(enriched.sid || '').slice(0, 128),
    ...(enriched.ownerUid ? { ownerUid: String(enriched.ownerUid).slice(0, 128) } : {}),
    ...(enriched.ownerEmail
      ? { ownerEmail: String(enriched.ownerEmail).toLowerCase().slice(0, 200) }
      : {}),
    type: safeType,
    date: String(enriched.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
    amt: Number.isFinite(amtNum) && amtNum > 0 ? Math.round(amtNum * 100) / 100 : 1,
    method: String(enriched.method || 'Mobile Money').trim().slice(0, 60) || 'Mobile Money',
    ref: String(enriched.ref || 'PENDING').trim().slice(0, 120) || 'PENDING',
    note: typeof enriched.note === 'string' ? enriched.note.slice(0, 500) : '',
    periodLabel:
      String(enriched.periodLabel || 'Rental payment').trim().slice(0, 120) || 'Rental payment',
    ...(cleanAllocs && cleanAllocs.length > 0 ? { allocations: cleanAllocs } : {}),
    by: enriched.by === 'admin' ? 'admin' : 'resident',
    status: enriched.status === 'Rejected' ? 'Rejected' : 'Pending',
    ...(enriched.rejectReason ? { rejectReason: String(enriched.rejectReason).slice(0, 400) } : {}),
    ...(enriched.rejectedAt ? { rejectedAt: String(enriched.rejectedAt).slice(0, 40) } : {}),
    submittedAt: String(enriched.submittedAt || new Date().toISOString()).slice(0, 40),
  });
}

function sanitizeJournalForCloud(j: JournalEntry): Record<string, unknown> {
  return stripUndefined({
    id: String(j.id || '').slice(0, 128),
    entryNo: String(j.entryNo || 'JE-00001').slice(0, 40) || 'JE-00001',
    date: String(j.date || new Date().toISOString().slice(0, 10)).slice(0, 20),
    timestamp: String(j.timestamp || new Date().toISOString()).slice(0, 40),
    description: String(j.description || 'Ledger entry').trim().slice(0, 500) || 'Ledger entry',
    sourceType: String(j.sourceType || 'adjustment').slice(0, 60) || 'adjustment',
    sourceId: String(j.sourceId || j.id || 'entry').slice(0, 128) || 'entry',
    lines: (j.lines || []).slice(0, 20).map((l) =>
      stripUndefined({
        accountCode: String(l.accountCode || '1000'),
        debit: Number(l.debit) || 0,
        credit: Number(l.credit) || 0,
        ...(l.residentId ? { residentId: String(l.residentId).slice(0, 128) } : {}),
        ...(l.stayId ? { stayId: String(l.stayId).slice(0, 128) } : {}),
        ...(typeof l.note === 'string' ? { note: l.note.slice(0, 200) } : {}),
      })
    ),
    postedBy: String(j.postedBy || 'Administrator').slice(0, 80),
    ...(j.reversalOf ? { reversalOf: String(j.reversalOf).slice(0, 128) } : {}),
    ...(j.reversedBy ? { reversedBy: String(j.reversedBy).slice(0, 128) } : {}),
    ...(j.reason ? { reason: String(j.reason).slice(0, 400) } : {}),
  });
}

function sanitizeTemplateForCloud(t: RoomInventoryTemplate): Record<string, unknown> {
  return stripUndefined({
    id: String(t.id || '').slice(0, 128),
    roomId: String(t.roomId || 'default').slice(0, 128) || 'default',
    name: String(t.name || 'Template').slice(0, 120) || 'Template',
    items: (Array.isArray(t.items) ? t.items : []).slice(0, 40).map((it) => {
      const { photo, ...rest } = it;
      return stripUndefined({
        ...rest,
        name: String(rest.name || 'Item').slice(0, 120),
        description: rest.description ? String(rest.description).slice(0, 300) : undefined,
        photo: typeof photo === 'string' && photo.length <= 32000 ? photo : undefined,
      });
    }),
    updatedAt: String(t.updatedAt || new Date().toISOString()).slice(0, 40),
  });
}

function sanitizeInspectionForCloud(
  insp: InventoryInspection,
  studentsById?: Map<string, Resident>
): Record<string, unknown> {
  const enriched = studentsById ? enrichOwner(insp, studentsById) : insp;
  const validType = enriched.type === 'check_out' ? 'check_out' : 'check_in';
  const validStatus =
    enriched.status === 'Under Review' || enriched.status === 'Resolved'
      ? enriched.status
      : 'Submitted';
  const validMode =
    enriched.inspectionMode === 'resident_checkin' ||
    enriched.inspectionMode === 'checkout_request' ||
    enriched.inspectionMode === 'staff_inspection'
      ? enriched.inspectionMode
      : undefined;
  const validIntent =
    enriched.checkoutIntent === 'reserve_next_semester' ||
    enriched.checkoutIntent === 'leaving_permanently'
      ? enriched.checkoutIntent
      : undefined;
  const validOutcome =
    enriched.inspectionOutcome === 'Cleared' ||
    enriched.inspectionOutcome === 'Cleared with notes' ||
    enriched.inspectionOutcome === 'Issues found' ||
    enriched.inspectionOutcome === 'Damage referred'
      ? enriched.inspectionOutcome
      : undefined;
  const validResDecision =
    enriched.reservationDecision === 'reserved' ||
    enriched.reservationDecision === 'leaving' ||
    enriched.reservationDecision === 'pending'
      ? enriched.reservationDecision
      : undefined;

  return stripUndefined({
    id: String(enriched.id || '').slice(0, 128),
    type: validType,
    sid: String(enriched.sid || '').slice(0, 128),
    ownerUid: enriched.ownerUid ? String(enriched.ownerUid).slice(0, 128) : undefined,
    ownerEmail: enriched.ownerEmail
      ? String(enriched.ownerEmail).toLowerCase().slice(0, 200)
      : undefined,
    roomId: String(enriched.roomId || 'pending_allocation').slice(0, 128),
    semId: Math.max(1, Math.floor(Number(enriched.semId) || 1)),
    templateId: enriched.templateId ? String(enriched.templateId).slice(0, 128) : undefined,
    residentConfirmed: Boolean(enriched.residentConfirmed),
    submittedAt: String(enriched.submittedAt || new Date().toISOString()).slice(0, 40),
    status: validStatus,
    summaryNote: enriched.summaryNote ? String(enriched.summaryNote).slice(0, 1000) : undefined,
    inspectionMode: validMode,
    checkoutIntent: validIntent,
    checkoutDate: enriched.checkoutDate ? String(enriched.checkoutDate).slice(0, 20) : undefined,
    inspectedBy: enriched.inspectedBy ? String(enriched.inspectedBy).slice(0, 120) : undefined,
    inspectedAt: enriched.inspectedAt ? String(enriched.inspectedAt).slice(0, 40) : undefined,
    inspectionOutcome: validOutcome,
    staffNote: enriched.staffNote ? String(enriched.staffNote).slice(0, 1000) : undefined,
    reservationDecision: validResDecision,
    items: (Array.isArray(enriched.items) ? enriched.items : []).slice(0, 40).map((it) => {
      const { photo, ...rest } = it;
      return stripUndefined({
        ...rest,
        comment: rest.comment ? String(rest.comment).slice(0, 500) : undefined,
        reviewNote: rest.reviewNote ? String(rest.reviewNote).slice(0, 500) : undefined,
        photo: typeof photo === 'string' && photo.length <= 32000 ? photo : undefined,
        decisionHistory: Array.isArray(rest.decisionHistory)
          ? rest.decisionHistory.slice(-20)
          : undefined,
      });
    }),
  });
}

function sanitizeAssetForCloud(a: HostelAsset): Record<string, unknown> {
  const validCond =
    a.condition === 'New' ||
    a.condition === 'Good' ||
    a.condition === 'Fair' ||
    a.condition === 'Damaged' ||
    a.condition === 'Needs Replacement'
      ? a.condition
      : 'Good';
  const validStatus =
    a.status === 'Active' ||
    a.status === 'In Repair' ||
    a.status === 'Transferred' ||
    a.status === 'Missing' ||
    a.status === 'Disposed'
      ? a.status
      : 'Active';
  return stripUndefined({
    id: String(a.id || '').slice(0, 128),
    assetNo: String(a.assetNo || 'AST-001').slice(0, 40) || 'AST-001',
    name: String(a.name || 'Asset').slice(0, 140) || 'Asset',
    category: String(a.category || 'General').slice(0, 80) || 'General',
    qty: nonNegNum(a.qty, 0),
    purchaseDate: String(a.purchaseDate || '').slice(0, 20),
    purchasePrice: nonNegNum(a.purchasePrice, 0),
    ...(a.supplier ? { supplier: String(a.supplier).slice(0, 120) } : {}),
    ...(a.serialNo ? { serialNo: String(a.serialNo).slice(0, 120) } : {}),
    ...(a.warranty ? { warranty: String(a.warranty).slice(0, 120) } : {}),
    location: String(a.location || 'Hostel').slice(0, 120) || 'Hostel',
    condition: validCond,
    status: validStatus,
    ...(typeof a.photo === 'string' && a.photo.length <= 65000 ? { photo: a.photo } : {}),
    ...(a.receiptNote ? { receiptNote: String(a.receiptNote).slice(0, 300) } : {}),
    ...(Array.isArray(a.history) ? { history: a.history.slice(-50) } : {}),
  });
}

function sanitizeAwardCategoryForCloud(c: AwardCategory): Record<string, unknown> {
  const validDesign =
    c.cardDesign === 'crystal' ||
    c.cardDesign === 'velvet' ||
    c.cardDesign === 'executive' ||
    c.cardDesign === 'custom'
      ? c.cardDesign
      : undefined;
  const validLayout =
    c.customTemplateLayout === 'left' ||
    c.customTemplateLayout === 'center' ||
    c.customTemplateLayout === 'right'
      ? c.customTemplateLayout
      : undefined;
  const cleanBg =
    typeof c.customTemplateBg === 'string' &&
    c.customTemplateBg.length > 0 &&
    c.customTemplateBg.length <= 65000
      ? c.customTemplateBg
      : undefined;

  return stripUndefined({
    id: String(c.id || '').slice(0, 128),
    title: String(c.title || 'Award Category').slice(0, 120) || 'Award Category',
    ...(c.description ? { description: String(c.description).slice(0, 300) } : {}),
    ...(c.icon ? { icon: String(c.icon).slice(0, 16) } : {}),
    active: Boolean(c.active),
    ...(typeof c.order === 'number' && Number.isFinite(c.order) && c.order >= 0
      ? { order: c.order }
      : {}),
    ...(validDesign ? { cardDesign: validDesign } : {}),
    ...(cleanBg ? { customTemplateBg: cleanBg } : {}),
    ...(validLayout ? { customTemplateLayout: validLayout } : {}),
  });
}

function sanitizeAwardNomineeForCloud(n: AwardNominee): Record<string, unknown> {
  const cleanPhoto =
    typeof n.photo === 'string' && n.photo.length > 0 && n.photo.length <= 65000
      ? n.photo
      : undefined;
  return stripUndefined({
    id: String(n.id || '').slice(0, 128),
    name: String(n.name || 'Resident').slice(0, 140) || 'Resident',
    ...(n.preferredName ? { preferredName: String(n.preferredName).slice(0, 80) } : {}),
    un: String(n.un || 'TNC').slice(0, 32) || 'TNC',
    ...(n.roomName ? { roomName: String(n.roomName).slice(0, 80) } : {}),
    ...(cleanPhoto ? { photo: cleanPhoto } : {}),
    semestersStayed: nonNegNum(n.semestersStayed, 1),
    qualified: Boolean(n.qualified),
    active: Boolean(n.active),
    updatedAt: String(n.updatedAt || new Date().toISOString()).slice(0, 40),
  });
}

function sanitizeAwardWinnerForCloud(w: AwardWinner): Record<string, unknown> {
  const cleanPhoto =
    typeof w.nomineePhoto === 'string' &&
    w.nomineePhoto.length > 0 &&
    w.nomineePhoto.length <= 65000
      ? w.nomineePhoto
      : undefined;
  const pct = Math.max(0, Math.min(100, Math.round(Number(w.votePercent) || 0)));
  return stripUndefined({
    id: String(w.id || '').slice(0, 128),
    categoryId: String(w.categoryId || '').slice(0, 128),
    categoryTitle: String(w.categoryTitle || 'Hostel Award').slice(0, 120) || 'Hostel Award',
    ...(w.categoryIcon ? { categoryIcon: String(w.categoryIcon).slice(0, 16) } : {}),
    nomineeSid: String(w.nomineeSid || '').slice(0, 32),
    nomineeName: String(w.nomineeName || 'Resident').slice(0, 140) || 'Resident',
    ...(w.nomineeRoom ? { nomineeRoom: String(w.nomineeRoom).slice(0, 80) } : {}),
    ...(cleanPhoto ? { nomineePhoto: cleanPhoto } : {}),
    voteCount: nonNegNum(w.voteCount, 0),
    votePercent: pct,
    totalCategoryVotes: nonNegNum(w.totalCategoryVotes, 0),
    congratsMessage:
      String(w.congratsMessage || 'Congratulations on your TNCTY Hostel Award!').slice(0, 1000) ||
      'Congratulations!',
    ...(typeof w.prizeMessage === 'string' && w.prizeMessage.trim()
      ? { prizeMessage: w.prizeMessage.trim().slice(0, 600) }
      : {}),
    ...(w.semesterLabel ? { semesterLabel: String(w.semesterLabel).slice(0, 80) } : {}),
    publishedAt: String(w.publishedAt || new Date().toISOString()).slice(0, 40),
    publishedBy: String(w.publishedBy || 'Administrator').slice(0, 120) || 'Administrator',
  });
}

function sanitizeAwardVoteForCloud(v: AwardVote): Record<string, unknown> {
  return stripUndefined({
    id: String(v.id || '').slice(0, 128),
    categoryId: String(v.categoryId || '').slice(0, 128),
    voterSid: String(v.voterSid || '').slice(0, 32),
    ...(v.voterUid ? { voterUid: String(v.voterUid).slice(0, 128) } : {}),
    ...(v.voterEmail ? { voterEmail: String(v.voterEmail).toLowerCase().slice(0, 200) } : {}),
    ...(v.voterName ? { voterName: String(v.voterName).slice(0, 140) } : {}),
    nomineeSid: String(v.nomineeSid || '').slice(0, 32),
    nomineeName: String(v.nomineeName || 'Nominee').slice(0, 140) || 'Nominee',
    ...(v.nomineeRoom ? { nomineeRoom: String(v.nomineeRoom).slice(0, 80) } : {}),
    ...(v.reason ? { reason: String(v.reason).slice(0, 500) } : {}),
    createdAt: String(v.createdAt || new Date().toISOString()).slice(0, 40),
    ...(v.updatedAt ? { updatedAt: String(v.updatedAt).slice(0, 40) } : {}),
  });
}

function sanitizeServiceReviewForCloud(r: ServiceReview): Record<string, unknown> {
  const clampRating = (val: unknown): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return 3;
    return Math.max(1, Math.min(5, Math.round(n)));
  };
  const score = Math.max(1, Math.min(5, Number(r.overallScore) || 3));
  const suggestions =
    String(r.improvementSuggestions || '').trim().slice(0, 2000) ||
    'Keep improving TNCTY Hostel services.';
  return stripUndefined({
    id: String(r.id || '').slice(0, 128),
    sid: String(r.sid || '').slice(0, 32),
    ...(r.ownerUid ? { ownerUid: String(r.ownerUid).slice(0, 128) } : {}),
    ...(r.ownerEmail ? { ownerEmail: String(r.ownerEmail).toLowerCase().slice(0, 200) } : {}),
    ...(r.residentName ? { residentName: String(r.residentName).slice(0, 140) } : {}),
    ...(r.roomName ? { roomName: String(r.roomName).slice(0, 80) } : {}),
    ...(typeof r.academicYear === 'number' && r.academicYear >= 0
      ? { academicYear: r.academicYear }
      : {}),
    ...(r.semesterLabel ? { semesterLabel: String(r.semesterLabel).slice(0, 80) } : {}),
    ratings: {
      wifi: clampRating(r.ratings?.wifi),
      cleanliness: clampRating(r.ratings?.cleanliness),
      security: clampRating(r.ratings?.security),
      powerWater: clampRating(r.ratings?.powerWater),
      studyEnvironment: clampRating(r.ratings?.studyEnvironment),
      managementSupport: clampRating(r.ratings?.managementSupport),
      facilities: clampRating(r.ratings?.facilities),
      community: clampRating(r.ratings?.community),
    },
    overallScore: score,
    ...(r.highlightText ? { highlightText: String(r.highlightText).slice(0, 1000) } : {}),
    improvementSuggestions: suggestions,
    wouldRecommend: r.wouldRecommend || 'Definitely',
    isAnonymous: Boolean(r.isAnonymous),
    ...(r.adminStatus ? { adminStatus: r.adminStatus } : {}),
    ...(r.adminNotes ? { adminNotes: String(r.adminNotes).slice(0, 500) } : {}),
    createdAt: String(r.createdAt || new Date().toISOString()).slice(0, 40),
    ...(r.updatedAt ? { updatedAt: String(r.updatedAt).slice(0, 40) } : {}),
  });
}

function sanitizeSecurityForCloud(
  sec: HostelState['security'] | Record<string, unknown>,
  now = new Date().toISOString()
): Record<string, unknown> {
  const s = sec as Record<string, unknown>;
  const autoLockRaw = Number(s.autoLockMinutes);
  const autoLockMinutes =
    Number.isFinite(autoLockRaw) && autoLockRaw >= 0 && autoLockRaw <= 120
      ? Math.round(autoLockRaw)
      : 15;
  return stripUndefined({
    totpEnabled: Boolean(s.totpEnabled),
    ...(typeof s.totpSecret === 'string' && s.totpSecret
      ? { totpSecret: s.totpSecret.slice(0, 128) }
      : {}),
    ...(typeof s.lastTotpStep === 'number' && Number.isFinite(s.lastTotpStep) && s.lastTotpStep >= 0
      ? { lastTotpStep: s.lastTotpStep }
      : {}),
    factor3Enabled: Boolean(s.factor3Enabled),
    ...(typeof s.factor3Hash === 'string' && s.factor3Hash
      ? { factor3Hash: s.factor3Hash.slice(0, 200) }
      : {}),
    ...(Array.isArray(s.recoveryCodeHashes)
      ? {
          recoveryCodeHashes: s.recoveryCodeHashes
            .map((h) => String(h ?? '').slice(0, 200))
            .filter(Boolean)
            .slice(0, 12),
        }
      : {}),
    autoLockMinutes,
    updatedAt: String(s.updatedAt || now).slice(0, 40),
  });
}

function sanitizeRoomForCloud(r: Room): Record<string, unknown> {
  const capNum = Number(r.cap);
  return stripUndefined({
    id: String(r.id || '').slice(0, 128),
    name: String(r.name || 'Room').trim().slice(0, 80) || 'Room',
    cap: Number.isFinite(capNum) ? Math.max(1, Math.min(20, Math.round(capNum))) : 1,
    type: r.type === 'Shared' ? 'Shared' : 'Single',
  });
}

function sanitizeDamageForCloud(
  d: DamageCharge,
  studentsById?: Map<string, Resident>
): Record<string, unknown> {
  const enriched = studentsById ? enrichOwner(d, studentsById) : d;
  const amtNum = Number(enriched.amt);
  return stripUndefined({
    id: String(enriched.id || '').slice(0, 128),
    sid: String(enriched.sid || '').slice(0, 128),
    ...(enriched.ownerUid ? { ownerUid: String(enriched.ownerUid).slice(0, 128) } : {}),
    ...(enriched.ownerEmail
      ? { ownerEmail: String(enriched.ownerEmail).toLowerCase().slice(0, 200) }
      : {}),
    date: String(enriched.date || '').slice(0, 20),
    desc: String(enriched.desc || 'Damage charge').trim().slice(0, 400) || 'Damage charge',
    amt: Number.isFinite(amtNum) && amtNum > 0 ? Math.round(amtNum * 100) / 100 : 1,
    ...(typeof enriched.evidenceNote === 'string'
      ? { evidenceNote: enriched.evidenceNote.slice(0, 500) }
      : {}),
    ...(enriched.journalId ? { journalId: String(enriched.journalId).slice(0, 128) } : {}),
    recordedBy: String(enriched.recordedBy || 'Administrator').slice(0, 80),
  });
}

function sanitizeExpenseForCloud(e: Expense): Record<string, unknown> {
  const amtNum = Number(e.amt);
  const cleanRev =
    e.rev && typeof e.rev === 'object'
      ? stripUndefined({
          date: String(e.rev.date || '').slice(0, 20),
          why: String(e.rev.why || '').slice(0, 300),
          by: String(e.rev.by || 'Administrator').slice(0, 80),
        })
      : undefined;
  return stripUndefined({
    id: String(e.id || '').slice(0, 128),
    date: String(e.date || '').slice(0, 20),
    cat: String(e.cat || 'Other').trim().slice(0, 80) || 'Other',
    desc: String(e.desc || 'Expense').trim().slice(0, 400) || 'Expense',
    amt: Number.isFinite(amtNum) && amtNum > 0 ? Math.round(amtNum * 100) / 100 : 1,
    method: String(e.method || 'Cash').slice(0, 60),
    ...(typeof e.ref === 'string' ? { ref: e.ref.slice(0, 120) } : {}),
    by: String(e.by || 'Administrator').slice(0, 80),
    ...(e.journalId ? { journalId: String(e.journalId).slice(0, 128) } : {}),
    ...(cleanRev ? { rev: cleanRev } : {}),
  });
}

function sanitizeStayForCloud(h: HolidayStay): Record<string, unknown> {
  return stripUndefined({
    id: String(h.id || '').slice(0, 128),
    ref: String(h.ref || 'HOL-001').trim().slice(0, 40) || 'HOL-001',
    name: String(h.name || 'Guest').trim().slice(0, 140) || 'Guest',
    phone: String(h.phone || '').slice(0, 40),
    ...(typeof h.idt === 'string' ? { idt: h.idt.slice(0, 60) } : {}),
    ...(typeof h.idn === 'string' ? { idn: h.idn.slice(0, 80) } : {}),
    ...(typeof h.stayType === 'string' ? { stayType: h.stayType.slice(0, 60) } : {}),
    ...(typeof h.charging === 'string' ? { charging: h.charging.slice(0, 40) } : {}),
    arr: String(h.arr || '').slice(0, 20),
    dep: String(h.dep || '').slice(0, 20),
    room: String(h.room || '').slice(0, 128),
    acc: nonNegNum(h.acc, 0),
    depo: nonNegNum(h.depo, 0),
    ...(typeof h.wr === 'string' ? { wr: h.wr.slice(0, 300) } : {}),
    method: String(h.method || 'Cash').slice(0, 60),
    ...(typeof h.out === 'string' ? { out: h.out.slice(0, 20) } : {}),
    ...(typeof h.ded === 'number' && Number.isFinite(h.ded) && h.ded >= 0
      ? { ded: h.ded }
      : {}),
    ...(typeof h.dedWhy === 'string' ? { dedWhy: h.dedWhy.slice(0, 300) } : {}),
    ...(typeof h.refunded === 'number' && Number.isFinite(h.refunded) && h.refunded >= 0
      ? { refunded: h.refunded }
      : {}),
    ...(typeof h.inspectionNote === 'string'
      ? { inspectionNote: h.inspectionNote.slice(0, 500) }
      : {}),
  });
}

function sanitizeReconForCloud(r: ReconciliationRecord): Record<string, unknown> {
  const disc = Number(r.discrepancy);
  return stripUndefined({
    id: String(r.id || '').slice(0, 128),
    date: String(r.date || '').slice(0, 20),
    periodLabel: String(r.periodLabel || '').slice(0, 120),
    totalDebits: nonNegNum(r.totalDebits, 0),
    totalCredits: nonNegNum(r.totalCredits, 0),
    discrepancy: Number.isFinite(disc) ? disc : 0,
    status: r.status === 'Discrepancy Found' ? 'Discrepancy Found' : 'Balanced',
    signedBy: String(r.signedBy || 'Administrator').slice(0, 120),
    ...(typeof r.notes === 'string' ? { notes: r.notes.slice(0, 1000) } : {}),
  });
}

function sanitizeRequestForCloud(
  r: ChangeRequest,
  studentsById?: Map<string, Resident>
): Record<string, unknown> {
  const enriched = studentsById ? enrichOwner(r, studentsById) : r;
  const st =
    enriched.st === 'Done' || enriched.st === 'Declined' ? enriched.st : 'Open';
  return stripUndefined({
    id: String(enriched.id || '').slice(0, 128),
    sid: String(enriched.sid || '').slice(0, 128),
    ...(enriched.ownerUid ? { ownerUid: String(enriched.ownerUid).slice(0, 128) } : {}),
    ...(enriched.ownerEmail
      ? { ownerEmail: String(enriched.ownerEmail).toLowerCase().slice(0, 200) }
      : {}),
    sec: String(enriched.sec || 'General').trim().slice(0, 80) || 'General',
    text: String(enriched.text || 'Update request').trim().slice(0, 1000) || 'Update request',
    date: String(enriched.date || '').slice(0, 20),
    st,
    ...(typeof enriched.note === 'string' ? { note: enriched.note.slice(0, 500) } : {}),
  });
}

function sanitizeAppForCloud(a: ApplicationRecord): Record<string, unknown> {
  return stripUndefined({
    id: String(a.id || '').slice(0, 128),
    name: String(a.name || 'Applicant').trim().slice(0, 140) || 'Applicant',
    phone: String(a.phone || '').slice(0, 40),
    ...(typeof a.email === 'string' ? { email: a.email.toLowerCase().slice(0, 200) } : {}),
    cat: a.cat === 'Non-student resident' ? 'Non-student resident' : 'Student',
    ...(typeof a.notes === 'string' ? { notes: a.notes.slice(0, 1000) } : {}),
    date: String(a.date || '').slice(0, 20),
    st: String(a.st || 'New').slice(0, 60),
    ...(typeof a.reason === 'string' ? { reason: a.reason.slice(0, 400) } : {}),
    ...(typeof a.referralCode === 'string' && a.referralCode.trim()
      ? { referralCode: a.referralCode.trim().toUpperCase().slice(0, 24) }
      : {}),
    ...(typeof a.referredBySid === 'string' && a.referredBySid.trim()
      ? { referredBySid: a.referredBySid.trim().slice(0, 128) }
      : {}),
    ...(typeof a.referredByName === 'string' && a.referredByName.trim()
      ? { referredByName: a.referredByName.trim().slice(0, 120) }
      : {}),
    ...(a.roomPref === 'Single' ||
    a.roomPref === 'Shared' ||
    a.roomPref === 'Monthly' ||
    a.roomPref === 'Waitlist'
      ? { roomPref: a.roomPref }
      : {}),
    ...(typeof a.moveInTerm === 'string' && a.moveInTerm.trim()
      ? { moveInTerm: a.moveInTerm.trim().slice(0, 80) }
      : {}),
    ...(a.source === 'admin' || a.source === 'showcase' ? { source: a.source } : {}),
  });
}

function sanitizeGreetingForCloud(g: GreetingMessage): Record<string, unknown> {
  const validPeriod =
    g.period === 'morning' || g.period === 'afternoon' || g.period === 'evening'
      ? g.period
      : 'any';
  const validTarget =
    g.targetGroup === 'all' ||
    g.targetGroup === 'undergraduate' ||
    g.targetGroup === 'postgraduate' ||
    g.targetGroup === 'staff'
      ? g.targetGroup
      : undefined;
  return stripUndefined({
    id: String(g.id || '').slice(0, 128),
    text: String(g.text || 'Welcome').trim().slice(0, 600) || 'Welcome',
    category: String(g.category || 'Daily').trim().slice(0, 60) || 'Daily',
    language: String(g.language || 'English').trim().slice(0, 40) || 'English',
    period: validPeriod,
    ...(typeof g.academicYear === 'number' &&
    Number.isFinite(g.academicYear) &&
    g.academicYear >= 0
      ? { academicYear: g.academicYear }
      : {}),
    ...(validTarget ? { targetGroup: validTarget } : {}),
    ...(typeof g.attribution === 'string' ? { attribution: g.attribution.slice(0, 160) } : {}),
    enabled: Boolean(g.enabled),
    ...(typeof g.isCampaign === 'boolean' ? { isCampaign: g.isCampaign } : {}),
    ...(typeof g.scheduledStart === 'string'
      ? { scheduledStart: g.scheduledStart.slice(0, 20) }
      : {}),
    ...(typeof g.scheduledEnd === 'string'
      ? { scheduledEnd: g.scheduledEnd.slice(0, 20) }
      : {}),
    ...(typeof g.custom === 'boolean' ? { custom: g.custom } : {}),
  });
}

function sanitizeConsumableForCloud(c: ConsumableItem): Record<string, unknown> {
  return stripUndefined({
    id: String(c.id || '').slice(0, 128),
    name: String(c.name || 'Item').trim().slice(0, 120) || 'Item',
    category: String(c.category || 'Supplies').trim().slice(0, 80) || 'Supplies',
    unit: String(c.unit || 'units').trim().slice(0, 40) || 'units',
    openingStock: nonNegNum(c.openingStock, 0),
    currentStock: nonNegNum(c.currentStock, 0),
    reorderThreshold: nonNegNum(c.reorderThreshold, 0),
    updatedAt: String(c.updatedAt || new Date().toISOString()).slice(0, 40),
  });
}

function sanitizeStockMovementForCloud(sm: StockMovement): Record<string, unknown> {
  const validType =
    sm.type === 'Purchase' ||
    sm.type === 'Received' ||
    sm.type === 'Issued' ||
    sm.type === 'Adjustment'
      ? sm.type
      : 'Adjustment';
  const delta = Number(sm.qtyDelta);
  return stripUndefined({
    id: String(sm.id || '').slice(0, 128),
    consumableId: String(sm.consumableId || '').slice(0, 128),
    itemName: String(sm.itemName || 'Item').trim().slice(0, 120) || 'Item',
    date: String(sm.date || '').slice(0, 20),
    type: validType,
    qtyDelta: Number.isFinite(delta) ? delta : 0,
    balanceAfter: nonNegNum(sm.balanceAfter, 0),
    note: String(sm.note || '').slice(0, 400),
    recordedBy: String(sm.recordedBy || 'Administrator').slice(0, 80),
  });
}

function sanitizeMaintenanceTaskForCloud(
  m: MaintenanceTask,
  studentsById?: Map<string, Resident>
): Record<string, unknown> {
  const enriched = m.sid && studentsById ? enrichOwner({ ...m, sid: m.sid }, studentsById) : m;
  const validPriority =
    enriched.priority === 'Low' ||
    enriched.priority === 'Medium' ||
    enriched.priority === 'High' ||
    enriched.priority === 'Urgent'
      ? enriched.priority
      : 'Medium';
  const validStatus =
    enriched.status === 'Open' ||
    enriched.status === 'In Progress' ||
    enriched.status === 'Completed' ||
    enriched.status === 'Deferred'
      ? enriched.status
      : 'Open';
  return stripUndefined({
    id: String(enriched.id || '').slice(0, 128),
    title: String(enriched.title || 'Maintenance').trim().slice(0, 160) || 'Maintenance',
    category: String(enriched.category || 'General').trim().slice(0, 80) || 'General',
    ...(enriched.roomId ? { roomId: String(enriched.roomId).slice(0, 128) } : {}),
    ...(enriched.sid ? { sid: String(enriched.sid).slice(0, 128) } : {}),
    ...(enriched.ownerUid ? { ownerUid: String(enriched.ownerUid).slice(0, 128) } : {}),
    ...(enriched.ownerEmail
      ? { ownerEmail: String(enriched.ownerEmail).toLowerCase().slice(0, 200) }
      : {}),
    reportedBy: enriched.reportedBy === 'resident' ? 'resident' : 'admin',
    priority: validPriority,
    status: validStatus,
    description:
      String(enriched.description || 'Maintenance issue').trim().slice(0, 1000) ||
      'Maintenance issue',
    ...(typeof enriched.resolutionNote === 'string'
      ? { resolutionNote: enriched.resolutionNote.slice(0, 600) }
      : {}),
    ...(typeof enriched.wearAndTear === 'boolean' ? { wearAndTear: enriched.wearAndTear } : {}),
    ...(enriched.inspectionId
      ? { inspectionId: String(enriched.inspectionId).slice(0, 128) }
      : {}),
    createdAt: String(enriched.createdAt || new Date().toISOString()).slice(0, 40),
    updatedAt: String(enriched.updatedAt || new Date().toISOString()).slice(0, 40),
  });
}

function sanitizeHostelEventForCloud(ev: HostelEvent): Record<string, unknown> {
  return stripUndefined({
    id: String(ev.id || '').slice(0, 128),
    title: String(ev.title || 'Event').trim().slice(0, 180) || 'Event',
    category: String(ev.category || 'Other').trim().slice(0, 60) || 'Other',
    date: String(ev.date || '').slice(0, 20),
    ...(typeof ev.endDate === 'string' ? { endDate: ev.endDate.slice(0, 20) } : {}),
    ...(typeof ev.startTime === 'string' ? { startTime: ev.startTime.slice(0, 16) } : {}),
    ...(typeof ev.endTime === 'string' ? { endTime: ev.endTime.slice(0, 16) } : {}),
    ...(typeof ev.location === 'string' ? { location: ev.location.slice(0, 120) } : {}),
    ...(typeof ev.description === 'string' ? { description: ev.description.slice(0, 1000) } : {}),
    ...(typeof ev.academicYear === 'number' &&
    Number.isFinite(ev.academicYear) &&
    ev.academicYear >= 0
      ? { academicYear: ev.academicYear }
      : {}),
    createdBy: String(ev.createdBy || 'Administrator').slice(0, 80),
    updatedAt: String(ev.updatedAt || new Date().toISOString()).slice(0, 40),
  });
}

function sanitizeNotificationForCloud(
  n: AppNotification,
  studentsById?: Map<string, Resident>
): Record<string, unknown> {
  const enriched =
    n.recipientRole === 'resident' && n.sid && studentsById
      ? enrichOwner({ ...n, sid: n.sid }, studentsById)
      : n;
  return stripUndefined({
    id: String(enriched.id || '').slice(0, 128),
    recipientRole: enriched.recipientRole === 'resident' ? 'resident' : 'admin',
    ...(enriched.sid ? { sid: String(enriched.sid).slice(0, 128) } : {}),
    ...(enriched.ownerUid ? { ownerUid: String(enriched.ownerUid).slice(0, 128) } : {}),
    ...(enriched.ownerEmail
      ? { ownerEmail: String(enriched.ownerEmail).toLowerCase().slice(0, 200) }
      : {}),
    title: String(enriched.title || 'Notification').trim().slice(0, 200) || 'Notification',
    body: String(enriched.body ?? '').slice(0, 600),
    category: String(enriched.category || 'System').trim().slice(0, 40) || 'System',
    ...(enriched.linkTab ? { linkTab: String(enriched.linkTab).slice(0, 40) } : {}),
    read: Boolean(enriched.read),
    createdAt: String(enriched.createdAt || new Date().toISOString()).slice(0, 40),
    dedupeKey: String(enriched.dedupeKey || enriched.id || 'notif').slice(0, 180) || 'notif',
  });
}

function sanitizePortalMessageForCloud(
  m: PortalMessage,
  studentsById?: Map<string, Resident>
): Record<string, unknown> {
  const isBroadcast = m.recipientRole === 'all_residents';
  const enriched =
    !isBroadcast && m.sid && studentsById
      ? enrichOwner({ ...m, sid: m.sid }, studentsById)
      : m;
  const validSenderRole = m.senderRole === 'resident' ? 'resident' : 'admin';
  const validRecipientRole =
    m.recipientRole === 'admin' || m.recipientRole === 'all_residents'
      ? m.recipientRole
      : 'resident';
  const validKind =
    m.kind === 'update' || m.kind === 'announcement' ? m.kind : 'message';
  const cleanThreadId =
    String(m.threadId || m.id || 'thread_general')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 128) || 'thread_general';
  return stripUndefined({
    id: String(m.id || '').slice(0, 128),
    threadId: cleanThreadId,
    senderRole: validSenderRole,
    senderName: String(m.senderName || (validSenderRole === 'admin' ? 'Administrator' : 'Resident'))
      .trim()
      .slice(0, 140) || 'Administrator',
    ...(m.senderSid ? { senderSid: String(m.senderSid).slice(0, 32) } : {}),
    ...(m.senderUid ? { senderUid: String(m.senderUid).slice(0, 128) } : {}),
    recipientRole: validRecipientRole,
    ...(!isBroadcast && enriched.sid ? { sid: String(enriched.sid).slice(0, 128) } : {}),
    ...(!isBroadcast && enriched.ownerUid
      ? { ownerUid: String(enriched.ownerUid).slice(0, 128) }
      : {}),
    ...(!isBroadcast && enriched.ownerEmail
      ? { ownerEmail: String(enriched.ownerEmail).toLowerCase().slice(0, 200) }
      : {}),
    kind: validKind,
    ...(m.topic ? { topic: String(m.topic).trim().slice(0, 60) } : {}),
    subject: String(m.subject || 'Message').trim().slice(0, 180) || 'Message',
    body: String(m.body || '').trim().slice(0, 2000) || '(No content)',
    readByAdmin: Boolean(m.readByAdmin),
    readByResident: Boolean(m.readByResident),
    createdAt: String(m.createdAt || new Date().toISOString()).slice(0, 40),
  });
}

function sanitizePlannerItemForCloud(
  item: PlannerItem,
  fallbackUid?: string,
  fallbackEmail?: string
): Record<string, unknown> {
  const validKind =
    item.kind === 'Note' ||
    item.kind === 'To-Do' ||
    item.kind === 'Assignment' ||
    item.kind === 'Exam' ||
    item.kind === 'Study Schedule' ||
    item.kind === 'Personal Reminder'
      ? item.kind
      : 'To-Do';
  const validRecurring =
    item.recurring === 'daily' || item.recurring === 'weekly' || item.recurring === 'monthly'
      ? item.recurring
      : 'none';
  const ownerUid = String(item.ownerUid || fallbackUid || '').slice(0, 128);
  const ownerEmail = item.ownerEmail
    ? String(item.ownerEmail).toLowerCase().slice(0, 200)
    : fallbackEmail
      ? fallbackEmail.toLowerCase().slice(0, 200)
      : undefined;
  return stripUndefined({
    id: String(item.id || '').slice(0, 128),
    ownerUid,
    ...(ownerEmail ? { ownerEmail } : {}),
    sid: String(item.sid || '').slice(0, 128),
    kind: validKind,
    title: String(item.title || 'Planner item').trim().slice(0, 200) || 'Planner item',
    ...(typeof item.details === 'string' ? { details: item.details.slice(0, 2000) } : {}),
    date: String(item.date || '').slice(0, 20),
    ...(typeof item.time === 'string' ? { time: item.time.slice(0, 16) } : {}),
    recurring: validRecurring,
    completed: Boolean(item.completed),
    reminderEnabled: Boolean(item.reminderEnabled),
    createdAt: String(item.createdAt || new Date().toISOString()).slice(0, 40),
    updatedAt: String(item.updatedAt || new Date().toISOString()).slice(0, 40),
  });
}

function sanitizeSlideForCloud(s: BannerSlide): Record<string, unknown> {
  const image = String(s.image || '').trim();
  const safeImage = image.length <= 120000 ? image : image.slice(0, 120000);
  return stripUndefined({
    id: String(s.id || '').slice(0, 128),
    ...(s.title ? { title: String(s.title).trim().slice(0, 80) } : {}),
    ...(s.subtitle ? { subtitle: String(s.subtitle).trim().slice(0, 160) } : {}),
    ...(s.badge ? { badge: String(s.badge).trim().slice(0, 32) } : {}),
    image: safeImage,
    ...(s.ctaLabel ? { ctaLabel: String(s.ctaLabel).trim().slice(0, 32) } : {}),
    ...(s.ctaTab ? { ctaTab: String(s.ctaTab).trim().slice(0, 32) } : {}),
    active: Boolean(s.active),
    order: nonNegNum(s.order, 0),
    updatedAt: String(s.updatedAt || new Date().toISOString()).slice(0, 40),
  });
}

function labelForEntity(path: string, docId: string, data?: Record<string, unknown>): string {
  if (path === 'config') return 'Hostel settings & terms';
  if (path === 'meta') return 'Semester archives & rate history';
  if (path === 'security') return 'Admin verification settings';
  if (path === 'rooms') return `Room: ${String(data?.name || docId)}`;
  if (path === 'residents') {
    const n = data?.name ? String(data.name) : docId;
    const un = data?.un ? ` (${String(data.un)})` : '';
    return `Resident: ${n}${un}`;
  }
  if (path === 'pendingPayments') return `Pending payment: ${String(data?.ref || docId)}`;
  if (path === 'payments') return `Receipt: ${String(data?.rc || docId)}`;
  if (path === 'damages') return `Damage charge: ${String(data?.desc || docId)}`;
  if (path === 'expenses') return `Expense: ${String(data?.desc || docId)}`;
  if (path === 'stays') return `Short stay: ${String(data?.ref || docId)}`;
  if (path === 'requests') return `Change request: ${String(data?.sec || docId)}`;
  if (path === 'applications') return `Application: ${String(data?.name || docId)}`;
  if (path === 'registrations') return `Registration: ${String(data?.name || docId)}`;
  if (path === 'greetings') return `Greeting: ${String(data?.category || docId)}`;
  if (path === 'inventoryTemplates') return `Inventory template: ${String(data?.name || docId)}`;
  if (path === 'inventoryInspections') return `Room inspection: ${String(data?.type || docId)}`;
  if (path === 'assets') return `Asset: ${String(data?.name || docId)}`;
  if (path === 'consumables') return `Consumable: ${String(data?.name || docId)}`;
  if (path === 'stockMovements') return `Stock movement: ${String(data?.itemName || docId)}`;
  if (path === 'maintenanceTasks') return `Maintenance: ${String(data?.title || docId)}`;
  if (path === 'hostelEvents') return `Official event: ${String(data?.title || docId)}`;
  if (path === 'notifications') return `Notification: ${String(data?.title || docId)}`;
  if (path === 'portalMessages') return `Inbox message: ${String(data?.subject || docId)}`;
  if (path === 'plannerItems') return `Planner item: ${String(data?.title || docId)}`;
  if (path === 'awardCategories') return `Award category: ${String(data?.title || docId)}`;
  if (path === 'awardNominees') return `Award nominee: ${String(data?.name || docId)}`;
  if (path === 'awardVotes') return `Award vote: ${String(data?.nomineeName || docId)}`;
  if (path === 'awardWinners') return `Award winner: ${String(data?.nomineeName || docId)}`;
  if (path === 'serviceReviews') return `Service review: ${String(data?.residentName || docId)}`;
  if (path === 'slides') return `Banner slide: ${String(data?.title || docId)}`;
  return `${path}/${docId}`;
}

function updateBaselineFromPull(
  state: HostelState,
  isAdmin: boolean,
  user: User,
  cfgDoc: Record<string, unknown> | null,
  securityDoc: Record<string, unknown> | null,
  pendingKeysToSkip: Set<string>
): void {
  const baseline: CloudBaselineMap = isAdmin ? {} : { ...loadCloudBaseline() };

  const put = (path: string, id: string, raw: Record<string, unknown>) => {
    const key = docBaselineKey(path, id);
    if (pendingKeysToSkip.has(key)) return;
    const norm = normalizeComparable(raw);
    if (norm) baseline[key] = norm;
  };

  if (cfgDoc) put('config', 'hostel', cfgDoc);
  state.rooms.forEach((r) => put('rooms', r.id, { ...r }));
  state.students.forEach((s) => put('residents', s.id, sanitizeResidentForCloud(s)));
  state.pays.forEach((p) => put('payments', p.id, { ...p }));
  state.pend.forEach((p) => put('pendingPayments', p.id, { ...p }));
  state.dmg.forEach((d) => put('damages', d.id, { ...d }));
  state.req.forEach((r) => put('requests', r.id, { ...r }));
  (state.greetings || []).forEach((g) => put('greetings', g.id, { ...g }));
  (state.hostelEvents || []).forEach((ev) => put('hostelEvents', ev.id, { ...ev }));
  (state.awardCategories || []).forEach((c) =>
    put('awardCategories', c.id, sanitizeAwardCategoryForCloud(c))
  );
  (state.slides || []).forEach((sl) =>
    put('slides', sl.id, sanitizeSlideForCloud(sl))
  );
  (state.inventoryTemplates || []).forEach((t) =>
    put('inventoryTemplates', t.id, sanitizeTemplateForCloud(t))
  );
  (state.inventoryInspections || []).forEach((insp) =>
    put('inventoryInspections', insp.id, sanitizeInspectionForCloud(insp))
  );
  (state.maintenanceTasks || []).forEach((m) =>
    put('maintenanceTasks', m.id, { ...m })
  );

  if (isAdmin) {
    put('meta', 'state', {
      rateHistory: state.rateHistory,
      sems: state.sems,
      rem: state.rem,
    });
    if (securityDoc) put('security', user.uid, securityDoc);
    state.exp.forEach((e) => put('expenses', e.id, { ...e }));
    state.stays.forEach((h) => put('stays', h.id, { ...h }));
    state.journal.forEach((j) => put('journal', j.id, { ...j }));
    state.reconciliations.forEach((r) => put('reconciliations', r.id, { ...r }));
    state.apps.forEach((a) => put('applications', a.id, { ...a }));
    state.regs.forEach((r) => put('registrations', r.id, sanitizeRegForCloud(r)));
    (state.assets || []).forEach((a) => put('assets', a.id, sanitizeAssetForCloud(a)));
    (state.consumables || []).forEach((c) => put('consumables', c.id, { ...c }));
    (state.stockMovements || []).forEach((sm) => put('stockMovements', sm.id, { ...sm }));
    (state.awardNominees || []).forEach((n) =>
      put('awardNominees', n.id, sanitizeAwardNomineeForCloud(n))
    );
    (state.awardVotes || []).forEach((v) =>
      put('awardVotes', v.id, sanitizeAwardVoteForCloud(v))
    );
    (state.awardWinners || []).forEach((w) =>
      put('awardWinners', w.id, sanitizeAwardWinnerForCloud(w))
    );
    (state.serviceReviews || []).forEach((r) =>
      put('serviceReviews', r.id, sanitizeServiceReviewForCloud(r))
    );
    (state.notifications || [])
      .filter((n) => n.recipientRole === 'admin')
      .forEach((n) => put('notifications', n.id, { ...n }));
    (state.portalMessages || []).forEach((m) =>
      put('portalMessages', m.id, sanitizePortalMessageForCloud(m))
    );
  } else {
    const email = (user.email || '').toLowerCase();
    (state.notifications || [])
      .filter((n) => n.recipientRole === 'resident')
      .forEach((n) => put('notifications', n.id, { ...n }));
    (state.portalMessages || [])
      .filter((m) => m.recipientRole !== 'all_residents')
      .forEach((m) => put('portalMessages', m.id, sanitizePortalMessageForCloud(m)));
    (state.plannerItems || [])
      .filter((p) => p.ownerUid === user.uid)
      .forEach((p) => put('plannerItems', p.id, { ...p }));
    (state.awardVotes || [])
      .filter(
        (v) =>
          v.voterUid === user.uid ||
          (email && v.voterEmail?.toLowerCase() === email)
      )
      .forEach((v) => put('awardVotes', v.id, sanitizeAwardVoteForCloud(v)));
    (state.serviceReviews || [])
      .filter(
        (r) =>
          r.ownerUid === user.uid ||
          (email && r.ownerEmail?.toLowerCase() === email)
      )
      .forEach((r) => put('serviceReviews', r.id, sanitizeServiceReviewForCloud(r)));
  }

  saveCloudBaseline(baseline);
}

/**
 * Pull hostel state from Firestore (admin gets full bounded view; residents get
 * strictly their own records matched by verified email / UID).
 * Preserves local `ah` password hash, local `idimg` images, and any still-queued
 * offline edits so pulling from cloud never wipes un-synced changes.
 */
export async function pullCloudState(
  isAdmin: boolean,
  user: User,
  localState: HostelState
): Promise<{ state: HostelState; hasCloudData: boolean }> {
  return withSyncLock(() => pullCloudStateInternal(isAdmin, user, localState));
}

async function pullCloudStateInternal(
  isAdmin: boolean,
  user: User,
  localState: HostelState
): Promise<{ state: HostelState; hasCloudData: boolean }> {
  const base = seedEmptyState();
  const localImgMap = new Map(
    localState.students.filter((s) => s.idimg).map((s) => [s.id, s.idimg!])
  );
  const pendingQueue = loadSyncQueue();
  const pendingKeys = new Set(
    pendingQueue.map((op) => docBaselineKey(op.path, op.docId))
  );

  // Shared non-PII config & rooms
  let cfgDoc: Record<string, unknown> | null = null;
  try {
    const cSnap = await getDoc(doc(db, 'config', 'hostel'));
    if (cSnap.exists()) cfgDoc = cSnap.data() as Record<string, unknown>;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'config/hostel');
  }

  let rooms: Room[] = localState.rooms;
  try {
    const rSnap = await getDocs(query(collection(db, 'rooms'), limit(200)));
    if (!rSnap.empty) {
      rooms = rSnap.docs.map((d) => d.data() as Room);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'rooms');
  }

  let greetingsList: GreetingMessage[] = localState.greetings || [];
  try {
    const gSnap = await getDocs(query(collection(db, 'greetings'), limit(300)));
    greetingsList = gSnap.docs.map((d) => d.data() as GreetingMessage);
  } catch {
    // Fallback gracefully to local/built-in greetings if offline or rules not yet updated
  }

  let inventoryTemplates: RoomInventoryTemplate[] = localState.inventoryTemplates || [];
  try {
    const tplSnap = await getDocs(query(collection(db, 'inventoryTemplates'), limit(60)));
    if (!tplSnap.empty) {
      inventoryTemplates = tplSnap.docs.map((d) => d.data() as RoomInventoryTemplate);
    }
  } catch {
    // Fallback to local templates if offline or collection rules not yet live
  }

  let hostelEvents: HostelEvent[] = localState.hostelEvents || [];
  try {
    const evSnap = await getDocs(query(collection(db, 'hostelEvents'), limit(200)));
    hostelEvents = evSnap.docs.map((d) => d.data() as HostelEvent);
  } catch {
    // Fallback gracefully to local hostelEvents if offline or rules not yet live
  }

  let awardCategoriesList: AwardCategory[] =
    localState.awardCategories !== undefined
      ? localState.awardCategories
      : base.awardCategories || [];
  try {
    const catSnap = await getDocs(query(collection(db, 'awardCategories'), limit(80)));
    if (!catSnap.empty) {
      awardCategoriesList = catSnap.docs
        .map((d) => d.data() as AwardCategory)
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    }
  } catch {
    // Fallback gracefully to local/default categories if offline or rules not yet live
  }

  let awardNomineesList: AwardNominee[] = localState.awardNominees || [];
  try {
    const nomSnap = await getDocs(query(collection(db, 'awardNominees'), limit(500)));
    if (!nomSnap.empty) {
      awardNomineesList = nomSnap.docs.map((d) => d.data() as AwardNominee);
    }
  } catch {
    // Fallback gracefully to local nominees if offline
  }

  const winnersReleased = Boolean(cfgDoc && cfgDoc.winnersPublished === true);
  let awardWinnersList: AwardWinner[] = isAdmin
    ? localState.awardWinners || []
    : winnersReleased
      ? localState.awardWinners || []
      : [];
  if (isAdmin || winnersReleased) {
    try {
      const winSnap = await getDocs(query(collection(db, 'awardWinners'), limit(120)));
      awardWinnersList = winSnap.docs.map((d) => d.data() as AwardWinner);
    } catch {
      // Fallback gracefully to local winners if offline
    }
  }

  let slidesList: BannerSlide[] = localState.slides || [];
  try {
    const slideSnap = await getDocs(query(collection(db, 'slides'), limit(30)));
    if (!slideSnap.empty) {
      slidesList = slideSnap.docs
        .map((d) => d.data() as BannerSlide)
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    } else if (isAdmin || loadPendingAdminLocalSlides() === null) {
      slidesList = [];
    }
  } catch {
    // Fallback gracefully to local slides if offline or rules not yet live
  }

  if (!isAdmin) {
    const email = (user.email || '').toLowerCase();
    const residentsMap = new Map<string, Resident>();
    try {
      const qByUid = query(
        collection(db, 'residents'),
        where('ownerUid', '==', user.uid),
        limit(10)
      );
      const qByEmail = query(
        collection(db, 'residents'),
        where('email', '==', email),
        limit(10)
      );
      const [s1, s2] = await Promise.all([getDocs(qByUid), getDocs(qByEmail)]);
      [...s1.docs, ...s2.docs].forEach((d) => {
        const res = d.data() as Resident;
        const localRes = localState.students.find((x) => x.id === res.id);
        // Preserve queued local self-service edits if they haven't synced yet
        if (pendingKeys.has(docBaselineKey('residents', res.id)) && localRes) {
          residentsMap.set(res.id, localRes);
        } else {
          residentsMap.set(res.id, {
            ...res,
            idimg: localImgMap.get(res.id) || res.idimg,
          });
        }
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'residents');
    }

    const myResidents = Array.from(residentsMap.values());
    const loadOwned = async <T extends { id: string }>(col: string): Promise<T[]> => {
      try {
        const q1 = query(
          collection(db, col),
          where('ownerUid', '==', user.uid),
          limit(200)
        );
        const q2 = query(
          collection(db, col),
          where('ownerEmail', '==', email),
          limit(200)
        );
        const [a, b] = await Promise.all([getDocs(q1), getDocs(q2)]);
        const m = new Map<string, T>();
        [...a.docs, ...b.docs].forEach((d) => m.set(d.id, d.data() as T));
        return Array.from(m.values());
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, col);
      }
    };

    const loadOwnVotes = async (): Promise<AwardVote[]> => {
      try {
        const q1 = query(
          collection(db, 'awardVotes'),
          where('voterUid', '==', user.uid),
          limit(100)
        );
        const q2 = query(
          collection(db, 'awardVotes'),
          where('voterEmail', '==', email),
          limit(100)
        );
        const [a, b] = await Promise.all([getDocs(q1), getDocs(q2)]);
        const m = new Map<string, AwardVote>();
        [...a.docs, ...b.docs].forEach((d) => m.set(d.id, d.data() as AwardVote));
        return Array.from(m.values());
      } catch {
        return localState.awardVotes || [];
      }
    };

    const loadStrictlyUid = async <T extends { id: string }>(col: string): Promise<T[]> => {
      try {
        const q1 = query(
          collection(db, col),
          where('ownerUid', '==', user.uid),
          limit(300)
        );
        const snap = await getDocs(q1);
        return snap.docs.map((d) => d.data() as T);
      } catch {
        return [];
      }
    };

    const loadResidentNotifications = async (): Promise<AppNotification[]> => {
      try {
        const q1 = query(
          collection(db, 'notifications'),
          where('recipientRole', '==', 'resident'),
          where('ownerUid', '==', user.uid),
          limit(200)
        );
        const q2 = query(
          collection(db, 'notifications'),
          where('recipientRole', '==', 'resident'),
          where('ownerEmail', '==', email),
          limit(200)
        );
        const [a, b] = await Promise.all([getDocs(q1), getDocs(q2)]);
        const m = new Map<string, AppNotification>();
        [...a.docs, ...b.docs].forEach((d) => m.set(d.id, d.data() as AppNotification));
        return Array.from(m.values());
      } catch {
        return (localState.notifications || []).filter(
          (n) => n.recipientRole === 'resident'
        );
      }
    };

    const loadResidentPortalMessages = async (): Promise<PortalMessage[]> => {
      try {
        const owned = await loadOwned<PortalMessage>('portalMessages');
        const qBroadcast = query(
          collection(db, 'portalMessages'),
          where('recipientRole', '==', 'all_residents'),
          limit(150)
        );
        const bSnap = await getDocs(qBroadcast);
        const m = new Map<string, PortalMessage>();
        owned.forEach((msg) => m.set(msg.id, msg));
        bSnap.docs.forEach((d) => m.set(d.id, d.data() as PortalMessage));
        return Array.from(m.values());
      } catch {
        return localState.portalMessages || [];
      }
    };

    const [
      pays,
      pendRemote,
      dmg,
      reqRemote,
      inspRemote,
      maintRemote,
      notifRemote,
      portalMsgsRemote,
      plannerRemote,
      votesRemote,
      reviewsRemote,
      regsRemote,
    ] = await Promise.all([
      loadOwned<Payment>('payments'),
      loadOwned<PendingPayment>('pendingPayments'),
      loadOwned<DamageCharge>('damages'),
      loadOwned<ChangeRequest>('requests'),
      loadOwned<InventoryInspection>('inventoryInspections').catch(
        () => localState.inventoryInspections || []
      ),
      loadOwned<MaintenanceTask>('maintenanceTasks').catch(
        () => localState.maintenanceTasks || []
      ),
      loadResidentNotifications(),
      loadResidentPortalMessages(),
      loadStrictlyUid<PlannerItem>('plannerItems'),
      loadOwnVotes(),
      loadOwned<ServiceReview>('serviceReviews').catch(
        () => localState.serviceReviews || []
      ),
      loadOwned<RegistrationRequest>('registrations').catch(() => [] as RegistrationRequest[]),
    ]);

    // Merge still-queued resident submissions so offline submissions stay visible
    const pendMap = new Map(pendRemote.map((p) => [p.id, p]));
    localState.pend.forEach((p) => {
      if (pendingKeys.has(docBaselineKey('pendingPayments', p.id))) {
        pendMap.set(p.id, p);
      }
    });
    const reqMap = new Map(reqRemote.map((r) => [r.id, r]));
    localState.req.forEach((r) => {
      if (pendingKeys.has(docBaselineKey('requests', r.id))) {
        reqMap.set(r.id, r);
      }
    });
    const inspMap = new Map(inspRemote.map((i) => [i.id, i]));
    (localState.inventoryInspections || []).forEach((i) => {
      if (pendingKeys.has(docBaselineKey('inventoryInspections', i.id))) {
        inspMap.set(i.id, i);
      }
    });
    const maintMap = new Map(maintRemote.map((m) => [m.id, m]));
    (localState.maintenanceTasks || []).forEach((m) => {
      if (pendingKeys.has(docBaselineKey('maintenanceTasks', m.id))) {
        maintMap.set(m.id, m);
      }
    });
    const notifMap = new Map(
      notifRemote.filter((n) => n.recipientRole === 'resident').map((n) => [n.id, n])
    );
    (localState.notifications || []).forEach((n) => {
      if (n.recipientRole === 'resident' && pendingKeys.has(docBaselineKey('notifications', n.id))) {
        notifMap.set(n.id, n);
      }
    });
    const portalMsgMap = new Map(portalMsgsRemote.map((m) => [m.id, m]));
    (localState.portalMessages || []).forEach((m) => {
      if (pendingKeys.has(docBaselineKey('portalMessages', m.id))) {
        portalMsgMap.set(m.id, m);
      }
    });
    const plannerMap = new Map(plannerRemote.map((p) => [p.id, p]));
    (localState.plannerItems || []).forEach((p) => {
      const k = docBaselineKey('plannerItems', p.id);
      if (pendingKeys.has(k)) {
        plannerMap.set(p.id, p);
      }
    });

    const votesMap = new Map(votesRemote.map((v) => [v.id, v]));
    const localVotesById = new Map((localState.awardVotes || []).map((v) => [v.id, v]));
    for (const op of pendingQueue) {
      if (op.path !== 'awardVotes') continue;
      if (op.type === 'delete') votesMap.delete(op.docId);
      else {
        const lv = localVotesById.get(op.docId);
        if (lv) votesMap.set(op.docId, lv);
      }
    }

    const reviewsMap = new Map(reviewsRemote.map((r) => [r.id, r]));
    const localReviewsById = new Map((localState.serviceReviews || []).map((r) => [r.id, r]));
    for (const op of pendingQueue) {
      if (op.path !== 'serviceReviews') continue;
      if (op.type === 'delete') reviewsMap.delete(op.docId);
      else {
        const lr = localReviewsById.get(op.docId);
        if (lr) reviewsMap.set(op.docId, lr);
      }
    }

    const regsMap = new Map(regsRemote.map((r) => [r.id, r]));
    (localState.regs || []).forEach((r) => {
      if (pendingKeys.has(docBaselineKey('registrations', r.id))) {
        regsMap.set(r.id, r);
      }
    });

    const mergedCfg: HostelConfig = {
      ...base.cfg,
      ...(cfgDoc ? (cfgDoc as Partial<HostelConfig>) : {}),
      ah: localState.cfg.ah, // Keep local admin hash untouched on resident devices
    };

    const nextState: HostelState = {
      ...localState,
      cfg: mergedCfg,
      rooms,
      students: myResidents.length > 0 ? myResidents : localState.students,
      pays,
      pend: Array.from(pendMap.values()),
      dmg,
      req: Array.from(reqMap.values()),
      regs: regsMap.size > 0 ? Array.from(regsMap.values()) : localState.regs,
      greetings: greetingsList,
      inventoryTemplates,
      inventoryInspections: Array.from(inspMap.values()),
      maintenanceTasks: Array.from(maintMap.values()),
      hostelEvents,
      notifications: Array.from(notifMap.values()),
      portalMessages: Array.from(portalMsgMap.values()),
      plannerItems: Array.from(plannerMap.values()),
      awardCategories: awardCategoriesList,
      awardNominees: awardNomineesList,
      awardVotes: Array.from(votesMap.values()),
      awardWinners: awardWinnersList,
      serviceReviews: Array.from(reviewsMap.values()),
      slides: slidesList,
    };

    if (cfgDoc || myResidents.length > 0 || regsMap.size > 0) {
      updateBaselineFromPull(nextState, false, user, cfgDoc, null, pendingKeys);
    }

    return {
      hasCloudData: Boolean(cfgDoc || myResidents.length > 0 || regsMap.size > 0),
      state: nextState,
    };
  }

  // Administrator bounded load across all collections
  const loadAll = async <T>(col: string, maxDocs: number): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(db, col), limit(maxDocs)));
      return snap.docs.map((d) => d.data() as T);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, col);
    }
  };

  const [
    studentsRaw,
    pays,
    pend,
    dmg,
    exp,
    stays,
    journal,
    reconciliations,
    req,
    apps,
    regs,
    auditRaw,
    inventoryInspections,
    assets,
    consumables,
    stockMovements,
    maintenanceTasks,
    awardVotesRemote,
    serviceReviewsRemote,
    adminNotifications,
    portalMessagesRemote,
    metaSnap,
    secSnap,
  ] = await Promise.all([
    loadAll<Resident>('residents', 10000),
    loadAll<Payment>('payments', 10000),
    loadAll<PendingPayment>('pendingPayments', 5000),
    loadAll<DamageCharge>('damages', 5000),
    loadAll<Expense>('expenses', 5000),
    loadAll<HolidayStay>('stays', 5000),
    loadAll<JournalEntry>('journal', 10000),
    loadAll<ReconciliationRecord>('reconciliations', 1000),
    loadAll<ChangeRequest>('requests', 5000),
    loadAll<ApplicationRecord>('applications', 5000),
    loadAll<RegistrationRequest>('registrations', 5000),
    loadAll<AuditLogEntry & { id?: string }>('auditLog', 5000),
    loadAll<InventoryInspection>('inventoryInspections', 300).catch(
      () => localState.inventoryInspections || []
    ),
    loadAll<HostelAsset>('assets', 300).catch(() => localState.assets || []),
    loadAll<ConsumableItem>('consumables', 200).catch(() => localState.consumables || []),
    loadAll<StockMovement>('stockMovements', 400).catch(
      () => localState.stockMovements || []
    ),
    loadAll<MaintenanceTask>('maintenanceTasks', 300).catch(
      () => localState.maintenanceTasks || []
    ),
    loadAll<AwardVote>('awardVotes', 1000).catch(() => localState.awardVotes || []),
    loadAll<ServiceReview>('serviceReviews', 500).catch(
      () => localState.serviceReviews || []
    ),
    getDocs(
      query(
        collection(db, 'notifications'),
        where('recipientRole', '==', 'admin'),
        limit(250)
      )
    )
      .then((snap) => snap.docs.map((d) => d.data() as AppNotification))
      .catch(() =>
        (localState.notifications || []).filter((n) => n.recipientRole === 'admin')
      ),
    loadAll<PortalMessage>('portalMessages', 500).catch(
      () => localState.portalMessages || []
    ),
    getDoc(doc(db, 'meta', 'state')).catch((err) =>
      handleFirestoreError(err, OperationType.GET, 'meta/state')
    ),
    user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL
      ? getDoc(doc(db, 'security', user.uid)).catch(() => null)
      : Promise.resolve(null),
  ]);

  const hasCloudData = Boolean(
    cfgDoc || studentsRaw.length > 0 || journal.length > 0 || pays.length > 0
  );

  if (!hasCloudData) {
    return {
      state:
        secSnap && secSnap.exists()
          ? {
              ...localState,
              security: secSnap.data() as HostelState['security'],
            }
          : localState,
      hasCloudData: false,
    };
  }

  const meta = metaSnap.exists()
    ? (metaSnap.data() as Partial<Pick<HostelState, 'rateHistory' | 'sems' | 'rem'>>)
    : {};

  const students = studentsRaw.map((r) => ({
    ...r,
    idimg: localImgMap.get(r.id) || r.idimg,
  }));

  const sortedLog = auditRaw
    .map(({ id: _id, ...rest }) => rest as AuditLogEntry)
    .sort((a, b) => (a.t || '').localeCompare(b.t || ''));

  const sortedJournal = [...journal].sort((a, b) =>
    (a.entryNo || '').localeCompare(b.entryNo || '')
  );

  const cloudSec =
    secSnap && secSnap.exists()
      ? (secSnap.data() as HostelState['security'])
      : localState.security;

  const mergePendingCollection = <T extends { id: string }>(
    col: string,
    remoteList: T[],
    localList: T[]
  ): T[] => {
    const map = new Map(remoteList.map((item) => [item.id, item]));
    const localMap = new Map(localList.map((item) => [item.id, item]));
    for (const op of pendingQueue) {
      if (op.path !== col) continue;
      if (op.type === 'delete') {
        map.delete(op.docId);
      } else {
        const localItem = localMap.get(op.docId);
        if (localItem) map.set(op.docId, localItem);
      }
    }
    return Array.from(map.values());
  };

  const mergedAdminCfg: HostelConfig = pendingKeys.has(docBaselineKey('config', 'hostel'))
    ? { ...localState.cfg }
    : {
        ...base.cfg,
        ...(cfgDoc ? (cfgDoc as Partial<HostelConfig>) : {}),
        ah: localState.cfg.ah, // Always preserve local admin password hash
      };

  const mergedRooms = mergePendingCollection('rooms', rooms, localState.rooms);
  const mergedStudents = mergePendingCollection('residents', students, localState.students);
  const mergedPays = mergePendingCollection('payments', pays, localState.pays);
  const mergedPend = mergePendingCollection('pendingPayments', pend, localState.pend);
  const mergedDmg = mergePendingCollection('damages', dmg, localState.dmg);
  const mergedExp = mergePendingCollection('expenses', exp, localState.exp);
  const mergedStays = mergePendingCollection('stays', stays, localState.stays);
  const mergedJournal = mergePendingCollection('journal', sortedJournal, localState.journal);
  const mergedReq = mergePendingCollection('requests', req, localState.req);
  const mergedApps = mergePendingCollection('applications', apps, localState.apps);
  const mergedRegs = mergePendingCollection('registrations', regs, localState.regs);

  const nextState: HostelState = {
    ...base,
    cfg: mergedAdminCfg,
    rateHistory: meta.rateHistory || base.rateHistory,
    rooms: mergedRooms,
    students: mergedStudents,
    pays: mergedPays,
    pend: mergedPend,
    dmg: mergedDmg,
    exp: mergedExp,
    stays: mergedStays,
    journal: mergedJournal,
    reconciliations,
    req: mergedReq,
    apps: mergedApps,
    regs: mergedRegs,
    rem: meta.rem || [],
    sems: meta.sems || [],
    log: sortedLog,
    greetings: mergePendingCollection(
      'greetings',
      greetingsList,
      localState.greetings || []
    ),
    inventoryTemplates: mergePendingCollection(
      'inventoryTemplates',
      inventoryTemplates,
      localState.inventoryTemplates || []
    ),
    inventoryInspections: mergePendingCollection(
      'inventoryInspections',
      inventoryInspections,
      localState.inventoryInspections || []
    ),
    assets: mergePendingCollection('assets', assets, localState.assets || []),
    consumables: mergePendingCollection(
      'consumables',
      consumables,
      localState.consumables || []
    ),
    stockMovements: mergePendingCollection(
      'stockMovements',
      stockMovements,
      localState.stockMovements || []
    ),
    maintenanceTasks: mergePendingCollection(
      'maintenanceTasks',
      maintenanceTasks,
      localState.maintenanceTasks || []
    ),
    hostelEvents: mergePendingCollection(
      'hostelEvents',
      hostelEvents,
      localState.hostelEvents || []
    ),
    awardCategories: mergePendingCollection(
      'awardCategories',
      awardCategoriesList,
      localState.awardCategories || []
    ).sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
    awardNominees: mergePendingCollection(
      'awardNominees',
      awardNomineesList,
      localState.awardNominees || []
    ),
    awardVotes: mergePendingCollection(
      'awardVotes',
      awardVotesRemote,
      localState.awardVotes || []
    ),
    awardWinners: mergePendingCollection(
      'awardWinners',
      awardWinnersList,
      localState.awardWinners || []
    ),
    serviceReviews: mergePendingCollection(
      'serviceReviews',
      serviceReviewsRemote,
      localState.serviceReviews || []
    ),
    slides: mergePendingCollection(
      'slides',
      slidesList,
      localState.slides || []
    ).sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
    notifications: mergePendingCollection(
      'notifications',
      adminNotifications,
      (localState.notifications || []).filter((n) => n.recipientRole === 'admin')
    ),
    portalMessages: mergePendingCollection(
      'portalMessages',
      portalMessagesRemote,
      localState.portalMessages || []
    ),
    // NOTE: Admins NEVER pull or overwrite private resident plannerItems (§32)
    plannerItems: [],
    security: cloudSec,
  };

  updateBaselineFromPull(
    nextState,
    true,
    user,
    cfgDoc,
    secSnap && secSnap.exists() ? (secSnap.data() as Record<string, unknown>) : null,
    pendingKeys
  );

  return {
    hasCloudData: true,
    state: nextState,
  };
}

/**
 * Targeted resident lookup via verified Google user (used for Google-verified Forgot Password).
 */
export async function pullResidentByGoogleUser(
  user: User
): Promise<Resident | null> {
  if (!user.emailVerified) return null;
  const email = (user.email || '').toLowerCase();
  try {
    const qByUid = query(
      collection(db, 'residents'),
      where('ownerUid', '==', user.uid),
      limit(5)
    );
    const qByEmail = query(
      collection(db, 'residents'),
      where('email', '==', email),
      limit(5)
    );
    const [s1, s2] = await Promise.all([getDocs(qByUid), getDocs(qByEmail)]);
    const found = [...s1.docs, ...s2.docs][0];
    if (!found) return null;
    const res = found.data() as Resident;
    const baseline = { ...loadCloudBaseline() };
    const norm = normalizeComparable(sanitizeResidentForCloud(res));
    if (norm) {
      baseline[docBaselineKey('residents', res.id)] = norm;
      saveCloudBaseline(baseline);
    }
    return res;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'residents');
  }
}

/**
 * Explicitly upload the complete current local HostelState to Firestore.
 * Admin-only action (used on first setup or manual overwrite upload).
 */
export async function pushFullCloudState(
  state: HostelState,
  user: User
): Promise<void> {
  const ops: SyncOp[] = [];
  const now = new Date().toISOString();

  const makeOp = (
    type: 'set' | 'delete',
    path: string,
    docId: string,
    data?: Record<string, unknown>
  ): SyncOp => ({
    id: `full_${path}_${docId}_${Date.now()}`,
    type,
    path,
    docId,
    label: labelForEntity(path, docId, data),
    data,
    createdAt: now,
    role: 'admin',
    ownerUid: user.uid,
    ownerEmail: user.email?.toLowerCase(),
  });

  ops.push(makeOp('set', 'config', 'hostel', sanitizeConfigForCloud(state.cfg)));
  ops.push(
    makeOp(
      'set',
      'meta',
      'state',
      stripUndefined({
        rateHistory: (state.rateHistory || []).slice(-100),
        sems: (state.sems || []).slice(-50),
        rem: (state.rem || []).slice(-200),
        updatedAt: now,
      })
    )
  );

  if (
    user.email &&
    user.emailVerified &&
    user.email.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL
  ) {
    ops.push(
      makeOp(
        'set',
        'admins',
        user.uid,
        stripUndefined({
          uid: user.uid,
          email: user.email.toLowerCase(),
          displayName: (user.displayName || 'Administrator').slice(0, 120),
          createdAt: now,
        })
      )
    );
    if (state.security) {
      ops.push(
        makeOp('set', 'security', user.uid, sanitizeSecurityForCloud(state.security, now))
      );
    }
  }

  const studentsById = new Map(state.students.map((s) => [s.id, s]));

  // Query existing IDs for immutable / update-restricted collections so re-uploading
  // never calls `set()` on an existing document blocked by `allow update: if false`.
  const fetchExistingIds = async (col: string): Promise<Set<string>> => {
    try {
      const snap = await getDocs(query(collection(db, col), limit(10000)));
      return new Set(snap.docs.map((d) => d.id));
    } catch {
      return new Set();
    }
  };

  const [
    existingPaymentIds,
    existingDamageIds,
    existingExpenseIds,
    existingJournalIds,
    existingReconIds,
    existingAuditIds,
    existingNotifIds,
    existingStockMovementIds,
  ] = await Promise.all([
    fetchExistingIds('payments'),
    fetchExistingIds('damages'),
    fetchExistingIds('expenses'),
    fetchExistingIds('journal'),
    fetchExistingIds('reconciliations'),
    fetchExistingIds('auditLog'),
    fetchExistingIds('notifications'),
    fetchExistingIds('stockMovements'),
  ]);

  state.rooms.forEach((r) => ops.push(makeOp('set', 'rooms', r.id, sanitizeRoomForCloud(r))));
  state.students.forEach((s) =>
    ops.push(makeOp('set', 'residents', s.id, sanitizeResidentForCloud(s)))
  );
  state.pays.forEach((p) => {
    if (!existingPaymentIds.has(p.id)) {
      ops.push(makeOp('set', 'payments', p.id, sanitizePaymentForCloud(p, studentsById)));
    }
  });
  state.pend.forEach((p) =>
    ops.push(
      makeOp('set', 'pendingPayments', p.id, sanitizePendingPaymentForCloud(p, studentsById))
    )
  );
  state.dmg.forEach((d) => {
    if (!existingDamageIds.has(d.id)) {
      ops.push(makeOp('set', 'damages', d.id, sanitizeDamageForCloud(d, studentsById)));
    }
  });
  state.exp.forEach((e) => {
    if (!existingExpenseIds.has(e.id)) {
      ops.push(makeOp('set', 'expenses', e.id, sanitizeExpenseForCloud(e)));
    }
  });
  state.stays.forEach((h) => ops.push(makeOp('set', 'stays', h.id, sanitizeStayForCloud(h))));
  state.journal.forEach((j) => {
    if (!existingJournalIds.has(j.id)) {
      ops.push(makeOp('set', 'journal', j.id, sanitizeJournalForCloud(j)));
    }
  });
  state.reconciliations.forEach((r) => {
    if (!existingReconIds.has(r.id)) {
      ops.push(makeOp('set', 'reconciliations', r.id, sanitizeReconForCloud(r)));
    }
  });
  state.req.forEach((r) =>
    ops.push(makeOp('set', 'requests', r.id, sanitizeRequestForCloud(r, studentsById)))
  );
  state.apps.forEach((a) =>
    ops.push(makeOp('set', 'applications', a.id, sanitizeAppForCloud(a)))
  );
  state.regs.forEach((r) =>
    ops.push(makeOp('set', 'registrations', r.id, sanitizeRegForCloud(r)))
  );
  (state.greetings || []).forEach((g) =>
    ops.push(makeOp('set', 'greetings', g.id, sanitizeGreetingForCloud(g)))
  );
  (state.inventoryTemplates || []).forEach((t) =>
    ops.push(makeOp('set', 'inventoryTemplates', t.id, sanitizeTemplateForCloud(t)))
  );
  (state.inventoryInspections || []).forEach((insp) =>
    ops.push(
      makeOp('set', 'inventoryInspections', insp.id, sanitizeInspectionForCloud(insp, studentsById))
    )
  );
  (state.assets || []).forEach((a) =>
    ops.push(makeOp('set', 'assets', a.id, sanitizeAssetForCloud(a)))
  );
  (state.consumables || []).forEach((c) =>
    ops.push(makeOp('set', 'consumables', c.id, sanitizeConsumableForCloud(c)))
  );
  (state.stockMovements || []).forEach((sm) => {
    if (!existingStockMovementIds.has(sm.id)) {
      ops.push(makeOp('set', 'stockMovements', sm.id, sanitizeStockMovementForCloud(sm)));
    }
  });
  (state.maintenanceTasks || []).forEach((m) =>
    ops.push(
      makeOp(
        'set',
        'maintenanceTasks',
        m.id,
        sanitizeMaintenanceTaskForCloud(m, studentsById)
      )
    )
  );
  (state.hostelEvents || []).forEach((ev) =>
    ops.push(makeOp('set', 'hostelEvents', ev.id, sanitizeHostelEventForCloud(ev)))
  );
  (state.awardCategories || []).forEach((c) =>
    ops.push(makeOp('set', 'awardCategories', c.id, sanitizeAwardCategoryForCloud(c)))
  );
  buildAwardNominees(state, state.awardNominees).forEach((n) =>
    ops.push(makeOp('set', 'awardNominees', n.id, sanitizeAwardNomineeForCloud(n)))
  );
  (state.awardVotes || []).forEach((v) =>
    ops.push(makeOp('set', 'awardVotes', v.id, sanitizeAwardVoteForCloud(v)))
  );
  (state.awardWinners || []).forEach((w) =>
    ops.push(makeOp('set', 'awardWinners', w.id, sanitizeAwardWinnerForCloud(w)))
  );
  (state.serviceReviews || []).forEach((r) =>
    ops.push(makeOp('set', 'serviceReviews', r.id, sanitizeServiceReviewForCloud(r)))
  );
  (state.slides || []).forEach((sl) =>
    ops.push(makeOp('set', 'slides', sl.id, sanitizeSlideForCloud(sl)))
  );
  (state.notifications || [])
    .filter((n) => !existingNotifIds.has(n.id))
    .forEach((n) => {
      ops.push(
        makeOp('set', 'notifications', n.id, sanitizeNotificationForCloud(n, studentsById))
      );
    });
  (state.portalMessages || []).forEach((m) =>
    ops.push(
      makeOp('set', 'portalMessages', m.id, sanitizePortalMessageForCloud(m, studentsById))
    )
  );

  const logOffset = Math.max(0, state.log.length - 150);
  state.log.slice(-150).forEach((entry, i) => {
    const id = auditDocId(entry, logOffset + i);
    if (existingAuditIds.has(id)) return;
    ops.push(
      makeOp(
        'set',
        'auditLog',
        id,
        stripUndefined({
          id,
          t: String(entry.t || now).slice(0, 40),
          m: String(entry.m || 'Event').slice(0, 500),
          actor: String(entry.actor || 'System').slice(0, 120),
          cat: entry.cat || 'System',
        })
      )
    );
  });

  await commitRawBatches(ops);

  // Refresh baseline after explicit full push
  const baseline: CloudBaselineMap = {};
  ops.forEach((op) => {
    if (op.path === 'auditLog' || op.path === 'admins') return;
    if (op.type === 'set' && op.data) {
      const norm = normalizeComparable(op.data);
      if (norm) baseline[docBaselineKey(op.path, op.docId)] = norm;
    }
  });
  saveCloudBaseline(baseline);
  saveSyncQueue([]);
}

const CONFIG_REQUIRED_KEYS = [
  'name',
  'shortName',
  'cur',
  'sem',
  'start',
  'end',
  'sid',
  'rS',
  'rD',
  'rM',
  'termsV',
  'updatedAt',
] as const;

const CONFIG_ALLOWED_KEYS = new Set([
  'name',
  'shortName',
  'slogan',
  'location',
  'cur',
  'sem',
  'start',
  'end',
  'sid',
  'rS',
  'rD',
  'rM',
  'rateEffectiveDate',
  'cc',
  'form',
  'terms',
  'termsV',
  'termsPublishedAt',
  'lead',
  'rc',
  'un',
  'je',
  'lastDl',
  'paymentMethods',
  'expenseCategories',
  'paymentInstructions',
  'receiptFooter',
  'customSettings',
  'adminName',
  'adminPhoto',
  'adminTheme',
  'honoursNickname',
  'cohortNames',
  'bibleTranslation',
  'greetingFrequency',
  'welcomeCampaignEnabled',
  'semesterWelcomeDays',
  'disabledGreetingIds',
  'cohortTagMode',
  'planTimeframes',
  'awardsEnabled',
  'awardsTitle',
  'awardsWelcomeMessage',
  'awardsDeadline',
  'winnersPublished',
  'serviceReviewsEnabled',
  'serviceReviewsTitle',
  'semesterStatus',
  'holidayActivatedAt',
  'reservationGraceDays',
  'reservationFeeAmount',
  'holidayNotice',
  'rentalAdjustmentNotice',
  'academicYearLabel',
  'semesterNumberInYear',
  'visitorCurfewTime',
  'visitorMaxDurationHours',
  'securityModeEnabled',
  'backupReminderDays',
  'lastBackupDate',
  'updatedAt',
]);

function describeConfigRuleViolations(data: Record<string, unknown>): string {
  const issues: string[] = [];
  for (const req of CONFIG_REQUIRED_KEYS) {
    if (!(req in data)) issues.push(`missing:${req}`);
  }
  for (const k of Object.keys(data)) {
    if (!CONFIG_ALLOWED_KEYS.has(k)) issues.push(`extra:${k}`);
  }
  const strMax: Record<string, number> = {
    name: 120,
    shortName: 24,
    slogan: 200,
    location: 120,
    cur: 12,
    sem: 80,
    start: 20,
    end: 20,
    rateEffectiveDate: 20,
    cc: 10,
    form: 500,
    terms: 12000,
    termsPublishedAt: 20,
    lastDl: 20,
    paymentInstructions: 2000,
    receiptFooter: 400,
    adminName: 120,
    adminPhoto: 65000,
    honoursNickname: 60,
    bibleTranslation: 32,
    awardsTitle: 120,
    awardsWelcomeMessage: 600,
    awardsDeadline: 32,
    serviceReviewsTitle: 120,
    holidayActivatedAt: 20,
    holidayNotice: 300,
    rentalAdjustmentNotice: 600,
    academicYearLabel: 32,
    visitorCurfewTime: 10,
    lastBackupDate: 24,
    updatedAt: 40,
  };
  for (const [k, max] of Object.entries(strMax)) {
    if (k in data) {
      const v = data[k];
      if (typeof v !== 'string') issues.push(`type:${k}=${typeof v}`);
      else if (v.length > max) issues.push(`len:${k}=${v.length}>${max}`);
    }
  }
  for (const k of ['start', 'end']) {
    const v = data[k];
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      issues.push(`date:${k}`);
    }
  }
  for (const k of [
    'sid',
    'rS',
    'rD',
    'rM',
    'lead',
    'rc',
    'un',
    'je',
    'semesterWelcomeDays',
    'semesterNumberInYear',
    'reservationGraceDays',
    'reservationFeeAmount',
    'visitorMaxDurationHours',
    'backupReminderDays',
  ]) {
    if (k in data) {
      const v = data[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) issues.push(`num:${k}`);
    }
  }
  if (typeof data.termsV !== 'number' || !Number.isFinite(data.termsV) || data.termsV < 1) {
    issues.push('num:termsV');
  }
  for (const k of [
    'welcomeCampaignEnabled',
    'awardsEnabled',
    'serviceReviewsEnabled',
    'securityModeEnabled',
  ]) {
    if (k in data && typeof data[k] !== 'boolean') issues.push(`bool:${k}`);
  }
  if (
    'greetingFrequency' in data &&
    data.greetingFrequency !== 'every_login' &&
    data.greetingFrequency !== 'once_per_day' &&
    data.greetingFrequency !== 'off'
  ) {
    issues.push(`enum:greetingFrequency=${String(data.greetingFrequency)}`);
  }
  if (
    'cohortTagMode' in data &&
    data.cohortTagMode !== 'auto' &&
    data.cohortTagMode !== 'always' &&
    data.cohortTagMode !== 'off'
  ) {
    issues.push(`enum:cohortTagMode=${String(data.cohortTagMode)}`);
  }
  if (
    'semesterStatus' in data &&
    data.semesterStatus !== 'active' &&
    data.semesterStatus !== 'holiday'
  ) {
    issues.push(`enum:semesterStatus=${String(data.semesterStatus)}`);
  }
  if (
    'semesterNumberInYear' in data &&
    data.semesterNumberInYear !== 1 &&
    data.semesterNumberInYear !== 2
  ) {
    issues.push(`enum:semesterNumberInYear=${String(data.semesterNumberInYear)}`);
  }
  const strLists: Array<[string, number, number]> = [
    ['paymentMethods', 20, 60],
    ['expenseCategories', 30, 80],
    ['disabledGreetingIds', 300, 128],
  ];
  for (const [k, maxLen, maxItemLen] of strLists) {
    if (k in data) {
      const arr = data[k];
      if (!Array.isArray(arr)) issues.push(`list:${k}`);
      else if (arr.length > maxLen) issues.push(`listlen:${k}=${arr.length}`);
      else if (
        arr.length > 0 &&
        (typeof arr[0] !== 'string' || arr[0].length > maxItemLen)
      ) {
        issues.push(`listitem:${k}`);
      }
    }
  }
  if ('customSettings' in data) {
    const arr = data.customSettings;
    if (!Array.isArray(arr)) issues.push('list:customSettings');
    else if (arr.length > 30) issues.push(`listlen:customSettings=${arr.length}`);
    else if (arr.length > 0 && (!arr[0] || typeof arr[0] !== 'object')) {
      issues.push('listitem:customSettings');
    }
  }
  if ('adminTheme' in data) {
    const t = data.adminTheme as Record<string, unknown> | null;
    if (!t || typeof t !== 'object' || Array.isArray(t)) issues.push('map:adminTheme');
  }
  if ('cohortNames' in data) {
    const cn = data.cohortNames as Record<string, unknown> | null;
    if (!cn || typeof cn !== 'object' || Array.isArray(cn)) issues.push('map:cohortNames');
  }
  if ('planTimeframes' in data) {
    const tf = data.planTimeframes as Record<string, unknown> | null;
    if (!tf || typeof tf !== 'object' || Array.isArray(tf)) issues.push('map:planTimeframes');
  }
  return issues.length > 0 ? issues.join(',') : `schema-ok;keys=${Object.keys(data).length}`;
}

function isPermissionDeniedError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code: unknown }).code).toLowerCase()
      : '';
  return (
    code.includes('permission-denied') ||
    code.includes('permission_denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

const CREATE_ONLY_RECOVERY_PATHS = new Set([
  'auditLog',
  'reconciliations',
  'stockMovements',
  'payments',
  'damages',
  'expenses',
  'journal',
]);

async function commitSingleOpWithDiagnostics(op: SyncOp): Promise<void> {
  const ref = doc(db, op.path, op.docId);
  const runOnce = async () => {
    if (op.type === 'set' && op.data) {
      await setDoc(ref, op.data);
    } else if (op.type === 'update' && op.data) {
      await updateDoc(ref, op.data);
    } else if (op.type === 'delete') {
      await deleteDoc(ref);
    }
  };

  try {
    await runOnce();
  } catch (singleErr) {
    if (isPermissionDeniedError(singleErr) && auth.currentUser) {
      // Force-refresh ID token once in case a cached token missed updated claims
      try {
        await auth.currentUser.getIdToken(true);
        await runOnce();
        return;
      } catch (retryErr) {
        const details =
          op.path === 'config' && op.docId === 'hostel' && op.data
            ? describeConfigRuleViolations(op.data)
            : undefined;
        handleFirestoreError(retryErr, OperationType.WRITE, `${op.path}/${op.docId}`, details);
      }
    }
    const details =
      op.path === 'config' && op.docId === 'hostel' && op.data
        ? describeConfigRuleViolations(op.data)
        : undefined;
    handleFirestoreError(singleErr, OperationType.WRITE, `${op.path}/${op.docId}`, details);
  }
}

async function commitRawBatchesTracked(ops: SyncOp[]): Promise<{
  committedOps: SyncOp[];
  alreadySyncedIds: Set<string>;
  error?: unknown;
}> {
  const committedOps: SyncOp[] = [];
  const alreadySyncedIds = new Set<string>();
  if (ops.length === 0) return { committedOps, alreadySyncedIds };

  const CHUNK = 400;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + CHUNK);
    for (const op of slice) {
      const ref = doc(db, op.path, op.docId);
      if (op.type === 'set' && op.data) {
        batch.set(ref, op.data);
      } else if (op.type === 'update' && op.data) {
        batch.update(ref, op.data);
      } else if (op.type === 'delete') {
        batch.delete(ref);
      }
    }
    try {
      await batch.commit();
      committedOps.push(...slice);
    } catch {
      for (const op of slice) {
        try {
          await commitSingleOpWithDiagnostics(op);
          committedOps.push(op);
        } catch (opErr) {
          // If an immutable/create-only ledger doc is already in Firestore, treat as synced
          if (
            op.type === 'set' &&
            CREATE_ONLY_RECOVERY_PATHS.has(op.path) &&
            isPermissionDeniedError(opErr)
          ) {
            try {
              const existingSnap = await getDoc(doc(db, op.path, op.docId));
              if (existingSnap.exists()) {
                alreadySyncedIds.add(op.id);
                continue;
              }
            } catch {
              // Fall through and return original error
            }
          }
          return { committedOps, alreadySyncedIds, error: opErr };
        }
      }
    }
  }
  return { committedOps, alreadySyncedIds };
}

async function commitRawBatches(ops: SyncOp[]): Promise<void> {
  const res = await commitRawBatchesTracked(ops);
  if (res.error) throw res.error;
}

export function buildCloudDiffOps(
  prev: HostelState,
  next: HostelState,
  isAdmin: boolean,
  user: User
): SyncOp[] {
  const ops: SyncOp[] = [];
  const now = new Date().toISOString();
  const role: 'admin' | 'student' = isAdmin ? 'admin' : 'student';
  const email = (user.email || '').toLowerCase();
  const studentsById = new Map(next.students.map((s) => [s.id, s]));

  const pushOp = (
    type: 'set' | 'update' | 'delete',
    path: string,
    docId: string,
    data?: Record<string, unknown>
  ) => {
    ops.push({
      id: `op_${path}_${docId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      path,
      docId,
      label: labelForEntity(path, docId, data),
      data,
      createdAt: now,
      role,
      ownerUid: user.uid,
      ownerEmail: email,
    });
  };

  const diffCollection = <T extends { id: string }>(
    path: string,
    oldList: T[],
    newList: T[],
    mapper: (item: T) => Record<string, unknown>,
    allowDelete: boolean
  ) => {
    const oldMap = new Map(oldList.map((i) => [i.id, i]));
    const newMap = new Map(newList.map((i) => [i.id, i]));

    for (const [id, item] of newMap.entries()) {
      const oldItem = oldMap.get(id);
      if (!oldItem || !shallowJsonEq(oldItem, item)) {
        pushOp('set', path, id, mapper(item));
      }
    }
    if (allowDelete) {
      for (const id of oldMap.keys()) {
        if (!newMap.has(id)) {
          pushOp('delete', path, id);
        }
      }
    }
  };

  if (isAdmin) {
    const { ah: _a, ...prevCfg } = prev.cfg;
    const { ah: _b, ...nextCfg } = next.cfg;
    if (!shallowJsonEq(prevCfg, nextCfg)) {
      pushOp('set', 'config', 'hostel', sanitizeConfigForCloud(next.cfg));
    }

    if (
      !shallowJsonEq(prev.rateHistory, next.rateHistory) ||
      !shallowJsonEq(prev.sems, next.sems) ||
      !shallowJsonEq(prev.rem, next.rem)
    ) {
      pushOp(
        'set',
        'meta',
        'state',
        stripUndefined({
          rateHistory: (next.rateHistory || []).slice(-100),
          sems: (next.sems || []).slice(-50),
          rem: (next.rem || []).slice(-200),
          updatedAt: now,
        })
      );
    }

    if (
      user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL &&
      user.emailVerified &&
      next.security &&
      !shallowJsonEq(prev.security, next.security)
    ) {
      pushOp('set', 'security', user.uid, sanitizeSecurityForCloud(next.security, now));
    }

    diffCollection('rooms', prev.rooms, next.rooms, sanitizeRoomForCloud, true);
    diffCollection(
      'residents',
      prev.students,
      next.students,
      (s) => sanitizeResidentForCloud(s),
      false
    );
    diffCollection(
      'payments',
      prev.pays,
      next.pays,
      (p) => sanitizePaymentForCloud(p, studentsById),
      false
    );
    diffCollection(
      'pendingPayments',
      prev.pend,
      next.pend,
      (p) => sanitizePendingPaymentForCloud(p, studentsById),
      true
    );
    diffCollection(
      'damages',
      prev.dmg,
      next.dmg,
      (d) => sanitizeDamageForCloud(d, studentsById),
      false
    );
    diffCollection('expenses', prev.exp, next.exp, sanitizeExpenseForCloud, false);
    diffCollection('stays', prev.stays, next.stays, sanitizeStayForCloud, false);
    diffCollection('journal', prev.journal, next.journal, sanitizeJournalForCloud, false);
    diffCollection(
      'reconciliations',
      prev.reconciliations,
      next.reconciliations,
      sanitizeReconForCloud,
      false
    );
    diffCollection(
      'requests',
      prev.req,
      next.req,
      (r) => sanitizeRequestForCloud(r, studentsById),
      false
    );
    diffCollection('applications', prev.apps, next.apps, sanitizeAppForCloud, true);
    diffCollection(
      'registrations',
      prev.regs,
      next.regs,
      (r) => sanitizeRegForCloud(r),
      true
    );
    diffCollection(
      'greetings',
      prev.greetings || [],
      next.greetings || [],
      sanitizeGreetingForCloud,
      true
    );
    diffCollection(
      'inventoryTemplates',
      prev.inventoryTemplates || [],
      next.inventoryTemplates || [],
      sanitizeTemplateForCloud,
      true
    );
    diffCollection(
      'inventoryInspections',
      prev.inventoryInspections || [],
      next.inventoryInspections || [],
      (i) => sanitizeInspectionForCloud(i, studentsById),
      false
    );
    diffCollection(
      'assets',
      prev.assets || [],
      next.assets || [],
      sanitizeAssetForCloud,
      true
    );
    diffCollection(
      'consumables',
      prev.consumables || [],
      next.consumables || [],
      sanitizeConsumableForCloud,
      true
    );
    diffCollection(
      'stockMovements',
      prev.stockMovements || [],
      next.stockMovements || [],
      sanitizeStockMovementForCloud,
      false
    );
    diffCollection(
      'maintenanceTasks',
      prev.maintenanceTasks || [],
      next.maintenanceTasks || [],
      (m) => sanitizeMaintenanceTaskForCloud(m, studentsById),
      false
    );
    diffCollection(
      'hostelEvents',
      prev.hostelEvents || [],
      next.hostelEvents || [],
      sanitizeHostelEventForCloud,
      true
    );
    diffCollection(
      'awardCategories',
      prev.awardCategories || [],
      next.awardCategories || [],
      sanitizeAwardCategoryForCloud,
      true
    );
    diffCollection(
      'slides',
      prev.slides || [],
      next.slides || [],
      sanitizeSlideForCloud,
      true
    );
    {
      const structuralNomineeChange =
        !shallowJsonEq(prev.students, next.students) ||
        !shallowJsonEq(prev.rooms, next.rooms) ||
        !shallowJsonEq(prev.sems, next.sems) ||
        prev.cfg.sid !== next.cfg.sid ||
        prev.cfg.sem !== next.cfg.sem ||
        prev.cfg.awardsEnabled !== next.cfg.awardsEnabled ||
        !shallowJsonEq(prev.awardNominees || [], next.awardNominees || []);
      if (structuralNomineeChange) {
        const oldNom = prev.awardNominees || [];
        const newNom =
          next.awardNominees && !shallowJsonEq(oldNom, next.awardNominees)
            ? next.awardNominees
            : buildAwardNominees(next, oldNom);
        diffCollection(
          'awardNominees',
          oldNom,
          newNom,
          sanitizeAwardNomineeForCloud,
          true
        );
      }
    }
    diffCollection(
      'awardVotes',
      prev.awardVotes || [],
      next.awardVotes || [],
      sanitizeAwardVoteForCloud,
      true
    );
    diffCollection(
      'awardWinners',
      prev.awardWinners || [],
      next.awardWinners || [],
      sanitizeAwardWinnerForCloud,
      true
    );
    diffCollection(
      'serviceReviews',
      prev.serviceReviews || [],
      next.serviceReviews || [],
      sanitizeServiceReviewForCloud,
      true
    );
    // Admin notifications diff (strictly admin role; read updates use targeted update patch)
    {
      const prevAdminNotifs = (prev.notifications || []).filter(
        (n) => n.recipientRole === 'admin'
      );
      const nextAdminNotifs = (next.notifications || []).filter(
        (n) => n.recipientRole === 'admin'
      );
      const oldMap = new Map(prevAdminNotifs.map((n) => [n.id, n]));
      const newMap = new Map(nextAdminNotifs.map((n) => [n.id, n]));
      for (const [id, n] of newMap) {
        const oldN = oldMap.get(id);
        if (!oldN) {
          pushOp('set', 'notifications', id, sanitizeNotificationForCloud(n, studentsById));
        } else if (oldN.read !== n.read) {
          pushOp('update', 'notifications', id, { read: n.read });
        }
      }
      for (const id of oldMap.keys()) {
        if (!newMap.has(id)) {
          pushOp('delete', 'notifications', id);
        }
      }

      // Also push newly created resident-targeted notifications (e.g. admin-sent late payment reminders)
      const prevResNotifIds = new Set(
        (prev.notifications || [])
          .filter((n) => n.recipientRole === 'resident')
          .map((n) => n.id)
      );
      (next.notifications || [])
        .filter((n) => n.recipientRole === 'resident' && !prevResNotifIds.has(n.id))
        .forEach((n) => {
          pushOp('set', 'notifications', n.id, sanitizeNotificationForCloud(n, studentsById));
        });
    }

    diffCollection(
      'portalMessages',
      prev.portalMessages || [],
      next.portalMessages || [],
      (m) => sanitizePortalMessageForCloud(m, studentsById),
      true
    );

    if (next.log.length > prev.log.length) {
      const added = next.log.slice(prev.log.length);
      added.forEach((entry, offset) => {
        const idx = prev.log.length + offset;
        const id = auditDocId(entry, idx);
        pushOp(
          'set',
          'auditLog',
          id,
          stripUndefined({
            id,
            t: String(entry.t || now).slice(0, 40),
            m: String(entry.m || 'Event').slice(0, 500),
            actor: String(entry.actor || 'System').slice(0, 120),
            cat: entry.cat || 'System',
          })
        );
      });
    }
  } else {
    // Resident self-service writes only (strictly compliant with firestore.rules)
    const oldPendIds = new Set(prev.pend.map((p) => p.id));
    next.pend.forEach((p) => {
      if (!oldPendIds.has(p.id)) {
        pushOp(
          'set',
          'pendingPayments',
          p.id,
          sanitizePendingPaymentForCloud({
            ...p,
            ownerUid: user.uid,
            ownerEmail: email,
            by: 'resident',
            status: 'Pending',
          })
        );
      }
    });

    const oldReqIds = new Set(prev.req.map((r) => r.id));
    next.req.forEach((r) => {
      if (!oldReqIds.has(r.id)) {
        pushOp(
          'set',
          'requests',
          r.id,
          sanitizeRequestForCloud({
            ...r,
            ownerUid: user.uid,
            ownerEmail: email,
            st: 'Open',
          })
        );
      }
    });

    const oldRegIds = new Set(prev.regs.map((r) => r.id));
    next.regs.forEach((r) => {
      if (!oldRegIds.has(r.id)) {
        pushOp(
          'set',
          'registrations',
          r.id,
          sanitizeRegForCloud({
            ...r,
            ownerUid: user.uid,
            st: 'Awaiting approval',
          })
        );
      }
    });

    const oldInspIds = new Set((prev.inventoryInspections || []).map((i) => i.id));
    (next.inventoryInspections || []).forEach((insp) => {
      if (!oldInspIds.has(insp.id)) {
        pushOp(
          'set',
          'inventoryInspections',
          insp.id,
          sanitizeInspectionForCloud({
            ...insp,
            ownerUid: user.uid,
            ownerEmail: email,
            status: 'Submitted',
            inspectionMode:
              insp.type === 'check_out' ? 'checkout_request' : 'resident_checkin',
          })
        );
      }
    });

    const oldMaintIds = new Set((prev.maintenanceTasks || []).map((m) => m.id));
    (next.maintenanceTasks || []).forEach((task) => {
      if (!oldMaintIds.has(task.id)) {
        pushOp(
          'set',
          'maintenanceTasks',
          task.id,
          sanitizeMaintenanceTaskForCloud({
            ...task,
            ownerUid: user.uid,
            ownerEmail: email,
            reportedBy: 'resident',
            status: 'Open',
          })
        );
      }
    });

    // Private resident My Planner items (ownerUid == request.auth.uid strictly)
    diffCollection(
      'plannerItems',
      prev.plannerItems || [],
      next.plannerItems || [],
      (item) => sanitizePlannerItemForCloud(item, user.uid, email),
      true
    );

    // Resident End-of-Year Award Votes (own votes only)
    {
      const oldVotesMap = new Map((prev.awardVotes || []).map((v) => [v.id, v]));
      const newVotesMap = new Map((next.awardVotes || []).map((v) => [v.id, v]));
      for (const [id, v] of newVotesMap.entries()) {
        const oldV = oldVotesMap.get(id);
        if (!oldV || !shallowJsonEq(oldV, v)) {
          pushOp(
            'set',
            'awardVotes',
            id,
            sanitizeAwardVoteForCloud({
              ...v,
              voterUid: user.uid,
              voterEmail: email,
              createdAt: oldV ? oldV.createdAt : v.createdAt,
            })
          );
        }
      }
      for (const id of oldVotesMap.keys()) {
        if (!newVotesMap.has(id)) {
          pushOp('delete', 'awardVotes', id);
        }
      }
    }

    // Resident Yearly Service Review (own review only; preserve adminStatus/adminNotes on update)
    {
      const oldRevMap = new Map((prev.serviceReviews || []).map((r) => [r.id, r]));
      const newRevMap = new Map((next.serviceReviews || []).map((r) => [r.id, r]));
      for (const [id, r] of newRevMap.entries()) {
        const oldR = oldRevMap.get(id);
        if (!oldR || !shallowJsonEq(oldR, r)) {
          const safeReview: ServiceReview = oldR
            ? {
                ...r,
                sid: oldR.sid,
                ownerUid: user.uid,
                ownerEmail: email,
                createdAt: oldR.createdAt,
                adminStatus: oldR.adminStatus,
                adminNotes: oldR.adminNotes,
              }
            : {
                ...r,
                ownerUid: user.uid,
                ownerEmail: email,
                adminStatus: 'New',
                adminNotes: undefined,
              };
          pushOp('set', 'serviceReviews', id, sanitizeServiceReviewForCloud(safeReview));
        }
      }
      for (const id of oldRevMap.keys()) {
        if (!newRevMap.has(id)) {
          pushOp('delete', 'serviceReviews', id);
        }
      }
    }

    // Resident notifications (create owned, update read-only, delete owned)
    {
      const prevResNotifs = (prev.notifications || []).filter(
        (n) => n.recipientRole === 'resident'
      );
      const nextResNotifs = (next.notifications || []).filter(
        (n) => n.recipientRole === 'resident'
      );
      const oldMap = new Map(prevResNotifs.map((n) => [n.id, n]));
      const newMap = new Map(nextResNotifs.map((n) => [n.id, n]));
      for (const [id, n] of newMap) {
        const oldN = oldMap.get(id);
        if (!oldN) {
          pushOp(
            'set',
            'notifications',
            id,
            sanitizeNotificationForCloud({
              ...n,
              recipientRole: 'resident',
              ownerUid: user.uid,
              ownerEmail: email,
            })
          );
        } else if (oldN.read !== n.read) {
          pushOp('update', 'notifications', id, { read: n.read });
        }
      }
      for (const id of oldMap.keys()) {
        if (!newMap.has(id)) {
          pushOp('delete', 'notifications', id);
        }
      }
    }

    // Resident portalMessages (create messages to admin, mark direct messages read, delete own sent messages)
    {
      const prevMsgs = (prev.portalMessages || []).filter(
        (m) => m.recipientRole !== 'all_residents'
      );
      const nextMsgs = (next.portalMessages || []).filter(
        (m) => m.recipientRole !== 'all_residents'
      );
      const oldMap = new Map(prevMsgs.map((m) => [m.id, m]));
      const newMap = new Map(nextMsgs.map((m) => [m.id, m]));
      for (const [id, m] of newMap) {
        const oldM = oldMap.get(id);
        if (!oldM) {
          pushOp(
            'set',
            'portalMessages',
            id,
            sanitizePortalMessageForCloud({
              ...m,
              senderRole: 'resident',
              recipientRole: 'admin',
              kind: 'message',
              readByResident: true,
              readByAdmin: false,
              senderUid: user.uid,
              ownerUid: user.uid,
              ownerEmail: email,
            })
          );
        } else if (oldM.readByResident !== m.readByResident && m.recipientRole === 'resident') {
          pushOp('update', 'portalMessages', id, { readByResident: true });
        }
      }
      for (const id of oldMap.keys()) {
        const oldM = oldMap.get(id);
        if (!newMap.has(id) && oldM && oldM.senderRole === 'resident') {
          pushOp('delete', 'portalMessages', id);
        }
      }
    }

    // Allowed resident profile updates via targeted updateDoc patch ONLY
    const oldResMap = new Map(prev.students.map((s) => [s.id, s]));
    for (const s of next.students) {
      const oldS = oldResMap.get(s.id);
      if (oldS) {
        const matchesMe =
          s.ownerUid === user.uid ||
          (s.email && s.email.toLowerCase() === email);
        if (matchesMe) {
          const patch = computeResidentSelfServicePatch(oldS, s, user.uid);
          if (patch) {
            pushOp('update', 'residents', s.id, patch);
          }
        }
      }
    }
  }

  return ops;
}

export interface ExecuteSyncResult {
  status: 'synced' | 'queued' | 'conflict' | 'error';
  syncedCount: number;
  queuedCount: number;
  conflicts: SyncConflict[];
  errorMessage?: string;
}

const APPEND_ONLY_PATHS = new Set(['auditLog', 'reconciliations', 'stockMovements']);

/**
 * Executes SyncOps with 3-way baseline vs Firestore conflict detection,
 * offline queueing, and baseline progression.
 */
export async function executeSyncOps(
  ops: SyncOp[],
  options: {
    forceOverwriteKeys?: Set<string>;
    queueIfOffline?: boolean;
  } = {}
): Promise<ExecuteSyncResult> {
  return withSyncLock(() => executeSyncOpsInternal(ops, options));
}

async function executeSyncOpsInternal(
  rawOps: SyncOp[],
  options: {
    forceOverwriteKeys?: Set<string>;
    queueIfOffline?: boolean;
  } = {}
): Promise<ExecuteSyncResult> {
  const { forceOverwriteKeys = new Set<string>(), queueIfOffline = true } = options;

  // Re-sanitize queued ops so stale localStorage queue items also obey firestore.rules
  const sanitizeQueuedPayload = (
    path: string,
    data: Record<string, unknown>
  ): Record<string, unknown> => {
    if (path === 'config') return sanitizeConfigForCloud(data as unknown as HostelConfig);
    if (path === 'security') return sanitizeSecurityForCloud(data);
    if (path === 'rooms') return sanitizeRoomForCloud(data as unknown as Room);
    if (path === 'residents') return sanitizeResidentForCloud(data as unknown as Resident);
    if (path === 'payments') return sanitizePaymentForCloud(data as unknown as Payment);
    if (path === 'pendingPayments') {
      return sanitizePendingPaymentForCloud(data as unknown as PendingPayment);
    }
    if (path === 'damages') return sanitizeDamageForCloud(data as unknown as DamageCharge);
    if (path === 'expenses') return sanitizeExpenseForCloud(data as unknown as Expense);
    if (path === 'stays') return sanitizeStayForCloud(data as unknown as HolidayStay);
    if (path === 'journal') return sanitizeJournalForCloud(data as unknown as JournalEntry);
    if (path === 'reconciliations') {
      return sanitizeReconForCloud(data as unknown as ReconciliationRecord);
    }
    if (path === 'requests') return sanitizeRequestForCloud(data as unknown as ChangeRequest);
    if (path === 'applications') {
      return sanitizeAppForCloud(data as unknown as ApplicationRecord);
    }
    if (path === 'registrations') {
      return sanitizeRegForCloud(data as unknown as RegistrationRequest);
    }
    if (path === 'greetings') return sanitizeGreetingForCloud(data as unknown as GreetingMessage);
    if (path === 'inventoryTemplates') {
      return sanitizeTemplateForCloud(data as unknown as RoomInventoryTemplate);
    }
    if (path === 'inventoryInspections') {
      return sanitizeInspectionForCloud(data as unknown as InventoryInspection);
    }
    if (path === 'assets') return sanitizeAssetForCloud(data as unknown as HostelAsset);
    if (path === 'consumables') {
      return sanitizeConsumableForCloud(data as unknown as ConsumableItem);
    }
    if (path === 'stockMovements') {
      return sanitizeStockMovementForCloud(data as unknown as StockMovement);
    }
    if (path === 'maintenanceTasks') {
      return sanitizeMaintenanceTaskForCloud(data as unknown as MaintenanceTask);
    }
    if (path === 'hostelEvents') {
      return sanitizeHostelEventForCloud(data as unknown as HostelEvent);
    }
    if (path === 'notifications') {
      return sanitizeNotificationForCloud(data as unknown as AppNotification);
    }
    if (path === 'portalMessages') {
      return sanitizePortalMessageForCloud(data as unknown as PortalMessage);
    }
    if (path === 'plannerItems') {
      return sanitizePlannerItemForCloud(data as unknown as PlannerItem);
    }
    if (path === 'awardCategories') {
      return sanitizeAwardCategoryForCloud(data as unknown as AwardCategory);
    }
    if (path === 'awardNominees') {
      return sanitizeAwardNomineeForCloud(data as unknown as AwardNominee);
    }
    if (path === 'awardVotes') {
      return sanitizeAwardVoteForCloud(data as unknown as AwardVote);
    }
    if (path === 'awardWinners') {
      return sanitizeAwardWinnerForCloud(data as unknown as AwardWinner);
    }
    if (path === 'serviceReviews') {
      return sanitizeServiceReviewForCloud(data as unknown as ServiceReview);
    }
    if (path === 'slides') {
      return sanitizeSlideForCloud(data as unknown as BannerSlide);
    }
    return data;
  };

  const ops = rawOps.map((op) => {
    if (op.type !== 'set' || !op.data) return op;
    return { ...op, data: sanitizeQueuedPayload(op.path, op.data) };
  });

  if (ops.length === 0) {
    return {
      status: 'synced',
      syncedCount: 0,
      queuedCount: loadSyncQueue().length,
      conflicts: [],
    };
  }

  if (!navigator.onLine) {
    if (queueIfOffline) {
      const merged = enqueueSyncOps(loadSyncQueue(), ops);
      saveSyncQueue(merged);
      return {
        status: 'queued',
        syncedCount: 0,
        queuedCount: merged.length,
        conflicts: [],
      };
    }
    return {
      status: 'error',
      syncedCount: 0,
      queuedCount: loadSyncQueue().length,
      conflicts: [],
      errorMessage: 'Device is offline.',
    };
  }

  const baseline = { ...loadCloudBaseline() };
  const conflicts: SyncConflict[] = [];
  const opsToCommit: SyncOp[] = [];
  const remoteSnapshotMap = new Map<string, Record<string, unknown> | null>();
  const alreadyMatchedIds = new Set<string>();

  const opsToVerify: SyncOp[] = [];
  for (const op of ops) {
    const key = docBaselineKey(op.path, op.docId);
    if (APPEND_ONLY_PATHS.has(op.path) || forceOverwriteKeys.has(key)) {
      opsToCommit.push(op);
    } else {
      opsToVerify.push(op);
    }
  }

  // Fetch remote snapshots in bounded parallel chunks instead of serial round trips
  const VERIFY_CHUNK = 8;
  for (let i = 0; i < opsToVerify.length; i += VERIFY_CHUNK) {
    const chunk = opsToVerify.slice(i, i + VERIFY_CHUNK);
    const results = await Promise.all(
      chunk.map(async (op) => {
        const key = docBaselineKey(op.path, op.docId);
        try {
          const snap = await getDoc(doc(db, op.path, op.docId));
          const remoteData = snap.exists()
            ? stripUndefined(snap.data() as Record<string, unknown>)
            : null;
          return { op, key, remoteData, error: null as unknown };
        } catch (err) {
          return { op, key, remoteData: null, error: err as unknown };
        }
      })
    );

    const firstError = results.find((r) => r.error !== null)?.error;
    if (firstError) {
      if (isTransientNetworkError(firstError)) {
        const merged = queueIfOffline ? enqueueSyncOps(loadSyncQueue(), ops) : loadSyncQueue();
        if (queueIfOffline) saveSyncQueue(merged);
        return {
          status: 'queued',
          syncedCount: 0,
          queuedCount: merged.length,
          conflicts: [],
        };
      }
      return {
        status: 'error',
        syncedCount: 0,
        queuedCount: loadSyncQueue().length,
        conflicts: [],
        errorMessage:
          firstError instanceof Error ? firstError.message : 'Failed to verify remote record.',
      };
    }

    for (const { op, key, remoteData } of results) {
      remoteSnapshotMap.set(key, remoteData);

      // If server already reflects the exact intended change, treat as synced
      if (doesRemoteMatchOp(remoteData, op)) {
        alreadyMatchedIds.add(op.id);
        if (remoteData) {
          const norm = normalizeComparable(remoteData);
          if (norm) baseline[key] = norm;
        } else {
          delete baseline[key];
        }
        continue;
      }

      const baselineDoc = baseline[key] ?? null;

      if (baselineDoc) {
        const remoteDeleted = remoteData === null;
        const remoteChanged = remoteData !== null && recordsDiffer(remoteData, baselineDoc);
        if (remoteDeleted || remoteChanged) {
          conflicts.push({
            id: op.id,
            path: op.path,
            docId: op.docId,
            label: op.label,
            localData: op.data ? stripUndefined({ ...op.data }) : null,
            remoteData,
            baselineData: baselineDoc,
            detectedAt: new Date().toISOString(),
          });
          continue;
        }
      } else if (op.type === 'set' && remoteData !== null && recordsDiffer(remoteData, op.data)) {
        conflicts.push({
          id: op.id,
          path: op.path,
          docId: op.docId,
          label: op.label,
          localData: op.data ? stripUndefined({ ...op.data }) : null,
          remoteData,
          baselineData: null,
          detectedAt: new Date().toISOString(),
        });
        continue;
      }

      opsToCommit.push(op);
    }
  }

  const advanceBaselineForOps = (committed: SyncOp[]) => {
    for (const op of committed) {
      if (APPEND_ONLY_PATHS.has(op.path)) continue;
      const key = docBaselineKey(op.path, op.docId);
      if (op.type === 'delete') {
        delete baseline[key];
      } else if (op.type === 'set' && op.data) {
        const norm = normalizeComparable(op.data);
        if (norm) baseline[key] = norm;
      } else if (op.type === 'update' && op.data) {
        const baseObj = remoteSnapshotMap.get(key) || baseline[key] || {};
        const merged = normalizeComparable({ ...baseObj, ...op.data });
        if (merged) baseline[key] = merged;
      }
    }
  };

  // Commit non-conflicting ops with partial progress preservation
  if (opsToCommit.length > 0) {
    const commitRes = await commitRawBatchesTracked(opsToCommit);
    advanceBaselineForOps(commitRes.committedOps);

    if (commitRes.error) {
      saveCloudBaseline(baseline);

      const settledPartialIds = new Set<string>([
        ...alreadyMatchedIds,
        ...commitRes.committedOps.map((o) => o.id),
        ...commitRes.alreadySyncedIds,
        ...conflicts.map((c) => c.id),
      ]);
      const partialRemaining = loadSyncQueue().filter((o) => !settledPartialIds.has(o.id));
      const err = commitRes.error;

      if (isTransientNetworkError(err) || isQuotaExceededError(err)) {
        const uncommittedOps = opsToCommit.filter((o) => !settledPartialIds.has(o.id));
        const merged = queueIfOffline
          ? enqueueSyncOps(partialRemaining, uncommittedOps)
          : partialRemaining;
        if (queueIfOffline) saveSyncQueue(merged);
        return {
          status: isQuotaExceededError(err) ? 'error' : 'queued',
          syncedCount: commitRes.committedOps.length,
          queuedCount: merged.length,
          conflicts,
          errorMessage: isQuotaExceededError(err)
            ? 'Cloud free-tier daily write quota exceeded. Changes are safely queued locally.'
            : undefined,
        };
      }

      saveSyncQueue(partialRemaining);
      return {
        status: 'error',
        syncedCount: commitRes.committedOps.length,
        queuedCount: partialRemaining.length,
        conflicts,
        errorMessage: humanizeSyncError(err instanceof Error ? err.message : 'Cloud write rejected.'),
      };
    }
  }

  saveCloudBaseline(baseline);

  // Remove committed & already-matched ops from persistent queue; also remove
  // conflicted ops from auto-retry queue since they are surfaced in `conflicts`
  const settledIds = new Set(ops.map((o) => o.id));
  const currentQueue = loadSyncQueue();
  const remainingQueue = currentQueue.filter((o) => !settledIds.has(o.id));
  saveSyncQueue(remainingQueue);

  return {
    status: conflicts.length > 0 ? 'conflict' : 'synced',
    syncedCount: opsToCommit.length,
    queuedCount: remainingQueue.length,
    conflicts,
  };
}

/**
 * Diffs prev -> next and pushes immediately (or queues offline), returning explicit confirmation.
 */
export async function syncStateDiff(
  prev: HostelState,
  next: HostelState,
  isAdmin: boolean,
  user: User
): Promise<ExecuteSyncResult> {
  return withSyncLock(() => {
    const newOps = buildCloudDiffOps(prev, next, isAdmin, user);
    const existingQueue = loadSyncQueue().filter((op) =>
      isAdmin ? op.role === 'admin' : op.ownerUid === user.uid
    );
    const combined = enqueueSyncOps(existingQueue, newOps);

    if (combined.length === 0) {
      return Promise.resolve({
        status: 'synced',
        syncedCount: 0,
        queuedCount: loadSyncQueue().length,
        conflicts: [],
      });
    }

    return executeSyncOpsInternal(combined, { queueIfOffline: true });
  });
}

/**
 * Flushes any queued offline mutations for the currently signed-in verified user.
 */
export async function flushSyncQueue(
  isAdmin: boolean,
  user: User
): Promise<ExecuteSyncResult> {
  return withSyncLock(() => {
    const queue = loadSyncQueue();
    const relevant = queue.filter((op) =>
      isAdmin ? op.role === 'admin' : op.ownerUid === user.uid || op.ownerEmail === (user.email || '').toLowerCase()
    );
    if (relevant.length === 0) {
      return Promise.resolve({
        status: 'synced',
        syncedCount: 0,
        queuedCount: queue.length,
        conflicts: [],
      });
    }
    return executeSyncOpsInternal(relevant, { queueIfOffline: true });
  });
}

/**
 * Resolves a single conflict by force-pushing the local version to Firestore.
 */
export async function forcePushConflictVersion(
  conflict: SyncConflict,
  isAdmin: boolean,
  user: User,
  localState: HostelState
): Promise<ExecuteSyncResult> {
  return withSyncLock(() => {
    let op: SyncOp | null = null;
    const now = new Date().toISOString();
    const studentsById = new Map(localState.students.map((s) => [s.id, s]));

    if (!isAdmin && conflict.path === 'residents') {
      const res = localState.students.find((s) => s.id === conflict.docId);
      if (res && conflict.localData) {
        op = {
          id: `force_${conflict.id}`,
          type: 'update',
          path: conflict.path,
          docId: conflict.docId,
          label: conflict.label,
          data: conflict.localData,
          createdAt: now,
          role: 'student',
          ownerUid: user.uid,
          ownerEmail: (user.email || '').toLowerCase(),
        };
      }
    } else if (conflict.localData) {
      let data = conflict.localData;
      if (conflict.path === 'config' && conflict.docId === 'hostel') {
        data = sanitizeConfigForCloud({
          ...localState.cfg,
          ...(conflict.localData as Partial<HostelConfig>),
        });
      } else if (conflict.path === 'residents') {
        const res = localState.students.find((s) => s.id === conflict.docId);
        if (res) data = sanitizeResidentForCloud(res);
      } else if (conflict.path === 'payments') {
        const pay = localState.pays.find((p) => p.id === conflict.docId);
        if (pay) data = sanitizePaymentForCloud(pay, studentsById);
      }
      op = {
        id: `force_${conflict.id}`,
        type: 'set',
        path: conflict.path,
        docId: conflict.docId,
        label: conflict.label,
        data,
        createdAt: now,
        role: isAdmin ? 'admin' : 'student',
        ownerUid: user.uid,
        ownerEmail: (user.email || '').toLowerCase(),
      };
    } else {
      op = {
        id: `force_${conflict.id}`,
        type: 'delete',
        path: conflict.path,
        docId: conflict.docId,
        label: conflict.label,
        createdAt: now,
        role: isAdmin ? 'admin' : 'student',
        ownerUid: user.uid,
        ownerEmail: (user.email || '').toLowerCase(),
      };
    }

    if (!op) {
      return Promise.resolve({
        status: 'error',
        syncedCount: 0,
        queuedCount: loadSyncQueue().length,
        conflicts: [],
        errorMessage: 'Unable to reconstruct local version for sync.',
      });
    }

    return executeSyncOpsInternal([op], {
      forceOverwriteKeys: new Set([docBaselineKey(conflict.path, conflict.docId)]),
      queueIfOffline: true,
    });
  });
}

/**
 * Legacy-compatible wrapper preserved for callers that only await completion.
 */
export async function pushCloudDiff(
  prev: HostelState,
  next: HostelState,
  isAdmin: boolean,
  user: User
): Promise<void> {
  const res = await syncStateDiff(prev, next, isAdmin, user);
  if (res.status === 'error') {
    throw new Error(res.errorMessage || 'Cloud sync failed.');
  }
}

/**
 * Helper to delete a resident's pending payment directly if needed.
 */
export async function deleteCloudDoc(path: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, path, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${path}/${id}`);
  }
}

/**
 * Updates cached baseline entries for `slides/*` after a real-time listener snapshot.
 */
export function syncSlidesBaseline(slides: BannerSlide[]): void {
  const baseline = { ...loadCloudBaseline() };
  for (const key of Object.keys(baseline)) {
    if (key.startsWith('slides/')) {
      delete baseline[key];
    }
  }
  (slides || []).forEach((sl) => {
    const norm = normalizeComparable(sanitizeSlideForCloud(sl));
    if (norm) {
      baseline[docBaselineKey('slides', sl.id)] = norm;
    }
  });
  saveCloudBaseline(baseline);
}

/**
 * Real-time listener so residents & admins immediately see newly uploaded,
 * reordered, or removed slideshow pictures without needing a manual reload.
 */
export function subscribeToSlides(
  onUpdate: (slides: BannerSlide[]) => void
): () => void {
  const q = query(collection(db, 'slides'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const next = snap.docs
        .map((d) => d.data() as BannerSlide)
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
      onUpdate(next);
    },
    () => {
      // Non-blocking: ignore transient listener errors and retain cached slides
    }
  );
}

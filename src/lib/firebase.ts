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
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { seedEmptyState } from './storage';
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
import type {
  ApplicationRecord,
  AuditLogEntry,
  ChangeRequest,
  DamageCharge,
  Expense,
  HolidayStay,
  HostelConfig,
  HostelState,
  JournalEntry,
  Payment,
  PendingPayment,
  ReconciliationRecord,
  RegistrationRequest,
  Resident,
  Room,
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
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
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

export function getUpgradeConsoleUrl(): string {
  return `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
}

export function getPendingSyncCount(): number {
  return loadSyncQueue().length;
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
  if (!user.emailVerified) return false;
  if (user.email?.toLowerCase() === ADMIN_BOOTSTRAP_EMAIL) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

function sanitizeConfigForCloud(cfg: HostelConfig): Record<string, unknown> {
  // Never store admin password hash (`ah`) in shared cloud config doc.
  const { ah: _omitHash, ...rest } = cfg;
  return stripUndefined({
    ...rest,
    name: String(rest.name || 'TENACITY Hostel').slice(0, 120),
    shortName: String(rest.shortName || 'TNCTY').slice(0, 24),
    slogan: String(rest.slogan || '').slice(0, 200),
    location: String(rest.location || '').slice(0, 120),
    cur: String(rest.cur || 'MK').slice(0, 12),
    sem: String(rest.sem || 'Semester 1').slice(0, 80),
    terms: String(rest.terms || '').slice(0, 12000),
    paymentInstructions: String(rest.paymentInstructions || '').slice(0, 2000),
    receiptFooter: String(rest.receiptFooter || '').slice(0, 400),
    paymentMethods: (rest.paymentMethods || []).slice(0, 20),
    expenseCategories: (rest.expenseCategories || []).slice(0, 30),
    customSettings: (rest.customSettings || []).slice(0, 30),
    ...(rest.adminName ? { adminName: String(rest.adminName).slice(0, 120) } : {}),
    ...(rest.adminPhoto ? { adminPhoto: String(rest.adminPhoto).slice(0, 65000) } : {}),
    ...(rest.adminTheme ? { adminTheme: rest.adminTheme } : {}),
    updatedAt: new Date().toISOString(),
  });
}

function sanitizeResidentForCloud(r: Resident): Record<string, unknown> {
  // Omit base64 `idimg` so docs stay small and under Firestore 1MB limit.
  const { idimg: _omitImg, ...rest } = r;
  return stripUndefined({
    ...rest,
    name: String(rest.name || '').slice(0, 140),
    phone: String(rest.phone || '').slice(0, 40),
    email: rest.email ? String(rest.email).toLowerCase().slice(0, 200) : '',
  });
}

function sanitizeRegForCloud(r: RegistrationRequest): Record<string, unknown> {
  const { idimg: _omitImg, ...rest } = r;
  return stripUndefined({
    ...rest,
    email: String(rest.email || '').toLowerCase().slice(0, 200),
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

    const [pays, pendRemote, dmg, reqRemote] = await Promise.all([
      loadOwned<Payment>('payments'),
      loadOwned<PendingPayment>('pendingPayments'),
      loadOwned<DamageCharge>('damages'),
      loadOwned<ChangeRequest>('requests'),
    ]);

    // Merge still-queued resident pendingPayments/requests so offline submissions stay visible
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
    };

    if (cfgDoc || myResidents.length > 0) {
      updateBaselineFromPull(nextState, false, user, cfgDoc, null, pendingKeys);
    }

    return {
      hasCloudData: Boolean(cfgDoc || myResidents.length > 0),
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
    metaSnap,
    secSnap,
  ] = await Promise.all([
    loadAll<Resident>('residents', 500),
    loadAll<Payment>('payments', 500),
    loadAll<PendingPayment>('pendingPayments', 200),
    loadAll<DamageCharge>('damages', 300),
    loadAll<Expense>('expenses', 300),
    loadAll<HolidayStay>('stays', 200),
    loadAll<JournalEntry>('journal', 500),
    loadAll<ReconciliationRecord>('reconciliations', 100),
    loadAll<ChangeRequest>('requests', 200),
    loadAll<ApplicationRecord>('applications', 200),
    loadAll<RegistrationRequest>('registrations', 200),
    loadAll<AuditLogEntry & { id?: string }>('auditLog', 300),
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

  const nextState: HostelState = {
    ...base,
    cfg: {
      ...base.cfg,
      ...(cfgDoc ? (cfgDoc as Partial<HostelConfig>) : {}),
      ah: localState.cfg.ah, // Always preserve local admin password hash
    },
    rateHistory: meta.rateHistory || base.rateHistory,
    rooms,
    students,
    pays,
    pend,
    dmg,
    exp,
    stays,
    journal: sortedJournal,
    reconciliations,
    req,
    apps,
    regs,
    rem: meta.rem || [],
    sems: meta.sems || [],
    log: sortedLog,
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
        makeOp(
          'set',
          'security',
          user.uid,
          stripUndefined({
            ...state.security,
            updatedAt: now,
          })
        )
      );
    }
  }

  const studentsById = new Map(state.students.map((s) => [s.id, s]));

  state.rooms.forEach((r) => ops.push(makeOp('set', 'rooms', r.id, stripUndefined({ ...r }))));
  state.students.forEach((s) =>
    ops.push(makeOp('set', 'residents', s.id, sanitizeResidentForCloud(s)))
  );
  state.pays.forEach((p) =>
    ops.push(makeOp('set', 'payments', p.id, stripUndefined({ ...enrichOwner(p, studentsById) })))
  );
  state.pend.forEach((p) =>
    ops.push(
      makeOp('set', 'pendingPayments', p.id, stripUndefined({ ...enrichOwner(p, studentsById) }))
    )
  );
  state.dmg.forEach((d) =>
    ops.push(makeOp('set', 'damages', d.id, stripUndefined({ ...enrichOwner(d, studentsById) })))
  );
  state.exp.forEach((e) => ops.push(makeOp('set', 'expenses', e.id, stripUndefined({ ...e }))));
  state.stays.forEach((h) => ops.push(makeOp('set', 'stays', h.id, stripUndefined({ ...h }))));
  state.journal.forEach((j) => ops.push(makeOp('set', 'journal', j.id, stripUndefined({ ...j }))));
  state.reconciliations.forEach((r) =>
    ops.push(makeOp('set', 'reconciliations', r.id, stripUndefined({ ...r })))
  );
  state.req.forEach((r) =>
    ops.push(makeOp('set', 'requests', r.id, stripUndefined({ ...enrichOwner(r, studentsById) })))
  );
  state.apps.forEach((a) =>
    ops.push(makeOp('set', 'applications', a.id, stripUndefined({ ...a })))
  );
  state.regs.forEach((r) =>
    ops.push(makeOp('set', 'registrations', r.id, sanitizeRegForCloud(r)))
  );
  state.log.slice(-150).forEach((entry, idx) => {
    const id = auditDocId(entry, idx);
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

async function commitRawBatches(ops: SyncOp[]): Promise<void> {
  if (ops.length === 0) return;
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
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, slice[0]?.path || 'batch');
    }
  }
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
      pushOp(
        'set',
        'security',
        user.uid,
        stripUndefined({
          ...next.security,
          updatedAt: now,
        })
      );
    }

    diffCollection('rooms', prev.rooms, next.rooms, (r) => stripUndefined({ ...r }), true);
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
      (p) => stripUndefined({ ...enrichOwner(p, studentsById) }),
      false
    );
    diffCollection(
      'pendingPayments',
      prev.pend,
      next.pend,
      (p) => stripUndefined({ ...enrichOwner(p, studentsById) }),
      true
    );
    diffCollection(
      'damages',
      prev.dmg,
      next.dmg,
      (d) => stripUndefined({ ...enrichOwner(d, studentsById) }),
      false
    );
    diffCollection('expenses', prev.exp, next.exp, (e) => stripUndefined({ ...e }), false);
    diffCollection('stays', prev.stays, next.stays, (h) => stripUndefined({ ...h }), false);
    diffCollection('journal', prev.journal, next.journal, (j) => stripUndefined({ ...j }), false);
    diffCollection(
      'reconciliations',
      prev.reconciliations,
      next.reconciliations,
      (r) => stripUndefined({ ...r }),
      false
    );
    diffCollection(
      'requests',
      prev.req,
      next.req,
      (r) => stripUndefined({ ...enrichOwner(r, studentsById) }),
      false
    );
    diffCollection('applications', prev.apps, next.apps, (a) => stripUndefined({ ...a }), true);
    diffCollection(
      'registrations',
      prev.regs,
      next.regs,
      (r) => sanitizeRegForCloud(r),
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
          stripUndefined({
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
          stripUndefined({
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

const APPEND_ONLY_PATHS = new Set(['auditLog', 'reconciliations']);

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
  const { forceOverwriteKeys = new Set<string>(), queueIfOffline = true } = options;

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

  for (const op of ops) {
    const key = docBaselineKey(op.path, op.docId);

    if (APPEND_ONLY_PATHS.has(op.path) || forceOverwriteKeys.has(key)) {
      opsToCommit.push(op);
      continue;
    }

    let remoteData: Record<string, unknown> | null = null;
    try {
      const snap = await getDoc(doc(db, op.path, op.docId));
      remoteData = snap.exists() ? stripUndefined(snap.data() as Record<string, unknown>) : null;
      remoteSnapshotMap.set(key, remoteData);
    } catch (err) {
      if (isTransientNetworkError(err)) {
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
        errorMessage: err instanceof Error ? err.message : 'Failed to verify remote record.',
      };
    }

    // If server already reflects the exact intended change, treat as synced
    if (doesRemoteMatchOp(remoteData, op)) {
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

  // Commit non-conflicting ops
  if (opsToCommit.length > 0) {
    try {
      await commitRawBatches(opsToCommit);
    } catch (err) {
      if (isTransientNetworkError(err) || isQuotaExceededError(err)) {
        const merged = queueIfOffline ? enqueueSyncOps(loadSyncQueue(), opsToCommit) : loadSyncQueue();
        if (queueIfOffline) saveSyncQueue(merged);
        return {
          status: isQuotaExceededError(err) ? 'error' : 'queued',
          syncedCount: 0,
          queuedCount: merged.length,
          conflicts,
          errorMessage: isQuotaExceededError(err)
            ? 'Cloud free-tier daily write quota exceeded. Changes are safely queued locally.'
            : undefined,
        };
      }
      return {
        status: 'error',
        syncedCount: 0,
        queuedCount: loadSyncQueue().length,
        conflicts,
        errorMessage: err instanceof Error ? err.message : 'Cloud write rejected.',
      };
    }

    // Advance baseline for committed ops
    for (const op of opsToCommit) {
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
  const newOps = buildCloudDiffOps(prev, next, isAdmin, user);
  const existingQueue = loadSyncQueue().filter((op) =>
    isAdmin ? op.role === 'admin' : op.ownerUid === user.uid
  );
  const combined = enqueueSyncOps(existingQueue, newOps);

  if (combined.length === 0) {
    return {
      status: 'synced',
      syncedCount: 0,
      queuedCount: loadSyncQueue().length,
      conflicts: [],
    };
  }

  return executeSyncOps(combined, { queueIfOffline: true });
}

/**
 * Flushes any queued offline mutations for the currently signed-in verified user.
 */
export async function flushSyncQueue(
  isAdmin: boolean,
  user: User
): Promise<ExecuteSyncResult> {
  const queue = loadSyncQueue();
  const relevant = queue.filter((op) =>
    isAdmin ? op.role === 'admin' : op.ownerUid === user.uid || op.ownerEmail === (user.email || '').toLowerCase()
  );
  if (relevant.length === 0) {
    return {
      status: 'synced',
      syncedCount: 0,
      queuedCount: queue.length,
      conflicts: [],
    };
  }
  return executeSyncOps(relevant, { queueIfOffline: true });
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
      data = sanitizeConfigForCloud(localState.cfg);
    } else if (conflict.path === 'residents') {
      const res = localState.students.find((s) => s.id === conflict.docId);
      if (res) data = sanitizeResidentForCloud(res);
    } else if (conflict.path === 'payments') {
      const pay = localState.pays.find((p) => p.id === conflict.docId);
      if (pay) data = stripUndefined({ ...enrichOwner(pay, studentsById) });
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
    return {
      status: 'error',
      syncedCount: 0,
      queuedCount: loadSyncQueue().length,
      conflicts: [],
      errorMessage: 'Unable to reconstruct local version for sync.',
    };
  }

  return executeSyncOps([op], {
    forceOverwriteKeys: new Set([docBaselineKey(conflict.path, conflict.docId)]),
    queueIfOffline: true,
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

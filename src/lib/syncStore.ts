import type { Resident } from '../types';

export const BASELINE_STORAGE_KEY = 'tncty_cloud_baseline_v1';
export const SYNC_QUEUE_STORAGE_KEY = 'tncty_sync_queue_v1';

export interface SyncOp {
  id: string;
  type: 'set' | 'update' | 'delete';
  path: string;
  docId: string;
  label: string;
  data?: Record<string, unknown>;
  createdAt: string;
  role: 'admin' | 'student';
  ownerUid?: string;
  ownerEmail?: string;
}

export type CloudBaselineMap = Record<string, Record<string, unknown>>;

let memoryBaseline: CloudBaselineMap | null = null;
let lastBaselineRaw: string | null = null;
let memoryQueue: SyncOp[] | null = null;
let lastQueueRaw: string | null = null;

export function invalidateSyncStoreCache(): void {
  memoryBaseline = null;
  lastBaselineRaw = null;
  memoryQueue = null;
  lastQueueRaw = null;
}

export function docBaselineKey(path: string, docId: string): string {
  return `${path}/${docId}`;
}

export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Normalize a document record for equality/conflict checks:
 * strips `undefined`, volatile `updatedAt` timestamps, and local-only `idimg` blobs.
 */
export function normalizeComparable(
  value: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!value) return null;
  const cleaned = stripUndefined({ ...value });
  delete cleaned.updatedAt;
  delete cleaned.idimg;
  return cleaned;
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[k] = stableSortValue((value as Record<string, unknown>)[k]);
    }
    return sorted;
  }
  return value;
}

export function shallowJsonEq(a: unknown, b: unknown): boolean {
  return JSON.stringify(stableSortValue(a)) === JSON.stringify(stableSortValue(b));
}

export function recordsDiffer(
  a: Record<string, unknown> | null | undefined,
  b: Record<string, unknown> | null | undefined
): boolean {
  return !shallowJsonEq(normalizeComparable(a), normalizeComparable(b));
}

export function doesRemoteMatchOp(
  remoteData: Record<string, unknown> | null,
  op: SyncOp
): boolean {
  if (op.type === 'delete') return remoteData === null;
  if (!remoteData || !op.data) return false;
  if (op.type === 'set') {
    return !recordsDiffer(remoteData, op.data);
  }
  // For partial updateDoc: verify every intended field on remote already equals op.data
  const normRemote = normalizeComparable(remoteData) || {};
  const normUpdate = normalizeComparable(op.data) || {};
  return Object.entries(normUpdate).every(([k, v]) =>
    shallowJsonEq(normRemote[k], v)
  );
}

export function loadCloudBaseline(): CloudBaselineMap {
  try {
    const raw = localStorage.getItem(BASELINE_STORAGE_KEY);
    if (memoryBaseline !== null && raw === lastBaselineRaw) {
      return memoryBaseline;
    }
    lastBaselineRaw = raw;
    memoryBaseline = raw ? (JSON.parse(raw) as CloudBaselineMap) : {};
    return memoryBaseline;
  } catch {
    if (memoryBaseline) return memoryBaseline;
    memoryBaseline = {};
    return memoryBaseline;
  }
}

export function saveCloudBaseline(map: CloudBaselineMap): void {
  memoryBaseline = map;
  try {
    const serialized = JSON.stringify(map);
    localStorage.setItem(BASELINE_STORAGE_KEY, serialized);
    lastBaselineRaw = serialized;
  } catch {
    // Keep memoryBaseline even if localStorage is tight
  }
}

export function loadSyncQueue(): SyncOp[] {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_STORAGE_KEY);
    if (memoryQueue !== null && raw === lastQueueRaw) {
      return memoryQueue;
    }
    lastQueueRaw = raw;
    memoryQueue = raw ? (JSON.parse(raw) as SyncOp[]) : [];
    return memoryQueue;
  } catch {
    if (memoryQueue) return memoryQueue;
    memoryQueue = [];
    return memoryQueue;
  }
}

export function saveSyncQueue(ops: SyncOp[]): void {
  memoryQueue = ops;
  try {
    if (ops.length === 0) {
      localStorage.removeItem(SYNC_QUEUE_STORAGE_KEY);
      lastQueueRaw = null;
    } else {
      const serialized = JSON.stringify(ops);
      localStorage.setItem(SYNC_QUEUE_STORAGE_KEY, serialized);
      lastQueueRaw = serialized;
    }
  } catch {
    // Keep memoryQueue even if localStorage write fails
  }
}

/**
 * Coalesces sequential pending ops targeting the same Firestore document so
 * offline edits merge cleanly without redundant writes.
 */
export function enqueueSyncOps(
  existing: SyncOp[],
  incoming: SyncOp[]
): SyncOp[] {
  const byKey = new Map<string, SyncOp>();
  const orderedKeys: string[] = [];

  const applyOp = (op: SyncOp) => {
    const key = docBaselineKey(op.path, op.docId);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, op);
      orderedKeys.push(key);
      return;
    }

    if (op.type === 'delete') {
      byKey.set(key, op);
      return;
    }

    if (op.type === 'set') {
      byKey.set(key, op);
      return;
    }

    // op.type === 'update'
    if (prev.type === 'set' && prev.data && op.data) {
      byKey.set(key, {
        ...op,
        type: 'set',
        data: { ...prev.data, ...op.data },
      });
    } else if (prev.type === 'update' && prev.data && op.data) {
      byKey.set(key, {
        ...op,
        type: 'update',
        data: { ...prev.data, ...op.data },
      });
    } else {
      byKey.set(key, op);
    }
  };

  existing.forEach(applyOp);
  incoming.forEach(applyOp);

  return orderedKeys
    .map((k) => byKey.get(k))
    .filter((x): x is SyncOp => Boolean(x));
}

const RESIDENT_SELF_ALLOWED_KEYS = [
  'terms',
  'pin',
  'must',
  'activated',
  'actTokenHash',
  'actExp',
  'preferredName',
  'notice',
  'leave',
  'leaving',
  'ren',
  'idt',
  'idn',
  'idStatus',
  'photo',
  'theme',
  'academicYear',
  'stg',
  'academicYearUpdatedAt',
  'yearConfirmationPending',
  'yearConfirmationStatus',
] as const;

/**
 * Computes strictly the minimal `updateDoc` payload allowed by `firestore.rules`
 * for a resident updating their own record (never clobbering untouched fields).
 */
export function computeResidentSelfServicePatch(
  prev: Resident,
  next: Resident,
  userUid?: string
): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};

  for (const field of RESIDENT_SELF_ALLOWED_KEYS) {
    if (!shallowJsonEq(prev[field], next[field]) && next[field] !== undefined) {
      patch[field] = stripUndefined(next[field]);
    }
  }

  if ('pin' in patch && !('must' in patch)) {
    patch.must = Boolean(next.must);
  }

  if (Object.keys(patch).length === 0) return null;

  if (userUid && prev.ownerUid !== userUid) {
    patch.ownerUid = userUid;
  }

  return patch;
}

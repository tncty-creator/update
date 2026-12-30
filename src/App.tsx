import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { AdminPortal } from './components/AdminPortal';
import { LoginView } from './components/LoginView';
import { NewResidentOnboardingPortal } from './components/NewResidentOnboardingPortal';
import { OwnerVerifyGate } from './components/OwnerVerifyGate';
import {
  OfflineIndicator,
  type CloudSyncState,
} from './components/PWAControls';
import { ResidentPortal } from './components/ResidentPortal';
import { ShowcaseView } from './components/ShowcaseView';
import { StaffPortal } from './components/StaffPortal';
import { normalizeReferralCode } from './lib/showcase';
import {
  bindStaffGoogleAccount,
  fetchStaffAccountByGoogleUser,
  normalizeVisitorPassCode,
} from './lib/visitorPass';
import { SponsorStatementPublicPage } from './components/SponsorStatementView';
import { SyncConflictModal } from './components/SyncConflictModal';
import { BrandLogo, Toast } from './components/ui';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  auth,
  checkIsAdminUser,
  clearWorkspaceAccessToken,
  flushSyncQueue,
  forcePushConflictVersion,
  getPendingSyncCount,
  googleProvider,
  humanizeSyncError,
  isQuotaExceededError,
  isTransientNetworkError,
  pullCloudState,
  pullResidentByGoogleUser,
  pushFullCloudState,
  subscribeToSlides,
  syncSlidesBaseline,
  syncStateDiff,
  testConnection,
  type ExecuteSyncResult,
} from './lib/firebase';
import {
  clearPendingAdminLocalConfigEdit,
  clearPendingAdminLocalSlidesEdit,
  clearPendingResidentLocalEdit,
  clearPersistedSession,
  loadPendingAdminLocalConfig,
  loadPendingAdminLocalSlides,
  loadPendingResidentLocalEdits,
  loadPersistedSession,
  recordPendingAdminLocalConfigEdit,
  recordPendingAdminLocalSlidesEdit,
  recordPendingResidentLocalEdit,
  savePersistedSession,
  SESSION_STORAGE_KEY,
  touchPersistedSessionActivity,
  validateAndRestoreSession,
  type PendingAdminConfigPatch,
} from './lib/session';
import { buildSampleState, loadState, saveState, STORAGE_KEY } from './lib/storage';
import {
  BASELINE_STORAGE_KEY,
  computeResidentSelfServicePatch,
  docBaselineKey,
  invalidateSyncStoreCache,
  loadCloudBaseline,
  loadSyncQueue,
  normalizeComparable,
  saveCloudBaseline,
  saveSyncQueue,
  shallowJsonEq,
  SYNC_QUEUE_STORAGE_KEY,
} from './lib/syncStore';
import {
  applyThemeToDocument,
  getDefaultTheme,
  loadDeviceTheme,
} from './lib/theme';
import type {
  AuthMethod,
  AuthSession,
  HostelConfig,
  HostelState,
  InterfaceThemePrefs,
  Resident,
  SyncConflict,
  SyncOutcome,
} from './types';

interface ToastState {
  message: string;
  tone: 'info' | 'success' | 'error';
}

export default function App() {
  const isOnline = useOnlineStatus();
  const [state, setState] = useState<HostelState>(() => loadState());
  const stateRef = useRef<HostelState>(state);
  stateRef.current = state;

  const [statementToken, setStatementToken] = useState<string | null>(() => {
    try {
      const val = new URLSearchParams(window.location.search).get('statement');
      return val && val.trim() ? val.trim() : null;
    } catch {
      return null;
    }
  });

  const handleExitStatement = useCallback(() => {
    setStatementToken(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('statement');
      window.history.replaceState({}, '', url.toString());
    } catch {
      /* ignore */
    }
  }, []);

  const [referralCodeParam, setReferralCodeParam] = useState<string | null>(() => {
    try {
      return normalizeReferralCode(new URLSearchParams(window.location.search).get('ref'));
    } catch {
      return null;
    }
  });
  const [gatePassParam, setGatePassParam] = useState<string | null>(() => {
    try {
      const raw = new URLSearchParams(window.location.search).get('gatepass');
      return raw ? normalizeVisitorPassCode(raw) : null;
    } catch {
      return null;
    }
  });
  const [showcaseOpen, setShowcaseOpen] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('statement')) return false;
      if (params.get('activate')) return false;
      if (params.get('gatepass')) return false;
      const view = params.get('view');
      const ref = normalizeReferralCode(params.get('ref'));
      return view === 'showcase' || Boolean(ref);
    } catch {
      return false;
    }
  });
  const [openRegFromShowcase, setOpenRegFromShowcase] = useState(false);

  const [session, setSession] = useState<AuthSession | null>(null);
  const sessionRef = useRef<AuthSession | null>(session);
  sessionRef.current = session;

  const [pendingAdminVerify, setPendingAdminVerify] = useState(false);
  const [pendingAdminAuthMethod, setPendingAdminAuthMethod] =
    useState<AuthMethod>('local');
  const [toast, setToast] = useState<ToastState | null>(null);

  // Firebase Cloud Auth + Sync state
  const [authReady, setAuthReady] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudIsAdmin, setCloudIsAdmin] = useState(false);
  const [syncState, setSyncState] = useState<CloudSyncState>('local');
  const [lastCloudSync, setLastCloudSync] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() =>
    getPendingSyncCount()
  );
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const conflictsRef = useRef<SyncConflict[]>(conflicts);
  conflictsRef.current = conflicts;

  const [conflictModalOpen, setConflictModalOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [previewTheme, setPreviewTheme] = useState<InterfaceThemePrefs | null>(null);

  const hasRestoredRef = useRef(false);
  const googleSignInLockRef = useRef(false);
  const flushingRef = useRef(false);
  const pendingAdminVerifyRef = useRef(pendingAdminVerify);
  pendingAdminVerifyRef.current = pendingAdminVerify;
  const cloudIsAdminRef = useRef(cloudIsAdmin);
  cloudIsAdminRef.current = cloudIsAdmin;
  const lastStorageRawRef = useRef<string | null>(
    typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
  );

  // Isolate saved themes per portal/account so Admin & Resident never bleed themes
  const activeSavedTheme = React.useMemo(() => {
    if (session?.role === 'admin') {
      return state.cfg.adminTheme ?? getDefaultTheme('light');
    }
    if (session?.role === 'student' && session.id) {
      const res = state.students.find((s) => s.id === session.id);
      return res?.theme ?? getDefaultTheme('light');
    }
    return loadDeviceTheme();
  }, [session, state.cfg.adminTheme, state.students]);

  // Reset any un-applied theme preview whenever switching portal/account
  useEffect(() => {
    setPreviewTheme(null);
  }, [session?.role, session?.id]);

  useEffect(() => {
    applyThemeToDocument(
      previewTheme ?? activeSavedTheme,
      !previewTheme && !session
    );
  }, [previewTheme, activeSavedTheme, session]);

  const handlePreviewTheme = useCallback((theme: InterfaceThemePrefs) => {
    setPreviewTheme(theme);
  }, []);

  const handleRevertThemePreview = useCallback(() => {
    setPreviewTheme(null);
  }, []);

  const notify = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      setToast({ message: humanizeSyncError(message), tone });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Run startup Firestore connectivity check once
  useEffect(() => {
    void testConnection();
  }, []);

  const mergeConflicts = useCallback((incoming: SyncConflict[]) => {
    if (incoming.length === 0) return;
    setConflicts((prev) => {
      const map = new Map<string, SyncConflict>();
      prev.forEach((c) => map.set(docBaselineKey(c.path, c.docId), c));
      incoming.forEach((c) => map.set(docBaselineKey(c.path, c.docId), c));
      return Array.from(map.values());
    });
    setConflictModalOpen(true);
  }, []);

  const applySyncResult = useCallback(
    (res: ExecuteSyncResult): SyncOutcome => {
      setPendingSyncCount(res.queuedCount);
      if (res.conflicts.length > 0) {
        mergeConflicts(res.conflicts);
        setSyncState('conflict');
        return {
          localOk: true,
          cloudStatus: 'conflict',
          message:
            'Saved locally, but a cloud conflict was detected with another device. Review and choose which version to keep.',
          conflicts: res.conflicts,
        };
      }
      if (res.status === 'synced') {
        if (res.syncedCount > 0) {
          setLastCloudSync(new Date().toISOString());
        }
        setSyncState(
          res.queuedCount > 0 ? 'queued' : navigator.onLine ? 'synced' : 'offline'
        );
        return {
          localOk: true,
          cloudStatus: res.queuedCount > 0 ? 'queued' : 'synced',
          message:
            res.queuedCount > 0
              ? 'Saved locally; additional offline changes are still queued.'
              : 'Saved and confirmed in the cloud.',
        };
      }
      if (res.status === 'queued') {
        setSyncState(navigator.onLine ? 'queued' : 'offline');
        return {
          localOk: true,
          cloudStatus: 'queued',
          message:
            'Saved on this device and queued to sync automatically when online.',
        };
      }
      setSyncState(navigator.onLine ? 'error' : 'offline');
      return {
        localOk: true,
        cloudStatus: 'error',
        message: humanizeSyncError(
          res.errorMessage ||
          'Saved locally on this device, but cloud sync could not be confirmed.'
        ),
      };
    },
    [mergeConflicts]
  );

  const persistActiveSession = useCallback(
    (
      next: AuthSession,
      method: AuthMethod,
      user?: User | null
    ) => {
      savePersistedSession({
        ...next,
        authMethod: method,
        cloudUid: method === 'google' ? user?.uid : undefined,
        cloudEmail: method === 'google' ? user?.email || undefined : undefined,
        lastActivityAt: Date.now(),
        createdAt: loadPersistedSession()?.createdAt ?? Date.now(),
      });
    },
    []
  );

  /**
   * Reconciles any offline/local self-service changes a resident made before
   * connecting Google Cloud Sync (e.g., changing temporary password offline/locally).
   */
  const reconcilePendingResidentLocalEdits = useCallback(
    async (baseState: HostelState, user: User): Promise<HostelState> => {
      const pendingEdits = loadPendingResidentLocalEdits();
      const email = (user.email || '').toLowerCase();
      let working = baseState;

      for (const edit of Object.values(pendingEdits)) {
        const remoteRes = working.students.find(
          (s) =>
            s.id === edit.residentId &&
            (s.ownerUid === user.uid ||
              (s.email && s.email.toLowerCase() === email))
        );
        if (!remoteRes) continue;

        const draft: HostelState = JSON.parse(JSON.stringify(working));
        const target = draft.students.find((s) => s.id === remoteRes.id);
        if (!target) continue;

        Object.assign(target, edit.fields);
        target.ownerUid = user.uid;

        const patch = computeResidentSelfServicePatch(remoteRes, target, user.uid);
        if (!patch) {
          clearPendingResidentLocalEdit(remoteRes.id);
          continue;
        }

        const res = await syncStateDiff(working, draft, false, user);
        applySyncResult(res);
        if (res.status === 'synced') {
          clearPendingResidentLocalEdit(remoteRes.id);
          saveState(draft);
          lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
          working = draft;
        } else if (res.status === 'queued' || res.status === 'conflict') {
          saveState(draft);
          lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
          working = draft;
        }
      }

      return working;
    },
    [applySyncResult]
  );

  /**
   * Reconciles local Admin customization/settings edits made offline before
   * connecting Google Cloud Sync so pulling cloud state never erases them.
   */
  const reconcilePendingAdminLocalConfig = useCallback(
    async (baseState: HostelState, user: User): Promise<HostelState> => {
      const pending = loadPendingAdminLocalConfig();
      if (!pending || Object.keys(pending).length === 0) return baseState;

      const draft: HostelState = JSON.parse(JSON.stringify(baseState));
      const preservedAh = draft.cfg.ah;
      Object.assign(draft.cfg, pending);
      draft.cfg.ah = preservedAh;

      const { ah: _a, ...baseCfg } = baseState.cfg;
      const { ah: _b, ...draftCfg } = draft.cfg;
      if (shallowJsonEq(baseCfg, draftCfg)) {
        clearPendingAdminLocalConfigEdit();
        return baseState;
      }

      const res = await syncStateDiff(baseState, draft, true, user);
      applySyncResult(res);
      if (res.status === 'synced' || res.status === 'queued' || res.status === 'conflict') {
        saveState(draft);
        lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
        if (res.status === 'synced' || res.status === 'queued') {
          clearPendingAdminLocalConfigEdit();
        }
        return draft;
      }
      return baseState;
    },
    [applySyncResult]
  );

  /**
   * Reconciles local Admin slideshow edits made offline before connecting Google
   * Cloud Sync so pulling cloud state never erases admin-added pictures.
   */
  const reconcilePendingAdminLocalSlides = useCallback(
    async (baseState: HostelState, user: User): Promise<HostelState> => {
      const pendingSlides = loadPendingAdminLocalSlides();
      if (!pendingSlides) return baseState;

      if (shallowJsonEq(baseState.slides || [], pendingSlides)) {
        clearPendingAdminLocalSlidesEdit();
        return baseState;
      }

      const draft: HostelState = JSON.parse(JSON.stringify(baseState));
      draft.slides = pendingSlides;

      const res = await syncStateDiff(baseState, draft, true, user);
      applySyncResult(res);
      if (res.status === 'synced' || res.status === 'queued' || res.status === 'conflict') {
        saveState(draft);
        lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
        if (res.status === 'synced' || res.status === 'queued') {
          clearPendingAdminLocalSlidesEdit();
        }
        return draft;
      }
      return baseState;
    },
    [applySyncResult]
  );

  const flushQueueIfNeeded = useCallback(
    async (isAdmin: boolean, user: User, notifyOnSync: boolean) => {
      if (flushingRef.current || !navigator.onLine) return;
      if (getPendingSyncCount() === 0) return;
      flushingRef.current = true;
      try {
        setSyncState('syncing');
        const res = await flushSyncQueue(isAdmin, user);
        applySyncResult(res);
        if (notifyOnSync && res.status === 'synced' && res.syncedCount > 0) {
          notify('Queued offline changes synced to cloud.', 'success');
        }
      } finally {
        flushingRef.current = false;
      }
    },
    [applySyncResult, notify]
  );

  const prevOnlineRef = useRef<boolean>(navigator.onLine);

  // Automatic retry strictly when connection recovers from offline while authenticated
  useEffect(() => {
    const wasOffline = !prevOnlineRef.current;
    prevOnlineRef.current = isOnline;

    if (!cloudUser || !cloudUser.emailVerified) return;
    if (!isOnline) {
      setSyncState('offline');
      return;
    }
    if (wasOffline) {
      if (getPendingSyncCount() > 0) {
        void flushQueueIfNeeded(cloudIsAdmin, cloudUser, true);
      } else if (conflicts.length > 0) {
        setSyncState('conflict');
      } else {
        setSyncState('synced');
      }
    }
  }, [
    isOnline,
    cloudUser,
    cloudIsAdmin,
    conflicts.length,
    flushQueueIfNeeded,
  ]);

  // Auth Readiness Gate + Automatic Validated Session Restoration on Refresh
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      // If an interactive sign-in handler is actively orchestrating pull + login,
      // just store the Firebase user and let that handler finish deterministically.
      if (googleSignInLockRef.current) {
        setCloudUser(user);
        return;
      }

      const persisted = loadPersistedSession();
      setCloudUser(user);

      if (!user || !user.emailVerified) {
        clearWorkspaceAccessToken();
        setCloudIsAdmin(false);
        setSyncState(getPendingSyncCount() > 0 ? 'queued' : 'local');

        if (!hasRestoredRef.current) {
          hasRestoredRef.current = true;
          const restored = validateAndRestoreSession({
            persisted,
            state: stateRef.current,
            cloudUser: null,
            cloudIsAdmin: false,
          });
          if (restored.status === 'restored') {
            setSession(restored.session);
            setPendingAdminVerify(false);
          } else if (restored.status === 'needs_admin_verify') {
            setPendingAdminAuthMethod(restored.authMethod);
            setPendingAdminVerify(true);
            setSession(null);
          } else if (restored.status === 'expired') {
            clearPersistedSession();
            setSession(null);
            setPendingAdminVerify(false);
            notify(restored.reason, 'info');
          }
        } else if (sessionRef.current?.authMethod === 'google') {
          clearPersistedSession();
          setSession(null);
          setPendingAdminVerify(false);
        }

        setAuthReady(true);
        return;
      }

      let isAdmin = await checkIsAdminUser(user);
      // Offline fallback if secondary admin UID lookup couldn't reach network
      if (
        !isAdmin &&
        !navigator.onLine &&
        persisted?.role === 'admin' &&
        persisted.authMethod === 'google' &&
        persisted.cloudUid === user.uid
      ) {
        isAdmin = true;
      }
      setCloudIsAdmin(isAdmin);

      let latestState = stateRef.current;
      if (navigator.onLine) {
        setSyncState('syncing');
        try {
          if (getPendingSyncCount() > 0) {
            const flushRes = await flushSyncQueue(isAdmin, user);
            applySyncResult(flushRes);
          }
          const result = await pullCloudState(isAdmin, user, stateRef.current);
          if (result.hasCloudData || result.state.security) {
            saveState(result.state);
            lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
            stateRef.current = result.state;
            setState(result.state);
            latestState = result.state;
            if (result.hasCloudData) setLastCloudSync(new Date().toISOString());
          }
          if (isAdmin) {
            let reconciled = await reconcilePendingAdminLocalConfig(latestState, user);
            reconciled = await reconcilePendingAdminLocalSlides(reconciled, user);
            if (reconciled !== latestState) {
              latestState = reconciled;
              stateRef.current = reconciled;
              setState(reconciled);
            }
          } else {
            const reconciled = await reconcilePendingResidentLocalEdits(latestState, user);
            if (reconciled !== latestState) {
              latestState = reconciled;
              stateRef.current = reconciled;
              setState(reconciled);
            }
          }
          setPendingSyncCount(getPendingSyncCount());
          if (conflictsRef.current.length > 0) {
            setSyncState('conflict');
          } else if (getPendingSyncCount() > 0) {
            setSyncState('queued');
          } else {
            setSyncState('synced');
          }
        } catch (err) {
          if (isQuotaExceededError(err)) {
            notify(
              'Cloud free-tier daily quota reached. Continuing seamlessly with local/offline cache until midnight Pacific.',
              'error'
            );
            setSyncState('error');
          } else if (isTransientNetworkError(err)) {
            setSyncState('offline');
          } else {
            setSyncState(navigator.onLine ? 'error' : 'offline');
          }
        }
      } else {
        setSyncState('offline');
      }

      const shouldRestoreNow =
        !hasRestoredRef.current ||
        (!sessionRef.current &&
          !pendingAdminVerifyRef.current &&
          persisted?.authMethod === 'google');

      if (shouldRestoreNow) {
        hasRestoredRef.current = true;
        const restored = validateAndRestoreSession({
          persisted,
          state: latestState,
          cloudUser: user,
          cloudIsAdmin: isAdmin,
        });
        if (restored.status === 'restored') {
          setSession(restored.session);
          setPendingAdminVerify(false);
          setOnboardingOpen(false);
          if (persisted) {
            savePersistedSession({ ...persisted, lastActivityAt: Date.now() });
          }
        } else if (restored.status === 'needs_admin_verify') {
          setPendingAdminAuthMethod(restored.authMethod);
          setPendingAdminVerify(true);
          setSession(null);
        } else if (restored.status === 'expired') {
          clearPersistedSession();
          setSession(null);
          setPendingAdminVerify(false);
          notify(restored.reason, 'info');
        } else if (user && user.emailVerified && !isAdmin) {
          const uEmail = (user.email || '').toLowerCase();
          const hasStudent = latestState.students.some(
            (s) => (s.email || '').toLowerCase() === uEmail || s.ownerUid === user.uid
          );
          const hasPendingReg =
            !hasStudent &&
            (latestState.regs || []).some(
              (r) =>
                r.st !== 'Rejected' &&
                r.st !== 'Approved' &&
                (r.ownerUid === user.uid ||
                  (uEmail && (r.email || '').toLowerCase() === uEmail))
            );
          if (hasPendingReg) {
            setOnboardingOpen(true);
          }
        }
      }

      setAuthReady(true);
    });
    return () => unsub();
  }, [
    notify,
    applySyncResult,
    reconcilePendingAdminLocalConfig,
    reconcilePendingAdminLocalSlides,
    reconcilePendingResidentLocalEdits,
  ]);

  // Live real-time slideshow listener so resident & admin portals immediately reflect
  // uploaded, reordered, or removed slideshow pictures across devices.
  useEffect(() => {
    if (!cloudUser || !cloudUser.emailVerified) return;
    const unsub = subscribeToSlides((remoteSlides) => {
      if (loadPendingAdminLocalSlides() !== null) return;
      const hasQueuedSlides = loadSyncQueue().some((op) => op.path === 'slides');
      if (hasQueuedSlides) return;

      const cur = stateRef.current;
      if (shallowJsonEq(cur.slides || [], remoteSlides)) return;

      const next: HostelState = { ...cur, slides: remoteSlides };
      saveState(next);
      lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
      stateRef.current = next;
      setState(next);
      syncSlidesBaseline(remoteSlides);
    });
    return () => unsub();
  }, [cloudUser]);

  // Cross-tab live synchronization: shares sign-in/out sessions, settings,
  // customizations, and sync queue state across all open browser tabs.
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const fresh = loadState();
        lastStorageRawRef.current = e.newValue;
        stateRef.current = fresh;
        setState(fresh);
        return;
      }

      if (e.key === BASELINE_STORAGE_KEY || e.key === SYNC_QUEUE_STORAGE_KEY) {
        invalidateSyncStoreCache();
        setPendingSyncCount(getPendingSyncCount());
        return;
      }

      if (e.key === SESSION_STORAGE_KEY) {
        if (!e.newValue) {
          clearWorkspaceAccessToken();
          setSession(null);
          setPendingAdminVerify(false);
          setPreviewTheme(null);
          return;
        }
        const persisted = loadPersistedSession();
        if (!persisted) return;
        // Let Firebase onAuthStateChanged hydrate Google sessions if auth.currentUser isn't ready in this tab yet
        if (persisted.authMethod === 'google' && !auth.currentUser) {
          return;
        }
        const restored = validateAndRestoreSession({
          persisted,
          state: stateRef.current,
          cloudUser: auth.currentUser,
          cloudIsAdmin: cloudIsAdminRef.current,
        });
        if (restored.status === 'restored') {
          setSession(restored.session);
          setPendingAdminVerify(false);
        } else if (restored.status === 'needs_admin_verify') {
          setPendingAdminAuthMethod(restored.authMethod);
          setPendingAdminVerify(true);
          setSession(null);
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Re-validate active resident session if state refreshes (e.g. if suspended remotely)
  useEffect(() => {
    if (!session || session.role !== 'student') return;
    const res = state.students.find((s) => s.id === session.id);
    if (!res || res.suspended) {
      clearPersistedSession();
      setSession(null);
      notify(
        res?.suspended
          ? 'Your portal access has been suspended. Contact the administrator.'
          : 'Resident session ended.',
        'error'
      );
    }
  }, [state.students, session, notify]);

  // Inactivity auto-lock for Admin Portal + cross-tab activity awareness
  useEffect(() => {
    if (!session || session.role !== 'admin') return;
    const mins = state.security?.autoLockMinutes ?? 15;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const scheduleLock = () => {
      if (mins <= 0) return;
      if (timer) clearTimeout(timer);
      const latest = loadPersistedSession();
      const lastAct = latest?.lastActivityAt ?? Date.now();
      const elapsed = Date.now() - lastAct;
      const remaining = Math.max(1000, mins * 60 * 1000 - elapsed);
      timer = setTimeout(() => {
        const currentPersisted = loadPersistedSession();
        const latestAct = currentPersisted?.lastActivityAt ?? 0;
        if (currentPersisted && Date.now() - latestAct < mins * 60 * 1000) {
          scheduleLock();
          return;
        }
        clearPersistedSession();
        setSession(null);
        setPendingAdminVerify(false);
        setPreviewTheme(null);
        notify(`Admin portal locked after ${mins} minutes of inactivity.`, 'info');
      }, remaining);
    };

    let lastActivityHandledAt = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastActivityHandledAt < 5000) return;
      lastActivityHandledAt = now;
      touchPersistedSessionActivity();
      scheduleLock();
    };

    const events: Array<keyof WindowEventMap> = [
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    events.forEach((ev) => window.addEventListener(ev, onActivity, { passive: true }));
    onActivity();
    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, onActivity));
    };
  }, [session, state.security?.autoLockMinutes, notify]);

  const enterAdminSession = useCallback(
    (
      secSource?: HostelState['security'],
      method: AuthMethod = 'local',
      user?: User | null
    ) => {
      const sec = secSource ?? stateRef.current.security;
      const needsExtra = Boolean(
        (sec?.totpEnabled && sec?.totpSecret) ||
          (sec?.factor3Enabled && sec?.factor3Hash)
      );
      if (needsExtra) {
        setPendingAdminAuthMethod(method);
        setPendingAdminVerify(true);
        setSession(null);
        persistActiveSession({ role: 'admin', verifiedFactors: 1 }, method, user);
      } else {
        setPendingAdminVerify(false);
        const nextSess: AuthSession = {
          role: 'admin',
          verifiedFactors: 1,
          authMethod: method,
        };
        setSession(nextSess);
        persistActiveSession(nextSess, method, user);
        notify('Signed in as Administrator.', 'success');
      }
    },
    [notify, persistActiveSession]
  );

  const handleLogin = useCallback(
    (nextSession: AuthSession) => {
      if (nextSession.role === 'admin') {
        enterAdminSession(undefined, 'local', null);
      } else {
        const s: AuthSession = { ...nextSession, authMethod: 'local' };
        setSession(s);
        persistActiveSession(s, 'local', null);
      }
    },
    [enterAdminSession, persistActiveSession]
  );

  const handleGoogleSignIn = useCallback(async () => {
    googleSignInLockRef.current = true;
    try {
      setSyncState('syncing');
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      if (!user.emailVerified) {
        notify('Please verify your Google email address before syncing.', 'error');
        setSyncState('local');
        return;
      }

      const isAdmin = await checkIsAdminUser(user);
      setCloudUser(user);
      setCloudIsAdmin(isAdmin);

      if (getPendingSyncCount() > 0 && navigator.onLine) {
        const flushRes = await flushSyncQueue(isAdmin, user);
        applySyncResult(flushRes);
      }

      const pulled = await pullCloudState(isAdmin, user, stateRef.current);
      let workingState = stateRef.current;
      if (pulled.hasCloudData || pulled.state.security) {
        saveState(pulled.state);
        lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
        stateRef.current = pulled.state;
        setState(pulled.state);
        workingState = pulled.state;
        if (pulled.hasCloudData) setLastCloudSync(new Date().toISOString());
      }

      if (isAdmin) {
        let reconciled = await reconcilePendingAdminLocalConfig(workingState, user);
        reconciled = await reconcilePendingAdminLocalSlides(reconciled, user);
        if (reconciled !== workingState) {
          workingState = reconciled;
          stateRef.current = reconciled;
          setState(reconciled);
        }
      } else {
        const reconciled = await reconcilePendingResidentLocalEdits(workingState, user);
        if (reconciled !== workingState) {
          workingState = reconciled;
          stateRef.current = reconciled;
          setState(reconciled);
        }
      }

      setPendingSyncCount(getPendingSyncCount());
      setSyncState(
        conflictsRef.current.length > 0
          ? 'conflict'
          : getPendingSyncCount() > 0
            ? 'queued'
            : navigator.onLine
              ? 'synced'
              : 'offline'
      );

      if (isAdmin) {
        enterAdminSession(workingState.security, 'google', user);
        return;
      }

      const email = (user.email || '').toLowerCase();
      const matched = workingState.students.find(
        (s) => (s.email || '').toLowerCase() === email || s.ownerUid === user.uid
      );
      if (matched) {
        if (matched.suspended) {
          notify(
            'Your portal access is currently suspended. Contact the administrator.',
            'error'
          );
          return;
        }
        if (matched.activated === false) {
          const prevCopy = JSON.parse(JSON.stringify(workingState)) as HostelState;
          const nextCopy = JSON.parse(JSON.stringify(workingState)) as HostelState;
          const target = nextCopy.students.find((s) => s.id === matched.id);
          if (target) {
            target.activated = true;
            target.actTokenHash = '';
            target.actExp = '';
            target.ownerUid = user.uid;
            saveState(nextCopy);
            lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
            stateRef.current = nextCopy;
            setState(nextCopy);
            const syncRes = await syncStateDiff(prevCopy, nextCopy, false, user);
            applySyncResult(syncRes);
          }
        }
        notify(`Signed in as ${matched.preferredName || matched.name} (${matched.un}).`, 'success');
        setOnboardingOpen(false);
        const nextSess: AuthSession = {
          role: 'student',
          id: matched.id,
          verifiedFactors: 1,
          authMethod: 'google',
        };
        setSession(nextSess);
        persistActiveSession(nextSess, 'google', user);
      } else {
        // Check if this verified Google account is linked to an admin-created Staff Portal account
        const staffAccount = await fetchStaffAccountByGoogleUser(user);
        if (staffAccount) {
          if (!staffAccount.active) {
            notify(
              'Your staff portal access is currently suspended. Contact the administrator.',
              'error'
            );
            return;
          }
          await bindStaffGoogleAccount(staffAccount, user);
          const nowIso = new Date().toISOString();
          const linkedStaff = {
            ...staffAccount,
            ownerUid: user.uid,
            lastLoginAt: nowIso,
          };
          const nextCopy = JSON.parse(JSON.stringify(workingState)) as HostelState;
          const staffList = [...(nextCopy.staffAccounts || [])];
          const sIdx = staffList.findIndex((s) => s.id === linkedStaff.id);
          if (sIdx >= 0) staffList[sIdx] = linkedStaff;
          else staffList.unshift(linkedStaff);
          nextCopy.staffAccounts = staffList;
          saveState(nextCopy);
          lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
          stateRef.current = nextCopy;
          setState(nextCopy);

          setOnboardingOpen(false);
          const staffSess: AuthSession = {
            role: 'staff',
            staffId: linkedStaff.id,
            permissions: linkedStaff.permissions,
            verifiedFactors: 1,
            authMethod: 'google',
          };
          setSession(staffSess);
          persistActiveSession(staffSess, 'google', user);
          notify(
            `Signed in as ${linkedStaff.name} (${linkedStaff.roleLabel}).`,
            'success'
          );
          return;
        }
        setOnboardingOpen(true);
        notify(
          `Welcome to TNCTY Hostel! Complete the 3-step check-in below using ${user.email || 'your Google account'}.`,
          'info'
        );
      }
    } catch (err) {
      setSyncState(navigator.onLine ? 'error' : 'offline');
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        notify(
          'Could not complete Google Sign-In. You can still sign in using local offline mode below.',
          'error'
        );
      }
    } finally {
      googleSignInLockRef.current = false;
      setAuthReady(true);
    }
  }, [
    notify,
    enterAdminSession,
    persistActiveSession,
    applySyncResult,
    reconcilePendingAdminLocalConfig,
    reconcilePendingAdminLocalSlides,
    reconcilePendingResidentLocalEdits,
  ]);

  /**
   * Lets a resident who signed in locally (TNC-XXXX + password) link & sync
   * their Google account directly inside ResidentPortal, pushing pending changes.
   */
  const handleConnectResidentGoogle = useCallback(
    async (residentId: string): Promise<SyncOutcome> => {
      const currentRes = stateRef.current.students.find((s) => s.id === residentId);
      if (!currentRes) {
        return {
          localOk: false,
          cloudStatus: 'error',
          message: 'Resident profile not found.',
        };
      }
      googleSignInLockRef.current = true;
      try {
        setSyncState('syncing');
        const cred = await signInWithPopup(auth, googleProvider);
        const user = cred.user;
        if (!user.emailVerified) {
          setSyncState('local');
          return {
            localOk: true,
            cloudStatus: 'error',
            message: 'Please verify your Google email address before syncing.',
          };
        }

        const googleEmail = (user.email || '').toLowerCase();
        const profileEmail = (currentRes.email || '').toLowerCase();
        if (profileEmail && profileEmail !== googleEmail && currentRes.ownerUid !== user.uid) {
          await firebaseSignOut(auth).catch(() => undefined);
          setSyncState('local');
          return {
            localOk: true,
            cloudStatus: 'error',
            message: `Google account (${user.email}) does not match the email on your resident profile (${currentRes.email}).`,
          };
        }

        setCloudUser(user);
        setCloudIsAdmin(false);

        const pulled = await pullCloudState(false, user, stateRef.current);
        let working = stateRef.current;
        if (pulled.hasCloudData) {
          saveState(pulled.state);
          lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
          stateRef.current = pulled.state;
          setState(pulled.state);
          working = pulled.state;
        }

        // Apply any local un-synced edits (including password change) onto pulled cloud state
        working = await reconcilePendingResidentLocalEdits(working, user);

        // Also compare currentRes self-service fields if pending map didn't have them
        const cloudMatch = working.students.find((s) => s.id === residentId);
        if (cloudMatch) {
          const patch = computeResidentSelfServicePatch(cloudMatch, currentRes, user.uid);
          if (patch) {
            const draft: HostelState = JSON.parse(JSON.stringify(working));
            const t = draft.students.find((s) => s.id === residentId);
            if (t) {
              Object.assign(t, patch);
              const res = await syncStateDiff(working, draft, false, user);
              const outcome = applySyncResult(res);
              if (res.status === 'synced' || res.status === 'queued') {
                saveState(draft);
                lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
                stateRef.current = draft;
                setState(draft);
                clearPendingResidentLocalEdit(residentId);
              }
              persistActiveSession(
                { role: 'student', id: residentId, verifiedFactors: 1, authMethod: 'google' },
                'google',
                user
              );
              setSession({
                role: 'student',
                id: residentId,
                verifiedFactors: 1,
                authMethod: 'google',
              });
              return outcome;
            }
          }
        }

        persistActiveSession(
          { role: 'student', id: residentId, verifiedFactors: 1, authMethod: 'google' },
          'google',
          user
        );
        setSession({
          role: 'student',
          id: residentId,
          verifiedFactors: 1,
          authMethod: 'google',
        });
        setSyncState(navigator.onLine ? 'synced' : 'offline');
        setLastCloudSync(new Date().toISOString());
        return {
          localOk: true,
          cloudStatus: 'synced',
          message: 'Google account linked and synced with the cloud.',
        };
      } catch (err) {
        setSyncState(navigator.onLine ? 'error' : 'offline');
        const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
        return {
          localOk: true,
          cloudStatus: 'error',
          message: msg.includes('popup-closed-by-user')
            ? 'Google verification was cancelled.'
            : msg,
        };
      } finally {
        googleSignInLockRef.current = false;
      }
    },
    [applySyncResult, persistActiveSession, reconcilePendingResidentLocalEdits]
  );

  /**
   * Google-verified Forgot Password verification for residents on LoginView.
   */
  const handleVerifyGooglePasswordReset = useCallback(async (): Promise<{
    resident?: Resident;
    email?: string;
    error?: string;
  }> => {
    if (!navigator.onLine) {
      return {
        error:
          'You are currently offline. Connect to the internet to verify with Google, or ask the administrator to issue a temporary password.',
      };
    }
    googleSignInLockRef.current = true;
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      if (!user.emailVerified) {
        return { error: 'Please verify your Google email address first.' };
      }

      const cloudResident = await pullResidentByGoogleUser(user);
      const email = (user.email || '').toLowerCase();
      const matched =
        cloudResident ||
        stateRef.current.students.find(
          (s) => (s.email || '').toLowerCase() === email || s.ownerUid === user.uid
        );

      if (!matched) {
        await firebaseSignOut(auth).catch(() => undefined);
        return {
          error: `No active resident account matches ${user.email}. Ask the hostel administrator to add your email to your profile or issue a temporary password.`,
        };
      }
      if (matched.suspended) {
        await firebaseSignOut(auth).catch(() => undefined);
        return {
          error:
            'Your portal access is currently suspended. Contact the hostel administrator.',
        };
      }

      // Sync matched resident record into local cache cleanly
      const draft: HostelState = JSON.parse(JSON.stringify(stateRef.current));
      const idx = draft.students.findIndex((s) => s.id === matched.id);
      if (idx >= 0) {
        draft.students[idx] = {
          ...matched,
          idimg: draft.students[idx].idimg || matched.idimg,
        };
      } else {
        draft.students.push(matched);
      }
      saveState(draft);
      lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
      stateRef.current = draft;
      setState(draft);

      setCloudUser(user);
      setCloudIsAdmin(false);
      return { resident: matched, email: user.email || '' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google verification failed.';
      return {
        error: msg.includes('popup-closed-by-user')
          ? 'Google verification was cancelled.'
          : msg,
      };
    } finally {
      googleSignInLockRef.current = false;
    }
  }, []);

  const handlePullFromCloud = useCallback(async () => {
    if (!cloudUser) {
      notify('Sign in with Google first to pull cloud records.', 'info');
      return;
    }
    try {
      setSyncState('syncing');
      if (getPendingSyncCount() > 0 && navigator.onLine) {
        const flushRes = await flushSyncQueue(cloudIsAdmin, cloudUser);
        applySyncResult(flushRes);
      }
      const pulled = await pullCloudState(cloudIsAdmin, cloudUser, stateRef.current);
      if (pulled.hasCloudData || pulled.state.security) {
        saveState(pulled.state);
        lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
        stateRef.current = pulled.state;
        setState(pulled.state);
        setLastCloudSync(new Date().toISOString());
        notify('Latest cloud records pulled and cached offline.', 'success');
      } else {
        notify('No records found in the cloud database yet.', 'info');
      }
      setPendingSyncCount(getPendingSyncCount());
      setSyncState(
        conflictsRef.current.length > 0
          ? 'conflict'
          : getPendingSyncCount() > 0
            ? 'queued'
            : navigator.onLine
              ? 'synced'
              : 'offline'
      );
    } catch (err) {
      setSyncState(navigator.onLine ? 'error' : 'offline');
      notify(
        isQuotaExceededError(err)
          ? 'Daily free-tier quota exceeded. Working from local offline cache.'
          : 'Could not reach cloud server. Your local data is still safe.',
        'error'
      );
    }
  }, [cloudUser, cloudIsAdmin, notify, applySyncResult]);

  const handlePushToCloud = useCallback(async () => {
    if (!cloudUser || !cloudIsAdmin) {
      notify('Sign in with Google as Administrator to upload local records.', 'error');
      return;
    }
    try {
      setSyncState('syncing');
      await pushFullCloudState(stateRef.current, cloudUser);
      clearPendingAdminLocalConfigEdit();
      clearPendingAdminLocalSlidesEdit();
      setPendingSyncCount(0);
      setConflicts([]);
      setLastCloudSync(new Date().toISOString());
      setSyncState(navigator.onLine ? 'synced' : 'offline');
      notify('All local hostel records uploaded to your Firebase cloud database.', 'success');
    } catch (err) {
      setSyncState(navigator.onLine ? 'error' : 'offline');
      notify(
        isQuotaExceededError(err)
          ? 'Daily free-tier write quota exceeded. Try again after midnight Pacific.'
          : 'Upload paused — check internet connection or Firestore rules.',
        'error'
      );
    }
  }, [cloudUser, cloudIsAdmin, notify]);

  const handleRetrySync = useCallback(async () => {
    if (!cloudUser || !cloudUser.emailVerified) {
      notify('Sign in with Google first to sync pending changes.', 'info');
      return;
    }
    if (!navigator.onLine) {
      notify('Still offline. Queued changes will sync automatically when connected.', 'info');
      return;
    }
    await flushQueueIfNeeded(cloudIsAdmin, cloudUser, true);
  }, [cloudUser, cloudIsAdmin, flushQueueIfNeeded, notify]);

  const syncPrevFromStorageIfNewer = useCallback((): HostelState => {
    try {
      const currentRaw = localStorage.getItem(STORAGE_KEY);
      if (currentRaw && currentRaw !== lastStorageRawRef.current) {
        lastStorageRawRef.current = currentRaw;
        const fresh = loadState();
        stateRef.current = fresh;
        return fresh;
      }
    } catch {
      // Ignore storage read issues
    }
    return stateRef.current;
  }, []);

  const recordOfflineLocalEditsIfNeeded = useCallback(
    (prev: HostelState, draft: HostelState) => {
      if (sessionRef.current?.role === 'student' && sessionRef.current.id) {
        const oldRes = prev.students.find((s) => s.id === sessionRef.current?.id);
        const newRes = draft.students.find((s) => s.id === sessionRef.current?.id);
        if (oldRes && newRes) {
          const patch = computeResidentSelfServicePatch(oldRes, newRes);
          if (patch) recordPendingResidentLocalEdit(newRes.id, patch);
        }
      } else if (sessionRef.current?.role === 'admin') {
        const cfgPatch: PendingAdminConfigPatch = {};
        const prevCfg = prev.cfg as unknown as Record<string, unknown>;
        const nextCfg = draft.cfg as unknown as Record<string, unknown>;
        for (const k of Object.keys(nextCfg)) {
          if (k === 'ah') continue;
          if (!shallowJsonEq(prevCfg[k], nextCfg[k])) {
            (cfgPatch as Record<string, unknown>)[k] = nextCfg[k];
          }
        }
        if (Object.keys(cfgPatch).length > 0) {
          recordPendingAdminLocalConfigEdit(cfgPatch);
        }
        if (!shallowJsonEq(prev.slides || [], draft.slides || [])) {
          recordPendingAdminLocalSlidesEdit(draft.slides || []);
        }
      }
    },
    []
  );

  /**
   * Async state updater that awaits Firestore confirmation (or explicit queueing)
   * before returning a SyncOutcome so critical flows never falsely report cloud success.
   */
  const updateStateAndSync = useCallback(
    async (mutator: (draft: HostelState) => void): Promise<SyncOutcome> => {
      let prev: HostelState;
      let draft: HostelState;
      try {
        prev = syncPrevFromStorageIfNewer();
        draft = JSON.parse(JSON.stringify(prev)) as HostelState;
        mutator(draft);
        const saved = saveState(draft);
        if (!saved.ok) {
          const errMsg = saved.error || 'Could not save to browser storage.';
          notify(errMsg, 'error');
          return {
            localOk: false,
            cloudStatus: 'error',
            message: errMsg,
          };
        }
        lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
        stateRef.current = draft;
        setState(draft);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Transaction refused to protect accounting integrity.';
        notify(msg, 'error');
        return {
          localOk: false,
          cloudStatus: 'error',
          message: msg,
        };
      }

      if (!cloudUser || !cloudUser.emailVerified) {
        recordOfflineLocalEditsIfNeeded(prev, draft);
        return {
          localOk: true,
          cloudStatus: 'local_only',
          message:
            'Saved on this device only. Sign in with Google to sync changes across devices.',
        };
      }

      setSyncState(navigator.onLine ? 'syncing' : 'offline');
      const res = await syncStateDiff(prev, draft, cloudIsAdmin, cloudUser);
      const outcome = applySyncResult(res);
      if (cloudIsAdmin && res.status === 'synced' && !shallowJsonEq(prev.slides || [], draft.slides || [])) {
        clearPendingAdminLocalSlidesEdit();
      }
      if (res.status === 'error' && isQuotaExceededError(new Error(res.errorMessage || ''))) {
        notify('Saved locally. Cloud free-tier quota exceeded for today.', 'error');
      }
      return outcome;
    },
    [
      cloudUser,
      cloudIsAdmin,
      notify,
      applySyncResult,
      syncPrevFromStorageIfNewer,
      recordOfflineLocalEditsIfNeeded,
    ]
  );

  /**
   * Synchronous state updater preserved for immediate UI interactions; still
   * routes background writes through the conflict-checked, offline-queued sync engine.
   */
  const updateState = useCallback(
    (mutator: (draft: HostelState) => void): boolean => {
      let prev: HostelState;
      let draft: HostelState;
      try {
        prev = syncPrevFromStorageIfNewer();
        draft = JSON.parse(JSON.stringify(prev)) as HostelState;
        mutator(draft);
        const saved = saveState(draft);
        if (!saved.ok) {
          notify(saved.error || 'Could not save to browser storage.', 'error');
          return false;
        }
        lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
        stateRef.current = draft;
        setState(draft);
      } catch (err) {
        notify(
          err instanceof Error
            ? err.message
            : 'Transaction refused to protect accounting integrity.',
          'error'
        );
        return false;
      }

      if (cloudUser && cloudUser.emailVerified) {
        setSyncState(navigator.onLine ? 'syncing' : 'offline');
        void syncStateDiff(prev, draft, cloudIsAdmin, cloudUser).then((res) => {
          const outcome = applySyncResult(res);
          if (outcome.cloudStatus === 'error') {
            notify(outcome.message, 'error');
          }
        });
      } else {
        recordOfflineLocalEditsIfNeeded(prev, draft);
      }
      return true;
    },
    [
      cloudUser,
      cloudIsAdmin,
      notify,
      applySyncResult,
      syncPrevFromStorageIfNewer,
      recordOfflineLocalEditsIfNeeded,
    ]
  );

  const handleUseCloudConflict = useCallback(
    async (conflict: SyncConflict) => {
      const next: HostelState = JSON.parse(JSON.stringify(stateRef.current));
      const key = docBaselineKey(conflict.path, conflict.docId);
      const baseline = { ...loadCloudBaseline() };

      const applyItemToList = <T extends { id: string }>(
        list: T[],
        transform?: (remote: Record<string, unknown>, existing?: T) => T
      ): T[] => {
        if (!conflict.remoteData) {
          return list.filter((x) => x.id !== conflict.docId);
        }
        const idx = list.findIndex((x) => x.id === conflict.docId);
        const item = transform
          ? transform(conflict.remoteData, idx >= 0 ? list[idx] : undefined)
          : (conflict.remoteData as unknown as T);
        if (idx >= 0) {
          const copy = [...list];
          copy[idx] = item;
          return copy;
        }
        return [...list, item];
      };

      if (conflict.path === 'config' && conflict.docId === 'hostel' && conflict.remoteData) {
        next.cfg = {
          ...next.cfg,
          ...(conflict.remoteData as Partial<HostelConfig>),
          ah: next.cfg.ah,
        };
        clearPendingAdminLocalConfigEdit();
      } else if (conflict.path === 'meta' && conflict.docId === 'state' && conflict.remoteData) {
        const meta = conflict.remoteData as Partial<
          Pick<HostelState, 'rateHistory' | 'sems' | 'rem'>
        >;
        if (meta.rateHistory) next.rateHistory = meta.rateHistory;
        if (meta.sems) next.sems = meta.sems;
        if (meta.rem) next.rem = meta.rem;
      } else if (conflict.path === 'security' && conflict.remoteData) {
        next.security = conflict.remoteData as unknown as HostelState['security'];
      } else if (conflict.path === 'rooms') {
        next.rooms = applyItemToList(next.rooms);
      } else if (conflict.path === 'residents') {
        next.students = applyItemToList(next.students, (remote, existing) => ({
          ...(remote as unknown as Resident),
          idimg: existing?.idimg || (remote.idimg as string | undefined),
        }));
        clearPendingResidentLocalEdit(conflict.docId);
      } else if (conflict.path === 'payments') {
        next.pays = applyItemToList(next.pays);
      } else if (conflict.path === 'pendingPayments') {
        next.pend = applyItemToList(next.pend);
      } else if (conflict.path === 'damages') {
        next.dmg = applyItemToList(next.dmg);
      } else if (conflict.path === 'expenses') {
        next.exp = applyItemToList(next.exp);
      } else if (conflict.path === 'stays') {
        next.stays = applyItemToList(next.stays);
      } else if (conflict.path === 'journal') {
        next.journal = applyItemToList(next.journal);
      } else if (conflict.path === 'requests') {
        next.req = applyItemToList(next.req);
      } else if (conflict.path === 'applications') {
        next.apps = applyItemToList(next.apps);
      } else if (conflict.path === 'registrations') {
        next.regs = applyItemToList(next.regs);
      } else if (conflict.path === 'awardCategories') {
        next.awardCategories = applyItemToList(next.awardCategories || []);
      } else if (conflict.path === 'awardNominees') {
        next.awardNominees = applyItemToList(next.awardNominees || []);
      } else if (conflict.path === 'awardVotes') {
        next.awardVotes = applyItemToList(next.awardVotes || []);
      } else if (conflict.path === 'awardWinners') {
        next.awardWinners = applyItemToList(next.awardWinners || []);
      } else if (conflict.path === 'serviceReviews') {
        next.serviceReviews = applyItemToList(next.serviceReviews || []);
      } else if (conflict.path === 'slides') {
        next.slides = applyItemToList(next.slides || []);
      } else if (conflict.path === 'greetings') {
        next.greetings = applyItemToList(next.greetings || []);
      } else if (conflict.path === 'hostelEvents') {
        next.hostelEvents = applyItemToList(next.hostelEvents || []);
      }

      if (conflict.remoteData) {
        const norm = normalizeComparable(conflict.remoteData);
        if (norm) baseline[key] = norm;
      } else {
        delete baseline[key];
      }
      saveCloudBaseline(baseline);

      // Remove any queued op for the resolved document
      const remainingQueue = loadSyncQueue().filter(
        (op) => docBaselineKey(op.path, op.docId) !== key
      );
      saveSyncQueue(remainingQueue);
      setPendingSyncCount(remainingQueue.length);

      saveState(next);
      lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
      stateRef.current = next;
      setState(next);

      setConflicts((prev) => {
        const filtered = prev.filter((c) => c.id !== conflict.id);
        if (filtered.length === 0) {
          setConflictModalOpen(false);
          setSyncState(
            remainingQueue.length > 0
              ? 'queued'
              : navigator.onLine
                ? 'synced'
                : 'offline'
          );
        }
        return filtered;
      });
      notify(`Applied cloud version for ${conflict.label}.`, 'success');
    },
    [notify]
  );

  const handleKeepLocalConflict = useCallback(
    async (conflict: SyncConflict) => {
      if (!cloudUser || !cloudUser.emailVerified) {
        notify('Sign in with Google to push your local version.', 'error');
        return;
      }
      setSyncState('syncing');
      const res = await forcePushConflictVersion(
        conflict,
        cloudIsAdmin,
        cloudUser,
        stateRef.current
      );
      if (res.status === 'synced') {
        setLastCloudSync(new Date().toISOString());
        clearPendingResidentLocalEdit(conflict.docId);
        if (conflict.path === 'config' && conflict.docId === 'hostel') {
          clearPendingAdminLocalConfigEdit();
        }
        setConflicts((prev) => {
          const filtered = prev.filter((c) => c.id !== conflict.id);
          if (filtered.length === 0) {
            setConflictModalOpen(false);
            setSyncState(
              res.queuedCount > 0
                ? 'queued'
                : navigator.onLine
                  ? 'synced'
                  : 'offline'
            );
          }
          return filtered;
        });
        notify(`Kept your device version and synced ${conflict.label}.`, 'success');
      } else {
        applySyncResult(res);
        notify(res.errorMessage || 'Could not push local version yet.', 'error');
      }
    },
    [cloudUser, cloudIsAdmin, applySyncResult, notify]
  );

  const handleReplaceState = useCallback(
    (next: HostelState) => {
      const saved = saveState(next);
      if (!saved.ok) {
        notify(saved.error || 'Could not save restored data.', 'error');
        return;
      }
      lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
      stateRef.current = next;
      setState(next);
    },
    [notify]
  );

  const handleLoadSample = useCallback(() => {
    const sample = buildSampleState(stateRef.current.cfg.ah || undefined);
    sample.security = stateRef.current.security;
    if (stateRef.current.cfg.adminName) {
      sample.cfg.adminName = stateRef.current.cfg.adminName;
    }
    if (stateRef.current.cfg.adminPhoto) {
      sample.cfg.adminPhoto = stateRef.current.cfg.adminPhoto;
    }
    if (stateRef.current.cfg.adminTheme) {
      sample.cfg.adminTheme = stateRef.current.cfg.adminTheme;
    }
    const saved = saveState(sample);
    if (saved.ok) {
      lastStorageRawRef.current = localStorage.getItem(STORAGE_KEY);
      stateRef.current = sample;
      setState(sample);
      notify(
        'Balanced sample data loaded. Admin: admin123 · Resident: TNC-0003 / 1234',
        'success'
      );
    } else {
      notify(saved.error || 'Could not save sample data.', 'error');
    }
  }, [notify]);

  const handleCheckOnboardingStatus = useCallback(async () => {
    if (cloudUser) {
      await handlePullFromCloud();
      const email = (cloudUser.email || '').toLowerCase();
      const matched = stateRef.current.students.find(
        (s) => (s.email || '').toLowerCase() === email || s.ownerUid === cloudUser.uid
      );
      if (matched && !matched.suspended) {
        setOnboardingOpen(false);
        const nextSess: AuthSession = {
          role: 'student',
          id: matched.id,
          verifiedFactors: 1,
          authMethod: 'google',
        };
        setSession(nextSess);
        persistActiveSession(nextSess, 'google', cloudUser);
        notify(
          `Welcome to TNCTY Hostel, ${matched.preferredName || matched.name}! Your account is verified and ready.`,
          'success'
        );
      } else {
        notify('Still awaiting administrator verification. Please check again shortly.', 'info');
      }
      return;
    }
    notify('Sign in with your Google account registered with TNCTY to check verification status.', 'info');
  }, [cloudUser, handlePullFromCloud, notify, persistActiveSession]);

  const handleSignOut = useCallback(async () => {
    clearWorkspaceAccessToken();
    clearPersistedSession();
    setPreviewTheme(null);
    setOnboardingOpen(false);
    setSession(null);
    setPendingAdminVerify(false);
    if (cloudUser) {
      try {
        await firebaseSignOut(auth);
      } catch {
        // Ignore offline sign-out errors
      }
      setCloudUser(null);
      setCloudIsAdmin(false);
      setSyncState(getPendingSyncCount() > 0 ? 'queued' : 'local');
    }
  }, [cloudUser]);

  if (statementToken) {
    return (
      <SponsorStatementPublicPage
        token={statementToken}
        onExit={handleExitStatement}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex flex-col items-center justify-center p-6 text-center">
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-8 shadow-sm max-w-xs w-full space-y-3">
          <BrandLogo className="h-14 w-auto mx-auto" />
          <div className="text-sm font-semibold text-[var(--ui-heading)]">
            {state.cfg.name}
          </div>
          <p className="text-xs text-[var(--ui-muted)]">Restoring your session...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)]">
      {pendingAdminVerify && state.security ? (
        <OwnerVerifyGate
          security={state.security}
          hostelName={state.cfg.name}
          onSuccess={(factors, mutator) => {
            if (mutator) updateState(mutator);
            setPendingAdminVerify(false);
            const verifiedSess: AuthSession = {
              role: 'admin',
              verifiedFactors: factors,
              authMethod: pendingAdminAuthMethod,
            };
            setSession(verifiedSess);
            persistActiveSession(
              verifiedSess,
              pendingAdminAuthMethod,
              pendingAdminAuthMethod === 'google' ? cloudUser : null
            );
            notify(`Verified with ${factors}-way protection.`, 'success');
          }}
          onCancel={handleSignOut}
          notify={notify}
        />
      ) : !session && onboardingOpen ? (
        <NewResidentOnboardingPortal
          state={state}
          cloudUid={cloudUser?.uid || null}
          cloudEmail={cloudUser?.email || null}
          cloudDisplayName={cloudUser?.displayName || null}
          updateStateAndSync={updateStateAndSync}
          onRefreshStatus={() => void handleCheckOnboardingStatus()}
          onSignOut={() => {
            setOnboardingOpen(false);
            if (cloudUser) {
              void handleSignOut();
            }
          }}
          notify={notify}
        />
      ) : !session && showcaseOpen ? (
        <ShowcaseView
          state={state}
          initialReferralCode={referralCodeParam}
          onGoToLogin={(opts) => {
            if (opts?.referralCode) setReferralCodeParam(normalizeReferralCode(opts.referralCode));
            setOpenRegFromShowcase(Boolean(opts?.openRegistration));
            setShowcaseOpen(false);
          }}
          onLocalBooking={(booking) => {
            updateState((d) => {
              if (!Array.isArray(d.publicBookings)) d.publicBookings = [];
              if (!d.publicBookings.some((b) => b.id === booking.id)) {
                d.publicBookings.unshift(booking);
              }
            });
          }}
          notify={notify}
        />
      ) : !session ? (
        <LoginView
          state={state}
          updateState={updateState}
          updateStateAndSync={updateStateAndSync}
          onLogin={handleLogin}
          onGoogleSignIn={handleGoogleSignIn}
          onVerifyGoogleReset={handleVerifyGooglePasswordReset}
          authReady={authReady}
          syncState={syncState}
          onStartCheckIn={() => setOnboardingOpen(true)}
          onOpenShowcase={(refCode) => {
            if (refCode) setReferralCodeParam(normalizeReferralCode(refCode));
            setOpenRegFromShowcase(false);
            setShowcaseOpen(true);
          }}
          initialReferralCode={referralCodeParam}
          initialOpenReg={openRegFromShowcase}
          onLoadSample={handleLoadSample}
          notify={notify}
        />
      ) : session.role === 'admin' ? (
        <AdminPortal
          state={state}
          updateState={updateState}
          updateStateAndSync={updateStateAndSync}
          onReplaceState={handleReplaceState}
          onLoadSample={handleLoadSample}
          onSignOut={handleSignOut}
          notify={notify}
          syncState={syncState}
          cloudUid={cloudUser?.uid || null}
          cloudEmail={cloudUser?.email || null}
          cloudIsAdmin={cloudIsAdmin}
          lastCloudSync={lastCloudSync}
          pendingSyncCount={pendingSyncCount}
          conflictCount={conflicts.length}
          onGoogleSignIn={handleGoogleSignIn}
          onPushCloud={handlePushToCloud}
          onPullCloud={handlePullFromCloud}
          onRetrySync={handleRetrySync}
          onOpenConflicts={() => setConflictModalOpen(true)}
          onPreviewTheme={handlePreviewTheme}
          onRevertThemePreview={handleRevertThemePreview}
          initialGatePassCode={gatePassParam}
        />
      ) : session.role === 'staff' ? (
        <StaffPortal
          state={state}
          staffId={session.staffId || ''}
          cloudLinked={Boolean(cloudUser)}
          cloudUid={cloudUser?.uid || null}
          initialGatePassCode={gatePassParam}
          updateState={updateState}
          updateStateAndSync={updateStateAndSync}
          onSignOut={() => {
            setGatePassParam(null);
            handleSignOut();
          }}
          notify={notify}
        />
      ) : (
        <ResidentPortal
          state={state}
          residentId={session.id || ''}
          updateState={updateState}
          updateStateAndSync={updateStateAndSync}
          onConnectGoogleSync={() =>
            handleConnectResidentGoogle(session.id || '')
          }
          onRetrySync={handleRetrySync}
          onOpenConflicts={() => setConflictModalOpen(true)}
          onSignOut={handleSignOut}
          notify={notify}
          syncState={syncState}
          cloudUid={cloudUser?.uid || null}
          cloudEmail={cloudUser?.email || null}
          pendingSyncCount={pendingSyncCount}
          conflictCount={conflicts.length}
          onPreviewTheme={handlePreviewTheme}
          onRevertThemePreview={handleRevertThemePreview}
        />
      )}

      <SyncConflictModal
        conflicts={conflictModalOpen ? conflicts : []}
        onUseCloud={handleUseCloudConflict}
        onKeepLocal={handleKeepLocalConflict}
        onDismiss={() => setConflictModalOpen(false)}
      />

      <OfflineIndicator />

      {toast && (
        <Toast
          message={toast.message}
          tone={toast.tone}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}

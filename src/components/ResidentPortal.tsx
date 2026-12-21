import React, { useEffect, useMemo, useState } from 'react';
import {
  Home,
  Wallet,
  AlertTriangle,
  ReceiptText,
  User,
  MoreHorizontal,
  LogOut,
  Plus,
  CheckCircle2,
  Printer,
  Cloud,
  RefreshCw,
  Palette,
  ClipboardCheck,
  CalendarDays,
  Bell,
} from 'lucide-react';
import {
  ID_TYPES,
  PAYMENT_METHODS,
  PLAN_LABELS,
  addMonths,
  dayDiff,
  fmtMoney,
  getPreferredFirstName,
  hashPw,
  isPwStrong,
  monthLabel,
  today,
  uid,
} from '../lib/constants';
import { getNextDue, getResidentFinancials } from '../lib/ledger';
import { clearPendingResidentLocalEdit } from '../lib/session';
import type {
  HostelState,
  InterfaceThemePrefs,
  Payment,
  PaymentMethod,
  PaymentPurpose,
  SyncOutcome,
} from '../types';
import { CustomizationPanel } from './CustomizationPanel';
import { GreetingBanner } from './GreetingsView';
import { ResidentInventoryView } from './ResidentInventoryView';
import { PlannerView } from './PlannerView';
import { NotificationBellButton, NotificationsPanel } from './NotificationsCenter';
import {
  deliverBrowserNotification,
  generateRoleNotifications,
  loadNotificationPrefs,
  registerCurrentDevice,
} from '../lib/notifications';
import { ReceiptModal } from './ReceiptModal';
import { CloudStatusBadge, PWAInstallButton, type CloudSyncState } from './PWAControls';
import {
  BrandLogo,
  Button,
  EmptyState,
  Field,
  Modal,
  ProfileAvatar,
  StatCard,
  StatusLabel,
  inputCls,
} from './ui';

type ResTab =
  | 'home'
  | 'payments'
  | 'damages'
  | 'inventory'
  | 'planner'
  | 'notifications'
  | 'receipts'
  | 'profile'
  | 'customize'
  | 'more';

interface ResidentPortalProps {
  state: HostelState;
  residentId: string;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  updateStateAndSync?: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  onConnectGoogleSync?: () => Promise<SyncOutcome>;
  onRetrySync?: () => void;
  onOpenConflicts?: () => void;
  onSignOut: () => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  syncState?: CloudSyncState;
  cloudEmail?: string | null;
  pendingSyncCount?: number;
  conflictCount?: number;
  onPreviewTheme: (theme: InterfaceThemePrefs) => void;
  onRevertThemePreview: () => void;
}

export const ResidentPortal: React.FC<ResidentPortalProps> = ({
  state,
  residentId,
  updateState,
  updateStateAndSync,
  onConnectGoogleSync,
  onRetrySync,
  onOpenConflicts,
  onSignOut,
  notify,
  syncState = 'local',
  cloudEmail,
  pendingSyncCount = 0,
  conflictCount = 0,
  onPreviewTheme,
  onRevertThemePreview,
}) => {
  const resident = state.students.find((s) => s.id === residentId);
  const [tab, setTab] = useState<ResTab>('home');
  const [damagePopupOpen, setDamagePopupOpen] = useState(false);
  const [damagePopupShown, setDamagePopupShown] = useState(false);
  const [payModal, setPayModal] = useState<PaymentPurpose | null>(null);
  const [payDate, setPayDate] = useState(today());
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Airtel Money');
  const [payRef, setPayRef] = useState('');
  const [payPeriod, setPayPeriod] = useState(monthLabel(today().slice(0, 7)));
  const [payMonth, setPayMonth] = useState(today().slice(0, 7));
  const [payError, setPayError] = useState('');
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  // Forced password change / manual password change
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [pwSyncNotice, setPwSyncNotice] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Action saving states
  const [savingAction, setSavingAction] = useState(false);

  // Departure notice
  const [leaveDate, setLeaveDate] = useState('');

  // Profile change request
  const [reqOpen, setReqOpen] = useState<string | null>(null);
  const [reqText, setReqText] = useState('');

  // ID upload
  const [idModalOpen, setIdModalOpen] = useState(false);
  const [idType, setIdType] = useState('Student ID');
  const [idNum, setIdNum] = useState('');
  const [idImg, setIdImg] = useState('');

  const cur = state.cfg.cur;
  const prefsScopeKey = `res_${residentId}`;
  const [notifPrefs, setNotifPrefs] = useState(() =>
    registerCurrentDevice(prefsScopeKey, loadNotificationPrefs(prefsScopeKey))
  );

  const runSyncedMutation = async (
    fn: (draft: HostelState) => void
  ): Promise<SyncOutcome> => {
    if (updateStateAndSync) {
      return updateStateAndSync(fn);
    }
    const ok = updateState(fn);
    return {
      localOk: ok,
      cloudStatus: ok ? 'local_only' : 'error',
      message: ok ? 'Saved locally.' : 'Could not save changes.',
    };
  };

  const myNotifications = useMemo(
    () =>
      (state.notifications || []).filter(
        (n) =>
          n.recipientRole === 'resident' &&
          (!n.sid || n.sid === residentId)
      ),
    [state.notifications, residentId]
  );
  const unreadNotifCount = useMemo(
    () => myNotifications.filter((n) => !n.read).length,
    [myNotifications]
  );

  const triggerResidentNotificationCheck = () => {
    if (!resident || !notifPrefs.inAppEnabled) return;
    const generated = generateRoleNotifications(state, {
      role: 'resident',
      resident,
      ownerUid: resident.ownerUid,
      ownerEmail: cloudEmail || resident.email,
      prefs: notifPrefs,
    });
    if (generated.length > 0) {
      updateState((d) => {
        const keys = new Set((d.notifications || []).map((n) => n.dedupeKey));
        const toAdd = generated.filter((g) => !keys.has(g.dedupeKey));
        if (toAdd.length > 0) {
          d.notifications = [...(d.notifications || []), ...toAdd];
        }
      });
      if (notifPrefs.browserNotificationsEnabled) {
        generated.slice(0, 2).forEach((n) => deliverBrowserNotification(n.title, n.body));
      }
    }
  };

  useEffect(() => {
    triggerResidentNotificationCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    resident?.id,
    state.pays.length,
    state.pend.length,
    state.dmg.length,
    state.hostelEvents?.length,
    state.plannerItems?.length,
    state.inventoryInspections?.length,
    state.maintenanceTasks?.length,
  ]);

  const fin = useMemo(
    () => (resident ? getResidentFinancials(state, resident) : null),
    [state, resident]
  );

  const nextDue = useMemo(
    () => (resident ? getNextDue(state, resident) : null),
    [state, resident]
  );

  const termsAccepted = resident?.terms?.v === state.cfg.termsV;
  const mustChangePw = Boolean(resident?.must);

  // Preserve Claude prototype's signature Damage Warning Popup (Pay Now / Pay Later)
  useEffect(() => {
    if (
      resident &&
      fin &&
      fin.damageOutstanding > 0 &&
      termsAccepted &&
      !mustChangePw &&
      !damagePopupShown
    ) {
      setDamagePopupOpen(true);
      setDamagePopupShown(true);
    }
  }, [resident, fin, termsAccepted, mustChangePw, damagePopupShown]);

  if (!resident || !fin) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <EmptyState
          title="Resident account unavailable"
          description="Please sign in again with valid resident credentials."
          action={<Button onClick={onSignOut}>Return to sign in</Button>}
        />
      </div>
    );
  }

  const room = state.rooms.find((r) => r.id === resident.room);
  const myPayments = state.pays
    .filter((p) => p.sid === resident.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const myPending = state.pend.filter((p) => p.sid === resident.id);
  const myDamages = state.dmg.filter((d) => d.sid === resident.id);
  const semEndingSoon = dayDiff(state.cfg.end) <= 30 && dayDiff(state.cfg.end) >= -30;

  const openSubmitPay = (purpose: PaymentPurpose) => {
    setPayError('');
    setPayDate(today());
    setPayAmt(
      purpose === 'damage'
        ? String(fin.damageOutstanding)
        : nextDue
          ? String(Math.round(nextDue.amount))
          : ''
    );
    setPayMethod('Airtel Money');
    setPayRef('');
    const targetYm =
      purpose === 'advance' ? addMonths(today(), 1).slice(0, 7) : today().slice(0, 7);
    setPayMonth(targetYm);
    setPayPeriod(
      purpose === 'damage'
        ? 'Damage charge payment'
        : monthLabel(targetYm)
    );
    setPayModal(purpose);
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingAction) return;
    const amount = Number(payAmt);
    const ref = payRef.trim();
    if (!(amount > 0) || !ref) {
      setPayError('Enter both the amount paid and the transaction reference.');
      return;
    }
    const dup = state.pend
      .concat(state.pays as never[])
      .some(
        (x: { ref?: string; status?: string; rev?: unknown }) =>
          !x.rev &&
          x.status !== 'Rejected' &&
          (x.ref || '').toLowerCase() === ref.toLowerCase()
      );
    if (dup) {
      setPayError('That transaction reference has already been submitted.');
      return;
    }
    setSavingAction(true);
    try {
      const outcome = await runSyncedMutation((d) => {
        d.pend.push({
          id: `pend_${uid()}`,
          sid: resident.id,
          type: payModal || 'rent',
          date: payDate,
          amt: amount,
          method: payMethod,
          ref,
          note: `${payMethod} · ${ref}`,
          periodLabel:
            resident.plan === 'strict' && (payModal === 'rent' || payModal === 'advance')
              ? monthLabel(payMonth)
              : payPeriod.trim() || state.cfg.sem,
          by: 'resident',
          status: 'Pending',
          submittedAt: new Date().toISOString(),
        });
        d.log.push({
          t: new Date().toISOString(),
          m: `Resident submitted ${payModal} payment ${fmtMoney(amount, d.cfg.cur)} (${resident.name})`,
          actor: resident.name,
          cat: 'Finance',
        });
      });
      if (outcome.localOk) {
        setPayModal(null);
        notify(
          outcome.cloudStatus === 'synced'
            ? 'Payment proof submitted and synced to cloud. Waiting for administrator verification.'
            : outcome.cloudStatus === 'queued'
              ? 'Payment proof saved locally and queued to sync when back online.'
              : outcome.cloudStatus === 'local_only'
                ? 'Payment proof saved on this device only. Connect Google Sync to send it to the administrator.'
                : outcome.message,
          outcome.cloudStatus === 'synced' ? 'success' : 'info'
        );
      }
    } finally {
      setSavingAction(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwSaving) return;
    setPwError('');
    setPwSyncNotice(null);
    if (!mustChangePw && hashPw(oldPw) !== resident.pin) {
      setPwError('Your current password is incorrect.');
      return;
    }
    if (!isPwStrong(newPw)) {
      setPwError('Use at least 8 characters with both letters and numbers.');
      return;
    }
    if (newPw !== newPw2) {
      setPwError('The new passwords do not match.');
      return;
    }
    setPwSaving(true);
    try {
      const outcome = await runSyncedMutation((d) => {
        const target = d.students.find((x) => x.id === resident.id);
        if (target) {
          target.pin = hashPw(newPw);
          target.must = false;
          d.log.push({
            t: new Date().toISOString(),
            m: `Password updated by resident: ${target.name}`,
            actor: target.name,
            cat: 'Security',
          });
        }
      });

      if (!outcome.localOk) {
        setPwError(outcome.message || 'Could not update password.');
        return;
      }

      setOldPw('');
      setNewPw('');
      setNewPw2('');

      if (outcome.cloudStatus === 'synced') {
        setPwSyncNotice({
          tone: 'success',
          text: 'Password updated and permanently confirmed in the cloud.',
        });
        notify('Password updated and confirmed in the cloud.', 'success');
      } else if (outcome.cloudStatus === 'queued') {
        setPwSyncNotice({
          tone: 'warning',
          text: 'Password saved on this device and queued to sync automatically when online.',
        });
        notify('Password saved locally and queued to sync automatically when online.', 'info');
      } else if (outcome.cloudStatus === 'local_only') {
        setPwSyncNotice({
          tone: 'warning',
          text: 'Password updated on this device only. Connect your Google account below so this new password syncs across all devices.',
        });
        notify(
          'Password saved on this device only. Connect Google Sync so it updates on other devices.',
          'info'
        );
      } else if (outcome.cloudStatus === 'conflict') {
        setPwSyncNotice({
          tone: 'error',
          text: 'A cloud conflict was detected with another device. Resolve the conflict prompt to confirm your password.',
        });
        notify('Cloud conflict detected — please choose which version to keep.', 'error');
      } else {
        setPwError(outcome.message);
        notify(outcome.message, 'error');
      }
    } finally {
      setPwSaving(false);
    }
  };

  const handleLinkGoogleNow = async () => {
    if (!onConnectGoogleSync || connectingGoogle) return;
    setConnectingGoogle(true);
    setPwError('');
    try {
      const outcome = await onConnectGoogleSync();
      if (outcome.cloudStatus === 'synced') {
        setPwSyncNotice({
          tone: 'success',
          text: outcome.message,
        });
        notify(outcome.message, 'success');
      } else {
        setPwSyncNotice({
          tone: outcome.cloudStatus === 'queued' ? 'warning' : 'error',
          text: outcome.message,
        });
        notify(outcome.message, outcome.cloudStatus === 'queued' ? 'info' : 'error');
      }
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleIdFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 900 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = img.width * k;
        c.height = img.height * k;
        c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
        setIdImg(c.toDataURL('image/jpeg', 0.7));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  // Force password change or terms acceptance before portal access
  if (mustChangePw) {
    return (
      <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-6 space-y-4">
          <div className="inline-flex items-center justify-center mx-auto bg-white rounded-xl p-2 border border-[var(--ui-border)]">
            <BrandLogo className="h-12 w-auto" />
          </div>
          <div className="text-center">
            <h2 className="text-lg font-bold text-[var(--ui-heading)]">Choose your password</h2>
            <p className="text-xs text-[var(--ui-muted)] mt-1">
              For your security, replace your temporary password before continuing.
            </p>
          </div>
          {!cloudEmail && onConnectGoogleSync && (
            <div className="rounded-lg border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-3 text-xs text-[#7D5E23] dark:text-[#F4C46B] space-y-2">
              <p>
                Signed in locally. Connect your Google account first (or right after saving)
                so this password change is confirmed in the cloud across all devices.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={connectingGoogle}
                onClick={handleLinkGoogleNow}
              >
                <Cloud className="w-3.5 h-3.5 text-[var(--ui-accent)]" />
                {connectingGoogle ? 'Connecting...' : 'Connect Google & sync'}
              </Button>
            </div>
          )}
          <form onSubmit={handleChangePassword} className="space-y-3">
            <Field label="New password (8+ chars, letters & numbers)">
              <input
                type="password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Repeat new password">
              <input
                type="password"
                value={newPw2}
                onChange={(e) => setNewPw2(e.target.value)}
                className={inputCls}
              />
            </Field>
            {pwError && (
              <div className="rounded-lg bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96] text-xs px-3 py-2">
                {pwError}
              </div>
            )}
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              disabled={pwSaving}
            >
              {pwSaving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Saving & syncing password...
                </>
              ) : (
                'Save password & continue'
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={onSignOut}
            >
              Sign out
            </Button>
          </form>
        </div>
      </div>
    );
  }

  if (!termsAccepted) {
    return (
      <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex items-center justify-center p-4">
        <div className="w-full max-w-xl bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="bg-white rounded-xl p-1.5 border border-[var(--ui-border)] shrink-0">
              <BrandLogo className="h-10 w-auto" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--ui-heading)]">
                Hostel rules & rental terms
              </h2>
              <p className="text-xs text-[var(--ui-muted)]">
                Version {state.cfg.termsV} · Published {state.cfg.termsPublishedAt}
              </p>
            </div>
          </div>
          <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-4 text-sm text-[var(--ui-ink)] leading-relaxed whitespace-pre-wrap max-h-80 overflow-y-auto">
            {state.cfg.terms}
          </div>
          {pwSyncNotice && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
                pwSyncNotice.tone === 'success'
                  ? 'border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] text-[#226B4C] dark:text-[#7AD3A8]'
                  : pwSyncNotice.tone === 'warning'
                    ? 'border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] text-[#7D5E23] dark:text-[#F4C46B]'
                    : 'border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96]'
              }`}
            >
              <span>{pwSyncNotice.text}</span>
              {!cloudEmail && onConnectGoogleSync && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={connectingGoogle}
                  onClick={handleLinkGoogleNow}
                >
                  Connect Google & sync
                </Button>
              )}
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <Button variant="ghost" onClick={onSignOut}>
              Sign out
            </Button>
            <Button
              variant="primary"
              disabled={savingAction}
              onClick={async () => {
                setSavingAction(true);
                try {
                  const outcome = await runSyncedMutation((d) => {
                    const target = d.students.find((x) => x.id === resident.id);
                    if (target) {
                      target.terms = {
                        v: d.cfg.termsV,
                        at: new Date().toISOString(),
                      };
                      d.log.push({
                        t: new Date().toISOString(),
                        m: `Terms v${d.cfg.termsV} accepted by ${target.name}`,
                        actor: target.name,
                        cat: 'Resident',
                      });
                    }
                  });
                  if (outcome.localOk) {
                    notify(
                      outcome.cloudStatus === 'synced'
                        ? 'Terms accepted and synced. Welcome to your resident portal.'
                        : outcome.cloudStatus === 'queued'
                          ? 'Terms accepted and queued to sync when online.'
                          : 'Terms accepted on this device.',
                      outcome.cloudStatus === 'synced' ? 'success' : 'info'
                    );
                  }
                } finally {
                  setSavingAction(false);
                }
              }}
            >
              <CheckCircle2 className="w-4 h-4" />
              {savingAction ? 'Saving...' : 'I accept these terms'}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: ResTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'payments', label: 'Rentals', icon: <Wallet className="w-4 h-4" /> },
    {
      id: 'damages',
      label: fin.damageOutstanding > 0 ? 'Damages (!)' : 'Damages',
      icon: <AlertTriangle className="w-4 h-4" />,
    },
    {
      id: 'inventory',
      label: 'Inventory & Repairs',
      icon: <ClipboardCheck className="w-4 h-4" />,
    },
    { id: 'planner', label: 'My Planner', icon: <CalendarDays className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: unreadNotifCount > 0 ? `Notifications (${unreadNotifCount})` : 'Notifications',
      icon: <Bell className="w-4 h-4" />,
    },
    { id: 'receipts', label: 'Receipts', icon: <ReceiptText className="w-4 h-4" /> },
    { id: 'profile', label: 'Profile', icon: <User className="w-4 h-4" /> },
    { id: 'customize', label: 'Customize', icon: <Palette className="w-4 h-4" /> },
    { id: 'more', label: 'More', icon: <MoreHorizontal className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 bg-[var(--ui-sidebar)] text-[var(--ui-sidebar-text)] sticky top-0 h-screen border-r border-white/10 no-print">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
          <div className="bg-white rounded-lg p-1.5 shrink-0">
            <BrandLogo className="h-8 w-auto" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display font-bold text-sm truncate">
              {state.cfg.name}
            </div>
            <div className="text-[11px] opacity-85 truncate">Resident portal</div>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all cursor-pointer relative ${
                  active
                    ? 'bg-white/14 text-[var(--ui-sidebar-text)]'
                    : 'text-[var(--ui-sidebar-muted)] hover:bg-[var(--ui-sidebar-hover)] hover:text-[var(--ui-sidebar-text)]'
                }`}
              >
                {active && (
                  <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-[var(--ui-secondary)]" />
                )}
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-4 border-t border-white/10 space-y-2.5">
          <CloudStatusBadge
            syncState={syncState}
            cloudEmail={cloudEmail}
            pendingCount={pendingSyncCount}
            conflictCount={conflictCount}
            onRetrySync={onRetrySync}
            onOpenConflicts={onOpenConflicts}
            dark
          />
          {!cloudEmail && onConnectGoogleSync && (
            <button
              type="button"
              disabled={connectingGoogle}
              onClick={handleLinkGoogleNow}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-white/10 border border-white/20 px-3 py-2 text-xs font-medium hover:bg-white/18 transition-colors cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              {connectingGoogle ? 'Connecting...' : 'Connect Google sync'}
            </button>
          )}
          <PWAInstallButton variant="dark" />
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[var(--ui-sidebar-muted)] hover:bg-[var(--ui-sidebar-hover)] hover:text-[var(--ui-sidebar-text)] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-[var(--ui-surface)] border-b border-[var(--ui-border)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setTab('customize')}
              title="Customize appearance & profile photo"
              className="rounded-full hover:ring-2 hover:ring-[var(--ui-accent)] transition-all cursor-pointer shrink-0"
            >
              <ProfileAvatar
                photo={resident.photo}
                name={resident.name}
                size="sm"
              />
            </button>
            <div className="min-w-0">
              <div className="font-display font-semibold text-sm sm:text-base text-[var(--ui-heading)] truncate">
                Hello, {getPreferredFirstName(resident)}
              </div>
              <div className="text-xs text-[var(--ui-muted)] truncate">
                {resident.un} · {room ? room.name : 'Room pending'} · {state.cfg.sem}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <CloudStatusBadge
                syncState={syncState}
                cloudEmail={cloudEmail}
                pendingCount={pendingSyncCount}
                conflictCount={conflictCount}
                onRetrySync={onRetrySync}
                onOpenConflicts={onOpenConflicts}
              />
            </div>
            <NotificationBellButton
              unreadCount={unreadNotifCount}
              onClick={() => setTab('notifications')}
            />
            <Button variant="secondary" size="sm" onClick={() => openSubmitPay('rent')}>
              <Plus className="w-3.5 h-3.5" />
              Submit payment
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-5xl w-full mx-auto">
          {/* HOME */}
          {tab === 'home' && (
            <div className="space-y-5 animate-view-in">
              <GreetingBanner state={state} role="student" resident={resident} />
              {fin.damageOutstanding > 0 && (
                <div className="rounded-xl border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#A23B36] dark:text-[#F49B96]">
                      Damage charges to clear: {fmtMoney(fin.damageOutstanding, cur)}
                    </div>
                    <div className="text-xs text-[#A23B36]/85 dark:text-[#F49B96]/85 mt-0.5">
                      Separate from your accommodation rentals. Paying this does not change your rental balance.
                    </div>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => openSubmitPay('damage')}
                  >
                    Pay damage charge
                  </Button>
                </div>
              )}

              {semEndingSoon && (
                <div className="rounded-xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#7D5E23] dark:text-[#F4C46B]">
                      Semester ends {state.cfg.end}
                    </div>
                    <div className="text-xs text-[#7D5E23]/90 dark:text-[#F4C46B]/90 mt-0.5">
                      {resident.ren?.st
                        ? `Current status: ${resident.ren.st}`
                        : 'Let the administrator know if you are renewing or leaving.'}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={savingAction}
                      onClick={async () => {
                        setSavingAction(true);
                        try {
                          const outcome = await runSyncedMutation((d) => {
                            const target = d.students.find((x) => x.id === resident.id);
                            if (target) target.ren = { st: 'Renewal requested', at: today() };
                          });
                          if (outcome.localOk) {
                            notify(
                              outcome.cloudStatus === 'synced'
                                ? 'Renewal request sent and synced to administrator.'
                                : outcome.message,
                              outcome.cloudStatus === 'synced' ? 'success' : 'info'
                            );
                          }
                        } finally {
                          setSavingAction(false);
                        }
                      }}
                    >
                      I am staying
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setTab('more')}
                    >
                      I am leaving
                    </Button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard
                  label="Agreed rental"
                  value={fmtMoney(fin.agreedRental, cur)}
                  meta={resident.plan === 'strict' ? 'Per month' : state.cfg.sem}
                />
                <StatCard
                  label="Approved paid"
                  value={fmtMoney(fin.totalReceived, cur)}
                  meta="Verified receipts"
                  tone="green"
                />
                <StatCard
                  label={fin.creditBalance > 0 ? 'Advance credit' : 'Rental balance'}
                  value={fmtMoney(
                    fin.creditBalance > 0 ? fin.creditBalance : fin.outstandingBalance,
                    cur
                  )}
                  tone={
                    fin.creditBalance > 0
                      ? 'green'
                      : fin.isDefaulter
                        ? 'red'
                        : 'default'
                  }
                />
                <StatCard
                  label="Damages owed"
                  value={fmtMoney(fin.damageOutstanding, cur)}
                  meta="Separate from rentals"
                  tone={fin.damageOutstanding > 0 ? 'amber' : 'default'}
                  onClick={() => setTab('damages')}
                />
              </div>

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                      {room ? room.name : 'Room not yet assigned'}
                    </h3>
                    <p className="text-xs text-[var(--ui-muted)]">{PLAN_LABELS[resident.plan]}</p>
                  </div>
                  <StatusLabel
                    tone={
                      fin.isDefaulter
                        ? 'red'
                        : fin.outstandingBalance <= 0.5
                          ? 'green'
                          : 'amber'
                    }
                  >
                    {fin.status}
                  </StatusLabel>
                </div>
                {resident.plan === 'strict' && (
                  <p className="text-xs text-[var(--ui-muted)]">
                    Opening month is charged in full once allocated, and every month started is billed in full with at least one month&apos;s notice required before departure.
                  </p>
                )}
                {nextDue && (
                  <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3 text-xs flex flex-wrap justify-between gap-2">
                    <span>
                      Next payment due: <b>{nextDue.label}</b> on{' '}
                      <b className="tabular-nums">{nextDue.date}</b>
                    </span>
                    <span className="font-mono font-bold text-[var(--ui-heading)]">
                      {fmtMoney(nextDue.amount, cur)}
                    </span>
                  </div>
                )}
                {myPending.filter((p) => p.status === 'Pending').length > 0 && (
                  <div className="text-xs text-[#9A631A] dark:text-[#F4C46B] font-medium">
                    {myPending.filter((p) => p.status === 'Pending').length} payment submission(s) awaiting administrator verification.
                  </div>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button variant="primary" size="sm" onClick={() => openSubmitPay('rent')}>
                    Submit rental payment
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => openSubmitPay('advance')}>
                    Pay in advance
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* PAYMENTS */}
          {tab === 'payments' && (
            <div className="space-y-4 animate-view-in">
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => openSubmitPay('rent')}>
                  Submit rental payment
                </Button>
                <Button variant="secondary" size="sm" onClick={() => openSubmitPay('advance')}>
                  Submit advance rental
                </Button>
                {fin.damageOutstanding > 0 && (
                  <Button variant="gold" size="sm" onClick={() => openSubmitPay('damage')}>
                    Pay damage charge
                  </Button>
                )}
              </div>

              {myPending.length > 0 && (
                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)]">
                    Submitted proofs
                  </h3>
                  {myPending.map((p) => (
                    <div
                      key={p.id}
                      className="py-2 border-t border-[var(--ui-border)] flex flex-wrap justify-between items-center gap-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[var(--ui-heading)]">
                          {fmtMoney(p.amt, cur)} · {p.periodLabel}
                        </div>
                        <div className="text-[var(--ui-muted)]">
                          {p.date} · {p.method} · {p.ref}
                          {p.rejectReason ? ` · Note: ${p.rejectReason}` : ''}
                        </div>
                      </div>
                      <StatusLabel tone={p.status === 'Rejected' ? 'red' : 'amber'}>
                        {p.status === 'Rejected' ? 'Rejected' : 'Pending verification'}
                      </StatusLabel>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)]">
                  Approved payment history
                </h3>
                {myPayments.length === 0 ? (
                  <p className="text-xs text-[var(--ui-muted)] py-4 text-center">
                    No approved payments yet.
                  </p>
                ) : (
                  myPayments.map((p) => (
                    <div
                      key={p.id}
                      className="py-2.5 border-t border-[var(--ui-border)] flex flex-wrap justify-between items-center gap-2 text-xs"
                    >
                      <div>
                        <div
                          className={`font-semibold ${
                            p.rev
                              ? 'line-through text-[var(--ui-muted)]'
                              : 'text-[var(--ui-heading)]'
                          }`}
                        >
                          {fmtMoney(p.amt, cur)} · {p.rc}
                        </div>
                        <div className="text-[var(--ui-muted)]">
                          {p.date} ·{' '}
                          {p.type === 'damage'
                            ? 'Damage payment'
                            : p.type === 'advance'
                              ? 'Advance rental'
                              : 'Rental payment'}{' '}
                          · {p.periodLabel}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusLabel tone={p.rev ? 'red' : 'green'}>
                          {p.rev ? 'Reversed' : 'Approved'}
                        </StatusLabel>
                        {!p.rev && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setReceiptPayment(p)}
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Receipt
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* DAMAGES */}
          {tab === 'damages' && (
            <div className="space-y-4 animate-view-in">
              {myDamages.length === 0 ? (
                <EmptyState
                  title="No damage charges"
                  description="You currently have no property damage charges on your account."
                />
              ) : (
                <>
                  <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-[var(--ui-muted)]">
                        Damage balance (separate from rentals)
                      </div>
                      <div className="text-xl font-bold font-mono tabular-nums text-[var(--ui-heading)]">
                        {fmtMoney(fin.damageOutstanding, cur)}
                      </div>
                    </div>
                    {fin.damageOutstanding > 0 ? (
                      <Button
                        variant="primary"
                        onClick={() => openSubmitPay('damage')}
                      >
                        Pay damage charge
                      </Button>
                    ) : (
                      <StatusLabel tone="green">Fully paid</StatusLabel>
                    )}
                  </div>
                  <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl divide-y divide-[var(--ui-border)]">
                    {myDamages.map((d) => (
                      <div key={d.id} className="p-4 flex justify-between items-center gap-3">
                        <div>
                          <div className="font-semibold text-sm text-[var(--ui-heading)]">
                            {d.desc}
                          </div>
                          <div className="text-xs text-[var(--ui-muted)]">
                            {d.date}
                            {d.evidenceNote ? ` · ${d.evidenceNote}` : ''}
                          </div>
                        </div>
                        <div className="font-mono font-bold text-sm tabular-nums text-[#9A631A] dark:text-[#F4C46B]">
                          {fmtMoney(d.amt, cur)}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* RECEIPTS */}
          {tab === 'receipts' && (
            <div className="space-y-3 animate-view-in">
              {myPayments.filter((p) => !p.rev).length === 0 ? (
                <EmptyState
                  title="No receipts yet"
                  description="Official receipts appear automatically once the administrator verifies your payment."
                />
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {myPayments
                    .filter((p) => !p.rev)
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setReceiptPayment(p)}
                        className="bg-[var(--ui-surface)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] rounded-xl p-4 text-left space-y-1.5 transition-all cursor-pointer"
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-mono font-bold text-sm text-[var(--ui-heading)]">
                            {p.rc}
                          </span>
                          <span className="font-mono font-bold text-sm text-[#226B4C] dark:text-[#7AD3A8] tabular-nums">
                            {fmtMoney(p.amt, cur)}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--ui-muted)]">
                          {p.date} · {p.periodLabel}
                        </div>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* PROFILE */}
          {tab === 'profile' && (
            <div className="space-y-4 animate-view-in text-sm">
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <ProfileAvatar photo={resident.photo} name={resident.name} size="lg" />
                  <div>
                    <div className="font-display font-bold text-base text-[var(--ui-heading)]">
                      {resident.name}
                    </div>
                    <div className="text-xs text-[var(--ui-muted)] font-mono">
                      {resident.un} · {room ? room.name : 'Room pending'}
                    </div>
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={() => setTab('customize')}>
                  <Palette className="w-3.5 h-3.5" />
                  Change photo & theme
                </Button>
              </div>
              <div className="rounded-lg bg-[var(--ui-accent-soft)] px-4 py-3 text-xs text-[var(--ui-accent)]">
                For security, registered details are locked after admission. To update anything, request a change from the administrator.
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-2 text-xs">
                  <h3 className="font-semibold text-sm text-[var(--ui-heading)]">
                    Personal &amp; academic
                  </h3>
                  <div>Full name: <b>{resident.name}</b></div>
                  <div>Preferred greeting name: {getPreferredFirstName(resident)}</div>
                  <div>Username: <span className="font-mono">{resident.un}</span></div>
                  <div>Category: {resident.cat || 'Student'}</div>
                  <div>Phone: {resident.phone || '—'}</div>
                  <div>Email: {resident.email || '—'}</div>
                  {resident.cat !== 'Non-student resident' && (
                    <>
                      <div>Institution: {resident.inst || '—'}</div>
                      <div>Programme: {resident.prog || '—'}</div>
                      <div>
                        Level / Year: {resident.lvl || '—'} · {resident.stg || '—'}
                        {resident.academicYear ? ` (Year ${resident.academicYear})` : ''}
                      </div>
                    </>
                  )}
                  <div className="pt-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setReqOpen('Personal and academic details');
                        setReqText('');
                      }}
                    >
                      Request a change
                    </Button>
                  </div>
                </div>

                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-2 text-xs">
                  <h3 className="font-semibold text-sm text-[var(--ui-heading)]">
                    Identity document
                  </h3>
                  <div>Type: {resident.idt || 'Not uploaded'}</div>
                  <div>Number: {resident.idn || '—'}</div>
                  <div>
                    Status:{' '}
                    <StatusLabel
                      tone={
                        resident.idStatus === 'Verified'
                          ? 'green'
                          : resident.idStatus === 'Rejected'
                            ? 'red'
                            : 'amber'
                      }
                    >
                      {resident.idimg ? resident.idStatus || 'Pending' : 'Missing'}
                    </StatusLabel>
                  </div>
                  <div className="pt-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setIdModalOpen(true)}
                    >
                      {resident.idimg ? 'Replace ID document' : 'Upload ID document'}
                    </Button>
                  </div>
                </div>
              </div>

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-2 text-xs">
                <h3 className="font-semibold text-sm text-[var(--ui-heading)]">
                  Accommodation stay history
                </h3>
                {!resident.stayHistory || resident.stayHistory.length === 0 ? (
                  <p className="text-[var(--ui-muted)]">
                    Current stay: {room ? room.name : resident.room} · {PLAN_LABELS[resident.plan]} · since {resident.since}
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--ui-border)]">
                    {resident.stayHistory.map((h, i) => (
                      <div key={h.id || `${h.startDate}-${i}`} className="py-2 flex flex-wrap justify-between gap-2">
                        <div>
                          <span className="font-semibold text-[var(--ui-heading)]">{h.semName}</span>{' '}
                          · {h.roomName} · {PLAN_LABELS[h.plan]}
                          <div className="text-[var(--ui-muted)]">
                            Started {h.startDate}{h.departureDate || h.endDate ? ` · Left ${h.departureDate || h.endDate}` : ' · Current'}
                          </div>
                        </div>
                        <div className="font-mono font-semibold text-[var(--ui-heading)]">
                          {fmtMoney(h.rentalRate, cur)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* INVENTORY & MAINTENANCE */}
          {tab === 'inventory' && (
            <ResidentInventoryView
              state={state}
              resident={resident}
              runSyncedMutation={runSyncedMutation}
              notify={notify}
            />
          )}

          {/* MY PLANNER (STRICTLY PRIVATE TO RESIDENT) */}
          {tab === 'planner' && (
            <PlannerView
              state={state}
              resident={resident}
              ownerUid={resident.ownerUid || ''}
              ownerEmail={cloudEmail || resident.email}
              runSyncedMutation={runSyncedMutation}
              notify={notify}
            />
          )}

          {/* NOTIFICATIONS */}
          {tab === 'notifications' && (
            <NotificationsPanel
              role="resident"
              notifications={myNotifications}
              prefs={notifPrefs}
              prefsScopeKey={prefsScopeKey}
              onUpdatePrefs={setNotifPrefs}
              onMarkRead={(id) => {
                void runSyncedMutation((d) => {
                  const target = (d.notifications || []).find((x) => x.id === id);
                  if (target) target.read = true;
                });
              }}
              onMarkAllRead={() => {
                void runSyncedMutation((d) => {
                  (d.notifications || []).forEach((x) => {
                    if (x.recipientRole === 'resident' && (!x.sid || x.sid === residentId)) {
                      x.read = true;
                    }
                  });
                });
              }}
              onDeleteNotification={(id) => {
                void runSyncedMutation((d) => {
                  d.notifications = (d.notifications || []).filter((x) => x.id !== id);
                });
              }}
              onClearRead={() => {
                void runSyncedMutation((d) => {
                  d.notifications = (d.notifications || []).filter(
                    (x) =>
                      !(
                        x.recipientRole === 'resident' &&
                        (!x.sid || x.sid === residentId) &&
                        x.read
                      )
                  );
                });
              }}
              onNavigateTab={(targetTab) => setTab(targetTab as ResTab)}
              onRefreshNotifications={() => {
                triggerResidentNotificationCheck();
                notify('Checked for new alerts.', 'info');
              }}
              notify={notify}
            />
          )}

          {/* CUSTOMIZE */}
          {tab === 'customize' && (
            <div className="animate-view-in">
              <CustomizationPanel
                role="student"
                displayName={resident.name}
                subtitle={`${resident.un} · ${room ? room.name : 'Room pending'}`}
                initialPhoto={resident.photo || ''}
                initialTheme={resident.theme}
                onPreviewTheme={onPreviewTheme}
                onRevertPreview={onRevertThemePreview}
                onSave={async ({ photo, theme }) => {
                  const outcome = await runSyncedMutation((d) => {
                    const target = d.students.find((x) => x.id === resident.id);
                    if (target) {
                      target.photo = photo;
                      target.theme = theme;
                    }
                  });
                  if (outcome.localOk) {
                    if (outcome.cloudStatus === 'synced') {
                      clearPendingResidentLocalEdit(resident.id);
                      notify('Profile photo & theme saved to cloud.', 'success');
                    } else {
                      notify(outcome.message, 'info');
                    }
                  }
                  return outcome;
                }}
              />
            </div>
          )}

          {/* MORE */}
          {tab === 'more' && (
            <div className="space-y-5 animate-view-in max-w-xl">
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <ProfileAvatar
                    photo={resident.photo}
                    name={resident.name}
                    size="md"
                  />
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                      Appearance & profile photo
                    </h3>
                    <p className="text-xs text-[var(--ui-muted)]">
                      Switch light or dark mode, pick colors, or upload your photo.
                    </p>
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setTab('customize')}
                >
                  <Palette className="w-3.5 h-3.5" />
                  Customize
                </Button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 lg:hidden">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setTab('profile')}
                >
                  <User className="w-3.5 h-3.5" />
                  Profile
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setTab('planner')}
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  My Planner
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setTab('inventory')}
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Inventory
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setTab('damages')}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Damages ({myDamages.length})
                </Button>
              </div>

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Notice of departure
                </h3>
                <p className="text-xs text-[var(--ui-muted)]">
                  {resident.notice
                    ? `Notice submitted on ${resident.notice}. Intended departure: ${resident.leave}.`
                    : 'Strictly monthly residents must give at least one full month notice. Any month started is billed in full.'}
                </p>
                <div className="flex flex-wrap gap-2 items-end">
                  <div className="flex-1 min-w-[180px]">
                    <Field label="Intended departure date">
                      <input
                        type="date"
                        value={leaveDate}
                        onChange={(e) => setLeaveDate(e.target.value)}
                        className={inputCls}
                      />
                    </Field>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={savingAction}
                    onClick={async () => {
                      if (!leaveDate) {
                        notify('Choose your intended departure date.', 'error');
                        return;
                      }
                      setSavingAction(true);
                      try {
                        const outcome = await runSyncedMutation((d) => {
                          const target = d.students.find((x) => x.id === resident.id);
                          if (target) {
                            target.notice = today();
                            target.leave = leaveDate;
                            target.ren = { st: 'Leaving', at: today() };
                            d.log.push({
                              t: new Date().toISOString(),
                              m: `Departure notice submitted by ${target.name} for ${leaveDate}`,
                              actor: target.name,
                              cat: 'Resident',
                            });
                          }
                        });
                        if (outcome.localOk) {
                          notify(
                            outcome.cloudStatus === 'synced'
                              ? 'Departure notice saved and synced to cloud.'
                              : outcome.message,
                            outcome.cloudStatus === 'synced' ? 'success' : 'info'
                          );
                        }
                      } finally {
                        setSavingAction(false);
                      }
                    }}
                  >
                    Submit notice
                  </Button>
                </div>
              </div>

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                    Change password
                  </h3>
                  {cloudEmail ? (
                    <StatusLabel tone="green">Cloud sync ready</StatusLabel>
                  ) : (
                    <StatusLabel tone="amber">Local only</StatusLabel>
                  )}
                </div>
                {!cloudEmail && onConnectGoogleSync && (
                  <div className="rounded-lg border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-3 text-xs text-[#7D5E23] dark:text-[#F4C46B] flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Connect Google Cloud Sync so password updates apply across all your devices.
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={connectingGoogle}
                      onClick={handleLinkGoogleNow}
                    >
                      <Cloud className="w-3.5 h-3.5 text-[var(--ui-accent)]" />
                      {connectingGoogle ? 'Connecting...' : 'Connect Google & sync'}
                    </Button>
                  </div>
                )}
                <form onSubmit={handleChangePassword} className="space-y-3">
                  <Field label="Current password">
                    <input
                      type="password"
                      value={oldPw}
                      onChange={(e) => setOldPw(e.target.value)}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="New password (8+ chars, letters & numbers)">
                    <input
                      type="password"
                      value={newPw}
                      onChange={(e) => setNewPw(e.target.value)}
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Repeat new password">
                    <input
                      type="password"
                      value={newPw2}
                      onChange={(e) => setNewPw2(e.target.value)}
                      className={inputCls}
                    />
                  </Field>
                  {pwError && (
                    <div className="text-xs text-[#B84B46] dark:text-[#F28B82] font-medium">
                      {pwError}
                    </div>
                  )}
                  {pwSyncNotice && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-xs ${
                        pwSyncNotice.tone === 'success'
                          ? 'border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] text-[#226B4C] dark:text-[#7AD3A8]'
                          : pwSyncNotice.tone === 'warning'
                            ? 'border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] text-[#7D5E23] dark:text-[#F4C46B]'
                            : 'border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96]'
                      }`}
                    >
                      {pwSyncNotice.text}
                    </div>
                  )}
                  <Button type="submit" variant="primary" size="sm" disabled={pwSaving}>
                    {pwSaving ? 'Updating & syncing...' : 'Update password'}
                  </Button>
                </form>
              </div>

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-2">
                <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Hostel rules (Version {state.cfg.termsV})
                </h3>
                <p className="text-xs text-[var(--ui-muted)] whitespace-pre-wrap leading-relaxed">
                  {state.cfg.terms}
                </p>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--ui-surface)] border-t border-[var(--ui-border)] grid grid-cols-5 h-16 px-1 no-print">
        {(
          [
            ['home', 'Home', <Home key="h" className="w-5 h-5" />],
            ['payments', 'Rentals', <Wallet key="w" className="w-5 h-5" />],
            ['receipts', 'Receipts', <ReceiptText key="r" className="w-5 h-5" />],
            ['customize', 'Theme', <Palette key="c" className="w-5 h-5" />],
            ['more', 'More', <MoreHorizontal key="m" className="w-5 h-5" />],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              tab === id ? 'text-[var(--ui-accent)]' : 'text-[var(--ui-muted)]'
            }`}
          >
            {icon}
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Damage Warning Popup (preserved from Claude prototype!) */}
      <Modal
        open={damagePopupOpen}
        onClose={() => setDamagePopupOpen(false)}
        title="Damage charges to clear"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--ui-ink)] leading-relaxed">
            You have outstanding damage charges of{' '}
            <b className="font-mono text-[#A23B36] dark:text-[#F49B96]">
              {fmtMoney(fin.damageOutstanding, cur)}
            </b>
            . This is separate from your accommodation rentals. Paying it does not
            change your rental balance.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setDamagePopupOpen(false)}
            >
              Pay later
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setDamagePopupOpen(false);
                setTab('damages');
                openSubmitPay('damage');
              }}
            >
              Pay now
            </Button>
          </div>
        </div>
      </Modal>

      {/* Submit Payment Modal */}
      <Modal
        open={Boolean(payModal)}
        onClose={() => setPayModal(null)}
        title={
          payModal === 'damage'
            ? 'Pay damage charge'
            : payModal === 'advance'
              ? 'Submit advance rental payment'
              : 'Submit rental payment proof'
        }
        subtitle="Remains pending until verified by the administrator."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmitPayment} className="space-y-3.5">
          {state.cfg.paymentInstructions && (
            <div className="rounded-lg border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-3 text-xs text-[#7D5E23] dark:text-[#F4C46B] leading-relaxed">
              {state.cfg.paymentInstructions}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Payment date">
              <input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label={`Amount (${cur})`}>
              <input
                type="number"
                min="1"
                value={payAmt}
                onChange={(e) => setPayAmt(e.target.value)}
                className={`${inputCls} tabular-nums`}
              />
            </Field>
          </div>
          <Field label="Payment method">
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className={inputCls}
            >
              {(state.cfg.paymentMethods?.length
                ? state.cfg.paymentMethods
                : PAYMENT_METHODS
              ).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Transaction reference *">
            <input
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="e.g. AM-99201"
              className={inputCls}
            />
          </Field>
          {resident.plan === 'strict' && (payModal === 'rent' || payModal === 'advance') ? (
            <Field label="Rental month covered (Strictly monthly) *">
              <div className="space-y-1">
                <input
                  type="month"
                  value={payMonth}
                  onChange={(e) => {
                    setPayMonth(e.target.value);
                    if (e.target.value) setPayPeriod(monthLabel(e.target.value));
                  }}
                  className={inputCls}
                  required
                />
                <div className="text-[11px] text-[var(--ui-muted)]">
                  Recorded period: <b>{payMonth ? monthLabel(payMonth) : 'Select month'}</b>
                </div>
              </div>
            </Field>
          ) : (
            <Field label="Rental period covered">
              <input
                value={payPeriod}
                onChange={(e) => setPayPeriod(e.target.value)}
                className={inputCls}
              />
            </Field>
          )}
          {payError && (
            <div className="rounded-lg bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96] text-xs px-3 py-2">
              {payError}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setPayModal(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Submit for verification
            </Button>
          </div>
        </form>
      </Modal>

      <ReceiptModal
        open={Boolean(receiptPayment)}
        onClose={() => setReceiptPayment(null)}
        state={state}
        payment={receiptPayment}
        isResident
      />

      <Modal
        open={Boolean(reqOpen)}
        onClose={() => setReqOpen(null)}
        title={`Request change: ${reqOpen || ''}`}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <Field label="Describe what should be updated and why">
            <textarea
              rows={3}
              value={reqText}
              onChange={(e) => setReqText(e.target.value)}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setReqOpen(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!reqText.trim() || !reqOpen) return;
                updateState((d) => {
                  d.req.push({
                    id: `req_${uid()}`,
                    sid: resident.id,
                    sec: reqOpen,
                    text: reqText.trim(),
                    date: today(),
                    st: 'Open',
                  });
                });
                setReqOpen(null);
                notify('Change request sent to administrator.', 'success');
              }}
            >
              Send request
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={idModalOpen}
        onClose={() => setIdModalOpen(false)}
        title="Upload identity document"
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <Field label="Document type">
            <select
              value={idType}
              onChange={(e) => setIdType(e.target.value)}
              className={inputCls}
            >
              {ID_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="Document number">
            <input
              value={idNum}
              onChange={(e) => setIdNum(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Clear photo">
            <input
              type="file"
              accept="image/*"
              onChange={handleIdFile}
              className={inputCls}
            />
          </Field>
          {idImg && (
            <img
              src={idImg}
              alt="Preview"
              className="max-h-40 rounded-lg border border-[var(--ui-border)] object-contain"
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setIdModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              disabled={savingAction}
              onClick={async () => {
                if (!idImg) {
                  notify('Choose a clear photo of your ID document first.', 'error');
                  return;
                }
                setSavingAction(true);
                try {
                  const outcome = await runSyncedMutation((d) => {
                    const target = d.students.find((x) => x.id === resident.id);
                    if (target) {
                      target.idt = idType;
                      target.idn = idNum;
                      target.idimg = idImg;
                      target.idStatus = 'Pending';
                      target.idReason = undefined;
                    }
                  });
                  if (outcome.localOk) {
                    setIdModalOpen(false);
                    notify(
                      outcome.cloudStatus === 'synced'
                        ? 'ID uploaded and synced for verification.'
                        : outcome.cloudStatus === 'queued'
                          ? 'ID saved locally and queued to sync when online.'
                          : 'ID saved on this device.',
                      outcome.cloudStatus === 'synced' ? 'success' : 'info'
                    );
                  }
                } finally {
                  setSavingAction(false);
                }
              }}
            >
              {savingAction ? 'Saving...' : 'Save document'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

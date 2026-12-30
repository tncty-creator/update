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
  Inbox,
  Trophy,
  MessageSquareQuote,
  Lock,
  PartyPopper,
  DoorOpen,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  BookmarkCheck,
  BookOpen,
  Share2,
  Gift,
  Cake,
  FileText,
  Megaphone,
  QrCode,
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
  parseAcademicYearFromStage,
  stageFromAcademicYear,
  today,
  uid,
} from '../lib/constants';
import { getResidentFinancials } from '../lib/ledger';
import {
  getAwardsDeadlineInfo,
  getEffectiveAwardCategories,
  getReleasedAwardWinners,
  getResidentSemesterStayDetails,
} from '../lib/awards';
import { getLatePaymentStatus } from '../lib/paymentTimeframes';
import {
  computeNextSemesterDraft,
  getReservationGraceStatus,
  isResidentConfirmedReserved,
  isResidentReserved,
  resolveCurrentTermInfo,
} from '../lib/semester';
import { clearPendingResidentLocalEdit } from '../lib/session';
import type {
  HostelState,
  InterfaceThemePrefs,
  Payment,
  PaymentMethod,
  PaymentPurpose,
  PortalMessage,
  SyncOutcome,
} from '../types';
import { CustomizationPanel } from './CustomizationPanel';
import {
  getCohortTagDisplayStatus,
  getResidentCohortNickname,
  isCohortTagBlockedForResident,
} from '../lib/greetings';
import { ResidentInventoryView } from './ResidentInventoryView';
import { PlannerView } from './PlannerView';
import { ResidentAwardsPortalView } from './ResidentAwardsPortalView';
import { NoticeboardView } from './NoticeboardView';
import { AwardsTickerBanner } from './AwardsTickerBanner';
import { ShareableAwardModal, type ShareableAwardPayload } from './ShareableAwardModal';
import { SponsorStatementModal } from './SponsorStatementModal';
import { ReferFriendCard } from './ReferFriendCard';
import { ShowcaseView } from './ShowcaseView';
import { VisitorPassesView } from './VisitorPassesView';
import {
  NotificationBellButton,
  NotificationsPanel,
  type SendPortalMessageInput,
} from './NotificationsCenter';
import {
  DEFAULT_NOTIFICATION_PREFS,
  deliverBrowserNotification,
  generateRoleNotifications,
  isBirthdayOnDate,
  loadNotificationPrefs,
  registerCurrentDevice,
} from '../lib/notifications';
import { ReceiptModal } from './ReceiptModal';
import { CloudStatusBadge, PWAInstallButton, type CloudSyncState } from './PWAControls';
import { MobileHeaderMenu } from './MobileHeaderMenu';
import { BannerSlideshow } from './BannerSlideshow';
import { RoomReservationModal } from './RoomReservationModal';
import { FunctionGuideModal } from './FunctionGuideModal';
import {
  BackButton,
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
import { triggerConfetti } from '../lib/celebrate';

type ResTab =
  | 'home'
  | 'payments'
  | 'damages'
  | 'inventory'
  | 'planner'
  | 'awards'
  | 'visitors'
  | 'noticeboard'
  | 'notifications'
  | 'receipts'
  | 'profile'
  | 'customize'
  | 'more';

export const resTabLabels: Record<ResTab, string> = {
  home: 'Home',
  payments: 'Rentals',
  damages: 'Damages',
  inventory: 'Inventory & Repairs',
  planner: 'My Planner',
  awards: 'Awards & Feedback',
  visitors: 'Visitor Pass',
  noticeboard: 'Noticeboard',
  notifications: 'Inbox',
  receipts: 'Receipts',
  profile: 'Profile',
  customize: 'Customize',
  more: 'More Options',
};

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
  cloudUid?: string | null;
  cloudEmail?: string | null;
  pendingSyncCount?: number;
  conflictCount?: number;
  onPreviewTheme: (theme: InterfaceThemePrefs) => void;
  onRevertThemePreview: () => void;
  sampleMode?: boolean;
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
  cloudUid = null,
  cloudEmail,
  pendingSyncCount = 0,
  conflictCount = 0,
  onPreviewTheme,
  onRevertThemePreview,
  sampleMode = false,
}) => {
  const resident = state.students.find((s) => s.id === residentId);
  const [tab, rawSetTab] = useState<ResTab>('home');
  const [tabHistory, setTabHistory] = useState<ResTab[]>([]);

  const setTab = (newTab: ResTab) => {
    rawSetTab((prevTab) => {
      if (newTab !== prevTab) {
        setTabHistory((h) => [...h.slice(-25), prevTab]);
      }
      return newTab;
    });
  };

  const handleBack = () => {
    if (tabHistory.length > 0) {
      const prev = tabHistory[tabHistory.length - 1];
      setTabHistory((h) => h.slice(0, -1));
      rawSetTab(prev);
    } else {
      rawSetTab('home');
    }
  };
  const [inventoryAutoOpen, setInventoryAutoOpen] = useState<'check_in' | 'check_out' | null>(null);
  const [awardsSubTab, setAwardsSubTab] = useState<'awards' | 'review'>('awards');
  const [awardsInitialCatId, setAwardsInitialCatId] = useState<string | undefined>(undefined);
  const [shareAwardPayload, setShareAwardPayload] = useState<ShareableAwardPayload | null>(null);
  const [showcasePreviewOpen, setShowcasePreviewOpen] = useState(false);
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
  const [showReservationModal, setShowReservationModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [sponsorStatementOpen, setSponsorStatementOpen] = useState(false);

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

  // Digital hostel rules & lease agreement acceptance state
  const [leaseQuietHours, setLeaseQuietHours] = useState(false);
  const [leaseCurfew, setLeaseCurfew] = useState(false);
  const [leaseGuestLiability, setLeaseGuestLiability] = useState(false);
  const [leaseFireSafety, setLeaseFireSafety] = useState(false);
  const [leaseSignatureName, setLeaseSignatureName] = useState(resident?.name || '');
  const [leaseError, setLeaseError] = useState('');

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
    sampleMode
      ? { ...DEFAULT_NOTIFICATION_PREFS, browserNotificationsEnabled: false }
      : registerCurrentDevice(prefsScopeKey, loadNotificationPrefs(prefsScopeKey))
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

  const broadcastStorageKey = `tncty_read_broadcasts_${residentId}`;
  const [readBroadcastIds, setReadBroadcastIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`tncty_read_broadcasts_${residentId}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === 'string')
        : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(broadcastStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setReadBroadcastIds(
        Array.isArray(parsed)
          ? parsed.filter((x): x is string => typeof x === 'string')
          : []
      );
    } catch {
      setReadBroadcastIds([]);
    }
  }, [broadcastStorageKey]);

  const handleMarkBroadcastRead = (msgId: string) => {
    setReadBroadcastIds((prev) => {
      if (prev.includes(msgId)) return prev;
      const next = [...prev.slice(-199), msgId];
      try {
        localStorage.setItem(broadcastStorageKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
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

  const myPortalMessages = useMemo(() => {
    const resEmail = (resident?.email || cloudEmail || '').toLowerCase();
    return (state.portalMessages || []).filter((m) => {
      if (m.recipientRole === 'all_residents') return true;
      if (!resident) return false;
      return (
        m.sid === resident.id ||
        m.senderSid === resident.id ||
        (resident.ownerUid && m.ownerUid === resident.ownerUid) ||
        (resEmail && m.ownerEmail && m.ownerEmail.toLowerCase() === resEmail)
      );
    });
  }, [state.portalMessages, resident, cloudEmail]);

  const unreadMsgCount = useMemo(() => {
    const readSet = new Set(readBroadcastIds);
    return myPortalMessages.filter((m) => {
      if (m.recipientRole === 'all_residents') return !readSet.has(m.id);
      return m.recipientRole === 'resident' && !m.readByResident;
    }).length;
  }, [myPortalMessages, readBroadcastIds]);

  const unreadInboxCount = unreadNotifCount + unreadMsgCount;

  const handleResidentSendPortalMessage = async (
    draft: SendPortalMessageInput
  ): Promise<boolean> => {
    const cleanSubject = draft.subject.trim().slice(0, 180);
    const cleanBody = draft.body.trim().slice(0, 2000);
    if (!cleanSubject || !cleanBody) return false;

    const cleanId = `msg_${Date.now()}_${uid()}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const cleanResSid = residentId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanThreadId = (draft.threadId || `thread_${cleanResSid}_${uid()}`)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 128);
    const cleanEmail = (cloudEmail || resident?.email || '').trim().toLowerCase();
    const nowIso = new Date().toISOString();

    const newMsg: PortalMessage = {
      id: cleanId,
      threadId: cleanThreadId,
      senderRole: 'resident',
      senderName: (resident?.name || 'Resident').trim().slice(0, 140) || 'Resident',
      senderSid: residentId.slice(0, 32),
      ...(resident?.ownerUid
        ? { senderUid: resident.ownerUid, ownerUid: resident.ownerUid }
        : {}),
      ...(cleanEmail ? { ownerEmail: cleanEmail } : {}),
      recipientRole: 'admin',
      sid: residentId.slice(0, 128),
      kind: 'message',
      topic: draft.topic || 'Direct Message',
      subject: cleanSubject,
      body: cleanBody,
      readByAdmin: false,
      readByResident: true,
      createdAt: nowIso,
    };

    const outcome = await runSyncedMutation((d) => {
      d.portalMessages = [...(d.portalMessages || []), newMsg];
    });
    if (!outcome.localOk) {
      notify('Could not send message. Please try again.', 'error');
      return false;
    }
    notify(
      outcome.cloudStatus === 'synced'
        ? 'Message sent to Hostel Management.'
        : 'Message saved and queued for cloud sync.',
      outcome.cloudStatus === 'synced' ? 'success' : 'info'
    );
    return true;
  };

  const handleResidentMarkMessageRead = (id: string) => {
    void runSyncedMutation((d) => {
      const target = (d.portalMessages || []).find((m) => m.id === id);
      if (target && target.recipientRole === 'resident' && !target.readByResident) {
        target.readByResident = true;
      }
    });
  };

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
      if (!sampleMode && notifPrefs.browserNotificationsEnabled) {
        generated.slice(0, 2).forEach((n) => deliverBrowserNotification(n.title, n.body));
      }
    }
  };

  const residentPlanTimeframesKey = JSON.stringify(state.cfg.planTimeframes || null);

  useEffect(() => {
    triggerResidentNotificationCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    resident?.id,
    resident?.dob,
    state.students.length,
    state.pays.length,
    state.pend.length,
    state.dmg.length,
    state.hostelEvents?.length,
    state.plannerItems?.length,
    state.inventoryInspections?.length,
    state.maintenanceTasks?.length,
    state.cfg.lead,
    residentPlanTimeframesKey,
  ]);

  const fin = useMemo(
    () => (resident ? getResidentFinancials(state, resident) : null),
    [state, resident]
  );

  const lateStatus = useMemo(
    () => (resident ? getLatePaymentStatus(state, resident) : null),
    [state, resident]
  );

  const nextDue = useMemo(
    () =>
      lateStatus?.nextUnpaid
        ? {
            date: lateStatus.nextUnpaid.date,
            graceEndDate: lateStatus.nextUnpaid.graceEndDate,
            amount: lateStatus.nextUnpaid.amountRemaining,
            label: lateStatus.nextUnpaid.label,
            status: lateStatus.nextUnpaid.status,
          }
        : null,
    [lateStatus]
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
  const isHolidayMode = state.cfg.semesterStatus === 'holiday';
  const stayDetails = getResidentSemesterStayDetails(resident, state);
  const isYearPlusResident = stayDetails.semestersStayed >= 2;
  const holidayGrace = getReservationGraceStatus(state.cfg);
  const nextSemDraft = computeNextSemesterDraft(state.cfg);
  const reservationFeeRequired = Math.max(
    0,
    Number(state.cfg.reservationFeeAmount) || 0
  );
  const isReservedAny = isResidentReserved(resident, nextSemDraft.nextSid);
  const isConfirmedReserved = isResidentConfirmedReserved(
    resident,
    nextSemDraft.nextSid
  );
  const hasPendingResFee = myPending.some(
    (p) => (!p.status || p.status === 'Pending') && p.type === 'reservation'
  );

  const openSubmitPay = (purpose: PaymentPurpose) => {
    setPayError('');
    setPayDate(today());
    setPayAmt(
      purpose === 'damage'
        ? String(fin.damageOutstanding)
        : purpose === 'reservation'
          ? reservationFeeRequired > 0
            ? String(reservationFeeRequired)
            : ''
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
        : purpose === 'reservation'
          ? `Room reservation · ${nextSemDraft.nextSemName}`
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
    if (
      payModal === 'reservation' &&
      reservationFeeRequired > 0 &&
      amount < reservationFeeRequired
    ) {
      setPayError(
        `The non-refundable room reservation fee is at least ${fmtMoney(reservationFeeRequired, cur)}.`
      );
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
        const purpose = payModal || 'rent';
        d.pend.push({
          id: `pend_${uid()}`,
          sid: resident.id,
          type: purpose,
          date: payDate,
          amt: amount,
          method: payMethod,
          ref,
          note: `${payMethod} · ${ref}`,
          periodLabel:
            resident.plan === 'strict' && (purpose === 'rent' || purpose === 'advance')
              ? monthLabel(payMonth)
              : purpose === 'reservation'
                ? payPeriod.trim() || `Room reservation · ${nextSemDraft.nextSemName}`
                : payPeriod.trim() || state.cfg.sem,
          by: 'resident',
          status: 'Pending',
          submittedAt: new Date().toISOString(),
        });
        if (purpose === 'reservation') {
          const target = d.students.find((x) => x.id === resident.id);
          if (target) {
            target.ren = { st: 'Reservation fee pending verification', at: payDate };
            target.leaving = false;
          }
        }
        d.log.push({
          t: new Date().toISOString(),
          m: `Resident submitted ${purpose} payment ${fmtMoney(amount, d.cfg.cur)} (${resident.name})`,
          actor: resident.name,
          cat: 'Finance',
        });
      });
      if (outcome.localOk) {
        setPayModal(null);
        triggerConfetti();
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
    const curfewDisplay = state.cfg.visitorCurfewTime || '21:00';
    const allObligationsChecked =
      leaseQuietHours && leaseCurfew && leaseGuestLiability && leaseFireSafety;
    const canSign = allObligationsChecked && leaseSignatureName.trim().length >= 2;

    const handleSignLease = async () => {
      setLeaseError('');
      if (!allObligationsChecked) {
        setLeaseError('Please check all security, curfew, and rules obligations below to proceed.');
        return;
      }
      if (leaseSignatureName.trim().length < 2) {
        setLeaseError('Please type your full legal name as your digital signature.');
        return;
      }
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
              m: `Residential Lease & Hostel Rules Agreement v${d.cfg.termsV} digitally signed by ${leaseSignatureName.trim()} (${target.name})`,
              actor: target.name,
              cat: 'Resident',
            });
          }
        });
        if (outcome.localOk) {
          notify(
            outcome.cloudStatus === 'synced'
              ? 'Agreement signed and verified. Welcome to your resident portal.'
              : outcome.cloudStatus === 'queued'
                ? 'Agreement signed and queued to sync when online.'
                : 'Agreement signed on this device.',
            outcome.cloudStatus === 'synced' ? 'success' : 'info'
          );
        }
      } finally {
        setSavingAction(false);
      }
    };

    return (
      <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex items-center justify-center p-4 py-8">
        <div className="w-full max-w-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl">
          {/* Header */}
          <div className="flex items-start gap-4">
            <div className="bg-white rounded-xl p-2 border border-[var(--ui-border)] shrink-0 shadow-sm">
              <BrandLogo className="h-10 w-auto" />
            </div>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EAF5F0] dark:bg-[#132E24] text-[#287B58] dark:text-[#7AD3A8]">
                Official Check-In Requirement
              </div>
              <h2 className="text-xl font-bold font-display text-[var(--ui-heading)]">
                Hostel Rules &amp; Residential Lease Acceptance
              </h2>
              <p className="text-xs text-[var(--ui-muted)]">
                Version {state.cfg.termsV} · Published {state.cfg.termsPublishedAt} · Required before room &amp; gate access
              </p>
            </div>
          </div>

          {/* Core Obligations Checklist */}
          <div className="space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--ui-heading)]">
              Key Security, Curfew &amp; Conduct Obligations
            </div>
            <div className="grid grid-cols-1 gap-2.5 text-xs">
              <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] hover:bg-[var(--ui-surface-hover)] cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={leaseQuietHours}
                  onChange={(e) => setLeaseQuietHours(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--ui-border)] text-[var(--ui-accent)] focus:ring-[var(--ui-accent)]"
                />
                <div className="space-y-0.5">
                  <span className="font-semibold text-[var(--ui-heading)]">Quiet Hours &amp; Courtesy</span>
                  <p className="text-[var(--ui-muted)] leading-relaxed">
                    I agree to strictly observe quiet hours from 22:00 to 06:00 and will avoid disruptive noise, loud speakers, or unauthorized gatherings.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] hover:bg-[var(--ui-surface-hover)] cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={leaseCurfew}
                  onChange={(e) => setLeaseCurfew(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--ui-border)] text-[var(--ui-accent)] focus:ring-[var(--ui-accent)]"
                />
                <div className="space-y-0.5">
                  <span className="font-semibold text-[var(--ui-heading)]">Visitor Curfew &amp; Gate QR Checkpoint</span>
                  <p className="text-[var(--ui-muted)] leading-relaxed">
                    I will generate a one-off QR pass for every visitor and ensure all outside guests depart the premises before the {curfewDisplay} closing curfew. Unauthorized overnight guests are strictly prohibited.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] hover:bg-[var(--ui-surface-hover)] cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={leaseGuestLiability}
                  onChange={(e) => setLeaseGuestLiability(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--ui-border)] text-[var(--ui-accent)] focus:ring-[var(--ui-accent)]"
                />
                <div className="space-y-0.5">
                  <span className="font-semibold text-[var(--ui-heading)]">Host Personal Responsibility</span>
                  <p className="text-[var(--ui-muted)] leading-relaxed">
                    I accept sole personal and financial liability for all actions, conduct, gate overstays, and damages caused by any visitor or guest I authorize.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] hover:bg-[var(--ui-surface-hover)] cursor-pointer transition-colors">
                <input
                  type="checkbox"
                  checked={leaseFireSafety}
                  onChange={(e) => setLeaseFireSafety(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--ui-border)] text-[var(--ui-accent)] focus:ring-[var(--ui-accent)]"
                />
                <div className="space-y-0.5">
                  <span className="font-semibold text-[var(--ui-heading)]">Fire Safety &amp; Damage Liability</span>
                  <p className="text-[var(--ui-muted)] leading-relaxed">
                    I agree to adhere to fire safety regulations (no open flames, candles, or unauthorized high-draw appliances) and accept financial responsibility for damage to room fixtures or hostel property.
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Full Agreement Text */}
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-[var(--ui-muted)]">
              Full Residential Lease Terms &amp; Conditions:
            </div>
            <div className="rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-4 text-xs text-[var(--ui-ink)] leading-relaxed whitespace-pre-wrap max-h-52 overflow-y-auto font-mono">
              {state.cfg.terms}
            </div>
          </div>

          {/* Digital Signature */}
          <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-4 space-y-3">
            <div className="text-xs font-bold text-[var(--ui-heading)] uppercase tracking-wider">
              Digital Signature Confirmation
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--ui-ink)]">
                Type your Full Legal Name to digitally execute this agreement:
              </label>
              <input
                value={leaseSignatureName}
                onChange={(e) => setLeaseSignatureName(e.target.value)}
                placeholder="Full Legal Name"
                className={`${inputCls} font-semibold`}
              />
            </div>
            <div className="text-[11px] text-[var(--ui-muted)] flex items-center justify-between">
              <span>Date: {today()}</span>
              <span>Account: {resident.name} ({resident.un})</span>
            </div>
          </div>

          {leaseError && (
            <div className="rounded-xl bg-[#FAE9E8] dark:bg-[#3B1E1D] border border-[#B84B46]/30 text-[#8B2E29] dark:text-[#F4A5A1] text-xs px-4 py-2.5">
              {leaseError}
            </div>
          )}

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

          <div className="flex items-center justify-between gap-3 pt-2">
            <Button variant="ghost" onClick={onSignOut}>
              Sign out
            </Button>
            <Button
              variant="primary"
              disabled={savingAction || !canSign}
              onClick={() => void handleSignLease()}
              className="min-h-[44px]"
            >
              <CheckCircle2 className="w-4 h-4" />
              {savingAction ? 'Verifying & Signing...' : 'Sign & Accept Residential Agreement'}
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
    { id: 'visitors', label: 'Visitor Pass', icon: <QrCode className="w-4 h-4" /> },
    { id: 'noticeboard', label: 'Noticeboard', icon: <Megaphone className="w-4 h-4" /> },
    ...(state.cfg.awardsEnabled || state.cfg.winnersPublished || state.cfg.serviceReviewsEnabled
      ? [
          {
            id: 'awards' as const,
            label:
              state.cfg.awardsEnabled || state.cfg.winnersPublished
                ? 'Awards & Feedback'
                : 'Hostel Feedback',
            icon: <Trophy className="w-4 h-4" />,
          },
        ]
      : []),
    {
      id: 'notifications',
      label: unreadInboxCount > 0 ? `Inbox (${unreadInboxCount})` : 'Inbox',
      icon: <Inbox className="w-4 h-4" />,
    },
    { id: 'receipts', label: 'Receipts', icon: <ReceiptText className="w-4 h-4" /> },
    { id: 'profile', label: 'Profile', icon: <User className="w-4 h-4" /> },
    { id: 'customize', label: 'Customize', icon: <Palette className="w-4 h-4" /> },
    { id: 'more', label: 'More', icon: <MoreHorizontal className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 bg-[var(--ui-sidebar)] text-[var(--ui-sidebar-text)] sticky top-0 h-screen overflow-y-auto sidebar-scroll border-r border-white/10 no-print">
        <div className="px-4 py-4 border-b border-white/10 flex items-center gap-3 shrink-0">
          <div className="bg-white rounded-lg p-1.5 shrink-0">
            <BrandLogo className="h-8 w-auto" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display font-bold text-sm truncate">
              {state.cfg.name}
            </div>
            <div className="text-[11px] opacity-85 truncate">
              {sampleMode ? 'Sample preview' : 'Resident portal'}
            </div>
          </div>
        </div>
        <nav
          aria-label="Resident navigation"
          className="flex-1 px-2.5 py-2.5 space-y-0.5"
        >
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium leading-5 transition-colors cursor-pointer relative text-left ${
                  active
                    ? 'bg-white/14 text-[var(--ui-sidebar-text)]'
                    : 'text-[var(--ui-sidebar-muted)] hover:bg-[var(--ui-sidebar-hover)] hover:text-[var(--ui-sidebar-text)]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-[var(--ui-secondary)]"
                  />
                )}
                <span className="shrink-0 flex items-center justify-center">
                  {item.icon}
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-white/10 space-y-2 shrink-0">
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
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-white/10 border border-white/20 px-3 py-1.5 text-xs font-medium hover:bg-white/18 transition-colors cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              {connectingGoogle ? 'Connecting...' : 'Connect Google sync'}
            </button>
          )}
          <PWAInstallButton variant="dark" />
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--ui-sidebar-muted)] hover:bg-[var(--ui-sidebar-hover)] hover:text-[var(--ui-sidebar-text)] cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {sampleMode ? 'Exit sample' : 'Sign out'}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 min-h-16 py-2 bg-[var(--ui-sidebar)] text-white px-2.5 sm:px-6 lg:px-8 flex items-center justify-between gap-1.5 sm:gap-3 shadow-[0_6px_22px_-12px_rgba(16,63,61,0.55)] no-print">
          <button
            type="button"
            onClick={() => setTab('customize')}
            title="Customize appearance & profile photo"
            className="rounded-full ring-2 ring-white/25 hover:ring-[#C6A15B] transition-all cursor-pointer shrink-0"
          >
            <ProfileAvatar
              photo={resident.photo}
              name={resident.name}
              size="sm"
              className="!border-white/20 !bg-[#E7F2F0] !text-[#103F3D]"
            />
          </button>

          {(tab !== 'home' || tabHistory.length > 0) && (
            <BackButton
              onClick={handleBack}
              variant="dark"
              label="Back"
              className="shrink-0"
            />
          )}

          <button
            type="button"
            onClick={() => setTab('profile')}
            className="min-w-0 flex-1 max-w-md sm:max-w-lg mx-auto min-h-[42px] sm:min-h-[44px] rounded-2xl sm:rounded-full bg-white/12 hover:bg-white/18 border border-white/18 pl-1.5 pr-3 sm:pl-2 sm:pr-4 py-1 flex items-center justify-start sm:justify-center gap-2 sm:gap-2.5 transition-colors cursor-pointer"
          >
            <span className="bg-white rounded-lg p-0.5 sm:p-1 shrink-0 shadow-xs flex items-center justify-center">
              <BrandLogo
                className="h-6 sm:h-7 w-auto"
                alt={state.cfg.name || 'Hostel logo'}
              />
            </span>
            <span className="font-display font-semibold text-[11.5px] sm:text-sm text-white min-w-0 leading-[1.2] text-left line-clamp-2 sm:line-clamp-none sm:truncate">
              {(() => {
                const showTag =
                  !isCohortTagBlockedForResident(resident) &&
                  getCohortTagDisplayStatus(state.cfg).show;
                const cohortTag = showTag
                  ? getResidentCohortNickname(resident, state.cfg).replace(/!+$/, '').trim()
                  : '';
                const firstName = getPreferredFirstName(resident);
                return cohortTag ? (
                  <>
                    Hello, <span className="text-[#F0D38E]">{cohortTag}</span> {firstName}
                  </>
                ) : (
                  `Hello, ${firstName}`
                );
              })()}
            </span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden md:block">
              <CloudStatusBadge
                syncState={syncState}
                cloudEmail={cloudEmail}
                pendingCount={pendingSyncCount}
                conflictCount={conflictCount}
                onRetrySync={onRetrySync}
                onOpenConflicts={onOpenConflicts}
              />
            </div>
            <div className="hidden sm:inline-flex">
              <PWAInstallButton variant="dark" compact />
            </div>
            <NotificationBellButton
              variant="brand"
              unreadCount={unreadInboxCount}
              onClick={() => setTab('notifications')}
            />
            <button
              type="button"
              onClick={onSignOut}
              aria-label={sampleMode ? 'Exit sample' : 'Sign out'}
              title={sampleMode ? 'Exit sample' : 'Sign out'}
              className="hidden sm:inline-flex items-center gap-1.5 h-10 px-2.5 xl:px-3.5 rounded-full bg-white/14 hover:bg-white/24 border border-white/20 text-white transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline text-xs font-medium">
                {sampleMode ? 'Exit sample' : 'Sign out'}
              </span>
            </button>

            <MobileHeaderMenu
              variant="brand"
              unreadCount={0}
              insertInstallBeforeId="customize"
              actions={[
                {
                  id: 'submit-payment',
                  label: 'Submit payment',
                  icon: <Plus className="w-4 h-4 shrink-0" />,
                  onClick: () => openSubmitPay('rent'),
                },
                {
                  id: 'notifications',
                  label: 'Inbox',
                  icon: <Inbox className="w-4 h-4 shrink-0" />,
                  badge: unreadInboxCount,
                  onClick: () => setTab('notifications'),
                },
                {
                  id: 'customize',
                  label: 'Customize & photo',
                  icon: <Palette className="w-4 h-4 shrink-0" />,
                  onClick: () => setTab('customize'),
                },
                {
                  id: 'sign-out',
                  label: sampleMode ? 'Exit sample' : 'Sign out',
                  icon: <LogOut className="w-4 h-4 shrink-0" />,
                  tone: 'danger',
                  dividerBefore: true,
                  onClick: onSignOut,
                },
              ]}
            />
          </div>
        </header>

        {/* Clear Semester / Holiday Status Bar (accounts remain active year-round) */}
        <div
          className={`border-b px-4 sm:px-6 lg:px-8 py-2.5 ${
            isHolidayMode
              ? 'bg-[#FCF7EC] border-[#E6D5AE] text-[#7D5E23] dark:bg-[#3A2B12] dark:border-[#6E5322] dark:text-[#F4C46B]'
              : 'bg-[#ECF6F1] border-[#CBE5D8] text-[#1D5A40] dark:bg-[#173528] dark:border-[#245942] dark:text-[#7AD3A8]'
          }`}
        >
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span
                className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                  isHolidayMode ? 'bg-[#C28A28] dark:bg-[#F4C46B]' : 'bg-[#226B4C] dark:bg-[#7AD3A8]'
                }`}
              />
              {isHolidayMode ? (
                <span>
                  <strong className="font-semibold">Holiday Status · Between Semesters</strong>
                  {' — '}Your account remains active and you can still make payments during this period.
                  {state.cfg.holidayNotice ? ` (${state.cfg.holidayNotice})` : ''}
                </span>
              ) : (
                <span>
                  {(() => {
                    const termInfo = resolveCurrentTermInfo(state.cfg);
                    return (
                      <>
                        <strong className="font-semibold">
                          Active Semester: {state.cfg.sem}
                        </strong>
                        {' · '}
                        <span className="font-medium">
                          {termInfo.academicYearLabel} (Sem {termInfo.semesterNumberInYear})
                        </span>
                        {' · '}
                        <span className="tabular-nums">
                          {state.cfg.start} → {state.cfg.end}
                        </span>
                      </>
                    );
                  })()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isYearPlusResident && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--ui-surface)] border border-[var(--ui-border)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ui-accent)]">
                  1 Year+ Resident · {stayDetails.semestersStayed} sems
                </span>
              )}
            </div>
          </div>
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-5xl w-full mx-auto">
          {/* Top navigation Back button bar */}
          {(tab !== 'home' || tabHistory.length > 0) && (
            <div className="mb-4 flex items-center justify-between gap-3 animate-slide-left no-print">
              <BackButton
                onClick={handleBack}
                label={
                  tabHistory.length > 0
                    ? `Back to ${resTabLabels[tabHistory[tabHistory.length - 1]] || 'Home'}`
                    : 'Back to Home'
                }
              />
              <span className="text-xs text-[var(--ui-muted)] font-medium hidden sm:inline">
                Viewing {resTabLabels[tab] || tab}
              </span>
            </div>
          )}

          {/* HOME */}
          {tab === 'home' && (
            <div className="space-y-4 sm:space-y-5 animate-view-in">
              {/* Unified Banner Slideshow + Personalized Quotations & Messages */}
              <BannerSlideshow
                slides={state.slides || []}
                state={state}
                role="student"
                resident={resident}
                hostelName={state.cfg.name || 'TENACITY Hostel'}
                slogan={state.cfg.slogan}
                onNavigateTab={(target) => {
                  if (target === 'pay') {
                    openSubmitPay('rent');
                  } else if (target === 'inventory') {
                    setInventoryAutoOpen('check_out');
                    setTab('inventory');
                  } else {
                    setTab(target as ResTab);
                  }
                }}
              />

              {/* Celebratory Happy Birthday Card on Resident's Birthday */}
              {isBirthdayOnDate(resident.dob, today()) && (
                <div className="rounded-2xl border border-[#C6A15B]/70 bg-gradient-to-r from-[#092927] via-[#124B45] to-[#0D3835] text-white p-4 sm:p-5 shadow-md flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 rounded-2xl bg-[#C6A15B]/25 border border-[#F5D06B]/60 flex items-center justify-center shrink-0 text-[#F5D06B]">
                      <Cake className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold uppercase tracking-wider text-[#F5D06B]">
                        🎉 Birthday Celebration · {state.cfg.name || 'TENACITY Hostel'}
                      </div>
                      <h3 className="text-base font-extrabold text-white mt-0.5">
                        Happy Birthday, {getPreferredFirstName(resident)}!
                      </h3>
                      <p className="text-xs text-white/85 mt-1 leading-relaxed">
                        Wishing you a joyful birthday filled with health, success, and great memories at {state.cfg.shortName || 'TNCTY'}!
                      </p>
                    </div>
                  </div>
                  <Button variant="gold" size="sm" onClick={() => setTab('planner')}>
                    View in Planner
                  </Button>
                </div>
              )}

              {/* Live Awards Categories & Nomination Countdown Ticker Banner (only when active) */}
              {Boolean(state.cfg.awardsEnabled || state.cfg.winnersPublished) && (
                <AwardsTickerBanner
                  state={state}
                  residentId={resident.id}
                  onOpenAwards={(catId) => {
                    setAwardsSubTab('awards');
                    setAwardsInitialCatId(catId);
                    setTab('awards');
                  }}
                />
              )}

              {/* Academic Year Confirmation Prompt (protects repeating students before cohort tags show) */}
              {resident.yearConfirmationPending && (() => {
                const rawFrom =
                  resident.yearRolloverFromYear ??
                  resident.academicYear ??
                  parseAcademicYearFromStage(resident.stg) ??
                  1;
                const fromYr = (rawFrom >= 1 && rawFrom <= 4 ? rawFrom : 1) as 1 | 2 | 3 | 4;
                const rawTo = resident.yearRolloverToYear ?? Math.min(5, fromYr + 1);
                const toYr = (rawTo >= 2 && rawTo <= 5 ? rawTo : 2) as 2 | 3 | 4 | 5;
                return (
                  <div className="rounded-2xl border-2 border-[var(--ui-accent)]/60 bg-[var(--ui-accent-soft)]/50 p-4 sm:p-5 space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] flex items-center justify-center shrink-0">
                        <GraduationCap className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm sm:text-base font-bold text-[var(--ui-heading)]">
                          Confirm your academic year for {resolveCurrentTermInfo(state.cfg).academicYearLabel}
                        </div>
                        <p className="text-xs sm:text-sm text-[var(--ui-ink)] leading-relaxed">
                          We moved into a new academic year. Please confirm whether you progressed from{' '}
                          <strong>Year {fromYr}</strong> to <strong>Year {toYr}</strong>, or if you are repeating{' '}
                          <strong>Year {fromYr}</strong>. Cohort name tags and milestone messages stay paused until you confirm.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={savingAction}
                        onClick={async () => {
                          setSavingAction(true);
                          try {
                            const outcome = await runSyncedMutation((d) => {
                              const target = d.students.find((x) => x.id === resident.id);
                              if (target) {
                                target.academicYear = toYr;
                                target.stg = stageFromAcademicYear(toYr);
                                target.academicYearUpdatedAt = today();
                                target.yearConfirmationPending = false;
                                target.yearConfirmationStatus = 'confirmed';
                              }
                            });
                            if (outcome.localOk) {
                              notify(
                                outcome.cloudStatus === 'synced'
                                  ? `Updated your profile to Year ${toYr}.`
                                  : outcome.message,
                                outcome.cloudStatus === 'synced' ? 'success' : 'info'
                              );
                            }
                          } finally {
                            setSavingAction(false);
                          }
                        }}
                      >
                        Yes, I moved to Year {toYr}
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={savingAction}
                        onClick={async () => {
                          setSavingAction(true);
                          try {
                            const outcome = await runSyncedMutation((d) => {
                              const target = d.students.find((x) => x.id === resident.id);
                              if (target) {
                                target.academicYear = fromYr;
                                target.stg = stageFromAcademicYear(fromYr);
                                target.academicYearUpdatedAt = today();
                                target.yearConfirmationPending = false;
                                target.yearConfirmationStatus = 'repeating';
                              }
                            });
                            if (outcome.localOk) {
                              notify(
                                outcome.cloudStatus === 'synced'
                                  ? `Kept your profile at Year ${fromYr}. All the best with your studies!`
                                  : outcome.message,
                                outcome.cloudStatus === 'synced' ? 'success' : 'info'
                              );
                            }
                          } finally {
                            setSavingAction(false);
                          }
                        }}
                      >
                        No, I am repeating Year {fromYr}
                      </Button>
                    </div>
                  </div>
                );
              })()}

              {/* Quick Links Card (circular tinted icon grid matching mobile reference) */}
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-4 sm:p-5 shadow-[0_6px_22px_-16px_rgba(16,63,61,0.22)]">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h2 className="font-display font-semibold text-base text-[var(--ui-heading)]">
                    Quick links
                  </h2>
                  <span className="text-[11px] text-[var(--ui-muted)] truncate">
                    {resident.un} · {room ? room.name : 'Room pending'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-y-4 gap-x-2">
                  {[
                    {
                      id: 'pay-rent',
                      label: 'Pay Rent',
                      icon: <Wallet className="w-5 h-5" />,
                      tone: 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]',
                      onClick: () => openSubmitPay('rent'),
                    },
                    {
                      id: 'checkout',
                      label: 'Room Checkout',
                      icon: <DoorOpen className="w-5 h-5" />,
                      tone: 'bg-[#FAF3E4] text-[#8F7030] dark:bg-[#3A2B12] dark:text-[#F4C46B]',
                      onClick: () => {
                        setInventoryAutoOpen('check_out');
                        setTab('inventory');
                      },
                    },
                    {
                      id: 'receipts',
                      label: 'Receipts',
                      icon: <ReceiptText className="w-5 h-5" />,
                      tone: 'bg-[#E6F4ED] text-[#226B4C] dark:bg-[#173528] dark:text-[#7AD3A8]',
                      onClick: () => setTab('receipts'),
                    },
                    {
                      id: 'awards',
                      label: 'Awards',
                      icon: <Trophy className="w-5 h-5" />,
                      tone: 'bg-[#FCF2DF] text-[#9A631A] dark:bg-[#3B2A14] dark:text-[#F4C46B]',
                      onClick: () => {
                        setAwardsSubTab('awards');
                        setTab('awards');
                      },
                    },
                    {
                      id: 'visitors',
                      label: 'Visitor Pass',
                      icon: <QrCode className="w-5 h-5" />,
                      tone: 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]',
                      onClick: () => setTab('visitors'),
                    },
                    {
                      id: 'noticeboard',
                      label: 'Noticeboard',
                      icon: <Megaphone className="w-5 h-5" />,
                      tone: 'bg-[#E6F2F4] text-[#1A636E] dark:bg-[#143339] dark:text-[#7FD1DC]',
                      onClick: () => setTab('noticeboard'),
                    },
                    {
                      id: 'damages',
                      label: 'Damages',
                      icon: <AlertTriangle className="w-5 h-5" />,
                      tone:
                        fin.damageOutstanding > 0
                          ? 'bg-[#FAE9E8] text-[#A23B36] dark:bg-[#3B1E1D] dark:text-[#F49B96]'
                          : 'bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)]',
                      onClick: () => setTab('damages'),
                    },
                    {
                      id: 'checklist',
                      label: 'Checklist',
                      icon: <ClipboardList className="w-5 h-5" />,
                      tone: 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]',
                      onClick: () => {
                        setInventoryAutoOpen('check_in');
                        setTab('inventory');
                      },
                    },
                    {
                      id: 'planner',
                      label: 'Planner',
                      icon: <CalendarDays className="w-5 h-5" />,
                      tone: 'bg-[#EEF2FF] text-[#3B5BDB] dark:bg-[#1E2540] dark:text-[#8BA3F7]',
                      onClick: () => setTab('planner'),
                    },
                    {
                      id: 'profile',
                      label: 'Profile',
                      icon: <User className="w-5 h-5" />,
                      tone: 'bg-[var(--ui-surface-subtle)] text-[var(--ui-heading)]',
                      onClick: () => setTab('profile'),
                    },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition-transform"
                    >
                      <div
                        className={`w-12 h-12 sm:w-13 sm:h-13 rounded-full flex items-center justify-center transition-all group-hover:shadow-sm ${item.tone}`}
                      >
                        {item.icon}
                      </div>
                      <span className="text-[11px] sm:text-xs font-medium text-[var(--ui-heading)] text-center leading-tight line-clamp-2">
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Stacked Metric & Action Pill Rows (clean TNM-style premium rows) */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => (fin.outstandingBalance > 0 ? openSubmitPay('rent') : setTab('payments'))}
                  className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] rounded-2xl px-4 py-3.5 flex items-center gap-3.5 text-left transition-[transform,border-color] duration-150 shadow-[0_4px_18px_-14px_rgba(16,63,61,0.2)] cursor-pointer active:scale-[0.99]"
                >
                  <div className="w-11 h-11 rounded-xl bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] flex items-center justify-center shrink-0">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-[var(--ui-heading)] leading-tight">
                      {fmtMoney(
                        fin.creditBalance > 0 ? fin.creditBalance : fin.outstandingBalance,
                        cur
                      )}
                    </div>
                    <div className="text-xs text-[var(--ui-muted)] truncate mt-0.5">
                      {fin.creditBalance > 0 ? 'Advance credit balance' : 'Rental balance'} · Paid{' '}
                      {fmtMoney(fin.totalReceived, cur)}
                      {(resident.carryCredit || 0) > 0 &&
                        ` (includes ${fmtMoney(resident.carryCredit || 0, cur)} prior credit)`}
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[var(--ui-accent)] shrink-0">
                    <span>{fin.outstandingBalance > 0 ? 'Pay now' : 'Details'}</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setTab('damages')}
                  className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] rounded-2xl px-4 py-3.5 flex items-center gap-3.5 text-left transition-[transform,border-color] duration-150 shadow-[0_4px_18px_-14px_rgba(16,63,61,0.2)] cursor-pointer active:scale-[0.99]"
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      fin.damageOutstanding > 0
                        ? 'bg-[#FAE9E8] text-[#A23B36] dark:bg-[#3B1E1D] dark:text-[#F49B96]'
                        : 'bg-[#E6F4ED] text-[#226B4C] dark:bg-[#173528] dark:text-[#7AD3A8]'
                    }`}
                  >
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-[var(--ui-heading)] leading-tight">
                      {fmtMoney(fin.damageOutstanding, cur)}
                    </div>
                    <div className="text-xs text-[var(--ui-muted)] truncate mt-0.5">
                      Damages owed · Separate from rentals
                    </div>
                  </div>
                  <div
                    className={`inline-flex items-center gap-1 text-xs sm:text-sm font-semibold shrink-0 ${
                      fin.damageOutstanding > 0
                        ? 'text-[#A23B36] dark:text-[#F49B96]'
                        : 'text-[var(--ui-accent)]'
                    }`}
                  >
                    <span>{fin.damageOutstanding > 0 ? 'Clear' : 'View'}</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setInventoryAutoOpen('check_out');
                    setTab('inventory');
                  }}
                  className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] rounded-2xl px-4 py-3.5 flex items-center gap-3.5 text-left transition-[transform,border-color] duration-150 shadow-[0_4px_18px_-14px_rgba(16,63,61,0.2)] cursor-pointer active:scale-[0.99]"
                >
                  <div className="w-11 h-11 rounded-xl bg-[#FAF3E4] text-[#8F7030] dark:bg-[#3A2B12] dark:text-[#F4C46B] flex items-center justify-center shrink-0">
                    <DoorOpen className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm sm:text-base font-bold text-[var(--ui-heading)] leading-tight truncate">
                      {resident.ren?.st || 'Room Checkout & Reservation'}
                    </div>
                    <div className="text-xs text-[var(--ui-muted)] truncate mt-0.5">
                      {room ? room.name : 'Room pending'} · Staff inspection & next semester space
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#8F7030] dark:text-[#F4C46B] shrink-0">
                    <span>Checkout</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </button>
              </div>

              {state.cfg.rentalAdjustmentNotice?.trim() && (
                <div className="rounded-2xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#7D5E23] dark:text-[#F4C46B]">
                      Rental adjustment notice · {state.cfg.sem}
                    </div>
                    <p className="text-xs sm:text-sm text-[#614717] dark:text-[#F9E3B4] leading-relaxed">
                      {state.cfg.rentalAdjustmentNotice.trim()}
                    </p>
                    <p className="text-[11px] text-[#7D5E23]/90 dark:text-[#F4C46B]/85 tabular-nums">
                      Standard rates: Single {fmtMoney(state.cfg.rS, cur)} · Shared {fmtMoney(state.cfg.rD, cur)} · Monthly {fmtMoney(state.cfg.rM, cur)}
                    </p>
                  </div>
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={() => setTab('payments')}
                  >
                    View payments
                  </Button>
                </div>
              )}

              {(() => {
                const myWins = getReleasedAwardWinners(state).filter(
                  (w) => w.nomineeSid === resident.id
                );
                if (myWins.length === 0) return null;
                return (
                  <div className="rounded-2xl border-2 border-amber-400/70 bg-gradient-to-r from-amber-50 via-yellow-50 to-amber-100/70 dark:from-amber-950/60 dark:via-yellow-950/40 dark:to-amber-900/40 p-4 sm:p-5 space-y-3 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <ProfileAvatar
                          photo={resident.photo || myWins[0].nomineePhoto}
                          name={resident.name}
                          size="md"
                          className="ring-2 ring-amber-400"
                        />
                        <div className="min-w-0">
                          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
                            <PartyPopper className="w-3.5 h-3.5" />
                            Congratulations, {getPreferredFirstName(resident)}!
                          </div>
                          <div className="text-sm font-bold text-[var(--ui-heading)]">
                            You won {myWins.length}{' '}
                            {myWins.length === 1 ? 'End-of-Year Award' : 'End-of-Year Awards'}!
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="gold"
                          size="sm"
                          onClick={() =>
                            setShareAwardPayload({
                              mode: 'winner',
                              categoryId: myWins[0].categoryId,
                              categoryTitle: myWins[0].categoryTitle,
                              categoryIcon: myWins[0].categoryIcon,
                              residentName: resident.name || myWins[0].nomineeName,
                              residentRoom:
                                (room && room.name) || myWins[0].nomineeRoom,
                              residentPhoto: resident.photo || myWins[0].nomineePhoto,
                              voteCount: myWins[0].voteCount,
                              votePercent: myWins[0].votePercent,
                              semesterLabel: myWins[0].semesterLabel || state.cfg.sem,
                              congratsMessage: myWins[0].congratsMessage,
                              prizeMessage: myWins[0].prizeMessage,
                            })
                          }
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          Share Award Card
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setAwardsSubTab('awards');
                            setAwardsInitialCatId(undefined);
                            setTab('awards');
                          }}
                        >
                          <Trophy className="w-3.5 h-3.5" />
                          View Honours
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {myWins.map((win) => (
                        <div
                          key={win.id}
                          className="rounded-xl bg-white/85 dark:bg-slate-900/70 border border-amber-300/70 dark:border-amber-700/50 px-3.5 py-2.5 text-xs space-y-1.5"
                        >
                          <div className="font-bold text-[var(--ui-heading)] flex flex-wrap items-center justify-between gap-2">
                            <span>
                              {win.categoryIcon || '🏆'} {win.categoryTitle}
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                {win.voteCount} {win.voteCount === 1 ? 'vote' : 'votes'} ({win.votePercent}%)
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setShareAwardPayload({
                                    mode: 'winner',
                                    categoryId: win.categoryId,
                                    categoryTitle: win.categoryTitle,
                                    categoryIcon: win.categoryIcon,
                                    residentName: resident.name || win.nomineeName,
                                    residentRoom:
                                      (room && room.name) || win.nomineeRoom,
                                    residentPhoto: resident.photo || win.nomineePhoto,
                                    voteCount: win.voteCount,
                                    votePercent: win.votePercent,
                                    semesterLabel: win.semesterLabel || state.cfg.sem,
                                    congratsMessage: win.congratsMessage,
                                    prizeMessage: win.prizeMessage,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8F7030] dark:text-[#F4C46B] hover:underline cursor-pointer"
                              >
                                <Share2 className="w-3 h-3" />
                                Share
                              </button>
                            </div>
                          </div>
                          <p className="text-[var(--ui-ink)] leading-relaxed">
                            {win.congratsMessage}
                          </p>
                          {win.prizeMessage?.trim() && (
                            <div className="mt-1.5 rounded-lg border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/80 dark:bg-amber-950/40 px-2.5 py-2 space-y-0.5">
                              <div className="font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1.5 text-[11px]">
                                <Gift className="w-3.5 h-3.5 shrink-0" />
                                Award / Prize Details (Separate from Card)
                              </div>
                              <p className="text-[11px] text-[var(--ui-ink)] leading-relaxed">
                                {win.prizeMessage}
                              </p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
              {lateStatus && lateStatus.missedItems.length > 0 && (
                <div className="rounded-xl border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#A23B36] dark:text-[#F49B96]">
                      Late payment reminder: {fmtMoney(lateStatus.totalLateAmount, cur)} overdue
                    </div>
                    <div className="text-xs text-[#A23B36]/90 dark:text-[#F49B96]/90 mt-0.5">
                      Missed period{lateStatus.missedMonthLabels.length === 1 ? '' : 's'}:{' '}
                      <strong>{lateStatus.missedMonthLabels.join(', ')}</strong> ({lateStatus.maxDaysLate} day(s) past grace period).
                    </div>
                    <div className="text-[11px] text-[#A23B36]/80 dark:text-[#F49B96]/80 mt-0.5">
                      Plan timeframe: {lateStatus.timeframeSummary}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => openSubmitPay('rent')}
                    >
                      Pay overdue now
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setTab('payments')}
                    >
                      View schedule
                    </Button>
                  </div>
                </div>
              )}

              {lateStatus && lateStatus.missedItems.length === 0 && lateStatus.graceItems.length > 0 && (
                <div className="rounded-xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-[#7D5E23] dark:text-[#F4C46B]">
                      Grace period active: {lateStatus.graceItems[0].monthLabel}
                    </div>
                    <div className="text-xs text-[#7D5E23]/90 dark:text-[#F4C46B]/90 mt-0.5">
                      {fmtMoney(lateStatus.graceItems[0].amountRemaining, cur)} was due on{' '}
                      {lateStatus.graceItems[0].date}. Pay by{' '}
                      <strong>{lateStatus.graceItems[0].graceEndDate}</strong> to avoid being marked late.
                    </div>
                  </div>
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={() => openSubmitPay('rent')}
                  >
                    Submit payment
                  </Button>
                </div>
              )}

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

              {(semEndingSoon || isHolidayMode) && (
                <div
                  className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                    holidayGrace.isExpired && !isReservedAny
                      ? 'border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D]'
                      : isConfirmedReserved
                        ? 'border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528]'
                        : 'border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12]'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div
                      className={`text-sm font-semibold flex flex-wrap items-center gap-2 ${
                        holidayGrace.isExpired && !isReservedAny
                          ? 'text-[#A23B36] dark:text-[#F49B96]'
                          : isConfirmedReserved
                            ? 'text-[#1D5A40] dark:text-[#7AD3A8]'
                            : 'text-[#7D5E23] dark:text-[#F4C46B]'
                      }`}
                    >
                      <span>
                        {isConfirmedReserved
                          ? `Room space reserved for ${nextSemDraft.nextSemName}`
                          : hasPendingResFee || resident.ren?.st === 'Reservation fee pending verification'
                            ? 'Room reservation fee submitted — awaiting administrator verification'
                            : isHolidayMode
                              ? `Holiday break · Reserve your room within ${holidayGrace.graceDays} days`
                              : `Semester ends ${state.cfg.end} · Reserve your space for ${nextSemDraft.nextSemName}`}
                      </span>
                      {holidayGrace.active && !isConfirmedReserved && (
                        <StatusLabel tone={holidayGrace.isExpired ? 'red' : 'amber'}>
                          {holidayGrace.isExpired
                            ? `${holidayGrace.graceDays}-day grace expired`
                            : `${holidayGrace.daysRemaining}d left (by ${holidayGrace.deadlineDate})`}
                        </StatusLabel>
                      )}
                    </div>
                    <div
                      className={`text-xs leading-relaxed ${
                        holidayGrace.isExpired && !isReservedAny
                          ? 'text-[#A23B36]/90 dark:text-[#F49B96]/90'
                          : isConfirmedReserved
                            ? 'text-[#1D5A40]/90 dark:text-[#7AD3A8]/90'
                            : 'text-[#7D5E23]/90 dark:text-[#F4C46B]/90'
                      }`}
                    >
                      {isConfirmedReserved ? (
                        <>
                          Your room{room ? ` (${room.name})` : ''} is confirmed for {nextSemDraft.nextSemName}.
                          {resident.reservationFeePaidAt
                            ? ` Non-refundable reservation fee (${fmtMoney(resident.reservationFeeAmount || reservationFeeRequired, cur)}) recorded on ${resident.reservationFeePaidAt}.`
                            : ''}
                        </>
                      ) : hasPendingResFee || resident.ren?.st === 'Reservation fee pending verification' ? (
                        <>
                          Your non-refundable reservation fee proof is in the administrator review queue. Once approved, your room stays held for {nextSemDraft.nextSemName}.
                        </>
                      ) : holidayGrace.active ? (
                        <>
                          {holidayGrace.isExpired
                            ? `The ${holidayGrace.graceDays}-day grace window after Holiday Mode activation ended on ${holidayGrace.deadlineDate}. Unreserved rooms may now be allocated to another student.`
                            : `Residents have ${holidayGrace.graceDays} days after Holiday Mode activation (until ${holidayGrace.deadlineDate}) to reserve their room before it may be given to someone else.`}{' '}
                          {reservationFeeRequired > 0 ? (
                            <strong>
                              Reservation fee: {fmtMoney(reservationFeeRequired, cur)} (non-refundable &amp; separate from semester rent).
                            </strong>
                          ) : (
                            'No reservation fee required for this term.'
                          )}
                        </>
                      ) : (
                        <>
                          {resident.ren?.st ? `Current status: ${resident.ren.st}. ` : ''}
                          {reservationFeeRequired > 0
                            ? `Reserving your room requires a non-refundable reservation fee of ${fmtMoney(reservationFeeRequired, cur)} (separate from semester rent).`
                            : 'Let administration know if you are reserving your room for next semester or checking out.'}
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {!isConfirmedReserved &&
                      !hasPendingResFee &&
                      resident.ren?.st !== 'Reservation fee pending verification' && (
                        reservationFeeRequired > 0 ? (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={savingAction}
                            onClick={() => openSubmitPay('reservation')}
                          >
                            Pay reservation fee ({fmtMoney(reservationFeeRequired, cur)})
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={savingAction}
                            onClick={async () => {
                              setSavingAction(true);
                              try {
                                const outcome = await runSyncedMutation((d) => {
                                  const target = d.students.find((x) => x.id === resident.id);
                                  if (target) {
                                    target.ren = { st: 'Space reservation requested', at: today() };
                                    target.leaving = false;
                                  }
                                });
                                if (outcome.localOk) {
                                  notify(
                                    outcome.cloudStatus === 'synced'
                                      ? 'Space reservation request sent to administrator.'
                                      : outcome.message,
                                    outcome.cloudStatus === 'synced' ? 'success' : 'info'
                                  );
                                }
                              } finally {
                                setSavingAction(false);
                              }
                            }}
                          >
                            Reserve next semester
                          </Button>
                        )
                      )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setInventoryAutoOpen('check_out');
                        setTab('inventory');
                      }}
                    >
                      Request room checkout
                    </Button>
                  </div>
                </div>
              )}

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                      {room ? room.name : 'Room not yet assigned'} · {PLAN_LABELS[resident.plan]}
                    </h3>
                    <p className="text-xs text-[var(--ui-muted)] tabular-nums mt-0.5">
                      Agreed rental: {fmtMoney(fin.agreedRental, cur)} (
                      {resident.plan === 'strict' ? 'per month' : state.cfg.sem})
                    </p>
                    {(resident.carryCredit || 0) > 0 && (
                      <p className="text-[11px] text-[#226B4C] dark:text-[#7AD3A8] font-medium tabular-nums mt-0.5">
                        Prior semester credit carried forward: {fmtMoney(resident.carryCredit || 0, cur)}
                      </p>
                    )}
                    {lateStatus && (
                      <p className="text-[11px] text-[var(--ui-muted)] mt-0.5">
                        Timeframe: {lateStatus.timeframeSummary}
                      </p>
                    )}
                  </div>
                  <StatusLabel
                    tone={
                      fin.isDefaulter || (lateStatus && lateStatus.missedItems.length > 0)
                        ? 'red'
                        : fin.outstandingBalance <= 0.5
                          ? 'green'
                          : 'amber'
                    }
                  >
                    {lateStatus && lateStatus.missedItems.length > 0
                      ? `Late (${lateStatus.missedItems.length})`
                      : fin.status}
                  </StatusLabel>
                </div>
                {nextDue && (
                  <div className="rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3 text-xs flex flex-wrap justify-between gap-2">
                    <span>
                      Next due: <b>{nextDue.label}</b> on{' '}
                      <b className="tabular-nums">{nextDue.date}</b>
                      <span className="text-[var(--ui-muted)]">
                        {' '}· grace ends <span className="tabular-nums">{nextDue.graceEndDate}</span>
                      </span>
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

              {/* Recent Receipts Section Header with View all */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <h3 className="font-display font-bold text-base text-[var(--ui-heading)]">
                    Recent receipts
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab('receipts')}
                    className="text-xs font-semibold text-[var(--ui-accent)] underline underline-offset-4 cursor-pointer"
                  >
                    View all
                  </button>
                </div>
                {myPayments.filter((p) => !p.rev).length === 0 ? (
                  <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-4 text-xs text-[var(--ui-muted)] text-center">
                    Official receipts appear here once payments are approved.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {myPayments
                      .filter((p) => !p.rev)
                      .slice(0, 3)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setReceiptPayment(p)}
                          className="w-full bg-[var(--ui-surface)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors duration-150 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--ui-heading)] truncate">
                              {p.rc} · {p.periodLabel}
                            </div>
                            <div className="text-xs text-[var(--ui-muted)] truncate mt-0.5">
                              {p.date} · {p.method}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono font-bold text-sm text-[#226B4C] dark:text-[#7AD3A8] tabular-nums">
                              {fmtMoney(p.amt, cur)}
                            </span>
                            <ChevronRight className="w-4 h-4 text-[var(--ui-muted)]" />
                          </div>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {/* End-of-Year Awards Voting & Yearly Service Review Hub (narrated, opens strictly when activated by Administrator) */}
              {(() => {
                const awardsDlInfo = getAwardsDeadlineInfo(state.cfg);
                const awardsOpenNow =
                  Boolean(state.cfg.awardsEnabled) &&
                  !awardsDlInfo.expiredByExplicitDeadline;
                const awardsExpired =
                  Boolean(state.cfg.awardsEnabled) &&
                  awardsDlInfo.expiredByExplicitDeadline;
                const hasReleasedWinners = getReleasedAwardWinners(state).length > 0;
                const showAwardsCard = Boolean(state.cfg.awardsEnabled || hasReleasedWinners);
                const showReviewsCard = Boolean(state.cfg.serviceReviewsEnabled);

                if (!showAwardsCard && !showReviewsCard) return null;

                return (
                  <div
                    className={`grid grid-cols-1 ${
                      showAwardsCard && showReviewsCard ? 'md:grid-cols-2' : ''
                    } gap-4`}
                  >
                    {showAwardsCard && (
                      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ui-heading)]">
                              <Trophy className="w-4 h-4 text-amber-500" />
                              End-of-Year Awards Voting
                            </span>
                            <StatusLabel
                              tone={
                                awardsOpenNow
                                  ? 'green'
                                  : hasReleasedWinners
                                    ? 'amber'
                                    : awardsExpired
                                      ? 'amber'
                                      : 'neutral'
                              }
                            >
                              {awardsOpenNow
                                ? 'Open now'
                                : hasReleasedWinners
                                  ? 'Winners Released'
                                  : awardsExpired
                                    ? 'Awaiting Admin Go-Ahead'
                                    : 'Closed'}
                            </StatusLabel>
                          </div>
                          <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
                            {state.cfg.awardsWelcomeMessage?.trim() ||
                              `Welcome to our annual awards here at ${state.cfg.name || 'TNCTY Hostel'} — vote across hostel award categories to honour fellow residents who have stayed 2+ semesters.`}
                          </p>
                        </div>
                        <div className="pt-1 flex items-center justify-between gap-2">
                          <Button
                            variant={
                              awardsOpenNow
                                ? 'primary'
                                : hasReleasedWinners
                                  ? 'gold'
                                  : 'secondary'
                            }
                            size="sm"
                            onClick={() => {
                              setAwardsSubTab('awards');
                              setAwardsInitialCatId(undefined);
                              setTab('awards');
                            }}
                          >
                            {awardsOpenNow ? (
                              <>
                                <Trophy className="w-3.5 h-3.5" />
                                Open Awards Ballot
                              </>
                            ) : hasReleasedWinners ? (
                              <>
                                <Trophy className="w-3.5 h-3.5" />
                                View Winners &amp; Congratulations
                              </>
                            ) : (
                              <>
                                <Trophy className="w-3.5 h-3.5" />
                                {awardsExpired ? 'Awaiting Official Release' : 'Preview Categories'}
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}

                    {showReviewsCard && (
                      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 flex flex-col justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ui-heading)]">
                              <MessageSquareQuote className="w-4 h-4 text-[#17665E] dark:text-[#5EEAD4]" />
                              Yearly Hostel Service Review
                            </span>
                            <StatusLabel tone={state.cfg.serviceReviewsEnabled ? 'teal' : 'neutral'}>
                              {state.cfg.serviceReviewsEnabled ? 'Open now' : 'Closed'}
                            </StatusLabel>
                          </div>
                          <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
                            Welcome to our yearly service review — rate WiFi, cleanliness, security, utilities, study spaces &amp; support, and share ideas to keep {state.cfg.shortName || 'TNCTY'} a worthwhile home away from home.
                          </p>
                        </div>
                        <div className="pt-1 flex items-center justify-between gap-2">
                          <Button
                            variant={state.cfg.serviceReviewsEnabled ? 'primary' : 'secondary'}
                            size="sm"
                            disabled={!state.cfg.serviceReviewsEnabled}
                            onClick={() => {
                              setAwardsSubTab('review');
                              setTab('awards');
                            }}
                          >
                            <MessageSquareQuote className="w-3.5 h-3.5" />
                            Write Yearly Review
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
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
                {reservationFeeRequired > 0 && !isConfirmedReserved && !hasPendingResFee && (
                  <Button variant="secondary" size="sm" onClick={() => openSubmitPay('reservation')}>
                    Pay reservation fee ({fmtMoney(reservationFeeRequired, cur)})
                  </Button>
                )}
                {fin.damageOutstanding > 0 && (
                  <Button variant="gold" size="sm" onClick={() => openSubmitPay('damage')}>
                    Pay damage charge
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSponsorStatementOpen(true)}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Parent / sponsor statement
                </Button>
              </div>

              {(isHolidayMode || semEndingSoon) && reservationFeeRequired > 0 && (
                <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5 min-w-0 flex-1">
                    <div className="font-semibold text-[var(--ui-heading)]">
                      Room reservation fee ({nextSemDraft.nextSemName}): {fmtMoney(reservationFeeRequired, cur)}
                    </div>
                    <p className="text-[var(--ui-muted)]">
                      Non-refundable fee (separate from semester rental fees).{' '}
                      {holidayGrace.active && !isConfirmedReserved && (
                        <span>
                          {holidayGrace.isExpired
                            ? `Holiday ${holidayGrace.graceDays}-day grace expired (${holidayGrace.deadlineDate}).`
                            : `${holidayGrace.daysRemaining} day(s) remaining in the ${holidayGrace.graceDays}-day holiday grace window (deadline ${holidayGrace.deadlineDate}).`}
                        </span>
                      )}
                    </p>
                  </div>
                  {isConfirmedReserved ? (
                    <StatusLabel tone="green">Space reserved</StatusLabel>
                  ) : hasPendingResFee ? (
                    <StatusLabel tone="amber">Fee pending verification</StatusLabel>
                  ) : (
                    <Button variant="primary" size="sm" onClick={() => openSubmitPay('reservation')}>
                      Pay reservation fee
                    </Button>
                  )}
                </div>
              )}

              {state.cfg.rentalAdjustmentNotice?.trim() && (
                <div className="rounded-xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[#7D5E23] dark:text-[#F4C46B]">
                      Rental adjustment notice · {state.cfg.sem}
                    </span>
                    {state.cfg.rateEffectiveDate && (
                      <span className="text-[11px] text-[#7D5E23]/85 dark:text-[#F4C46B]/80 tabular-nums">
                        Effective {state.cfg.rateEffectiveDate}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-[#614717] dark:text-[#F9E3B4] leading-relaxed">
                    {state.cfg.rentalAdjustmentNotice.trim()}
                  </p>
                  <div className="text-[11px] text-[#7D5E23]/90 dark:text-[#F4C46B]/85 pt-0.5 tabular-nums">
                    Current standard rates: Single {fmtMoney(state.cfg.rS, cur)} · Shared {fmtMoney(state.cfg.rD, cur)} · Strictly monthly {fmtMoney(state.cfg.rM, cur)}
                  </div>
                </div>
              )}

              {lateStatus && (
                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)]">
                        Your payment schedule & timeframes
                      </h3>
                      <p className="text-xs text-[var(--ui-muted)] mt-0.5">
                        {PLAN_LABELS[resident.plan]} · {lateStatus.timeframeSummary}
                      </p>
                    </div>
                    {lateStatus.missedItems.length > 0 && (
                      <StatusLabel tone="red">
                        {lateStatus.missedItems.length} missed · {fmtMoney(lateStatus.totalLateAmount, cur)} late
                      </StatusLabel>
                    )}
                  </div>
                  {/* Mobile stacked cards for payment schedule */}
                  <div className="md:hidden space-y-2.5">
                    {lateStatus.items.length === 0 ? (
                      <div className="rounded-xl border border-[var(--ui-border)] p-4 text-center text-xs text-[var(--ui-muted)]">
                        No scheduled rental payments.
                      </div>
                    ) : (
                      lateStatus.items.map((item) => (
                        <div
                          key={`${item.period}-${item.date}-m`}
                          className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3.5 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--ui-heading)]">
                              {item.label}
                            </div>
                            <div className="text-xs text-[var(--ui-muted)] tabular-nums mt-0.5">
                              Due {item.date} · Grace {item.graceEndDate}
                            </div>
                            <div className="font-mono font-bold text-sm text-[var(--ui-heading)] tabular-nums mt-1.5">
                              {fmtMoney(item.amount, cur)}
                              {!item.covered && item.partial && (
                                <span className="ml-2 text-xs font-normal text-[var(--ui-muted)]">
                                  Rem: {fmtMoney(item.amountRemaining, cur)}
                                </span>
                              )}
                            </div>
                          </div>
                          <StatusLabel
                            tone={
                              item.status === 'Paid'
                                ? 'green'
                                : item.status === 'Late'
                                  ? 'red'
                                  : item.status === 'Grace period' || item.status === 'Due soon' || item.status === 'Part paid'
                                    ? 'amber'
                                    : 'neutral'
                            }
                          >
                            {item.status === 'Late'
                              ? `Late (${item.daysPastGrace}d)`
                              : item.status}
                          </StatusLabel>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Desktop table for payment schedule */}
                  <div className="hidden md:block overflow-x-auto rounded-xl border border-[var(--ui-border)]">
                    <table className="w-full text-xs">
                      <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)]">
                        <tr>
                          <th className="text-left px-3.5 py-2.5 font-medium">Period / Month</th>
                          <th className="text-left px-3.5 py-2.5 font-medium">Due date</th>
                          <th className="text-left px-3.5 py-2.5 font-medium">Grace ends</th>
                          <th className="text-right px-3.5 py-2.5 font-medium">Amount</th>
                          <th className="text-right px-3.5 py-2.5 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ui-border)]">
                        {lateStatus.items.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-3 py-4 text-center text-[var(--ui-muted)]">
                              No scheduled rental payments.
                            </td>
                          </tr>
                        ) : (
                          lateStatus.items.map((item) => (
                            <tr key={`${item.period}-${item.date}`}>
                              <td className="px-3.5 py-2.5 font-medium text-[var(--ui-heading)]">
                                {item.label}
                              </td>
                              <td className="px-3.5 py-2.5 tabular-nums">{item.date}</td>
                              <td className="px-3.5 py-2.5 tabular-nums text-[var(--ui-muted)]">
                                {item.graceEndDate}
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono tabular-nums">
                                {fmtMoney(item.amount, cur)}
                                {!item.covered && item.partial && (
                                  <div className="text-[10px] text-[var(--ui-muted)]">
                                    Rem: {fmtMoney(item.amountRemaining, cur)}
                                  </div>
                                )}
                              </td>
                              <td className="px-3.5 py-2.5 text-right">
                                <StatusLabel
                                  tone={
                                    item.status === 'Paid'
                                      ? 'green'
                                      : item.status === 'Late'
                                        ? 'red'
                                        : item.status === 'Grace period' || item.status === 'Due soon' || item.status === 'Part paid'
                                          ? 'amber'
                                          : 'neutral'
                                  }
                                >
                                  {item.status === 'Late'
                                    ? `Late (${item.daysPastGrace}d)`
                                    : item.status}
                                </StatusLabel>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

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

              <ReferFriendCard
                state={state}
                resident={resident}
                onPreviewShowcase={() => setShowcasePreviewOpen(true)}
                notify={notify}
              />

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
                              : p.type === 'reservation'
                                ? 'Reservation fee (non-refundable)'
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
            <div className="space-y-4 animate-view-in">
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0 flex-1">
                  <h3 className="font-display font-semibold text-sm text-[var(--ui-heading)]">
                    Parent / Sponsor Statement &amp; Receipts Summary
                  </h3>
                  <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
                    Generate a clean PDF, printable semester statement, or revocable read-only link showing your verified official receipts for your parents or sponsors. Private contact details stay hidden.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => setSponsorStatementOpen(true)}
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share statement &amp; PDF
                  </Button>
                </div>
              </div>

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
                        className="bg-[var(--ui-surface)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] rounded-xl p-4 text-left space-y-1.5 transition-colors duration-150 cursor-pointer"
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
                    <div className="font-display font-bold text-base text-[var(--ui-heading)] flex flex-wrap items-center gap-2">
                      <span>{resident.name}</span>
                      {isYearPlusResident && (
                        <StatusLabel tone="green">
                          1 Year+ Resident ({stayDetails.semestersStayed} sems)
                        </StatusLabel>
                      )}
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
                  <div>Date of birth: {resident.dob || '—'}</div>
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
              autoOpenType={inventoryAutoOpen}
              onAutoOpenHandled={() => setInventoryAutoOpen(null)}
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

          {/* END OF YEAR AWARDS & SERVICE REVIEW */}
          {tab === 'awards' && (
            <ResidentAwardsPortalView
              state={state}
              resident={resident}
              runSyncedMutation={runSyncedMutation}
              notify={notify}
              initialTab={awardsSubTab}
              initialCategoryId={awardsInitialCatId}
            />
          )}

          {/* ONE-OFF VISITOR QR PASSES */}
          {tab === 'visitors' && (
            <VisitorPassesView
              state={state}
              resident={resident}
              cloudLinked={Boolean(cloudEmail && !sampleMode)}
              cloudUid={cloudUid || resident.ownerUid}
              cloudEmail={cloudEmail}
              updateState={updateState}
              notify={notify}
            />
          )}

          {/* NOTICEBOARD & MARKETPLACE / LOST-AND-FOUND */}
          {tab === 'noticeboard' && (
            <NoticeboardView
              role="resident"
              state={state}
              resident={resident}
              cloudLinked={Boolean(cloudEmail && !sampleMode)}
              cloudUid={cloudUid || resident.ownerUid}
              sampleMode={sampleMode}
              updateState={updateState}
              updateStateAndSync={updateStateAndSync}
              notify={notify}
            />
          )}

          {/* PORTAL INBOX */}
          {tab === 'notifications' && (
            <NotificationsPanel
              role="resident"
              notifications={myNotifications}
              messages={myPortalMessages}
              currentResident={resident}
              readBroadcastIds={readBroadcastIds}
              onMarkBroadcastRead={handleMarkBroadcastRead}
              onSendMessage={handleResidentSendPortalMessage}
              onMarkMessageRead={handleResidentMarkMessageRead}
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
                      if (!sampleMode) {
                        clearPendingResidentLocalEdit(resident.id);
                      }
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

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                    Install TENACITY Hostel app
                  </h3>
                  <p className="text-xs text-[var(--ui-muted)]">
                    Save this portal to your home screen or desktop for offline access.
                  </p>
                </div>
                <PWAInstallButton variant="light" />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 lg:hidden">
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
                  onClick={() => setTab('visitors')}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Visitor Pass
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setTab('noticeboard')}
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  Noticeboard
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setTab('awards')}
                >
                  <Trophy className="w-3.5 h-3.5" />
                  Awards &amp; Review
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

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                    Sign out
                  </h3>
                  <p className="text-xs text-[var(--ui-muted)]">
                    Log out of your resident portal on this device.
                  </p>
                </div>
                <Button variant="danger" size="sm" onClick={onSignOut}>
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </Button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav (pill-highlighted active icon dock matching reference) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--ui-surface)] border-t border-[var(--ui-border)] shadow-[0_-6px_24px_-16px_rgba(16,63,61,0.3)] grid grid-cols-5 h-[68px] px-2 pb-[env(safe-area-inset-bottom)] no-print">
        {(
          [
            ['home', 'Home', <Home key="h" className="w-[18px] h-[18px]" />],
            ['payments', 'Rentals', <Wallet key="w" className="w-[18px] h-[18px]" />],
            ['receipts', 'Receipts', <ReceiptText key="r" className="w-[18px] h-[18px]" />],
            ['inventory', 'Checkout', <DoorOpen key="i" className="w-[18px] h-[18px]" />],
            ['more', 'More', <MoreHorizontal key="m" className="w-[18px] h-[18px]" />],
          ] as const
        ).map(([id, label, icon]) => {
          const isActive = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                isActive ? 'text-[var(--ui-accent)]' : 'text-[var(--ui-muted)]'
              }`}
            >
              <span
                className={`px-3.5 py-1 rounded-full transition-colors ${
                  isActive ? 'bg-[var(--ui-accent-soft)]' : 'bg-transparent'
                }`}
              >
                {icon}
              </span>
              <span className="leading-none">{label}</span>
            </button>
          );
        })}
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
              : payModal === 'reservation'
                ? 'Pay room reservation fee'
                : 'Submit rental payment proof'
        }
        subtitle={
          payModal === 'reservation'
            ? 'Non-refundable room reservation fee — tracked separately from rental fees.'
            : 'Remains pending until verified by the administrator.'
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmitPayment} className="space-y-3.5">
          {payModal === 'reservation' && (
            <div className="rounded-lg border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-3 text-xs text-[#7D5E23] dark:text-[#F4C46B] leading-relaxed">
              <strong>Non-refundable reservation fee:</strong> Secures your room for{' '}
              {nextSemDraft.nextSemName}. This fee is <strong>not</strong> deducted from your semester rental fees and cannot be refunded if you cancel.
            </div>
          )}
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
            <Field
              label={
                payModal === 'reservation'
                  ? 'Reservation semester'
                  : payModal === 'damage'
                    ? 'Charge description'
                    : 'Rental period covered'
              }
            >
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

      <ShareableAwardModal
        open={Boolean(shareAwardPayload)}
        onClose={() => setShareAwardPayload(null)}
        state={state}
        payload={shareAwardPayload}
        categories={getEffectiveAwardCategories(state)}
        notify={notify}
      />

      <SponsorStatementModal
        open={sponsorStatementOpen}
        onClose={() => setSponsorStatementOpen(false)}
        state={state}
        resident={resident}
        role="resident"
        cloudLinked={Boolean(cloudEmail && !sampleMode)}
        ownerUid={cloudUid || resident.ownerUid}
        onConnectGoogleSync={sampleMode ? undefined : onConnectGoogleSync}
        notify={notify}
      />

      {showcasePreviewOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--ui-canvas)]">
          <ShowcaseView
            previewMode
            state={state}
            onGoToLogin={() => setShowcasePreviewOpen(false)}
            onClosePreview={() => setShowcasePreviewOpen(false)}
            notify={notify}
          />
        </div>
      )}
    </div>
  );
};

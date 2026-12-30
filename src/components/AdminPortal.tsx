import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  ArrowLeftRight,
  BedDouble,
  AlertTriangle,
  BarChart3,
  FileSpreadsheet,
  Settings,
  LogOut,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  Wallet,
  CalendarPlus,
  Download,
  Upload,
  FileText,
  Scale,
  History,
  MessageCircle,
  Printer,
  RotateCcw,
  Palette,
  Sparkles,
  Boxes,
  CalendarDays,
  Bell,
  Menu,
  X,
  Eye,
  Trophy,
  Images,
  DoorOpen,
  ChevronRight,
  CalendarClock,
  Inbox,
  Megaphone,
  Globe,
  ShieldCheck,
  ShieldAlert,
  AlertOctagon,
  BellRing,
} from 'lucide-react';
import {
  PLAN_SHORT,
  fmtMoney,
  parseAcademicYearFromStage,
  stageFromAcademicYear,
  today,
  uid,
  waLink,
} from '../lib/constants';
import {
  getResidentFinancials,
  getRoomOccupantsOnDate,
  postJournal,
  runReconciliation,
} from '../lib/ledger';
import { getLatePaymentStatus } from '../lib/paymentTimeframes';
import {
  buildAwardNominees,
  getEffectiveAwardCategories,
  getResidentSemesterStayDetails,
  haveAwardNomineeListsDiverged,
} from '../lib/awards';
import { downloadJson, listBackups } from '../lib/storage';
import type {
  ApplicationRecord,
  HolidayStay,
  HostelState,
  InterfaceThemePrefs,
  Payment,
  PaymentPurpose,
  PendingPayment,
  PortalMessage,
  Resident,
  Room,
  SyncOutcome,
} from '../types';
import { AccountsView } from './AccountsView';
import { ReportsView } from './ReportsView';
import { getPassOverstayInfo, sendHostOverstayNotification } from '../lib/visitorPass';
import {
  CredentialsModal,
  DamageFormModal,
  ExpenseFormModal,
  PaymentModal,
  ResidentFormModal,
  ReversePaymentModal,
  RoomFormModal,
  StayCheckoutModal,
  StayFormModal,
} from './FinancialModals';
import { CustomizationPanel } from './CustomizationPanel';
import { GreetingManagerView } from './GreetingsView';
import { InventoryAssetsView } from './InventoryAssetsView';
import { CalendarEventsView } from './CalendarEventsView';
import { EndOfYearAwardsView } from './EndOfYearAwardsView';
import { NoticeboardView } from './NoticeboardView';
import { AdminShowcaseManager } from './AdminShowcaseManager';
import { AdminStaffManager } from './AdminStaffManager';
import { ShowcaseView } from './ShowcaseView';
import {
  NotificationBellButton,
  NotificationsPanel,
  type SendPortalMessageInput,
} from './NotificationsCenter';
import {
  buildManualLateReminderNotification,
  deliverBrowserNotification,
  generateRoleNotifications,
  loadNotificationPrefs,
  registerCurrentDevice,
} from '../lib/notifications';
import { ReceiptModal } from './ReceiptModal';
import { ResidentDetailModal } from './ResidentDetailModal';
import { SponsorStatementModal } from './SponsorStatementModal';
import { SettingsPanel } from './SettingsPanel';
import { CloudStatusBadge, PWAInstallButton, type CloudSyncState } from './PWAControls';
import { MobileHeaderMenu } from './MobileHeaderMenu';
import { BannerSlideshow, SlideshowManagerModal } from './BannerSlideshow';
import { SemesterManagerModal } from './SemesterManagerModal';
import {
  getExpiredUnreservedResidents,
  getReservationGraceStatus,
  isResidentReserved,
  releaseExpiredUnreservedRooms,
  resolveCurrentTermInfo,
} from '../lib/semester';
import { SampleResidentCard } from './SampleResidentCard';
import { SampleResidentPortalView } from './SampleResidentPortalView';
import {
  approveSamplePendingPayment,
  getSampleSandboxSummary,
  loadSampleSandbox,
  resetSampleSandbox,
  saveSampleSandbox,
  type SampleSandboxData,
  type SampleScenario,
} from '../lib/sampleResidentSandbox';
import {
  BackButton,
  BrandLogo,
  Button,
  ConfirmModal,
  EmptyState,
  Field,
  Modal,
  ProfileAvatar,
  StatCard,
  StatusLabel,
  inputCls,
} from './ui';
import { triggerConfetti } from '../lib/celebrate';

type AdminTab =
  | 'overview'
  | 'residents'
  | 'payments'
  | 'rooms'
  | 'damages'
  | 'inventory'
  | 'accounts'
  | 'reports'
  | 'calendar'
  | 'awards'
  | 'noticeboard'
  | 'showcase'
  | 'staff'
  | 'notifications'
  | 'greetings'
  | 'customize'
  | 'settings';

interface AdminPortalProps {
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  updateStateAndSync?: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  onReplaceState: (next: HostelState) => void;
  onLoadSample: () => void;
  onSignOut: () => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  syncState?: CloudSyncState;
  cloudUid?: string | null;
  cloudEmail?: string | null;
  cloudIsAdmin?: boolean;
  lastCloudSync?: string | null;
  pendingSyncCount?: number;
  conflictCount?: number;
  onGoogleSignIn?: () => void;
  onPushCloud?: () => void;
  onPullCloud?: () => void;
  onRetrySync?: () => void;
  onOpenConflicts?: () => void;
  onPreviewTheme: (theme: InterfaceThemePrefs) => void;
  onRevertThemePreview: () => void;
  initialGatePassCode?: string | null;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  state,
  updateState,
  updateStateAndSync,
  onReplaceState,
  onLoadSample,
  onSignOut,
  notify,
  syncState = 'local',
  cloudUid = null,
  cloudEmail,
  cloudIsAdmin = false,
  lastCloudSync,
  pendingSyncCount = 0,
  conflictCount = 0,
  onGoogleSignIn,
  onPushCloud,
  onPullCloud,
  onRetrySync,
  onOpenConflicts,
  onPreviewTheme,
  onRevertThemePreview,
  initialGatePassCode = null,
}) => {
  const [tab, rawSetTab] = useState<AdminTab>(initialGatePassCode ? 'staff' : 'overview');
  const [settingsSection, setSettingsSection] = useState<'general' | 'greetings' | 'customize'>('general');
  const [tabHistory, setTabHistory] = useState<AdminTab[]>([]);
  const [adminClockTick, setAdminClockTick] = useState<Date>(() => new Date());
  const [adminAlertingBusy, setAdminAlertingBusy] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => setAdminClockTick(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);

  const setTab = (newTab: AdminTab) => {
    if (newTab === 'greetings' || newTab === 'customize') {
      setSettingsSection(newTab);
      rawSetTab((prevTab) => {
        if ('settings' !== prevTab) {
          setTabHistory((h) => [...h.slice(-25), prevTab]);
        }
        return 'settings';
      });
      return;
    }
    if (newTab === 'settings') {
      setSettingsSection('general');
    }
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
      rawSetTab('overview');
    }
  };
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [resFilter, setResFilter] = useState<
    'all' | 'yearplus' | 'reserved' | 'defaulter' | 'part' | 'paid' | 'former'
  >('all');
  const [autoOpenCheckoutResidentId, setAutoOpenCheckoutResidentId] = useState<string | null>(null);
  const [approvingPayId, setApprovingPayId] = useState<string | null>(null);
  const [paySubTab, setPaySubTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [roomDate, setRoomDate] = useState(today());

  // Modals
  const [residentFormOpen, setResidentFormOpen] = useState(false);
  const [editingResident, setEditingResident] = useState<Resident | null>(null);
  const [admitPrefill, setAdmitPrefill] = useState<{
    name?: string;
    preferredName?: string;
    phone?: string;
    email?: string;
    cat?: 'Student' | 'Non-student resident';
    pref?: 'WhatsApp' | 'Email';
    aid?: string;
    rid?: string;
    extra?: Partial<Resident>;
  } | null>(null);

  const [credModal, setCredModal] = useState<{
    resident: Resident;
    tempPw: string;
    activationCode?: string;
  } | null>(null);

  const [selectedResidentId, setSelectedResidentId] = useState<string | null>(null);
  const [sponsorStatementResident, setSponsorStatementResident] = useState<Resident | null>(null);
  const [paymentModal, setPaymentModal] = useState<{
    purpose: PaymentPurpose;
    residentId?: string;
    asPending?: boolean;
  } | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);
  const [damagePresetId, setDamagePresetId] = useState<string | undefined>(undefined);
  const [damagePresetDesc, setDamagePresetDesc] = useState<string | undefined>(undefined);
  const [damagePresetEvidence, setDamagePresetEvidence] = useState<string | undefined>(undefined);
  const [damageModalOpen, setDamageModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [stayModalOpen, setStayModalOpen] = useState(false);
  const [checkoutStay, setCheckoutStay] = useState<HolidayStay | null>(null);
  const [notifPrefs, setNotifPrefs] = useState(() =>
    registerCurrentDevice('admin', loadNotificationPrefs('admin'))
  );

  const adminNotifications = useMemo(
    () => (state.notifications || []).filter((n) => n.recipientRole === 'admin'),
    [state.notifications]
  );
  const unreadNotifCount = useMemo(
    () => adminNotifications.filter((n) => !n.read).length,
    [adminNotifications]
  );
  const unreadMessageCount = useMemo(
    () =>
      (state.portalMessages || []).filter(
        (m) => m.recipientRole === 'admin' && !m.readByAdmin
      ).length,
    [state.portalMessages]
  );
  const unreadInboxCount = unreadNotifCount + unreadMessageCount;
  const [noticeboardPendingCount, setNoticeboardPendingCount] = useState<number>(
    () => (state.noticeboardPosts || []).filter((p) => p.status === 'Pending').length
  );
  const [pendingBookingsCount, setPendingBookingsCount] = useState<number>(
    () =>
      (state.publicBookings || []).filter(
        (b) => b.st === 'New' || b.st === 'Under Review'
      ).length
  );
  const [previewShowcaseOpen, setPreviewShowcaseOpen] = useState(false);
  useEffect(() => {
    if (!cloudEmail || !cloudIsAdmin) {
      setNoticeboardPendingCount(
        (state.noticeboardPosts || []).filter((p) => p.status === 'Pending').length
      );
      setPendingBookingsCount(
        (state.publicBookings || []).filter(
          (b) => b.st === 'New' || b.st === 'Under Review'
        ).length
      );
    }
  }, [state.noticeboardPosts, state.publicBookings, cloudEmail, cloudIsAdmin]);

  const handleAdminSendPortalMessage = async (
    draft: SendPortalMessageInput
  ): Promise<boolean> => {
    const cleanSubject = draft.subject.trim().slice(0, 180);
    const cleanBody = draft.body.trim().slice(0, 2000);
    if (!cleanSubject || !cleanBody) return false;

    const isBroadcast = draft.targetSid === 'ALL';
    const targetResident =
      !isBroadcast && draft.targetSid
        ? state.students.find((s) => s.id === draft.targetSid)
        : undefined;
    if (!isBroadcast && !targetResident) {
      notify('Select a resident or choose All Active Residents.', 'error');
      return false;
    }

    const cleanId = `msg_${Date.now()}_${uid()}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const rawThread =
      draft.threadId ||
      (isBroadcast
        ? `bcast_${Date.now()}_${uid()}`
        : `thread_${(targetResident?.id || 'res').replace(/[^a-zA-Z0-9_-]/g, '_')}_${uid()}`);
    const cleanThreadId = rawThread.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    const nowIso = new Date().toISOString();

    const newMsg: PortalMessage = {
      id: cleanId,
      threadId: cleanThreadId,
      senderRole: 'admin',
      senderName: (state.cfg.adminName || 'Hostel Management').trim().slice(0, 140) || 'Hostel Management',
      recipientRole: isBroadcast ? 'all_residents' : 'resident',
      ...(!isBroadcast && targetResident
        ? {
            sid: targetResident.id.slice(0, 128),
            ...(targetResident.ownerUid ? { ownerUid: targetResident.ownerUid } : {}),
            ...(targetResident.email
              ? { ownerEmail: targetResident.email.trim().toLowerCase() }
              : {}),
          }
        : {}),
      kind: isBroadcast ? (draft.kind === 'announcement' ? 'announcement' : 'update') : 'message',
      topic: draft.topic || (isBroadcast ? 'Hostel Update' : 'Direct Message'),
      subject: cleanSubject,
      body: cleanBody,
      readByAdmin: true,
      readByResident: false,
      createdAt: nowIso,
    };

    const mutate = (d: HostelState) => {
      d.portalMessages = [...(d.portalMessages || []), newMsg];
    };
    const outcome = updateStateAndSync
      ? await updateStateAndSync(mutate)
      : { localOk: updateState(mutate), cloudStatus: 'local_only' as const, message: 'Saved locally.' };

    if (!outcome.localOk) {
      notify('Could not send message. Please try again.', 'error');
      return false;
    }

    notify(
      isBroadcast
        ? outcome.cloudStatus === 'synced'
          ? 'Hostel update published to all residents’ Inboxes.'
          : 'Hostel update saved and queued for cloud sync.'
        : outcome.cloudStatus === 'synced'
          ? `Message sent to ${targetResident?.name}.`
          : `Message to ${targetResident?.name} saved and queued for sync.`,
      outcome.cloudStatus === 'synced' ? 'success' : 'info'
    );
    return true;
  };

  const handleAdminMarkMessageRead = (id: string) => {
    updateState((d) => {
      const target = (d.portalMessages || []).find((m) => m.id === id);
      if (target && !target.readByAdmin) {
        target.readByAdmin = true;
      }
    });
  };

  const handleAdminDeleteMessage = (id: string) => {
    updateState((d) => {
      d.portalMessages = (d.portalMessages || []).filter((m) => m.id !== id);
    });
    notify('Message removed from Inbox.', 'info');
  };

  const triggerAdminNotificationCheck = () => {
    if (!notifPrefs.inAppEnabled) return;
    const generated = generateRoleNotifications(state, {
      role: 'admin',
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

  const adminPlanTimeframesKey = JSON.stringify(state.cfg.planTimeframes || null);

  useEffect(() => {
    triggerAdminNotificationCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.students.length,
    state.regs.length,
    state.pend.length,
    state.dmg.length,
    state.inventoryInspections?.length,
    state.maintenanceTasks?.length,
    state.consumables?.length,
    state.cfg.lead,
    adminPlanTimeframesKey,
  ]);

  // Management drawers
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [regsOpen, setRegsOpen] = useState(false);
  const [regNotes, setRegNotes] = useState<Record<string, string>>({});
  const [yearAdvanceOpen, setYearAdvanceOpen] = useState(false);
  const [yearAdvanceSelection, setYearAdvanceSelection] = useState<Record<string, boolean>>({});
  const [semesterModalOpen, setSemesterModalOpen] = useState(false);
  const [semesterModalMode, setSemesterModalMode] = useState<'edit' | 'rollover'>('edit');
  const [slidesModalOpen, setSlidesModalOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmSampleOpen, setConfirmSampleOpen] = useState(false);
  const [samplePortalOpen, setSamplePortalOpen] = useState(false);
  const [sampleSandbox, setSampleSandbox] = useState<SampleSandboxData>(() =>
    loadSampleSandbox(state)
  );
  const [rejectTarget, setRejectTarget] = useState<PendingPayment | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Keep live hostel config/events/greetings/slides/templates mirrored into sample sandbox
  useEffect(() => {
    setSampleSandbox((prev) => {
      const next: SampleSandboxData = {
        ...prev,
        state: {
          ...prev.state,
          cfg: {
            ...state.cfg,
            rc: prev.state.cfg.rc,
            un: prev.state.cfg.un,
            je: prev.state.cfg.je,
          },
          rateHistory: state.rateHistory || [],
          hostelEvents: state.hostelEvents || [],
          greetings: state.greetings || [],
          slides: state.slides || [],
          inventoryTemplates:
            state.inventoryTemplates && state.inventoryTemplates.length > 0
              ? state.inventoryTemplates
              : prev.state.inventoryTemplates,
          awardCategories: state.awardCategories,
          awardWinners: state.awardWinners,
        },
      };
      return next;
    });
  }, [state.cfg, state.rateHistory, state.hostelEvents, state.greetings, state.slides, state.inventoryTemplates, state.awardCategories, state.awardWinners]);

  // Keep PII-free awardNominees directory (including synced photos & names) aligned with registered accounts
  useEffect(() => {
    if (cloudEmail && !cloudIsAdmin) return;
    if (state.students.length === 0) return;
    const derived = buildAwardNominees(state, state.awardNominees);
    if (haveAwardNomineeListsDiverged(derived, state.awardNominees || [])) {
      updateState((d) => {
        d.awardNominees = buildAwardNominees(d, d.awardNominees);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.students, state.rooms, state.sems, state.cfg.sid, cloudEmail, cloudIsAdmin]);

  const sampleSummary = useMemo(
    () => getSampleSandboxSummary(sampleSandbox),
    [sampleSandbox]
  );

  const handleUpdateSampleSandbox = (fn: (draft: HostelState) => void): boolean => {
    try {
      setSampleSandbox((prev) => {
        const cloned: HostelState = JSON.parse(JSON.stringify(prev.state));
        fn(cloned);
        const next: SampleSandboxData = {
          ...prev,
          updatedAt: new Date().toISOString(),
          state: cloned,
        };
        saveSampleSandbox(next);
        return next;
      });
      return true;
    } catch {
      notify('Could not update sample preview state.', 'error');
      return false;
    }
  };

  const handleChangeSampleScenario = (scenario: SampleScenario) => {
    const next = resetSampleSandbox(state, scenario);
    setSampleSandbox(next);
    notify(
      `Sample resident switched to "${getSampleSandboxSummary(next).scenarioMeta.label}".`,
      'info'
    );
  };

  const handleResetSampleSandbox = () => {
    const next = resetSampleSandbox(state, sampleSandbox.scenario);
    setSampleSandbox(next);
    notify('Sample resident sandbox reset cleanly.', 'success');
  };

  const handleApproveSamplePending = () => {
    setSampleSandbox((prev) => approveSamplePendingPayment(prev, state));
    notify('Sample payment approved inside sandbox only.', 'success');
  };

  const handleOpenSamplePortal = () => {
    setSamplePortalOpen(true);
  };

  // Quick Semester / Rates / Settings drafts
  const [rateS, setRateS] = useState(String(state.cfg.rS));
  const [rateD, setRateD] = useState(String(state.cfg.rD));
  const [rateM, setRateM] = useState(String(state.cfg.rM));
  const [semName, setSemName] = useState(state.cfg.sem);
  const [semStart, setSemStart] = useState(state.cfg.start);
  const [semEnd, setSemEnd] = useState(state.cfg.end);
  const [cfgName, setCfgName] = useState(state.cfg.name);
  const [cfgSlogan, setCfgSlogan] = useState(state.cfg.slogan);
  const [cfgCur, setCfgCur] = useState(state.cfg.cur);
  const [cfgCc, setCfgCc] = useState(state.cfg.cc);
  const [cfgLead, setCfgLead] = useState(String(state.cfg.lead));
  const [cfgForm, setCfgForm] = useState(state.cfg.form);
  const [cfgTerms, setCfgTerms] = useState(state.cfg.terms);

  useEffect(() => {
    setRateS(String(state.cfg.rS));
    setRateD(String(state.cfg.rD));
    setRateM(String(state.cfg.rM));
    setSemName(state.cfg.sem);
    setSemStart(state.cfg.start);
    setSemEnd(state.cfg.end);
    setCfgName(state.cfg.name);
    setCfgSlogan(state.cfg.slogan);
    setCfgCur(state.cfg.cur);
    setCfgCc(state.cfg.cc);
    setCfgLead(String(state.cfg.lead));
    setCfgForm(state.cfg.form);
    setCfgTerms(state.cfg.terms);
  }, [
    state.cfg.rS,
    state.cfg.rD,
    state.cfg.rM,
    state.cfg.sem,
    state.cfg.start,
    state.cfg.end,
    state.cfg.name,
    state.cfg.slogan,
    state.cfg.cur,
    state.cfg.cc,
    state.cfg.lead,
    state.cfg.form,
    state.cfg.terms,
  ]);

  // Application quick add
  const [newAppName, setNewAppName] = useState('');
  const [newAppPhone, setNewAppPhone] = useState('');
  const [newAppNotes, setNewAppNotes] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const cur = state.cfg.cur;
  const activeResidents = useMemo(
    () => state.students.filter((s) => !s.former),
    [state.students]
  );
  const totalBeds = useMemo(
    () => state.rooms.reduce((a, r) => a + r.cap, 0),
    [state.rooms]
  );
  const occupiedBeds = useMemo(
    () =>
      state.rooms.reduce(
        (a, r) => a + getRoomOccupantsOnDate(state, r.id, today()).length,
        0
      ),
    [state]
  );
  const pendingList = useMemo(
    () => state.pend.filter((p) => p.status === 'Pending'),
    [state.pend]
  );
  const rejectedList = useMemo(
    () => state.pend.filter((p) => p.status === 'Rejected'),
    [state.pend]
  );
  const defaulters = useMemo(
    () =>
      activeResidents
        .map((s) => ({ s, fin: getResidentFinancials(state, s) }))
        .filter((x) => x.fin.isDefaulter),
    [activeResidents, state]
  );
  const totalDamagesOwed = useMemo(
    () =>
      state.students.reduce(
        (a, s) => a + getResidentFinancials(state, s).damageOutstanding,
        0
      ),
    [state]
  );
  const collectedThisMonth = useMemo(() => {
    const ym = today().slice(0, 7);
    const pays = state.pays
      .filter((p) => !p.rev && p.type !== 'refund' && p.date.startsWith(ym))
      .reduce((a, p) => a + p.amt, 0);
    const stays = state.stays
      .filter((h) => h.arr.startsWith(ym))
      .reduce((a, h) => a + (h.acc || 0), 0);
    return pays + stays;
  }, [state.pays, state.stays]);

  const reminders = useMemo(() => {
    const items: Array<{
      resident: Resident;
      dueDate: string;
      graceEndDate: string;
      amount: number;
      label: string;
      missedMonths: string[];
      timeframeSummary: string;
      days: number;
      daysPastGrace: number;
      kind: 'overdue' | 'grace' | 'today' | 'upcoming';
      key: string;
    }> = [];
    const leadDays = Math.max(1, Number(state.cfg.lead) || 3);

    for (const s of state.students) {
      if (s.former || s.suspended) continue;
      const late = getLatePaymentStatus(state, s);
      if (late.missedItems.length > 0) {
        const oldest = late.missedItems[0];
        const bucket = Math.floor(late.maxDaysLate / Math.max(1, late.repeatReminderDays));
        const key = `${s.id}|${oldest.date}|overdue|${bucket}`;
        if (state.rem.includes(key)) continue;
        items.push({
          resident: s,
          dueDate: oldest.date,
          graceEndDate: oldest.graceEndDate,
          amount: late.totalLateAmount,
          label:
            late.missedItems.length === 1
              ? oldest.label
              : `${late.missedItems.length} overdue periods`,
          missedMonths: late.missedMonthLabels,
          timeframeSummary: late.timeframeSummary,
          days: oldest.daysUntilDue,
          daysPastGrace: late.maxDaysLate,
          kind: 'overdue',
          key,
        });
      } else if (late.graceItems.length > 0) {
        const g = late.graceItems[0];
        const key = `${s.id}|${g.date}|grace`;
        if (state.rem.includes(key)) continue;
        items.push({
          resident: s,
          dueDate: g.date,
          graceEndDate: g.graceEndDate,
          amount: g.amountRemaining,
          label: g.label,
          missedMonths: [],
          timeframeSummary: late.timeframeSummary,
          days: g.daysUntilDue,
          daysPastGrace: 0,
          kind: 'grace',
          key,
        });
      } else if (late.nextUnpaid && late.nextUnpaid.daysUntilDue >= 0 && late.nextUnpaid.daysUntilDue <= leadDays) {
        const n = late.nextUnpaid;
        const kind = n.daysUntilDue === 0 ? 'today' : 'upcoming';
        const key = `${s.id}|${n.date}|${kind}`;
        if (state.rem.includes(key)) continue;
        items.push({
          resident: s,
          dueDate: n.date,
          graceEndDate: n.graceEndDate,
          amount: n.amountRemaining,
          label: n.label,
          missedMonths: [],
          timeframeSummary: late.timeframeSummary,
          days: n.daysUntilDue,
          daysPastGrace: 0,
          kind,
          key,
        });
      }
    }
    return items;
  }, [state]);
  const openRequests = useMemo(
    () => state.req.filter((r) => r.st === 'Open'),
    [state.req]
  );
  const pendingRegs = useMemo(
    () =>
      state.regs.filter(
        (r) => r.st === 'Awaiting approval' || r.st === 'Info requested'
      ),
    [state.regs]
  );
  const activeApps = useMemo(
    () => state.apps.filter((a) => !['Rejected', 'Admitted'].includes(a.st)),
    [state.apps]
  );
  const recon = useMemo(() => runReconciliation(state), [state]);
  const holidayGrace = useMemo(() => getReservationGraceStatus(state.cfg), [state.cfg]);
  const expiredUnreserved = useMemo(
    () => getExpiredUnreservedResidents(state),
    [state]
  );
  const backupReminderDays = Math.max(1, state.cfg.backupReminderDays ?? 7);
  const lastBackupDateStr = state.cfg.lastBackupDate || state.cfg.lastDl;
  const backupDue =
    !lastBackupDateStr ||
    (Date.now() - new Date(lastBackupDateStr).getTime()) / 86400000 >= backupReminderDays;

  const visitorCurfewTime = state.cfg.visitorCurfewTime || '21:00';
  const visitorMaxHours = state.cfg.visitorMaxDurationHours ?? 4;
  const securityModeEnabled = Boolean(state.cfg.securityModeEnabled);
  const overstayedVisitors = useMemo(() => {
    return (state.visitorPasses || []).filter(
      (p) =>
        p.status === 'Checked In' &&
        getPassOverstayInfo(p, visitorCurfewTime, visitorMaxHours, adminClockTick).isOverstayed
    );
  }, [state.visitorPasses, visitorCurfewTime, visitorMaxHours, adminClockTick]);

  const targetNextSemId = (Number(state.cfg.sid) || 1) + 1;

  const filteredResidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = resFilter === 'former' ? state.students.filter((s) => s.former) : activeResidents;
    return list
      .map((s) => ({
        s,
        fin: getResidentFinancials(state, s),
        stay: getResidentSemesterStayDetails(s, state),
      }))
      .filter(({ s, fin, stay }) => {
        if (resFilter === 'yearplus' && stay.semestersStayed < 2) return false;
        if (resFilter === 'reserved' && !isResidentReserved(s, targetNextSemId)) {
          return false;
        }
        if (resFilter === 'defaulter' && !fin.isDefaulter) return false;
        if (resFilter === 'part' && fin.status !== 'Part paid') return false;
        if (resFilter === 'paid' && fin.status !== 'Paid up' && fin.status !== 'Credit')
          return false;
        if (!q) return true;
        const roomName = state.rooms.find((r) => r.id === s.room)?.name || '';
        return (
          s.name.toLowerCase().includes(q) ||
          s.un.toLowerCase().includes(q) ||
          (s.phone || '').toLowerCase().includes(q) ||
          roomName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(b.fin.isDefaulter) - Number(a.fin.isDefaulter));
  }, [state, activeResidents, resFilter, search, targetNextSemId]);

  const reservedNextSemCount = useMemo(
    () => activeResidents.filter((s) => isResidentReserved(s, targetNextSemId)).length,
    [activeResidents, targetNextSemId]
  );

  const pendingCheckoutRequestsCount = useMemo(
    () =>
      (state.inventoryInspections || []).filter(
        (i) =>
          i.type === 'check_out' &&
          i.inspectionMode === 'checkout_request' &&
          i.status !== 'Resolved'
      ).length,
    [state.inventoryInspections]
  );

  const yearPlusCount = useMemo(
    () =>
      activeResidents.filter(
        (s) => getResidentSemesterStayDetails(s, state).semestersStayed >= 2
      ).length,
    [activeResidents, state]
  );

  const selectedResident = useMemo(
    () => state.students.find((s) => s.id === selectedResidentId) || null,
    [state.students, selectedResidentId]
  );

  // Atomic payment approval from pending verification queue
  const approvePendingPayment = async (p: PendingPayment) => {
    if (approvingPayId) return;
    const resident = state.students.find((s) => s.id === p.sid);
    if (!resident) {
      notify(
        'Cannot approve: matching resident profile was not found. Refresh or pull cloud records first.',
        'error'
      );
      return;
    }

    const amtNum = Math.round(Number(p.amt) * 100) / 100;
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      notify('Cannot approve: payment amount must be greater than zero.', 'error');
      return;
    }

    const cleanPendingRef = String(p.ref || '').trim();
    const dup =
      cleanPendingRef.length > 0 &&
      cleanPendingRef !== '-' &&
      state.pays.some(
        (x) =>
          !x.rev &&
          typeof x.ref === 'string' &&
          x.ref.trim().toLowerCase() === cleanPendingRef.toLowerCase()
      );
    if (dup) {
      notify(
        `Duplicate transaction reference (${cleanPendingRef}) detected — cannot approve twice.`,
        'error'
      );
      return;
    }

    setApprovingPayId(p.id);
    let created: Payment | null = null;
    let foundPending = false;
    try {
      const mutate = (d: HostelState) => {
        const idx = d.pend.findIndex(
          (x) => x.id === p.id && (!x.status || x.status === 'Pending')
        );
        if (idx === -1) return;
        foundPending = true;
        d.pend.splice(idx, 1);

        const nextRcNum = (Number(d.cfg.rc) || 0) + 1;
        d.cfg.rc = nextRcNum;
        const rc = `TNCTY-${String(nextRcNum).padStart(5, '0')}`;
        const payId = `p_${uid()}`;
        const safeDate =
          typeof p.date === 'string' && p.date.trim() ? p.date.trim().slice(0, 20) : today();
        const safeMethod =
          String(p.method || 'Mobile Money').trim().slice(0, 60) || 'Mobile Money';
        const safePeriod =
          String(p.periodLabel || d.cfg.sem || 'Rental payment').trim().slice(0, 120) ||
          'Rental payment';
        const safeRef = cleanPendingRef.slice(0, 120) || rc;
        const safeNote = String(p.note || `${safeMethod} · ${safeRef}`).slice(0, 500);
        const safeType: PaymentPurpose =
          p.type === 'damage' ||
          p.type === 'advance' ||
          p.type === 'refund' ||
          p.type === 'reservation'
            ? p.type
            : 'rent';

        const isRefund = safeType === 'refund';
        const creditAcc =
          safeType === 'damage'
            ? '1200'
            : safeType === 'advance'
              ? '2000'
              : safeType === 'reservation'
                ? '4300'
                : '1100';

        const je = postJournal(d, {
          date: safeDate,
          description: isRefund
            ? `Approved refund ${rc} · ${resident.name}`
            : safeType === 'reservation'
              ? `Approved non-refundable room reservation fee ${rc} · ${resident.name}`
              : `Approved ${safeType} payment ${rc} · ${resident.name}`,
          sourceType: isRefund
            ? 'refund'
            : safeType === 'damage'
              ? 'damage_payment'
              : safeType === 'advance'
                ? 'advance_payment'
                : safeType === 'reservation'
                  ? 'reservation_fee'
                  : 'rental_payment',
          sourceId: payId,
          postedBy: 'Administrator',
          lines: isRefund
            ? [
                { accountCode: '1100', debit: amtNum, credit: 0, residentId: resident.id, note: safePeriod },
                { accountCode: '1000', debit: 0, credit: amtNum, residentId: resident.id, note: safeRef },
              ]
            : [
                { accountCode: '1000', debit: amtNum, credit: 0, residentId: resident.id, note: safeRef },
                { accountCode: creditAcc, debit: 0, credit: amtNum, residentId: resident.id, note: safePeriod },
              ],
        });

        if (safeType === 'reservation') {
          const targetRes = d.students.find((x) => x.id === resident.id);
          if (targetRes) {
            targetRes.ren = { st: 'Space reserved', at: safeDate };
            targetRes.leaving = false;
            targetRes.reservationFeePaidSemId = (Number(d.cfg.sid) || 1) + 1;
            targetRes.reservationFeeAmount = amtNum;
            targetRes.reservationFeePaidAt = safeDate;
          }
        }

        const payment: Payment = {
          id: payId,
          rc,
          sid: resident.id,
          ...(resident.ownerUid ? { ownerUid: resident.ownerUid } : {}),
          ...(resident.email ? { ownerEmail: resident.email.toLowerCase() } : {}),
          sem: Math.max(1, Number(d.cfg.sid) || 1),
          type: safeType,
          date: safeDate,
          amt: amtNum,
          method: safeMethod,
          ref: safeRef,
          note: safeNote,
          periodLabel: safePeriod,
          allocations: p.allocations,
          journalId: je.id,
          by: 'Administrator',
        };
        d.pays.push(payment);
        d.log.push({
          t: new Date().toISOString(),
          m: `Pending payment approved ${rc}: ${fmtMoney(amtNum, d.cfg.cur)} (${resident.name})`,
          actor: 'Administrator',
          cat: 'Finance',
        });
        created = payment;
      };

      const outcome = updateStateAndSync
        ? await updateStateAndSync(mutate)
        : {
            localOk: updateState(mutate),
            cloudStatus: 'local_only' as const,
            message: 'Saved locally.',
          };

      if (!outcome.localOk) {
        notify(outcome.message || 'Could not approve payment.', 'error');
        return;
      }
      if (!foundPending || !created) {
        notify('This payment submission is no longer pending (it may already be approved or rejected).', 'info');
        return;
      }

      if (outcome.cloudStatus === 'error') {
        notify(
          `Approved locally, but cloud sync reported: ${outcome.message}`,
          'error'
        );
      } else if (outcome.cloudStatus === 'queued') {
        triggerConfetti();
        notify('Payment approved, receipt issued & queued to sync when online.', 'success');
      } else {
        triggerConfetti();
        notify('Payment approved, ledger posted & receipt issued.', 'success');
      }
      setReceiptPayment(created);
    } finally {
      setApprovingPayId(null);
    }
  };

  const confirmRejectPending = () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      notify('Enter a reason for rejecting this payment submission.', 'error');
      return;
    }
    const ok = updateState((d) => {
      const target = d.pend.find((x) => x.id === rejectTarget.id);
      if (target) {
        target.status = 'Rejected';
        target.rejectReason = rejectReason.trim();
        target.rejectedAt = today();
        d.log.push({
          t: new Date().toISOString(),
          m: `Payment submission rejected (${fmtMoney(target.amt, d.cfg.cur)}): ${rejectReason.trim()}`,
          actor: 'Administrator',
          cat: 'Finance',
        });
      }
    });
    if (ok) {
      setRejectTarget(null);
      setRejectReason('');
      notify('Submission rejected and reason preserved.', 'info');
    }
  };

  const handleSaveRates = () => {
    const rS = Number(rateS) || 0;
    const rD = Number(rateD) || 0;
    const rM = Number(rateM) || 0;
    if (rS <= 0 || rD <= 0 || rM <= 0) {
      notify('All rental rates must be greater than zero.', 'error');
      return;
    }
    const ok = updateState((d) => {
      d.cfg.rS = rS;
      d.cfg.rD = rD;
      d.cfg.rM = rM;
      d.cfg.rateEffectiveDate = today();
      d.rateHistory.unshift({
        id: uid(),
        effectiveDate: today(),
        sem: d.cfg.sem,
        rS,
        rD,
        rM,
        changedBy: 'Administrator',
        note: 'Updated standard rental rates (existing agreements preserved).',
      });
      d.log.push({
        t: new Date().toISOString(),
        m: `Rental rates updated: Single ${fmtMoney(rS, d.cfg.cur)}, Shared ${fmtMoney(rD, d.cfg.cur)}, Monthly ${fmtMoney(rM, d.cfg.cur)}`,
        actor: 'Administrator',
        cat: 'Finance',
      });
    });
    if (ok) notify('Standard rental rates saved. Existing agreements are unaffected.', 'success');
  };

  const handleDownloadBackup = () => {
    const dt = today();
    downloadJson(state, `tncty-hostel-backup-${dt}.json`);
    updateState((d) => {
      d.cfg.lastDl = dt;
      d.cfg.lastBackupDate = dt;
    });
    notify('Backup JSON file downloaded.', 'success');
  };

  const handleToggleSecurityMode = () => {
    const nextVal = !Boolean(state.cfg.securityModeEnabled);
    const ok = updateState((d) => {
      d.cfg.securityModeEnabled = nextVal;
      d.log.push({
        t: new Date().toISOString(),
        m: `Security Mode (High Alert) turned ${nextVal ? 'ON' : 'OFF'}`,
        actor: 'Administrator',
        cat: 'Security',
      });
    });
    if (ok) {
      notify(
        nextVal
          ? 'Security Mode activated — gate scanners are now in High Alert mode.'
          : 'Security Mode deactivated — normal gate checks resumed.',
        nextVal ? 'info' : 'success'
      );
    }
  };

  const handleAdminNotifyOverstays = async () => {
    if (overstayedVisitors.length === 0) return;
    setAdminAlertingBusy(true);
    let sent = 0;
    try {
      for (const pass of overstayedVisitors) {
        await sendHostOverstayNotification({
          pass,
          curfewTime: visitorCurfewTime,
          state,
          updateState,
          actorName: state.cfg.adminName || 'Administrator',
          cloudLinked: Boolean(cloudEmail && cloudIsAdmin),
        });
        sent++;
      }
      notify(`Dispatched overstay alert(s) to ${sent} responsible resident(s).`, 'success');
    } catch {
      notify('Could not send all overstay notifications.', 'error');
    } finally {
      setAdminAlertingBusy(false);
    }
  };

  const handleRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      try {
        const parsed = JSON.parse(text) as HostelState;
        if (!parsed.cfg || !Array.isArray(parsed.students)) {
          notify('That file is not a valid TENACITY Hostel backup.', 'error');
          return;
        }
        onReplaceState(parsed);
        notify('Backup restored successfully.', 'success');
      } catch {
        notify('Could not parse backup file.', 'error');
      }
    });
    e.target.value = '';
  };

  const advanceCandidates = useMemo(() => {
    return activeResidents
      .filter((s) => (s.cat || 'Student') === 'Student')
      .map((s) => {
        const currentYear = s.academicYear ?? parseAcademicYearFromStage(s.stg);
        if (!currentYear || currentYear >= 5) return null;
        return {
          resident: s,
          fromYear: currentYear,
          toYear: (currentYear + 1) as 2 | 3 | 4 | 5,
        };
      })
      .filter(
        (x): x is { resident: Resident; fromYear: 1 | 2 | 3 | 4; toYear: 2 | 3 | 4 | 5 } =>
          Boolean(x)
      );
  }, [activeResidents]);

  const openYearAdvanceModal = () => {
    const sel: Record<string, boolean> = {};
    advanceCandidates.forEach((c) => {
      sel[c.resident.id] = true;
    });
    setYearAdvanceSelection(sel);
    setYearAdvanceOpen(true);
  };

  const handleConfirmYearAdvance = () => {
    const selectedIds = advanceCandidates
      .filter((c) => yearAdvanceSelection[c.resident.id])
      .map((c) => c.resident.id);
    if (selectedIds.length === 0) {
      notify('Select at least one student to queue year confirmation.', 'info');
      return;
    }
    const ok = updateState((d) => {
      let count = 0;
      for (const id of selectedIds) {
        const target = d.students.find((s) => s.id === id);
        if (!target) continue;
        const curYr = target.academicYear ?? parseAcademicYearFromStage(target.stg);
        if (!curYr || curYr >= 5) continue;
        const nextYr = (curYr + 1) as 2 | 3 | 4 | 5;
        target.yearConfirmationPending = true;
        target.yearRolloverFromYear = curYr as 1 | 2 | 3 | 4;
        target.yearRolloverToYear = nextYr;
        target.yearConfirmationStatus = 'pending';
        count += 1;
      }
      if (count > 0) {
        d.log.push({
          t: new Date().toISOString(),
          m: `Queued student academic year confirmation for ${count} student(s) (cohort tags held until confirmed).`,
          actor: 'Administrator',
          cat: 'Resident',
        });
      }
    });
    if (ok) {
      setYearAdvanceOpen(false);
      notify(
        `Sent year confirmation prompt to ${selectedIds.length} student(s). Cohort tags stay hidden until each student confirms.`,
        'success'
      );
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'residents', label: 'Residents', icon: <Users className="w-4 h-4" /> },
    {
      id: 'payments',
      label: pendingList.length > 0 ? `Payments (${pendingList.length})` : 'Payments',
      icon: <ArrowLeftRight className="w-4 h-4" />,
    },
    { id: 'rooms', label: 'Rooms', icon: <BedDouble className="w-4 h-4" /> },
    { id: 'damages', label: 'Damages', icon: <AlertTriangle className="w-4 h-4" /> },
    { id: 'inventory', label: 'Inventory & Assets', icon: <Boxes className="w-4 h-4" /> },
    { id: 'accounts', label: 'Accounts', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'reports', label: 'Reports', icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: 'calendar', label: 'Calendar & Events', icon: <CalendarDays className="w-4 h-4" /> },
    { id: 'awards', label: 'Awards & Feedback', icon: <Trophy className="w-4 h-4" /> },
    {
      id: 'noticeboard',
      label: noticeboardPendingCount > 0 ? `Noticeboard (${noticeboardPendingCount})` : 'Noticeboard',
      icon: <Megaphone className="w-4 h-4" />,
    },
    {
      id: 'showcase',
      label:
        pendingBookingsCount > 0
          ? `Showcase (${pendingBookingsCount})`
          : 'Showcase & Referrals',
      icon: <Globe className="w-4 h-4" />,
    },
    {
      id: 'staff',
      label:
        overstayedVisitors.length > 0
          ? `Staff & Gate (${overstayedVisitors.length}!)`
          : 'Staff & Gate',
      icon: <ShieldCheck className="w-4 h-4" />,
    },
    {
      id: 'notifications',
      label: unreadInboxCount > 0 ? `Inbox (${unreadInboxCount})` : 'Inbox',
      icon: <Inbox className="w-4 h-4" />,
    },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const pageTitle: Record<AdminTab, { title: string; subtitle: string }> = {
    overview: {
      title: 'Administrator overview',
      subtitle: `${state.cfg.name} · ${state.cfg.sem} (${state.cfg.start} to ${state.cfg.end})`,
    },
    residents: {
      title: 'Residents',
      subtitle: 'Manage resident accounts, rental agreements, applications, and verification.',
    },
    payments: {
      title: 'Payments & verification',
      subtitle: 'Verify resident submissions or post approved rentals, advances, and damage payments.',
    },
    rooms: {
      title: 'Rooms & rental rates',
      subtitle: 'Configure standard rental rates and check date-based occupancy across rooms.',
    },
    damages: {
      title: 'Damage register',
      subtitle: 'Property damages are billed and recovered separately from rentals.',
    },
    inventory: {
      title: 'Inventory, assets & maintenance',
      subtitle: 'Room checklists, check-in/out inspections, hostel assets, consumables, and repairs.',
    },
    accounts: {
      title: 'Accounts & reconciliation',
      subtitle: 'Double-entry ledger, statements, holiday stays, and automated balancing checks.',
    },
    reports: {
      title: 'Reports & registers',
      subtitle: 'Printable annual, semester, holiday business, headcount, resident, and full register reports.',
    },
    calendar: {
      title: 'Calendar & announcements',
      subtitle: 'Publish official hostel meetings, cleaning schedules, announcements, and academic/exam dates.',
    },
    awards: {
      title: 'End-of-Year Awards & Feedback',
      subtitle: 'Manage resident voting game percentages and review yearly service suggestions.',
    },
    noticeboard: {
      title: 'Noticeboard & Marketplace',
      subtitle: 'Moderate resident study groups, rideshares, moving-out sales, and lost-and-found notices.',
    },
    showcase: {
      title: 'Life at TNCTY & Referrals',
      subtitle: 'Customize the public showcase slideshow, services, booking queue, and resident referral rewards.',
    },
    staff: {
      title: 'Staff Portals & Gate Check-In',
      subtitle: 'Create and remove staff accounts, assign portal access, scan one-off visitor QR passes, and audit gate logs.',
    },
    notifications: {
      title: 'Portal Inbox',
      subtitle: 'Two-way resident messages, official hostel announcements, and persistent system updates.',
    },
    greetings: {
      title: 'Greetings & campaigns',
      subtitle: 'Manage 115+ cultural messages, Blantyre time rotation, and 14-day semester campaigns.',
    },
    customize: {
      title: 'Customize appearance',
      subtitle: 'Switch light or dark mode, customize interface colors, and update your profile photo.',
    },
    settings: {
      title: 'Rules & settings',
      subtitle: 'Hostel identity, terms versioning, backups, and audit history.',
    },
  };

  const adminDisplayName = state.cfg.adminName || 'Administrator';

  return (
    <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[var(--ui-sidebar)] text-[var(--ui-sidebar-text)] sticky top-0 h-screen overflow-y-auto sidebar-scroll border-r border-white/10 no-print">
        <div className="px-4 py-4 border-b border-white/10 flex items-center gap-3 shrink-0">
          <div className="bg-white rounded-lg p-1.5 shrink-0">
            <BrandLogo className="h-8 w-auto" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-display font-bold text-sm tracking-wide truncate">
              {state.cfg.name}
            </div>
            <div className="text-[11px] truncate opacity-85">
              {adminDisplayName}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTab('customize')}
            title="Profile photo & theme"
            className="shrink-0 rounded-full hover:ring-2 hover:ring-[var(--ui-secondary)] transition-all cursor-pointer"
          >
            <ProfileAvatar
              photo={state.cfg.adminPhoto}
              name={adminDisplayName}
              size="sm"
            />
          </button>
        </div>

        <nav
          aria-label="Administrator navigation"
          className="flex-1 px-2.5 py-2.5 space-y-0.5"
        >
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium leading-5 transition-colors duration-150 cursor-pointer relative text-left ${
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
          <PWAInstallButton variant="dark" />
          <button
            type="button"
            onClick={handleToggleSecurityMode}
            className={`w-full flex items-center justify-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              securityModeEnabled
                ? 'border-red-400 bg-red-600 text-white animate-pulse'
                : 'border-white/20 bg-white/8 hover:bg-white/15 text-[#F8EBCB]'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            {securityModeEnabled ? 'Security Mode: ON' : 'Security Mode: OFF'}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('accounts');
            }}
            className="w-full text-left rounded-lg bg-white/8 hover:bg-white/12 transition-colors px-3 py-1.5 text-xs cursor-pointer"
          >
            <div className="flex items-center justify-between text-[var(--ui-secondary)] font-semibold">
              <span className="flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 shrink-0" /> Ledger status
              </span>
              <span>{recon.balanced ? 'Balanced' : 'Check'}</span>
            </div>
            <div className="text-[11px] text-[var(--ui-sidebar-muted)] mt-0.5 tabular-nums">
              {state.journal.length} journal entries
            </div>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--ui-sidebar-muted)] hover:bg-[var(--ui-sidebar-hover)] hover:text-[var(--ui-sidebar-text)] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: clean single row */}
        <header className="sticky top-0 z-20 min-h-16 py-2 bg-[var(--ui-sidebar)] text-white px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 shadow-[0_6px_22px_-12px_rgba(16,63,61,0.55)] no-print">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden w-10 h-10 rounded-full flex items-center justify-center bg-white/14 hover:bg-white/24 border border-white/20 text-white cursor-pointer shrink-0 transition-colors"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setTab('customize')}
              aria-label="Customize appearance and profile photo"
              className="hidden sm:inline-flex rounded-full ring-2 ring-white/25 hover:ring-[#C6A15B] transition-all cursor-pointer shrink-0"
            >
              <ProfileAvatar
                photo={state.cfg.adminPhoto}
                name={adminDisplayName}
                size="sm"
                className="!border-white/20 !bg-[#E7F2F0] !text-[#103F3D]"
              />
            </button>
          </div>

          {(tab !== 'overview' || tabHistory.length > 0) && (
            <BackButton
              onClick={handleBack}
              variant="dark"
              label="Back"
              className="shrink-0"
            />
          )}

          <button
            type="button"
            onClick={() => setTab('overview')}
            className="min-w-0 flex-1 max-w-md mx-auto rounded-full bg-white/12 hover:bg-white/18 border border-white/18 px-3.5 sm:px-4 py-1.5 flex flex-col items-center justify-center transition-colors cursor-pointer"
          >
            <div className="text-[10px] font-semibold tracking-wide text-[#F0D38E] truncate max-w-full leading-tight">
              {state.cfg.name || 'TENACITY Hostel'} · {state.cfg.semesterStatus === 'holiday' ? 'Holiday' : state.cfg.sem}
            </div>
            <div className="font-display font-semibold text-xs sm:text-sm text-white truncate max-w-full leading-tight">
              {pageTitle[tab].title}
            </div>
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
            <div className="hidden sm:inline-flex">
              <NotificationBellButton
                variant="brand"
                unreadCount={unreadInboxCount}
                onClick={() => setTab('notifications')}
              />
            </div>
            <Button
              variant="gold"
              size="sm"
              aria-label="Add resident"
              title="Add resident"
              className="hidden sm:inline-flex px-3.5 rounded-full"
              onClick={() => {
                setEditingResident(null);
                setAdmitPrefill(null);
                setResidentFormOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add resident</span>
            </Button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              aria-label="Hostel settings"
              className={`hidden sm:inline-flex lg:hidden w-10 h-10 rounded-full items-center justify-center border cursor-pointer shrink-0 transition-colors ${
                tab === 'settings'
                  ? 'border-[#C6A15B] bg-white/25 text-white'
                  : 'border-white/20 bg-white/14 text-white hover:bg-white/24'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="hidden sm:inline-flex items-center gap-1.5 h-10 px-2.5 xl:px-3.5 rounded-full bg-white/14 hover:bg-white/24 border border-white/20 text-white transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden xl:inline text-xs font-medium">Sign out</span>
            </button>

            <MobileHeaderMenu
              variant="brand"
              unreadCount={unreadInboxCount}
              insertInstallBeforeId="customize"
              actions={[
                {
                  id: 'add-resident',
                  label: 'Add resident',
                  icon: <Plus className="w-4 h-4 shrink-0" />,
                  onClick: () => {
                    setEditingResident(null);
                    setAdmitPrefill(null);
                    setResidentFormOpen(true);
                  },
                },
                {
                  id: 'update-semester',
                  label: 'Update semester & rates',
                  icon: <CalendarClock className="w-4 h-4 shrink-0" />,
                  onClick: () => {
                    setSemesterModalMode('edit');
                    setSemesterModalOpen(true);
                  },
                },
                {
                  id: 'edit-slides',
                  label: 'Edit slideshow',
                  icon: <Images className="w-4 h-4 shrink-0" />,
                  onClick: () => setSlidesModalOpen(true),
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
                  id: 'settings',
                  label: 'Hostel settings',
                  icon: <Settings className="w-4 h-4 shrink-0" />,
                  onClick: () => setTab('settings'),
                },
                {
                  id: 'sign-out',
                  label: 'Sign out',
                  icon: <LogOut className="w-4 h-4 shrink-0" />,
                  tone: 'danger',
                  dividerBefore: true,
                  onClick: onSignOut,
                },
              ]}
            />
          </div>
        </header>

        {/* Mobile Full Navigation Drawer (< lg) */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex no-print">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 w-72 max-w-[85vw] bg-[var(--ui-sidebar)] text-[var(--ui-sidebar-text)] h-full flex flex-col p-4 overflow-y-auto sidebar-scroll shadow-2xl">
              <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/10">
                <span className="font-display font-bold text-sm truncate">{state.cfg.name}</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 space-y-1">
                {navItems.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                        active
                          ? 'bg-white/15 text-[var(--ui-sidebar-text)]'
                          : 'text-[var(--ui-sidebar-muted)] hover:bg-[var(--ui-sidebar-hover)]'
                      }`}
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="pt-3 mt-3 border-t border-white/10 space-y-2">
                <PWAInstallButton variant="dark" />
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleToggleSecurityMode();
                  }}
                  className={`w-full flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    securityModeEnabled
                      ? 'border-red-400 bg-red-600 text-white animate-pulse'
                      : 'border-white/20 bg-white/8 hover:bg-white/15 text-[#F8EBCB]'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  {securityModeEnabled ? 'Security Mode: ON' : 'Security Mode: OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onSignOut();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[var(--ui-sidebar-muted)] hover:bg-[var(--ui-sidebar-hover)] hover:text-[var(--ui-sidebar-text)] cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Scrollable Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {/* Top navigation Back button bar */}
          {(tab !== 'overview' || tabHistory.length > 0) && (
            <div className="mb-4 flex items-center justify-between gap-3 animate-slide-left no-print">
              <BackButton
                onClick={handleBack}
                label={
                  tabHistory.length > 0
                    ? `Back to ${pageTitle[tabHistory[tabHistory.length - 1]].title}`
                    : 'Back to Overview'
                }
              />
              <span className="text-xs text-[var(--ui-muted)] font-medium hidden sm:inline">
                Viewing {pageTitle[tab].title}
              </span>
            </div>
          )}

          {/* ---------------- OVERVIEW TAB (exact Master Spec §24 card order!) ---------------- */}
          {tab === 'overview' && (
            <div className="space-y-5 animate-view-in">
              {/* Live Overstay & Security Mode Alert Banner */}
              {(overstayedVisitors.length > 0 || securityModeEnabled) && (
                <div
                  className={`rounded-2xl border-2 p-4 flex flex-wrap items-center justify-between gap-3 ${
                    overstayedVisitors.length > 0
                      ? 'border-red-500 bg-red-600 text-white animate-pulse shadow-lg'
                      : 'border-red-500 bg-red-950 text-red-100'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {overstayedVisitors.length > 0 ? (
                      <AlertOctagon className="w-6 h-6 shrink-0 mt-0.5 text-white" />
                    ) : (
                      <ShieldAlert className="w-6 h-6 shrink-0 mt-0.5 text-red-300" />
                    )}
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider">
                        {overstayedVisitors.length > 0
                          ? `OVERSTAY ALERT: ${overstayedVisitors.length} visitor${overstayedVisitors.length > 1 ? 's' : ''} past curfew (${visitorCurfewTime})`
                          : 'SECURITY MODE: HIGH ALERT ACTIVE'}
                      </div>
                      <p className="text-xs opacity-90 mt-0.5">
                        {overstayedVisitors.length > 0
                          ? `${overstayedVisitors.map((p) => `${p.visitorName} (Host: ${p.hostName})`).join(', ')} still checked in.`
                          : `Enhanced gate verification active. Closing curfew ${visitorCurfewTime}, max visit ${visitorMaxHours}h.`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {overstayedVisitors.length > 0 && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={adminAlertingBusy}
                        onClick={() => void handleAdminNotifyOverstays()}
                        className="bg-white text-red-700 hover:bg-red-50 border-0 font-bold"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        Alert Hosts
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setTab('staff')}
                    >
                      Open Gate Monitor
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleToggleSecurityMode}
                    >
                      {securityModeEnabled ? 'Turn Off Alert' : 'Activate Security Mode'}
                    </Button>
                  </div>
                </div>
              )}

              {/* Unified Banner Slideshow + Personalized Quotations & Messages */}
              <BannerSlideshow
                isAdmin
                slides={state.slides || []}
                state={state}
                role="admin"
                hostelName={state.cfg.name || 'TENACITY Hostel'}
                slogan={state.cfg.slogan}
                onManageSlides={() => setSlidesModalOpen(true)}
                onManageGreetings={() => setTab('greetings')}
              />

              {/* Quick Links Card (circular tinted icon grid matching mobile reference) */}
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-4 sm:p-5 shadow-[0_6px_22px_-16px_rgba(16,63,61,0.22)]">
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <h2 className="font-display font-semibold text-base text-[var(--ui-heading)]">
                    Quick actions
                  </h2>
                  <div className="flex items-center gap-3 text-xs font-semibold text-[var(--ui-accent)]">
                    <button
                      type="button"
                      onClick={() => {
                        setSemesterModalMode('edit');
                        setSemesterModalOpen(true);
                      }}
                      className="underline underline-offset-4 cursor-pointer whitespace-nowrap"
                    >
                      Update semester
                    </button>
                    <button
                      type="button"
                      onClick={() => setSlidesModalOpen(true)}
                      className="underline underline-offset-4 cursor-pointer whitespace-nowrap"
                    >
                      Manage slides
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('greetings')}
                      className="underline underline-offset-4 cursor-pointer whitespace-nowrap"
                    >
                      Quotes
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-y-3 gap-x-2">
                  {[
                    {
                      id: 'qa-payments',
                      label: pendingList.length > 0 ? `Payments (${pendingList.length})` : 'Payments',
                      icon: <Wallet className="w-5 h-5" />,
                      tone:
                        pendingList.length > 0
                          ? 'bg-[#FCF2DF] text-[#9A631A] dark:bg-[#3A2B12] dark:text-[#F4C46B]'
                          : 'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]',
                      onClick: () => {
                        setPaySubTab('pending');
                        setTab('payments');
                      },
                    },
                    {
                      id: 'qa-residents',
                      label: 'Residents',
                      icon: <Users className="w-5 h-5" />,
                      tone: 'bg-[#E6F4ED] text-[#226B4C] dark:bg-[#173528] dark:text-[#7AD3A8]',
                      onClick: () => setTab('residents'),
                    },
                    {
                      id: 'qa-checkout',
                      label:
                        pendingCheckoutRequestsCount > 0
                          ? `Checkout (${pendingCheckoutRequestsCount})`
                          : 'Checkout',
                      icon: <DoorOpen className="w-5 h-5" />,
                      tone: 'bg-[#FAF3E4] text-[#8F7030] dark:bg-[#3A2B12] dark:text-[#F4C46B]',
                      onClick: () => setTab('inventory'),
                    },
                    {
                      id: 'qa-reports',
                      label: 'Reports',
                      icon: <FileSpreadsheet className="w-5 h-5" />,
                      tone: 'bg-[#EEF2FF] text-[#3B5BDB] dark:bg-[#1E2540] dark:text-[#8BA3F7]',
                      onClick: () => setTab('reports'),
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

              {/* Semester / Holiday Status Control Bar */}
              <div
                className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                  state.cfg.semesterStatus === 'holiday'
                    ? 'border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] text-[#7D5E23] dark:text-[#F4C46B]'
                    : 'border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] text-[#226B4C] dark:text-[#7AD3A8]'
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  {(() => {
                    const termInfo = resolveCurrentTermInfo(state.cfg);
                    return (
                      <>
                        <div className="font-semibold text-sm flex flex-wrap items-center gap-2">
                          <span>
                            {state.cfg.semesterStatus === 'holiday'
                              ? `Holiday Mode · ${termInfo.academicYearLabel}`
                              : `${state.cfg.sem} · Active Semester`}
                          </span>
                          <StatusLabel tone={state.cfg.semesterStatus === 'holiday' ? 'amber' : 'green'}>
                            {state.cfg.semesterStatus === 'holiday'
                              ? 'On Holiday'
                              : `${termInfo.academicYearLabel} · Sem ${termInfo.semesterNumberInYear}`}
                          </StatusLabel>
                          <StatusLabel tone="teal">
                            {yearPlusCount} auto-verified 1 year+
                          </StatusLabel>
                        </div>
                        <p className="opacity-90">
                          {state.cfg.semesterStatus === 'holiday'
                            ? state.cfg.holidayNotice?.trim() ||
                              'All resident accounts stay active during holidays and residents can still submit payments.'
                            : `${state.cfg.start} → ${state.cfg.end} · Semesters cycle in academic years and update 1-Year+ & accounts on rollover.`}
                        </p>
                        {holidayGrace.active && (
                          <p className="opacity-95 pt-0.5 tabular-nums">
                            <strong className="font-semibold">
                              Reservation grace:
                            </strong>{' '}
                            {holidayGrace.isExpired
                              ? `${holidayGrace.graceDays}-day grace expired (${holidayGrace.deadlineDate}) · ${expiredUnreserved.length} unreserved room(s) eligible for release.`
                              : `Day ${holidayGrace.daysElapsed} of ${holidayGrace.graceDays} (${holidayGrace.daysRemaining} day(s) left · deadline ${holidayGrace.deadlineDate}).`}{' '}
                            · Non-refundable fee:{' '}
                            <strong className="font-semibold">
                              {(state.cfg.reservationFeeAmount ?? 0) > 0
                                ? fmtMoney(state.cfg.reservationFeeAmount || 0, cur)
                                : 'Waived'}
                            </strong>
                          </p>
                        )}
                      </>
                    );
                  })()}
                  {state.cfg.rentalAdjustmentNotice?.trim() && (
                    <p className="opacity-90 pt-0.5">
                      <strong className="font-semibold">Rental notice:</strong>{' '}
                      {state.cfg.rentalAdjustmentNotice.trim()}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setSemesterModalMode('edit');
                      setSemesterModalOpen(true);
                    }}
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    Update semester
                  </Button>
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={() => {
                      setSemesterModalMode('rollover');
                      setSemesterModalOpen(true);
                    }}
                  >
                    Roll over semester
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const nextMode =
                        state.cfg.semesterStatus === 'holiday' ? 'active' : 'holiday';
                      const ok = updateState((d) => {
                        d.cfg.semesterStatus = nextMode;
                        if (nextMode === 'holiday') {
                          d.cfg.holidayActivatedAt = today();
                        } else {
                          delete d.cfg.holidayActivatedAt;
                        }
                        d.log.push({
                          t: new Date().toISOString(),
                          m: `Hostel status switched to ${
                            nextMode === 'holiday' ? 'Holiday / Between Semesters' : 'Active Semester'
                          }`,
                          actor: 'Administrator',
                          cat: 'System',
                        });
                      });
                      if (ok) {
                        const gDays = state.cfg.reservationGraceDays ?? 20;
                        notify(
                          nextMode === 'holiday'
                            ? `Holiday status enabled (${gDays}-day room reservation grace started today).`
                            : 'Active semester status restored.',
                          'success'
                        );
                      }
                    }}
                  >
                    {state.cfg.semesterStatus === 'holiday'
                      ? 'Switch to Active Semester'
                      : 'Switch to Holiday Mode'}
                  </Button>
                  <Button
                    variant={pendingCheckoutRequestsCount > 0 ? 'gold' : 'ghost'}
                    size="sm"
                    onClick={() => setTab('inventory')}
                  >
                    Checkout requests ({pendingCheckoutRequestsCount})
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setResFilter('reserved');
                      setTab('residents');
                    }}
                  >
                    Reserved / renewing ({reservedNextSemCount})
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setResFilter('yearplus');
                      setTab('residents');
                    }}
                  >
                    View 1 Year+ ({yearPlusCount})
                  </Button>
                </div>
              </div>
              {/* Alerts row */}
              {(reminders.length > 0 || backupDue || !recon.balanced || expiredUnreserved.length > 0) && (
                <div className="space-y-2">
                  {!recon.balanced && (
                    <div className="rounded-xl border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A23B36] dark:text-[#F49B96]">
                      <span className="font-semibold">
                        Reconciliation alert: ledger discrepancy detected ({fmtMoney(recon.discrepancy, cur)}).
                      </span>
                      <Button variant="danger" size="sm" onClick={() => setTab('accounts')}>
                        Open Reconciliation
                      </Button>
                    </div>
                  )}
                  {expiredUnreserved.length > 0 && (
                    <div className="rounded-xl border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A23B36] dark:text-[#F49B96]">
                      <span>
                        <strong>{expiredUnreserved.length}</strong> resident(s) have not reserved space after the{' '}
                        {holidayGrace.graceDays}-day holiday grace period ({holidayGrace.deadlineDate}). Their rooms can now be released to new applicants.
                      </span>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={async () => {
                          let relCount = 0;
                          const mutate = (d: HostelState) => {
                            const res = releaseExpiredUnreservedRooms(d);
                            relCount = res.releasedCount;
                          };
                          const outcome = updateStateAndSync
                            ? await updateStateAndSync(mutate)
                            : {
                                localOk: updateState(mutate),
                                cloudStatus: 'local_only' as const,
                                message: 'Saved locally.',
                              };
                          if (outcome.localOk) {
                            notify(
                              relCount > 0
                                ? `Released ${relCount} unreserved room(s) back to vacant inventory.`
                                : 'No eligible unreserved rooms to release.',
                              relCount > 0 ? 'success' : 'info'
                            );
                          }
                        }}
                      >
                        Release unreserved rooms ({expiredUnreserved.length})
                      </Button>
                    </div>
                  )}
                  {reminders.length > 0 && (
                    <div className="rounded-xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#7D5E23] dark:text-[#F4C46B]">
                      <span>
                        <b>{reminders.length}</b> rental payment reminder(s) ready to send.
                      </span>
                      <Button
                        variant="gold"
                        size="sm"
                        onClick={() => setRemindersOpen(true)}
                      >
                        Review reminders
                      </Button>
                    </div>
                  )}
                  {backupDue && (
                    <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ui-muted)]">
                      <span>
                        Scheduled backup due ({backupReminderDays}-day cycle).
                        {lastBackupDateStr
                          ? ` Last backup: ${lastBackupDateStr}.`
                          : ' No offline backup downloaded yet.'}
                      </span>
                      <Button variant="secondary" size="sm" onClick={handleDownloadBackup}>
                        <Download className="w-3.5 h-3.5" />
                        Download backup
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Exact 6 Dashboard Cards Order: Pending, Defaulters, Damages, Total Residents, Occupancy, Collections */}
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                <StatCard
                  label="1. Pending payments"
                  value={String(pendingList.length)}
                  meta="Awaiting verification (excluded from income)"
                  tone={pendingList.length > 0 ? 'amber' : 'default'}
                  icon={<Clock className="w-4 h-4" />}
                  onClick={() => {
                    setPaySubTab('pending');
                    setTab('payments');
                  }}
                />
                <StatCard
                  label="2. Defaulters"
                  value={String(defaulters.length)}
                  meta="Overdue instalments or months"
                  tone={defaulters.length > 0 ? 'red' : 'green'}
                  icon={<AlertTriangle className="w-4 h-4" />}
                  onClick={() => setRemindersOpen(true)}
                />
                <StatCard
                  label="3. Outstanding damages"
                  value={fmtMoney(totalDamagesOwed, cur)}
                  meta="Tracked separately from rentals"
                  tone={totalDamagesOwed > 0 ? 'amber' : 'default'}
                  icon={<Wallet className="w-4 h-4" />}
                  onClick={() => setTab('damages')}
                />
                <StatCard
                  label="4. Total residents"
                  value={String(activeResidents.length)}
                  meta={`${pendingRegs.length} registration(s) awaiting approval`}
                  icon={<Users className="w-4 h-4" />}
                  onClick={() => setTab('residents')}
                />
                <StatCard
                  label="5. Room occupancy"
                  value={`${occupiedBeds} / ${totalBeds}`}
                  meta={`${totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0}% occupied today`}
                  icon={<BedDouble className="w-4 h-4" />}
                  onClick={() => setTab('rooms')}
                />
                <StatCard
                  label="6. Rentals collected (month)"
                  value={fmtMoney(collectedThisMonth, cur)}
                  meta="Approved receipts this calendar month"
                  tone="green"
                  icon={<BarChart3 className="w-4 h-4" />}
                  onClick={() => setTab('accounts')}
                />
              </div>

              {/* Separate Quick Actions Bar */}
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)] mb-3">
                  Quick actions
                </h3>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="gold"
                    size="sm"
                    onClick={() => {
                      setSemesterModalMode('edit');
                      setSemesterModalOpen(true);
                    }}
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    Update semester
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setEditingResident(null);
                      setAdmitPrefill(null);
                      setResidentFormOpen(true);
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add resident
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPaymentModal({ purpose: 'rent' })}
                  >
                    Receive rental payment
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setPaymentModal({ purpose: 'advance' })}
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    Record advance rental
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setDamagePresetId(undefined);
                      setDamageModalOpen(true);
                    }}
                  >
                    Add damage charge
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setExpenseModalOpen(true)}
                  >
                    Record expense
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setTab('accounts')}
                  >
                    <Scale className="w-3.5 h-3.5" />
                    Reconciliation
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setTab('reports')}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Reports & registers
                  </Button>
                </div>
              </div>

              <div className="grid lg:grid-cols-12 gap-5">
                {/* Pending submissions preview */}
                <div className="lg:col-span-7 bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                      Pending rental verifications
                    </h3>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPaySubTab('pending');
                        setTab('payments');
                      }}
                    >
                      View all
                    </Button>
                  </div>
                  {pendingList.length === 0 ? (
                    <p className="text-xs text-[var(--ui-muted)] py-6 text-center">
                      No payment submissions awaiting verification.
                    </p>
                  ) : (
                    <div className="divide-y divide-[var(--ui-border)]">
                      {pendingList.slice(0, 5).map((p) => {
                        const s = state.students.find((x) => x.id === p.sid);
                        return (
                          <div
                            key={p.id}
                            className="py-3 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[var(--ui-heading)]">
                                {s?.name || 'Resident'}
                              </div>
                              <div className="text-xs text-[var(--ui-muted)]">
                                {p.date} · {p.method} · {p.ref} · {p.periodLabel}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-sm tabular-nums text-[var(--ui-heading)]">
                                {fmtMoney(p.amt, cur)}
                              </span>
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={approvingPayId === p.id}
                                onClick={() => void approvePendingPayment(p)}
                              >
                                {approvingPayId === p.id ? 'Approving...' : 'Approve'}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Occupancy & resident watch */}
                <div className="lg:col-span-5 bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                      Occupancy snapshot
                    </h3>
                    <Button variant="ghost" size="sm" onClick={() => setTab('rooms')}>
                      Manage
                    </Button>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-[var(--ui-muted)] mb-1.5">
                      <span>{occupiedBeds} occupied</span>
                      <span>{Math.max(0, totalBeds - occupiedBeds)} beds available</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[var(--ui-surface-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--ui-secondary)] transition-all duration-300"
                        style={{
                          width: `${
                            totalBeds > 0
                              ? Math.min(100, (occupiedBeds / totalBeds) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="h-px bg-[var(--ui-border)]" />
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-[var(--ui-muted)] uppercase tracking-wider">
                      Workflow queues
                    </div>
                    {[
                      {
                        label: 'Self-registration approvals',
                        count: pendingRegs.length,
                        onClick: () => setRegsOpen(true),
                      },
                      {
                        label: 'Applications awaiting admission',
                        count: activeApps.length,
                        onClick: () => setAppsOpen(true),
                      },
                      {
                        label: 'Profile change requests',
                        count: openRequests.length,
                        onClick: () => setRequestsOpen(true),
                      },
                    ].map((q) => (
                      <button
                        key={q.label}
                        type="button"
                        onClick={q.onClick}
                        className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--ui-border)] hover:border-[var(--ui-accent)] hover:bg-[var(--ui-surface-subtle)] text-xs transition-colors cursor-pointer"
                      >
                        <span className="text-[var(--ui-ink)] font-medium">{q.label}</span>
                        <StatusLabel tone={q.count > 0 ? 'amber' : 'neutral'}>
                          {q.count}
                        </StatusLabel>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* End-of-Year Awards & Yearly Service Reviews Summary */}
              {(() => {
                const voteCount = (state.awardVotes || []).length;
                const reviewList = state.serviceReviews || [];
                const winnerCount = (state.awardWinners || []).length;
                const activeCats = getEffectiveAwardCategories(state).filter((c) => c.active).length;
                const avgScore =
                  reviewList.length > 0
                    ? (
                        reviewList.reduce((acc, r) => acc + (r.overallScore || 0), 0) /
                        reviewList.length
                      ).toFixed(1)
                    : '—';
                return (
                  <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ui-heading)]">
                          <Trophy className="w-4 h-4 text-amber-500" />
                          End-of-Year Awards &amp; Yearly Service Reviews
                        </span>
                        <StatusLabel tone={state.cfg.awardsEnabled ? 'green' : 'neutral'}>
                          {state.cfg.awardsEnabled ? 'Voting Open' : 'Voting Closed'}
                        </StatusLabel>
                        <StatusLabel tone={state.cfg.serviceReviewsEnabled ? 'teal' : 'neutral'}>
                          {state.cfg.serviceReviewsEnabled ? 'Reviews Open' : 'Reviews Closed'}
                        </StatusLabel>
                      </div>
                      <p className="text-xs text-[var(--ui-muted)]">
                        <b>{voteCount}</b> vote{voteCount === 1 ? '' : 's'} cast across{' '}
                        <b>{activeCats}</b> active categories · <b>{winnerCount}</b> winner
                        {winnerCount === 1 ? '' : 's'}{' '}
                        {winnerCount > 0
                          ? state.cfg.winnersPublished
                            ? 'released'
                            : 'prepared (on hold)'
                          : 'published'}{' '}
                        · <b>{reviewList.length}</b>{' '}
                        service review{reviewList.length === 1 ? '' : 's'} (Avg rating:{' '}
                        <b>{avgScore}{avgScore !== '—' ? ' / 5' : ''}</b>)
                      </p>
                    </div>
                    <Button variant="secondary" size="sm" onClick={() => setTab('awards')}>
                      <Trophy className="w-3.5 h-3.5 text-amber-500" />
                      Open Awards &amp; Reviews
                    </Button>
                  </div>
                );
              })()}

              {state.students.length === 0 && (
                <EmptyState
                  title="Welcome to TENACITY Hostel"
                  description="Add your first resident rental agreement, or load balanced sample data to explore dashboards, receipts, damages, and reconciliation."
                  action={
                    <div className="flex flex-wrap gap-2 justify-center">
                      <Button
                        variant="primary"
                        onClick={() => {
                          setEditingResident(null);
                          setResidentFormOpen(true);
                        }}
                      >
                        <Plus className="w-4 h-4" />
                        Add first resident
                      </Button>
                      <Button variant="secondary" onClick={onLoadSample}>
                        Load sample data
                      </Button>
                    </div>
                  }
                />
              )}
            </div>
          )}

          {/* ---------------- RESIDENTS TAB ---------------- */}
          {tab === 'residents' && (
            <div className="space-y-4 animate-view-in">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setRemindersOpen(true)}
                  >
                    Defaulter reminders ({defaulters.length})
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setRegsOpen(true)}
                  >
                    Registrations ({pendingRegs.length})
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setAppsOpen(true)}
                  >
                    Applications ({activeApps.length})
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setRequestsOpen(true)}
                  >
                    Change requests ({openRequests.length})
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={openYearAdvanceModal}
                  >
                    Advance academic years
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSemesterModalMode('rollover');
                      setSemesterModalOpen(true);
                    }}
                  >
                    Roll over semester
                  </Button>
                </div>
              </div>

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]">
                    {(
                      [
                        ['all', 'Active'],
                        ['reserved', `Reserved (${reservedNextSemCount})`],
                        ['yearplus', `1 Year+ (${yearPlusCount})`],
                        ['defaulter', 'Defaulters'],
                        ['part', 'Part paid'],
                        ['paid', 'Paid up'],
                        ['former', 'Former'],
                      ] as const
                    ).map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setResFilter(k)}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                          resFilter === k
                            ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs'
                            : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-[var(--ui-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, room, TNC ID..."
                      className={`${inputCls} pl-9`}
                    />
                  </div>
                </div>

                {filteredResidents.length === 0 ? (
                  <p className="text-xs text-[var(--ui-muted)] py-8 text-center">
                    No residents match this view.
                  </p>
                ) : (
                  <>
                    {/* Mobile card list for Residents */}
                    <div className="md:hidden divide-y divide-[var(--ui-border)] border-t border-[var(--ui-border)]">
                      {filteredResidents.map(({ s, fin, stay }) => {
                        const room = state.rooms.find((r) => r.id === s.room);
                        return (
                          <button
                            key={`${s.id}-m`}
                            type="button"
                            onClick={() => setSelectedResidentId(s.id)}
                            className="w-full text-left p-4 hover:bg-[var(--ui-surface-subtle)] active:bg-[var(--ui-surface-subtle)] transition-colors cursor-pointer space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <ProfileAvatar photo={s.photo} name={s.name} size="sm" />
                                <div className="min-w-0">
                                  <div className="font-semibold text-sm text-[var(--ui-heading)] truncate">
                                    {s.name}
                                  </div>
                                  <div className="text-[11px] text-[var(--ui-muted)] truncate">
                                    {s.un} · {room?.name || 'No room'} · {PLAN_SHORT[s.plan]}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <StatusLabel
                                  tone={
                                    fin.status === 'Defaulter'
                                      ? 'red'
                                      : fin.status === 'Paid up' || fin.status === 'Credit'
                                        ? 'green'
                                        : fin.status === 'Former'
                                          ? 'neutral'
                                          : 'amber'
                                  }
                                >
                                  {fin.status}
                                </StatusLabel>
                                <ChevronRight className="w-4 h-4 text-[var(--ui-muted)]" />
                              </div>
                            </div>
                            <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--ui-surface-subtle)] px-3 py-2 text-[11px]">
                              <div>
                                <div className="text-[var(--ui-muted)]">Received</div>
                                <div className="font-mono font-semibold tabular-nums text-[#226B4C] dark:text-[#7AD3A8]">
                                  {fmtMoney(fin.totalReceived, cur)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[var(--ui-muted)]">
                                  {fin.creditBalance > 0 ? 'Credit' : 'Balance'}
                                </div>
                                <div className="font-mono font-semibold tabular-nums text-[var(--ui-heading)]">
                                  {fin.creditBalance > 0
                                    ? fmtMoney(fin.creditBalance, cur)
                                    : fmtMoney(fin.outstandingBalance, cur)}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-[var(--ui-muted)]">Damages</div>
                                <div className="font-mono font-semibold tabular-nums text-[#9A631A] dark:text-[#F4C46B]">
                                  {fin.damageOutstanding > 0
                                    ? fmtMoney(fin.damageOutstanding, cur)
                                    : '—'}
                                </div>
                              </div>
                            </div>
                            {(stay.semestersStayed >= 2 || s.ren?.st || s.yearConfirmationPending) && (
                              <div className="flex flex-wrap gap-1.5">
                                {stay.semestersStayed >= 2 && (
                                  <StatusLabel tone="teal">
                                    1 yr+ ({stay.semestersStayed} sems)
                                  </StatusLabel>
                                )}
                                {s.ren?.st === 'Space reserved' || s.ren?.st === 'Renewal approved' ? (
                                  <StatusLabel tone="green">Space reserved</StatusLabel>
                                ) : s.ren?.st === 'Reservation fee pending verification' ? (
                                  <StatusLabel tone="amber">Res. fee pending</StatusLabel>
                                ) : s.ren?.st === 'Space reservation requested' || s.ren?.st === 'Renewal requested' ? (
                                  <StatusLabel tone="amber">Reservation req.</StatusLabel>
                                ) : s.ren?.st === 'Grace expired - room released' ? (
                                  <StatusLabel tone="red">Grace expired</StatusLabel>
                                ) : s.ren?.st === 'Leaving' ? (
                                  <StatusLabel tone="neutral">Leaving</StatusLabel>
                                ) : null}
                                {s.yearConfirmationPending && (
                                  <StatusLabel tone="amber">Year confirm pending</StatusLabel>
                                )}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Desktop table for Residents */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-xs min-w-[740px]">
                        <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-y border-[var(--ui-border)]">
                          <tr>
                            <th className="text-left px-3 py-2.5 font-medium">Resident</th>
                            <th className="text-left px-3 py-2.5 font-medium">Room</th>
                            <th className="text-left px-3 py-2.5 font-medium">Rental plan</th>
                            <th className="text-right px-3 py-2.5 font-medium">Received</th>
                            <th className="text-right px-3 py-2.5 font-medium">Rental bal.</th>
                            <th className="text-right px-3 py-2.5 font-medium">Damages</th>
                            <th className="text-left px-3 py-2.5 font-medium">Status</th>
                            <th className="text-right px-3 py-2.5 font-medium"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--ui-border)]">
                          {filteredResidents.map(({ s, fin, stay }) => {
                            const room = state.rooms.find((r) => r.id === s.room);
                            return (
                              <tr
                                key={s.id}
                                onClick={() => setSelectedResidentId(s.id)}
                                className="hover:bg-[var(--ui-surface-subtle)] transition-colors cursor-pointer"
                              >
                                <td className="px-3 py-3">
                                  <div className="flex items-center gap-2.5">
                                    <ProfileAvatar photo={s.photo} name={s.name} size="sm" />
                                    <div>
                                      <div className="font-semibold text-[var(--ui-heading)] flex flex-wrap items-center gap-1.5">
                                        <span>{s.name}</span>
                                        {stay.semestersStayed >= 2 && (
                                          <StatusLabel tone="teal">
                                            1 yr+ ({stay.semestersStayed} sems)
                                          </StatusLabel>
                                        )}
                                        {s.ren?.st === 'Space reserved' || s.ren?.st === 'Renewal approved' ? (
                                          <StatusLabel tone="green">Space reserved</StatusLabel>
                                        ) : s.ren?.st === 'Reservation fee pending verification' ? (
                                          <StatusLabel tone="amber">Res. fee pending</StatusLabel>
                                        ) : s.ren?.st === 'Space reservation requested' || s.ren?.st === 'Renewal requested' ? (
                                          <StatusLabel tone="amber">Reservation req.</StatusLabel>
                                        ) : s.ren?.st === 'Grace expired - room released' ? (
                                          <StatusLabel tone="red">Grace expired</StatusLabel>
                                        ) : s.ren?.st === 'Leaving' ? (
                                          <StatusLabel tone="neutral">Leaving</StatusLabel>
                                        ) : null}
                                        {s.yearConfirmationPending && (
                                          <StatusLabel tone="amber">Year confirm pending</StatusLabel>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-[var(--ui-muted)] font-mono">
                                        {s.un} · {s.phone || 'no phone'}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-3">{room?.name || '—'}</td>
                                <td className="px-3 py-3 text-[var(--ui-muted)]">
                                  {PLAN_SHORT[s.plan]}
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums text-[#226B4C] dark:text-[#7AD3A8] font-medium">
                                  {fmtMoney(fin.totalReceived, cur)}
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-[var(--ui-heading)]">
                                  {fin.creditBalance > 0
                                    ? `${fmtMoney(fin.creditBalance, cur)} Cr`
                                    : fmtMoney(fin.outstandingBalance, cur)}
                                </td>
                                <td className="px-3 py-3 text-right font-mono tabular-nums text-[#9A631A] dark:text-[#F4C46B]">
                                  {fin.damageOutstanding > 0
                                    ? fmtMoney(fin.damageOutstanding, cur)
                                    : '—'}
                                </td>
                                <td className="px-3 py-3">
                                  <StatusLabel
                                    tone={
                                      fin.status === 'Defaulter'
                                        ? 'red'
                                        : fin.status === 'Paid up' ||
                                            fin.status === 'Credit'
                                          ? 'green'
                                          : fin.status === 'Former'
                                            ? 'neutral'
                                            : 'amber'
                                    }
                                  >
                                    {fin.status}
                                  </StatusLabel>
                                </td>
                                <td className="px-3 py-3 text-right">
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedResidentId(s.id);
                                    }}
                                  >
                                    Manage
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ---------------- PAYMENTS TAB ---------------- */}
          {tab === 'payments' && (
            <div className="space-y-4 animate-view-in">
              {/* Separate clearly labelled payment buttons */}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setPaymentModal({ purpose: 'rent' })}
                >
                  Receive rental payment
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPaymentModal({ purpose: 'advance' })}
                >
                  Record advance rental
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPaymentModal({ purpose: 'reservation' })}
                >
                  Receive reservation fee
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPaymentModal({ purpose: 'damage' })}
                >
                  Pay damage charge
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPaymentModal({ purpose: 'refund' })}
                >
                  Record refund
                </Button>
              </div>

              <div className="flex gap-1 p-1 rounded-xl bg-[var(--ui-surface)] border border-[var(--ui-border)] w-fit">
                {(
                  [
                    ['pending', `Pending (${pendingList.length})`],
                    ['approved', `Approved (${state.pays.filter((p) => !p.rev).length})`],
                    ['rejected', `Rejected (${rejectedList.length})`],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setPaySubTab(k)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      paySubTab === k
                        ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                        : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {paySubTab === 'pending' && (
                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
                  {pendingList.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[var(--ui-muted)]">
                      No pending payments awaiting approval.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--ui-border)]">
                      {pendingList.map((p) => {
                        const s = state.students.find((x) => x.id === p.sid);
                        return (
                          <div
                            key={p.id}
                            className="p-4 flex flex-wrap items-center justify-between gap-4"
                          >
                            <div>
                              <div className="text-sm font-semibold text-[var(--ui-heading)]">
                                {s?.name || 'Resident'}{' '}
                                <span className="font-mono text-xs text-[var(--ui-muted)] font-normal">
                                  · {p.ref}
                                </span>
                              </div>
                              <div className="text-xs text-[var(--ui-muted)] mt-0.5">
                                {p.date} · {p.method} ·{' '}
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
                              <span className="font-mono font-bold text-base tabular-nums text-[var(--ui-heading)] mr-2">
                                {fmtMoney(p.amt, cur)}
                              </span>
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={approvingPayId === p.id}
                                onClick={() => void approvePendingPayment(p)}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {approvingPayId === p.id ? 'Approving...' : 'Approve'}
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                onClick={() => {
                                  setRejectTarget(p);
                                  setRejectReason('');
                                }}
                              >
                                Reject
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {paySubTab === 'approved' && (
                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl overflow-hidden">
                  {/* Mobile cards for Approved payments */}
                  <div className="md:hidden divide-y divide-[var(--ui-border)]">
                    {state.pays.length === 0 ? (
                      <div className="p-8 text-center text-xs text-[var(--ui-muted)]">
                        No approved payments yet.
                      </div>
                    ) : (
                      [...state.pays]
                        .sort((a, b) => b.date.localeCompare(a.date))
                        .map((p) => {
                          const s = state.students.find((x) => x.id === p.sid);
                          return (
                            <div
                              key={`${p.id}-m`}
                              className={`p-4 space-y-2.5 ${p.rev ? 'bg-[var(--ui-surface-subtle)] opacity-70' : ''}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-[var(--ui-heading)] truncate">
                                    {s?.name || '?'}
                                  </div>
                                  <div className="text-xs text-[var(--ui-muted)] truncate mt-0.5">
                                    <span className="font-mono font-medium">{p.rc}</span> · {p.date}
                                  </div>
                                </div>
                                <div
                                  className={`font-mono font-bold text-sm tabular-nums shrink-0 ${
                                    p.rev
                                      ? 'line-through text-[var(--ui-muted)]'
                                      : 'text-[#226B4C] dark:text-[#7AD3A8]'
                                  }`}
                                >
                                  {fmtMoney(p.amt, cur)}
                                </div>
                              </div>
                              <div className="text-xs text-[var(--ui-muted)]">
                                {p.type === 'damage'
                                  ? 'Damage'
                                  : p.type === 'advance'
                                    ? 'Advance rental'
                                    : p.type === 'reservation'
                                      ? 'Reservation fee (non-refundable)'
                                      : p.type === 'refund'
                                        ? 'Refund'
                                        : 'Rental'}{' '}
                                · {p.periodLabel}
                                {p.rev ? ` (Reversed: ${p.rev.why})` : ''}
                              </div>
                              <div className="flex items-center justify-end gap-2 pt-1">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setReceiptPayment(p)}
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  Receipt
                                </Button>
                                {!p.rev && (
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    onClick={() => setReverseTarget(p)}
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    Reverse
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })
                    )}
                  </div>

                  {/* Desktop table for Approved payments */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-xs min-w-[680px]">
                      <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                        <tr>
                          <th className="text-left px-4 py-2.5 font-medium">Receipt</th>
                          <th className="text-left px-4 py-2.5 font-medium">Date</th>
                          <th className="text-left px-4 py-2.5 font-medium">Resident</th>
                          <th className="text-left px-4 py-2.5 font-medium">Purpose / Period</th>
                          <th className="text-right px-4 py-2.5 font-medium">Amount</th>
                          <th className="text-right px-4 py-2.5 font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ui-border)]">
                        {[...state.pays]
                          .sort((a, b) => b.date.localeCompare(a.date))
                          .map((p) => {
                            const s = state.students.find((x) => x.id === p.sid);
                            return (
                              <tr
                                key={p.id}
                                className={
                                  p.rev
                                    ? 'bg-[var(--ui-surface-subtle)] opacity-65'
                                    : 'hover:bg-[var(--ui-surface-subtle)]'
                                }
                              >
                                <td className="px-4 py-2.5 font-mono font-semibold text-[var(--ui-heading)]">
                                  {p.rc}
                                </td>
                                <td className="px-4 py-2.5 tabular-nums">{p.date}</td>
                                <td className="px-4 py-2.5 font-medium">{s?.name || '?'}</td>
                                <td className="px-4 py-2.5 text-[var(--ui-muted)]">
                                  {p.type === 'damage'
                                    ? 'Damage'
                                    : p.type === 'advance'
                                      ? 'Advance rental'
                                      : p.type === 'reservation'
                                        ? 'Reservation fee (non-refundable)'
                                        : p.type === 'refund'
                                          ? 'Refund'
                                          : 'Rental'}{' '}
                                  · {p.periodLabel}
                                  {p.rev ? ` (Reversed: ${p.rev.why})` : ''}
                                </td>
                                <td
                                  className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                                    p.rev
                                      ? 'line-through text-[var(--ui-muted)]'
                                      : 'text-[#226B4C] dark:text-[#7AD3A8]'
                                  }`}
                                >
                                  {fmtMoney(p.amt, cur)}
                                </td>
                                <td className="px-4 py-2.5 text-right">
                                  <div className="inline-flex gap-1.5">
                                    <Button
                                      variant="secondary"
                                      size="sm"
                                      onClick={() => setReceiptPayment(p)}
                                    >
                                      <Printer className="w-3.5 h-3.5" />
                                      Receipt
                                    </Button>
                                    {!p.rev && (
                                      <Button
                                        variant="danger"
                                        size="sm"
                                        onClick={() => setReverseTarget(p)}
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                      </Button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {paySubTab === 'rejected' && (
                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl divide-y divide-[var(--ui-border)]">
                  {rejectedList.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[var(--ui-muted)]">
                      No rejected submissions.
                    </div>
                  ) : (
                    rejectedList.map((p) => {
                      const s = state.students.find((x) => x.id === p.sid);
                      return (
                        <div key={p.id} className="p-4 flex justify-between gap-3">
                          <div>
                            <div className="text-sm font-semibold text-[var(--ui-heading)]">
                              {s?.name || 'Resident'} · {fmtMoney(p.amt, cur)}
                            </div>
                            <div className="text-xs text-[var(--ui-muted)]">
                              {p.date} · {p.ref} · Rejected: {p.rejectReason}
                            </div>
                          </div>
                          <StatusLabel tone="red">Rejected</StatusLabel>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {/* ---------------- ROOMS & RENTAL RATES TAB ---------------- */}
          {tab === 'rooms' && (
            <div className="space-y-5 animate-view-in">
              {/* Rental Rate Configuration */}
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                      Standard rental rate configuration
                    </h3>
                    <p className="text-xs text-[var(--ui-muted)]">
                      Configure rental rates before admitting residents. Changing rates preserves existing agreements.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSemesterModalMode('edit');
                      setSemesterModalOpen(true);
                    }}
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    Update semester &amp; message
                  </Button>
                </div>
                <div className="grid sm:grid-cols-4 gap-3 items-end">
                  <Field label={`Single room semester (${cur})`}>
                    <input
                      type="number"
                      value={rateS}
                      onChange={(e) => setRateS(e.target.value)}
                      className={`${inputCls} tabular-nums`}
                    />
                  </Field>
                  <Field label={`Shared bed semester (${cur})`}>
                    <input
                      type="number"
                      value={rateD}
                      onChange={(e) => setRateD(e.target.value)}
                      className={`${inputCls} tabular-nums`}
                    />
                  </Field>
                  <Field label={`Strictly monthly rate (${cur})`}>
                    <input
                      type="number"
                      value={rateM}
                      onChange={(e) => setRateM(e.target.value)}
                      className={`${inputCls} tabular-nums`}
                    />
                  </Field>
                  <Button variant="primary" onClick={handleSaveRates}>
                    Save rental rates
                  </Button>
                </div>
              </div>

              {expiredUnreserved.length > 0 && (
                <div className="rounded-xl border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#A23B36] dark:text-[#F49B96]">
                  <div>
                    <div className="font-semibold text-sm">
                      {expiredUnreserved.length} unreserved room(s) past {holidayGrace.graceDays}-day holiday grace
                    </div>
                    <p className="opacity-90 mt-0.5">
                      Grace ended {holidayGrace.deadlineDate}: {expiredUnreserved.map((r) => r.name).join(', ')}.
                    </p>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={async () => {
                      let relCount = 0;
                      const mutate = (d: HostelState) => {
                        const res = releaseExpiredUnreservedRooms(d);
                        relCount = res.releasedCount;
                      };
                      const outcome = updateStateAndSync
                        ? await updateStateAndSync(mutate)
                        : {
                            localOk: updateState(mutate),
                            cloudStatus: 'local_only' as const,
                            message: 'Saved locally.',
                          };
                      if (outcome.localOk) {
                        notify(
                          relCount > 0
                            ? `Released ${relCount} unreserved room(s) for allocation.`
                            : 'No eligible rooms to release.',
                          relCount > 0 ? 'success' : 'info'
                        );
                      }
                    }}
                  >
                    Release expired rooms ({expiredUnreserved.length})
                  </Button>
                </div>
              )}

              {/* Room Occupancy Register */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <label className="text-xs font-medium text-[var(--ui-muted)]">
                    Occupancy on date:
                  </label>
                  <input
                    type="date"
                    value={roomDate}
                    onChange={(e) => setRoomDate(e.target.value || today())}
                    className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] px-3 py-1.5 text-xs"
                  />
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setEditingRoom(null);
                    setRoomModalOpen(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add room
                </Button>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {state.rooms.map((r) => {
                  const occ = getRoomOccupantsOnDate(state, r.id, roomDate);
                  const st =
                    occ.length === 0
                      ? 'Vacant'
                      : occ.length >= r.cap
                        ? 'Full'
                        : 'Partially occupied';
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setEditingRoom(r);
                        setRoomModalOpen(true);
                      }}
                      className="bg-[var(--ui-surface)] border border-[var(--ui-border)] hover:border-[var(--ui-accent)] rounded-xl p-4 text-left space-y-3 transition-all cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-display font-semibold text-sm text-[var(--ui-heading)]">
                            {r.name}
                          </div>
                          <div className="text-xs text-[var(--ui-muted)]">{r.type} room</div>
                        </div>
                        <StatusLabel
                          tone={
                            st === 'Full'
                              ? 'red'
                              : st === 'Vacant'
                                ? 'green'
                                : 'amber'
                          }
                        >
                          {st}
                        </StatusLabel>
                      </div>
                      <div className="text-xl font-bold font-mono tabular-nums text-[var(--ui-heading)]">
                        {occ.length} / {r.cap}
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--ui-surface-subtle)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--ui-secondary)]"
                          style={{
                            width: `${Math.min(100, (occ.length / r.cap) * 100)}%`,
                          }}
                        />
                      </div>
                      <div className="text-xs text-[var(--ui-muted)] truncate">
                        {occ.length === 0
                          ? 'Empty'
                          : occ
                              .map((o) =>
                                o.kind === 'Short stay'
                                  ? `${o.name} (short stay)`
                                  : o.name
                              )
                              .join(', ')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ---------------- DAMAGES TAB ---------------- */}
          {tab === 'damages' && (
            <div className="space-y-4 animate-view-in">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[var(--ui-muted)]">
                  Damage charges are billed and collected separately from accommodation rentals.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setDamagePresetId(undefined);
                    setDamageModalOpen(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add damage charge
                </Button>
              </div>
              {state.dmg.length === 0 ? (
                <EmptyState
                  title="No damage charges recorded"
                  description="Record property damage here. Residents will receive a separate warning notification on sign-in."
                />
              ) : (
                <div className="grid md:grid-cols-2 gap-4">
                  {state.students
                    .filter((s) => state.dmg.some((d) => d.sid === s.id))
                    .map((s) => {
                      const fin = getResidentFinancials(state, s);
                      const list = state.dmg.filter((d) => d.sid === s.id);
                      return (
                        <div
                          key={s.id}
                          className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ProfileAvatar photo={s.photo} name={s.name} size="sm" />
                              <div className="min-w-0">
                                <div className="font-semibold text-sm text-[var(--ui-heading)] truncate">
                                  {s.name}
                                </div>
                                <div className="text-xs text-[var(--ui-muted)] font-mono">
                                  {s.un}
                                </div>
                              </div>
                            </div>
                            <StatusLabel
                              tone={fin.damageOutstanding > 0 ? 'amber' : 'green'}
                            >
                              {fin.damageOutstanding > 0
                                ? `Owes ${fmtMoney(fin.damageOutstanding, cur)}`
                                : 'Cleared'}
                            </StatusLabel>
                          </div>
                          <div className="divide-y divide-[var(--ui-border)] text-xs">
                            {list.map((d) => (
                              <div
                                key={d.id}
                                className="py-2 flex justify-between gap-2"
                              >
                                <span>
                                  <b>{d.desc}</b> · {d.date}
                                </span>
                                <span className="font-mono font-semibold tabular-nums">
                                  {fmtMoney(d.amt, cur)}
                                </span>
                              </div>
                            ))}
                          </div>
                          <div className="flex gap-2">
                            {fin.damageOutstanding > 0 && (
                              <Button
                                variant="primary"
                                size="sm"
                                onClick={() =>
                                  setPaymentModal({
                                    purpose: 'damage',
                                    residentId: s.id,
                                  })
                                }
                              >
                                Pay damage charge
                              </Button>
                            )}
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setSelectedResidentId(s.id)}
                            >
                              Open account
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* ---------------- INVENTORY & ASSETS TAB ---------------- */}
          {tab === 'inventory' && (
            <InventoryAssetsView
              state={state}
              updateState={updateState}
              updateStateAndSync={updateStateAndSync}
              notify={notify}
              autoOpenCheckoutResidentId={autoOpenCheckoutResidentId}
              onAutoOpenCheckoutHandled={() => setAutoOpenCheckoutResidentId(null)}
              onReferToDamage={(rid, desc, evidence) => {
                setDamagePresetId(rid);
                setDamagePresetDesc(desc);
                setDamagePresetEvidence(evidence);
                setDamageModalOpen(true);
              }}
            />
          )}

          {/* ---------------- ACCOUNTS TAB ---------------- */}
          {tab === 'accounts' && (
            <AccountsView
              state={state}
              updateState={updateState}
              notify={notify}
              onAddExpense={() => setExpenseModalOpen(true)}
              onAddStay={() => setStayModalOpen(true)}
              onCheckoutStay={(stay) => setCheckoutStay(stay)}
            />
          )}

          {/* ---------------- REPORTS TAB ---------------- */}
          {tab === 'reports' && (
            <ReportsView
              state={state}
              notify={notify}
              onOpenResident={(r) => setSelectedResidentId(r.id)}
              onOpenReceipt={(p) => setReceiptPayment(p)}
            />
          )}

          {/* ---------------- CALENDAR & EVENTS TAB ---------------- */}
          {tab === 'calendar' && (
            <CalendarEventsView
              state={state}
              updateState={updateState}
              notify={notify}
            />
          )}

          {/* ---------------- AWARDS & FEEDBACK TAB ---------------- */}
          {tab === 'awards' && (
            <EndOfYearAwardsView
              state={state}
              updateState={updateState}
              notify={notify}
              onPullCloud={onPullCloud}
            />
          )}

          {/* ---------------- NOTICEBOARD & MARKETPLACE TAB ---------------- */}
          {tab === 'noticeboard' && (
            <NoticeboardView
              role="admin"
              state={state}
              cloudLinked={Boolean(cloudEmail && cloudIsAdmin)}
              cloudUid={cloudUid}
              updateState={updateState}
              updateStateAndSync={updateStateAndSync}
              notify={notify}
              onPendingCountChange={setNoticeboardPendingCount}
            />
          )}

          {/* ---------------- STAFF PORTALS & GATE SCANNER TAB ---------------- */}
          {tab === 'staff' && (
            <AdminStaffManager
              state={state}
              cloudLinked={Boolean(cloudEmail && cloudIsAdmin)}
              cloudUid={cloudUid || undefined}
              updateState={updateState}
              updateStateAndSync={updateStateAndSync}
              notify={notify}
              initialGatePassCode={initialGatePassCode || undefined}
            />
          )}

          {/* ---------------- SHOWCASE & REFERRALS TAB ---------------- */}
          {tab === 'showcase' && (
            <AdminShowcaseManager
              state={state}
              cloudLinked={Boolean(cloudEmail && cloudIsAdmin)}
              updateState={updateState}
              updateStateAndSync={updateStateAndSync}
              notify={notify}
              onPreviewShowcase={() => setPreviewShowcaseOpen(true)}
              onPendingBookingsChange={setPendingBookingsCount}
              onAdmitFromBooking={(bk, referrer) => {
                setEditingResident(null);
                setAdmitPrefill({
                  aid: bk.id,
                  name: bk.name,
                  phone: bk.phone,
                  email: bk.email,
                  cat: bk.cat,
                  extra: {
                    referredByCode: bk.referralCode,
                    referredBySid: referrer?.id,
                  },
                });
                setResidentFormOpen(true);
              }}
            />
          )}

          {/* ---------------- PORTAL INBOX TAB ---------------- */}
          {tab === 'notifications' && (
            <NotificationsPanel
              role="admin"
              notifications={adminNotifications}
              messages={state.portalMessages || []}
              students={state.students}
              onSendMessage={handleAdminSendPortalMessage}
              onMarkMessageRead={handleAdminMarkMessageRead}
              onDeleteMessage={handleAdminDeleteMessage}
              prefs={notifPrefs}
              prefsScopeKey="admin"
              onUpdatePrefs={setNotifPrefs}
              onMarkRead={(id) => {
                updateState((d) => {
                  const target = (d.notifications || []).find((x) => x.id === id);
                  if (target) target.read = true;
                });
              }}
              onMarkAllRead={() => {
                updateState((d) => {
                  (d.notifications || []).forEach((x) => {
                    if (x.recipientRole === 'admin') x.read = true;
                  });
                });
              }}
              onDeleteNotification={(id) => {
                updateState((d) => {
                  d.notifications = (d.notifications || []).filter((x) => x.id !== id);
                });
              }}
              onClearRead={() => {
                updateState((d) => {
                  d.notifications = (d.notifications || []).filter(
                    (x) => !(x.recipientRole === 'admin' && x.read)
                  );
                });
              }}
              onNavigateTab={(targetTab) => setTab(targetTab as AdminTab)}
              onRefreshNotifications={() => {
                triggerAdminNotificationCheck();
                notify('Checked for new alerts.', 'info');
              }}
              notify={notify}
            />
          )}

          {/* ---------------- GREETINGS TAB ---------------- */}
          {tab === 'greetings' && (
            <GreetingManagerView
              state={state}
              updateState={updateState}
              notify={notify}
            />
          )}

          {/* ---------------- CUSTOMIZE TAB ---------------- */}
          {tab === 'customize' && (
            <CustomizationPanel
              role="admin"
              displayName={adminDisplayName}
              subtitle={cloudEmail || 'Administrator portal'}
              initialPhoto={state.cfg.adminPhoto || ''}
              initialTheme={state.cfg.adminTheme}
              onPreviewTheme={onPreviewTheme}
              onRevertPreview={onRevertThemePreview}
              onSave={async ({ name, photo, theme }) => {
                const mutator = (d: HostelState) => {
                  if (name) d.cfg.adminName = name;
                  d.cfg.adminPhoto = photo;
                  d.cfg.adminTheme = theme;
                };
                if (updateStateAndSync) {
                  const res = await updateStateAndSync(mutator);
                  if (res.localOk) {
                    notify(
                      res.cloudStatus === 'synced'
                        ? 'Admin appearance & photo saved to cloud.'
                        : res.message,
                      res.cloudStatus === 'synced' ? 'success' : 'info'
                    );
                  }
                  return res;
                }
                const ok = updateState(mutator);
                if (ok) notify('Admin appearance & photo saved.', 'success');
                return {
                  localOk: ok,
                  cloudStatus: ok ? 'local_only' : 'error',
                  message: ok ? 'Saved locally.' : 'Could not save changes.',
                };
              }}
            />
          )}

          {/* ---------------- SETTINGS TAB (includes Greetings & Appearance sub-tabs) ---------------- */}
          {tab === 'settings' && (
            <SettingsPanel
              state={state}
              updateState={updateState}
              onReplaceState={onReplaceState}
              onOpenAudit={() => setAuditOpen(true)}
              onOpenLoadSample={() => setConfirmSampleOpen(true)}
              onOpenClearAll={() => setConfirmClearOpen(true)}
              onOpenSlidesManager={() => setSlidesModalOpen(true)}
              onOpenSemesterManager={() => setSemesterModalOpen(true)}
              onSaveSlides={async (nextSlides) => {
                const mutate = (d: HostelState) => {
                  d.slides = nextSlides;
                  d.log.push({
                    t: new Date().toISOString(),
                    m: `Home slideshow updated (${nextSlides.filter((s) => s.active).length} active slides)`,
                    actor: 'Administrator',
                    cat: 'System',
                  });
                };
                if (updateStateAndSync) {
                  return await updateStateAndSync(mutate);
                }
                const ok = updateState(mutate);
                return {
                  localOk: ok,
                  cloudStatus: ok ? 'local_only' : 'error',
                  message: ok ? 'Saved on this device only.' : 'Could not save slides.',
                };
              }}
              notify={notify}
              syncState={syncState}
              cloudEmail={cloudEmail}
              cloudIsAdmin={cloudIsAdmin}
              lastCloudSync={lastCloudSync}
              pendingSyncCount={pendingSyncCount}
              conflictCount={conflictCount}
              onGoogleSignIn={onGoogleSignIn}
              onPushCloud={onPushCloud}
              onPullCloud={onPullCloud}
              onRetrySync={onRetrySync}
              onOpenConflicts={onOpenConflicts}
              sampleSummary={sampleSummary}
              onOpenSampleResident={handleOpenSamplePortal}
              onChangeSampleScenario={handleChangeSampleScenario}
              onResetSampleResident={handleResetSampleSandbox}
              onApproveSamplePending={handleApproveSamplePending}
              activeSection={settingsSection}
              onSectionChange={setSettingsSection}
              greetingsContent={
                <GreetingManagerView
                  state={state}
                  updateState={updateState}
                  notify={notify}
                />
              }
              customizeContent={
                <CustomizationPanel
                  role="admin"
                  displayName={adminDisplayName}
                  subtitle={cloudEmail || 'Administrator portal'}
                  initialPhoto={state.cfg.adminPhoto || ''}
                  initialTheme={state.cfg.adminTheme}
                  onPreviewTheme={onPreviewTheme}
                  onRevertPreview={onRevertThemePreview}
                  onSave={async ({ name, photo, theme }) => {
                    const mutator = (d: HostelState) => {
                      if (name) d.cfg.adminName = name;
                      d.cfg.adminPhoto = photo;
                      d.cfg.adminTheme = theme;
                    };
                    if (updateStateAndSync) {
                      const res = await updateStateAndSync(mutator);
                      if (res.localOk) {
                        notify(
                          res.cloudStatus === 'synced'
                            ? 'Admin appearance & photo saved to cloud.'
                            : res.message,
                          res.cloudStatus === 'synced' ? 'success' : 'info'
                        );
                      }
                      return res;
                    }
                    const ok = updateState(mutator);
                    if (ok) notify('Admin appearance & photo saved.', 'success');
                    return {
                      localOk: ok,
                      cloudStatus: ok ? 'local_only' : 'error',
                      message: ok ? 'Saved locally.' : 'Could not save changes.',
                    };
                  }}
                />
              }
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (pill-highlighted active icon dock matching reference) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--ui-surface)] border-t border-[var(--ui-border)] shadow-[0_-6px_24px_-16px_rgba(16,63,61,0.3)] grid grid-cols-5 h-[68px] px-2 pb-[env(safe-area-inset-bottom)] no-print">
        {(
          [
            ['overview', 'Home', <LayoutDashboard key="o" className="w-[18px] h-[18px]" />],
            ['residents', 'Residents', <Users key="r" className="w-[18px] h-[18px]" />],
            ['payments', 'Payments', <ArrowLeftRight key="p" className="w-[18px] h-[18px]" />],
            ['inventory', 'Checkout', <DoorOpen key="i" className="w-[18px] h-[18px]" />],
            ['accounts', 'Accounts', <BarChart3 key="a" className="w-[18px] h-[18px]" />],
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

      {/* Modals */}
      <ResidentFormModal
        open={residentFormOpen}
        onClose={() => {
          setResidentFormOpen(false);
          setEditingResident(null);
          setAdmitPrefill(null);
        }}
        state={state}
        updateState={updateState}
        notify={notify}
        editing={editingResident}
        prefill={admitPrefill}
        onCreated={(res, tmp, actCode) =>
          setCredModal({ resident: res, tempPw: tmp, activationCode: actCode })
        }
      />

      <CredentialsModal
        open={Boolean(credModal)}
        onClose={() => setCredModal(null)}
        state={state}
        resident={credModal?.resident || null}
        tempPassword={credModal?.tempPw || ''}
        activationCode={credModal?.activationCode}
      />

      <ResidentDetailModal
        open={Boolean(selectedResident)}
        onClose={() => setSelectedResidentId(null)}
        state={state}
        resident={selectedResident}
        updateState={updateState}
        updateStateAndSync={updateStateAndSync}
        notify={notify}
        onOpenPayment={(purpose, rid, asPending) =>
          setPaymentModal({ purpose, residentId: rid, asPending })
        }
        onOpenDamage={(rid) => {
          setDamagePresetId(rid);
          setDamageModalOpen(true);
        }}
        onEditResident={(res) => {
          setEditingResident(res);
          setAdmitPrefill(null);
          setResidentFormOpen(true);
        }}
        onOpenReceipt={(p) => setReceiptPayment(p)}
        onReversePayment={(p) => setReverseTarget(p)}
        onIssuedPassword={(res, tempPw) => setCredModal({ resident: res, tempPw })}
        onIssuedActivation={(res, activationCode) =>
          setCredModal({ resident: res, tempPw: '', activationCode })
        }
        onOpenSponsorStatement={(res) => setSponsorStatementResident(res)}
      />

      {sponsorStatementResident && (
        <SponsorStatementModal
          open={Boolean(sponsorStatementResident)}
          onClose={() => setSponsorStatementResident(null)}
          state={state}
          resident={sponsorStatementResident}
          role="admin"
          cloudLinked={Boolean(cloudEmail && cloudIsAdmin)}
          ownerUid={sponsorStatementResident.ownerUid}
          notify={notify}
        />
      )}

      <PaymentModal
        open={Boolean(paymentModal)}
        onClose={() => setPaymentModal(null)}
        state={state}
        updateState={updateState}
        notify={notify}
        purpose={paymentModal?.purpose || 'rent'}
        presetResidentId={paymentModal?.residentId}
        asPending={paymentModal?.asPending}
        onApproved={(p) => setReceiptPayment(p)}
      />

      <ReceiptModal
        open={Boolean(receiptPayment)}
        onClose={() => setReceiptPayment(null)}
        state={state}
        payment={receiptPayment}
      />

      <ReversePaymentModal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        state={state}
        updateState={updateState}
        notify={notify}
        payment={reverseTarget}
      />

      <DamageFormModal
        open={damageModalOpen}
        onClose={() => {
          setDamageModalOpen(false);
          setDamagePresetDesc(undefined);
          setDamagePresetEvidence(undefined);
        }}
        state={state}
        updateState={updateState}
        notify={notify}
        presetResidentId={damagePresetId}
        presetDesc={damagePresetDesc}
        presetEvidence={damagePresetEvidence}
      />

      <ExpenseFormModal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        state={state}
        updateState={updateState}
        notify={notify}
      />

      <RoomFormModal
        open={roomModalOpen}
        onClose={() => {
          setRoomModalOpen(false);
          setEditingRoom(null);
        }}
        state={state}
        updateState={updateState}
        notify={notify}
        editing={editingRoom}
      />

      <StayFormModal
        open={stayModalOpen}
        onClose={() => setStayModalOpen(false)}
        state={state}
        updateState={updateState}
        notify={notify}
      />

      <StayCheckoutModal
        open={Boolean(checkoutStay)}
        onClose={() => setCheckoutStay(null)}
        state={state}
        updateState={updateState}
        notify={notify}
        stay={checkoutStay}
      />

      {/* Reject Pending Payment Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject payment submission"
        subtitle="Preserves the rejected record and reason for auditing."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <Field label="Reason for rejection *">
            <input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. Transaction reference not received on statement"
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRejectTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={confirmRejectPending}>
              Confirm reject
            </Button>
          </div>
        </div>
      </Modal>

      {/* Reminders Drawer */}
      <Modal
        open={remindersOpen}
        onClose={() => setRemindersOpen(false)}
        title="Payment reminders & defaulters"
        subtitle="Uses each payment plan's configured due date and grace period. Send in-app alerts or WhatsApp reminders."
        maxWidth="max-w-xl"
      >
        <div className="space-y-3">
          {reminders.some((r) => r.kind === 'overdue') && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3 py-2">
              <span className="text-xs text-[var(--ui-muted)]">
                <b>{reminders.filter((r) => r.kind === 'overdue').length}</b> resident(s) past grace period.
              </span>
              <Button
                variant="danger"
                size="sm"
                onClick={() => {
                  const overdueItems = reminders.filter((r) => r.kind === 'overdue');
                  const newNotifs = overdueItems
                    .map((item) => buildManualLateReminderNotification(state, item.resident))
                    .filter((n): n is NonNullable<typeof n> => Boolean(n));
                  if (newNotifs.length === 0) return;
                  updateState((d) => {
                    d.notifications = [...(d.notifications || []), ...newNotifs];
                    overdueItems.forEach((item) => {
                      if (!d.rem.includes(item.key)) d.rem.push(item.key);
                    });
                    if (d.rem.length > 200) d.rem = d.rem.slice(-200);
                  });
                  notify(`Sent ${newNotifs.length} in-app late payment reminder(s).`, 'success');
                }}
              >
                <Bell className="w-3.5 h-3.5" />
                Remind all late in-app
              </Button>
            </div>
          )}

          {reminders.length === 0 && defaulters.length === 0 ? (
            <p className="text-xs text-[var(--ui-muted)] py-4 text-center">
              All residents are up to date right now.
            </p>
          ) : reminders.length === 0 && defaulters.length > 0 ? (
            <p className="text-xs text-[var(--ui-muted)] py-4 text-center">
              All active payment reminders for the current cycle have been marked sent, though{' '}
              <b>{defaulters.length}</b> resident(s) still carry an overdue balance. New reminders
              will reappear automatically after the configured repeat interval.
            </p>
          ) : (
            reminders.map((item) => {
              const monthsDetail =
                item.missedMonths.length > 0 ? ` [${item.missedMonths.join(', ')}]` : '';
              const msg = `Hello ${item.resident.name}, reminder from ${state.cfg.name}: ${fmtMoney(
                item.amount,
                cur
              )} (${item.label}${monthsDetail}) is ${
                item.kind === 'overdue'
                  ? `${item.daysPastGrace} day(s) past grace period (due ${item.dueDate}, grace ended ${item.graceEndDate})`
                  : item.kind === 'grace'
                    ? `in grace period until ${item.graceEndDate} (due ${item.dueDate})`
                    : item.kind === 'today'
                      ? 'due today'
                      : `due on ${item.dueDate}`
              }. Thank you.`;
              return (
                <div
                  key={item.key}
                  className="rounded-lg border border-[var(--ui-border)] p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[var(--ui-heading)]">
                          {item.resident.name}
                        </span>
                        <StatusLabel
                          tone={
                            item.kind === 'overdue'
                              ? 'red'
                              : item.kind === 'grace' || item.kind === 'today'
                                ? 'amber'
                                : 'neutral'
                          }
                        >
                          {item.kind === 'overdue'
                            ? `Late ${item.daysPastGrace}d`
                            : item.kind === 'grace'
                              ? 'Grace period'
                              : item.kind === 'today'
                                ? 'Due today'
                                : `In ${item.days}d`}
                        </StatusLabel>
                      </div>
                      <div className="text-xs text-[var(--ui-muted)] mt-0.5">
                        {fmtMoney(item.amount, cur)} · {item.label} · due {item.dueDate} · grace ends {item.graceEndDate}
                      </div>
                      {item.missedMonths.length > 0 && (
                        <div className="text-[11px] font-medium text-[#A23B36] dark:text-[#F49B96] mt-0.5">
                          Missed: {item.missedMonths.join(', ')}
                        </div>
                      )}
                      <div className="text-[11px] text-[var(--ui-subtle)] mt-0.5">
                        {item.timeframeSummary}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        const notif = buildManualLateReminderNotification(state, item.resident);
                        if (!notif) return;
                        updateState((d) => {
                          d.notifications = [...(d.notifications || []), notif];
                          if (!d.rem.includes(item.key)) d.rem.push(item.key);
                          if (d.rem.length > 200) d.rem = d.rem.slice(-200);
                        });
                        notify(`In-app reminder sent to ${item.resident.name}.`, 'success');
                      }}
                    >
                      <Bell className="w-3.5 h-3.5" />
                      Send in-app reminder
                    </Button>
                    {item.resident.phone && (
                      <a
                        href={waLink(item.resident.phone, msg, state.cfg.cc)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            updateState((d) => {
                              if (!d.rem.includes(item.key)) d.rem.push(item.key);
                              if (d.rem.length > 200) d.rem = d.rem.slice(-200);
                            });
                          }}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </Button>
                      </a>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        updateState((d) => {
                          if (!d.rem.includes(item.key)) d.rem.push(item.key);
                          if (d.rem.length > 200) d.rem = d.rem.slice(-200);
                        })
                      }
                    >
                      Mark sent
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Modal>

      {/* Self-Registration Requests Modal */}
      <Modal
        open={regsOpen}
        onClose={() => setRegsOpen(false)}
        title="Self-registration requests"
        subtitle="Review applicant details & ID before approving and issuing an activation link."
        maxWidth="max-w-xl"
      >
        <div className="space-y-3">
          {pendingRegs.length === 0 ? (
            <p className="text-xs text-[var(--ui-muted)] py-4 text-center">
              No pending self-registration requests.
            </p>
          ) : (
            pendingRegs.map((r) => {
              const noteVal = regNotes[r.id] || '';
              const inferredYr = r.academicYear ?? parseAcademicYearFromStage(r.stg);
              return (
                <div key={r.id} className="rounded-xl border border-[var(--ui-border)] p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-[var(--ui-heading)]">
                        {r.name}
                        {r.preferredName ? ` (${r.preferredName})` : ''}
                      </div>
                      <div className="text-[var(--ui-muted)]">
                        {r.cat} · {r.email} · {r.wa}
                      </div>
                      {r.cat === 'Student' && (
                        <div className="text-[var(--ui-muted)]">
                          {r.inst || '-'} · {r.prog || '-'} · {r.stg || '-'}
                          {r.reg ? ` · Reg: ${r.reg}` : ''}
                        </div>
                      )}
                      <div className="text-[var(--ui-muted)]">
                        ID: {r.idt || 'Not specified'} {r.idn ? `(${r.idn})` : ''} · Sponsor: {r.sn || '-'} ({r.sp1 || '-'})
                      </div>
                    </div>
                    <StatusLabel tone={r.st === 'Info requested' ? 'amber' : 'teal'}>
                      {r.st}
                    </StatusLabel>
                  </div>

                  {r.idimg && (
                    <img
                      src={r.idimg}
                      alt={`Submitted ID for ${r.name}`}
                      className="max-h-36 rounded-lg border border-[var(--ui-border)] object-contain"
                    />
                  )}

                  {r.reason && (
                    <div className="rounded-lg bg-[var(--ui-surface-subtle)] px-3 py-1.5 text-[var(--ui-muted)]">
                      Review note: {r.reason}
                    </div>
                  )}

                  {r.history && r.history.length > 0 && (
                    <div className="text-[11px] text-[var(--ui-subtle)] space-y-0.5">
                      {r.history.map((h, i) => (
                        <div key={i}>
                          {h.at.slice(0, 10)} · {h.action} by {h.by}
                          {h.note ? `: ${h.note}` : ''}
                        </div>
                      ))}
                    </div>
                  )}

                  <input
                    value={noteVal}
                    onChange={(e) => setRegNotes({ ...regNotes, [r.id]: e.target.value })}
                    placeholder="Optional note / reason (required for info request or rejection)"
                    className={inputCls}
                  />

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        setRegsOpen(false);
                        setEditingResident(null);
                        setAdmitPrefill({
                          rid: r.id,
                          name: r.name,
                          preferredName: r.preferredName,
                          phone: r.wa,
                          email: r.email,
                          cat: r.cat,
                          pref: r.pref,
                          extra: {
                            ownerUid: r.ownerUid,
                            preferredName: r.preferredName,
                            dob: r.dob,
                            address: r.address,
                            inst: r.inst,
                            prog: r.prog,
                            lvl: r.lvl,
                            stg: r.stg,
                            academicYear: inferredYr,
                            reg: r.reg,
                            idt: r.idt,
                            idn: r.idn,
                            idimg: r.idimg,
                            idStatus: r.idimg ? 'Pending' : undefined,
                            sn: r.sn,
                            srel: r.srel,
                            sp1: r.sp1,
                            fund: r.fund,
                            nn: r.nn,
                            nrel: r.nrel,
                            np1: r.np1,
                            consent: r.consent,
                            referredByCode: r.referralCode,
                            referredBySid: r.referredBySid,
                          },
                        });
                        setResidentFormOpen(true);
                      }}
                    >
                      Approve &amp; allocate room
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        if (!noteVal.trim()) {
                          notify('Enter what additional info or document is needed.', 'error');
                          return;
                        }
                        const nowIso = new Date().toISOString();
                        updateState((d) => {
                          const target = d.regs.find((x) => x.id === r.id);
                          if (!target) return;
                          target.st = 'Info requested';
                          target.reason = noteVal.trim();
                          target.reviewedAt = nowIso;
                          target.reviewedBy = 'Administrator';
                          target.history = [
                            ...(target.history || []),
                            {
                              at: nowIso,
                              action: 'Info requested',
                              by: 'Administrator',
                              note: noteVal.trim(),
                            },
                          ];
                          d.log.push({
                            t: nowIso,
                            m: `Registration info requested for ${target.name}: ${noteVal.trim()}`,
                            actor: 'Administrator',
                            cat: 'Resident',
                          });
                        });
                        setRegNotes({ ...regNotes, [r.id]: '' });
                        notify('Information request recorded.', 'info');
                      }}
                    >
                      Request info
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        const why = noteVal.trim() || 'Application declined by administrator';
                        const nowIso = new Date().toISOString();
                        updateState((d) => {
                          const target = d.regs.find((x) => x.id === r.id);
                          if (!target) return;
                          target.st = 'Rejected';
                          target.reason = why;
                          target.reviewedAt = nowIso;
                          target.reviewedBy = 'Administrator';
                          target.history = [
                            ...(target.history || []),
                            {
                              at: nowIso,
                              action: 'Rejected',
                              by: 'Administrator',
                              note: why,
                            },
                          ];
                          d.log.push({
                            t: nowIso,
                            m: `Registration rejected for ${target.name}: ${why}`,
                            actor: 'Administrator',
                            cat: 'Resident',
                          });
                        });
                        notify('Registration rejected and logged.', 'info');
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Modal>

      {/* Annual Academic Year Advancement Modal */}
      <Modal
        open={yearAdvanceOpen}
        onClose={() => setYearAdvanceOpen(false)}
        title="Queue student academic year confirmation"
        subtitle="Send a confirmation prompt to Year 1–Year 4 students so repeating students can opt out before cohort tags activate."
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          {advanceCandidates.length === 0 ? (
            <p className="text-xs text-[var(--ui-muted)] py-4 text-center">
              No Year 1–Year 4 active students eligible for advancement. You can edit any individual student&apos;s academic year in their Profile tab.
            </p>
          ) : (
            <div className="divide-y divide-[var(--ui-border)] max-h-[50vh] overflow-y-auto">
              {advanceCandidates.map((c) => (
                <label
                  key={c.resident.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={Boolean(yearAdvanceSelection[c.resident.id])}
                      onChange={(e) =>
                        setYearAdvanceSelection({
                          ...yearAdvanceSelection,
                          [c.resident.id]: e.target.checked,
                        })
                      }
                      className="rounded border-[var(--ui-border-strong)]"
                    />
                    <div>
                      <div className="font-semibold text-[var(--ui-heading)]">
                        {c.resident.name}
                      </div>
                      <div className="text-[var(--ui-muted)] font-mono">
                        {c.resident.un}
                      </div>
                    </div>
                  </div>
                  <span className="font-medium text-[var(--ui-accent)]">
                    Year {c.fromYear} → {stageFromAcademicYear(c.toYear)}
                  </span>
                </label>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setYearAdvanceOpen(false)}>
              Cancel
            </Button>
            {advanceCandidates.length > 0 && (
              <Button variant="primary" onClick={handleConfirmYearAdvance}>
                Send year confirmation prompt
              </Button>
            )}
          </div>
        </div>
      </Modal>

      {/* Applications Modal */}
      <Modal
        open={appsOpen}
        onClose={() => setAppsOpen(false)}
        title="Applications"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-2">
            <input
              value={newAppName}
              onChange={(e) => setNewAppName(e.target.value)}
              placeholder="Applicant full name"
              className={inputCls}
            />
            <input
              value={newAppPhone}
              onChange={(e) => setNewAppPhone(e.target.value)}
              placeholder="Phone number"
              className={inputCls}
            />
          </div>
          <div className="flex gap-2">
            <input
              value={newAppNotes}
              onChange={(e) => setNewAppNotes(e.target.value)}
              placeholder="Notes (room type, course...)"
              className={inputCls}
            />
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (!newAppName.trim()) return;
                updateState((d) => {
                  d.apps.push({
                    id: `app_${uid()}`,
                    name: newAppName.trim(),
                    phone: newAppPhone.trim(),
                    cat: 'Student',
                    notes: newAppNotes.trim(),
                    date: today(),
                    st: 'New',
                  });
                });
                setNewAppName('');
                setNewAppPhone('');
                setNewAppNotes('');
              }}
            >
              Add
            </Button>
          </div>
          <div className="divide-y divide-[var(--ui-border)]">
            {state.apps.length === 0 ? (
              <p className="text-xs text-[var(--ui-muted)] py-4 text-center">No applications.</p>
            ) : (
              state.apps.map((a) => (
                <div key={a.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-sm text-[var(--ui-heading)]">{a.name}</div>
                    <div className="text-xs text-[var(--ui-muted)]">
                      {a.phone} · {a.date} · {a.notes}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={a.st}
                      onChange={(e) => {
                        const st = e.target.value as ApplicationRecord['st'];
                        updateState((d) => {
                          const target = d.apps.find((x) => x.id === a.id);
                          if (target) target.st = st;
                        });
                      }}
                      className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] px-2 py-1 text-xs"
                    >
                      <option>New</option>
                      <option>Under Review</option>
                      <option>Approved</option>
                      <option>Awaiting Admission</option>
                      <option>Rejected</option>
                      <option>Admitted</option>
                    </select>
                    {['Approved', 'Awaiting Admission'].includes(a.st) && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setAppsOpen(false);
                          setEditingResident(null);
                          setAdmitPrefill({
                            aid: a.id,
                            name: a.name,
                            phone: a.phone,
                            cat: a.cat,
                            extra: {
                              referredByCode: a.referralCode,
                              referredBySid: a.referredBySid,
                            },
                          });
                          setResidentFormOpen(true);
                        }}
                      >
                        Admit
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Change Requests Modal */}
      <Modal
        open={requestsOpen}
        onClose={() => setRequestsOpen(false)}
        title="Profile change requests"
        maxWidth="max-w-md"
      >
        <div className="space-y-2.5">
          {openRequests.length === 0 ? (
            <p className="text-xs text-[var(--ui-muted)] py-4 text-center">No open requests.</p>
          ) : (
            openRequests.map((r) => {
              const s = state.students.find((x) => x.id === r.sid);
              return (
                <div key={r.id} className="rounded-lg border border-[var(--ui-border)] p-3 space-y-2">
                  <div className="text-sm font-semibold text-[var(--ui-heading)]">
                    {s?.name || '?'} · {r.sec}
                  </div>
                  <div className="text-xs text-[var(--ui-muted)]">
                    {r.date} — {r.text}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        updateState((d) => {
                          const target = d.req.find((x) => x.id === r.id);
                          if (target) target.st = 'Done';
                        })
                      }
                    >
                      Mark done
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        updateState((d) => {
                          const target = d.req.find((x) => x.id === r.id);
                          if (target) target.st = 'Declined';
                        })
                      }
                    >
                      Decline
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Modal>

      {/* Audit Log Modal */}
      <Modal
        open={auditOpen}
        onClose={() => setAuditOpen(false)}
        title="Audit log"
        subtitle="Chronological history of financial, admission, and security events."
        maxWidth="max-w-xl"
      >
        <div className="divide-y divide-[var(--ui-border)] text-xs max-h-[60vh] overflow-y-auto">
          {[...state.log].reverse().map((l, i) => (
            <div key={i} className="py-2 flex items-start justify-between gap-3">
              <div>
                <div className="text-[var(--ui-ink)]">{l.m}</div>
                <div className="text-[11px] text-[var(--ui-muted)]">
                  {l.t.slice(0, 16).replace('T', ' ')} · {l.actor}
                </div>
              </div>
              <StatusLabel tone="neutral">{l.cat}</StatusLabel>
            </div>
          ))}
          {state.log.length === 0 && (
            <p className="text-center py-4 text-[var(--ui-muted)]">No audit entries yet.</p>
          )}
        </div>
      </Modal>

      <ConfirmModal
        open={confirmSampleOpen}
        onClose={() => setConfirmSampleOpen(false)}
        title="Replace with sample data?"
        message="This replaces all current records with balanced fictional sample data for TENACITY Hostel."
        confirmLabel="Load sample data"
        onConfirm={onLoadSample}
      />

      <ConfirmModal
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Clear all records?"
        message="Download a JSON backup first if you need to keep your records. This removes all residents, payments, damages, expenses, and journal entries."
        confirmLabel="Clear everything"
        danger
        onConfirm={() => {
          updateState((d) => {
            d.students = [];
            d.pays = [];
            d.pend = [];
            d.dmg = [];
            d.exp = [];
            d.stays = [];
            d.journal = [];
            d.reconciliations = [];
            d.req = [];
            d.apps = [];
            d.regs = [];
            d.rem = [];
            d.cfg.rc = 0;
            d.cfg.je = 0;
            d.log.push({
              t: new Date().toISOString(),
              m: 'All records cleared by administrator',
              actor: 'Administrator',
              cat: 'System',
            });
          });
          notify('All records cleared.', 'info');
        }}
      />

      {samplePortalOpen && (
        <SampleResidentPortalView
          sandbox={sampleSandbox}
          onUpdateSandboxState={handleUpdateSampleSandbox}
          onChangeScenario={handleChangeSampleScenario}
          onResetSandbox={handleResetSampleSandbox}
          onClose={() => {
            onRevertThemePreview();
            setSamplePortalOpen(false);
          }}
          notify={notify}
          onPreviewTheme={onPreviewTheme}
          onRevertThemePreview={onRevertThemePreview}
        />
      )}
      <SlideshowManagerModal
        open={slidesModalOpen}
        onClose={() => setSlidesModalOpen(false)}
        slides={state.slides || []}
        notify={notify}
        onSaveSlides={async (nextSlides) => {
          const mutate = (d: HostelState) => {
            d.slides = nextSlides;
            d.log.push({
              t: new Date().toISOString(),
              m: `Home slideshow updated (${nextSlides.filter((s) => s.active).length} active slides)`,
              actor: 'Administrator',
              cat: 'System',
            });
          };
          if (updateStateAndSync) {
            return await updateStateAndSync(mutate);
          }
          const ok = updateState(mutate);
          return {
            localOk: ok,
            cloudStatus: ok ? 'local_only' : 'error',
            message: ok ? 'Saved on this device only.' : 'Could not save slides.',
          };
        }}
      />
      <SemesterManagerModal
        open={semesterModalOpen}
        onClose={() => setSemesterModalOpen(false)}
        state={state}
        updateState={updateState}
        updateStateAndSync={updateStateAndSync}
        notify={notify}
        initialMode={semesterModalMode}
        onInspectCheckout={(rid) => {
          setSemesterModalOpen(false);
          setAutoOpenCheckoutResidentId(rid);
          setTab('inventory');
        }}
      />
      {previewShowcaseOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--ui-canvas)]">
          <ShowcaseView
            previewMode
            state={state}
            onGoToLogin={() => setPreviewShowcaseOpen(false)}
            onClosePreview={() => setPreviewShowcaseOpen(false)}
            notify={notify}
          />
        </div>
      )}
    </div>
  );
};

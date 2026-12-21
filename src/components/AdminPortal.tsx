import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  ArrowLeftRight,
  BedDouble,
  AlertTriangle,
  BarChart3,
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
} from 'lucide-react';
import {
  PLAN_SHORT,
  addDays,
  addMonths,
  fmtMoney,
  parseAcademicYearFromStage,
  stageFromAcademicYear,
  today,
  uid,
  waLink,
} from '../lib/constants';
import {
  getReminderItems,
  getResidentFinancials,
  getRoomOccupantsOnDate,
  postJournal,
  runReconciliation,
} from '../lib/ledger';
import { downloadJson, listBackups } from '../lib/storage';
import type {
  ApplicationRecord,
  HolidayStay,
  HostelState,
  InterfaceThemePrefs,
  Payment,
  PaymentPurpose,
  PendingPayment,
  Resident,
  Room,
  SyncOutcome,
} from '../types';
import { AccountsView } from './AccountsView';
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
import { GreetingBanner, GreetingManagerView } from './GreetingsView';
import { InventoryAssetsView } from './InventoryAssetsView';
import { CalendarEventsView } from './CalendarEventsView';
import { NotificationBellButton, NotificationsPanel } from './NotificationsCenter';
import {
  deliverBrowserNotification,
  generateRoleNotifications,
  loadNotificationPrefs,
  registerCurrentDevice,
} from '../lib/notifications';
import { ReceiptModal } from './ReceiptModal';
import { ResidentDetailModal } from './ResidentDetailModal';
import { SettingsPanel } from './SettingsPanel';
import { CloudStatusBadge, PWAInstallButton, type CloudSyncState } from './PWAControls';
import {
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

type AdminTab =
  | 'overview'
  | 'residents'
  | 'payments'
  | 'rooms'
  | 'damages'
  | 'inventory'
  | 'accounts'
  | 'calendar'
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
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [resFilter, setResFilter] = useState<
    'all' | 'defaulter' | 'part' | 'paid' | 'former'
  >('all');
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

  useEffect(() => {
    triggerAdminNotificationCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.regs.length,
    state.pend.length,
    state.dmg.length,
    state.inventoryInspections?.length,
    state.maintenanceTasks?.length,
    state.consumables?.length,
  ]);

  // Management drawers
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [regsOpen, setRegsOpen] = useState(false);
  const [regNotes, setRegNotes] = useState<Record<string, string>>({});
  const [yearAdvanceOpen, setYearAdvanceOpen] = useState(false);
  const [yearAdvanceSelection, setYearAdvanceSelection] = useState<Record<string, boolean>>({});
  const [semEndOpen, setSemEndOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmSampleOpen, setConfirmSampleOpen] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<PendingPayment | null>(null);
  const [rejectReason, setRejectReason] = useState('');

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

  const reminders = useMemo(() => getReminderItems(state), [state]);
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
  const backupDue =
    !state.cfg.lastDl ||
    (Date.now() - new Date(state.cfg.lastDl).getTime()) / 86400000 > 7;

  const filteredResidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = resFilter === 'former' ? state.students.filter((s) => s.former) : activeResidents;
    return list
      .map((s) => ({ s, fin: getResidentFinancials(state, s) }))
      .filter(({ s, fin }) => {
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
  }, [state, activeResidents, resFilter, search]);

  const selectedResident = useMemo(
    () => state.students.find((s) => s.id === selectedResidentId) || null,
    [state.students, selectedResidentId]
  );

  // Atomic payment approval from pending verification queue
  const approvePendingPayment = (p: PendingPayment) => {
    const resident = state.students.find((s) => s.id === p.sid);
    if (!resident) return;

    const dup = state.pays.some(
      (x) => !x.rev && x.ref.toLowerCase() === p.ref.toLowerCase()
    );
    if (dup) {
      notify('Duplicate transaction reference detected — cannot approve twice.', 'error');
      return;
    }

    let created: Payment | null = null;
    const ok = updateState((d) => {
      const idx = d.pend.findIndex((x) => x.id === p.id && x.status === 'Pending');
      if (idx === -1) return;
      d.pend.splice(idx, 1);

      d.cfg.rc += 1;
      const rc = `TNCTY-${String(d.cfg.rc).padStart(5, '0')}`;
      const payId = `p_${uid()}`;
      const creditAcc =
        p.type === 'damage' ? '1200' : p.type === 'advance' ? '2000' : '1100';

      const je = postJournal(d, {
        date: p.date,
        description: `Approved ${p.type} payment ${rc} · ${resident.name}`,
        sourceType:
          p.type === 'damage'
            ? 'damage_payment'
            : p.type === 'advance'
              ? 'advance_payment'
              : 'rental_payment',
        sourceId: payId,
        postedBy: 'Administrator',
        lines: [
          { accountCode: '1000', debit: p.amt, credit: 0, residentId: resident.id, note: p.ref },
          { accountCode: creditAcc, debit: 0, credit: p.amt, residentId: resident.id, note: p.periodLabel },
        ],
      });

      const payment: Payment = {
        id: payId,
        rc,
        sid: resident.id,
        sem: d.cfg.sid,
        type: p.type,
        date: p.date,
        amt: p.amt,
        method: p.method,
        ref: p.ref,
        note: p.note,
        periodLabel: p.periodLabel,
        allocations: p.allocations,
        journalId: je.id,
        by: 'Administrator',
      };
      d.pays.push(payment);
      d.log.push({
        t: new Date().toISOString(),
        m: `Pending payment approved ${rc}: ${fmtMoney(p.amt, d.cfg.cur)} (${resident.name})`,
        actor: 'Administrator',
        cat: 'Finance',
      });
      created = payment;
    });

    if (ok && created) {
      notify('Payment approved, ledger posted & receipt issued.', 'success');
      setReceiptPayment(created);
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
    downloadJson(state, `tncty-hostel-backup-${today()}.json`);
    updateState((d) => {
      d.cfg.lastDl = today();
    });
    notify('Backup JSON file downloaded.', 'success');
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
      notify('Select at least one student to advance.', 'info');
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
        target.academicYear = nextYr;
        target.stg = stageFromAcademicYear(nextYr);
        target.academicYearUpdatedAt = today();
        count += 1;
      }
      if (count > 0) {
        d.log.push({
          t: new Date().toISOString(),
          m: `Annual academic year advancement completed for ${count} student(s).`,
          actor: 'Administrator',
          cat: 'Resident',
        });
      }
    });
    if (ok) {
      setYearAdvanceOpen(false);
      notify(`Advanced academic year for ${selectedIds.length} student(s).`, 'success');
    }
  };

  const handleRollSemester = () => {
    const newStart = addDays(state.cfg.end, 14);
    const newEnd = addMonths(newStart, 4);
    const ok = updateState((d) => {
      const closedSemName = d.cfg.sem;
      const closedSid = d.cfg.sid;
      d.sems.push({
        sid: closedSid,
        name: closedSemName,
        start: d.cfg.start,
        end: d.cfg.end,
        closed: today(),
      });
      const nextSid = closedSid + 1;
      const nextSemName = `Semester ${nextSid}`;
      d.students
        .filter((s) => !s.former)
        .forEach((s) => {
          const fin = getResidentFinancials(d, s);
          const rm = d.rooms.find((r) => r.id === s.room);
          const owed = fin.outstandingBalance > 0.5 || fin.damageOutstanding > 0.5;
          const clearance: 'Cleared' | 'Outstanding Balance' = owed
            ? 'Outstanding Balance'
            : 'Cleared';
          const hist = [...(s.stayHistory || [])];
          const existingIdx = hist.findIndex((h) => h.semId === closedSid && !h.departureDate);
          if (existingIdx >= 0) {
            hist[existingIdx] = {
              ...hist[existingIdx],
              endDate: today(),
              departureDate: today(),
              clearanceStatus: clearance,
            };
          } else {
            hist.push({
              id: uid(),
              semId: closedSid,
              semName: closedSemName,
              roomId: s.room,
              roomName: rm?.name || s.room,
              plan: s.plan,
              rentalRate: s.rentalRate,
              startDate: s.since,
              endDate: today(),
              departureDate: today(),
              clearanceStatus: clearance,
            });
          }

          if (s.ren?.st === 'Renewal approved') {
            const newRate =
              s.plan === 'strict'
                ? s.rentalRate
                : rm && rm.cap > 1
                  ? d.cfg.rD
                  : d.cfg.rS;
            hist.push({
              id: uid(),
              semId: nextSid,
              semName: nextSemName,
              roomId: s.room,
              roomName: rm?.name || s.room,
              plan: s.plan,
              rentalRate: newRate,
              startDate: newStart,
              clearanceStatus: 'Active',
            });
            s.stayHistory = hist;
            s.carry = fin.outstandingBalance;
            s.carryDue = newStart;
            s.rentalRate = newRate;
            delete s.notice;
            delete s.leave;
            delete s.ren;
          } else {
            s.stayHistory = hist;
            s.leave = today();
            s.departureDate = today();
            s.clearanceStatus = clearance;
            s.ren = { st: 'Left', at: today() };
            s.rentalRate = 0;
            if (owed) {
              s.leaving = true;
              s.carry = fin.outstandingBalance;
            } else {
              s.former = true;
            }
          }
        });
      d.cfg.sem = nextSemName;
      d.cfg.start = newStart;
      d.cfg.end = newEnd;
      d.cfg.sid = nextSid;
      d.rem = [];
      d.log.push({
        t: new Date().toISOString(),
        m: `New semester started: ${nextSemName} (${newStart} to ${newEnd})`,
        actor: 'Administrator',
        cat: 'System',
      });
    });
    if (ok) {
      setSemEndOpen(false);
      notify('New semester started cleanly.', 'success');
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
    { id: 'calendar', label: 'Calendar & Events', icon: <CalendarDays className="w-4 h-4" /> },
    {
      id: 'notifications',
      label: unreadNotifCount > 0 ? `Notifications (${unreadNotifCount})` : 'Notifications',
      icon: <Bell className="w-4 h-4" />,
    },
    { id: 'greetings', label: 'Greetings', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'customize', label: 'Customize', icon: <Palette className="w-4 h-4" /> },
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
    calendar: {
      title: 'Calendar & announcements',
      subtitle: 'Publish official hostel meetings, cleaning schedules, announcements, and academic/exam dates.',
    },
    notifications: {
      title: 'Notifications center',
      subtitle: 'Persistent alerts for registrations, payments, inventory discrepancies, maintenance, and low stock.',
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
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[var(--ui-sidebar)] text-[var(--ui-sidebar-text)] sticky top-0 h-screen border-r border-white/10 no-print">
        <div className="p-5 border-b border-white/10 flex items-center gap-3">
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

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer relative ${
                  active
                    ? 'bg-white/14 text-[var(--ui-sidebar-text)]'
                    : 'text-[var(--ui-sidebar-muted)] hover:bg-[var(--ui-sidebar-hover)] hover:text-[var(--ui-sidebar-text)]'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-[var(--ui-secondary)]"
                  />
                )}
                {item.icon}
                <span className="truncate">{item.label}</span>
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
          <PWAInstallButton variant="dark" />
          <button
            type="button"
            onClick={() => {
              setTab('accounts');
            }}
            className="w-full text-left rounded-lg bg-white/8 hover:bg-white/12 transition-colors px-3 py-2 text-xs cursor-pointer"
          >
            <div className="flex items-center justify-between text-[var(--ui-secondary)] font-semibold">
              <span className="flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5" /> Ledger status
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
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[var(--ui-sidebar-muted)] hover:bg-[var(--ui-sidebar-hover)] hover:text-[var(--ui-sidebar-text)] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: clean single row */}
        <header className="sticky top-0 z-20 h-16 bg-[var(--ui-surface)] border-b border-[var(--ui-border)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-[var(--ui-border-strong)] text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)] cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="lg:hidden bg-white rounded-lg p-1 border border-[var(--ui-border)] shrink-0">
              <BrandLogo className="h-7 w-auto" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-semibold text-sm sm:text-base text-[var(--ui-heading)] truncate">
                {pageTitle[tab].title}
              </div>
              <div className="hidden sm:block text-xs text-[var(--ui-muted)] truncate">
                {pageTitle[tab].subtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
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
            <NotificationBellButton
              unreadCount={unreadNotifCount}
              onClick={() => setTab('notifications')}
            />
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
              <span className="hidden sm:inline">Add resident</span>
              <span className="sm:hidden">Add</span>
            </Button>
            <button
              type="button"
              onClick={() => setTab('customize')}
              aria-label="Customize appearance and profile photo"
              className="lg:hidden rounded-full hover:ring-2 hover:ring-[var(--ui-accent)] cursor-pointer shrink-0"
            >
              <ProfileAvatar
                photo={state.cfg.adminPhoto}
                name={adminDisplayName}
                size="sm"
              />
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              aria-label="Hostel settings"
              className={`lg:hidden p-2 rounded-lg border cursor-pointer ${
                tab === 'settings'
                  ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
                  : 'border-[var(--ui-border-strong)] text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)]'
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="lg:hidden p-2 rounded-lg border border-[var(--ui-border-strong)] text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Mobile Full Navigation Drawer (< lg) */}
        {mobileMenuOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex no-print">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 w-72 max-w-[85vw] bg-[var(--ui-sidebar)] text-[var(--ui-sidebar-text)] h-full flex flex-col p-4 overflow-y-auto shadow-2xl">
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
            </div>
          </div>
        )}

        {/* Scrollable Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {/* ---------------- OVERVIEW TAB (exact Master Spec §24 card order!) ---------------- */}
          {tab === 'overview' && (
            <div className="space-y-6 animate-view-in">
              <GreetingBanner state={state} role="admin" />
              {/* Alerts row */}
              {(reminders.length > 0 || backupDue || !recon.balanced) && (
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
                      <span>Weekly JSON backup recommended to keep an offline copy of your ledger.</span>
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
                                onClick={() => approvePendingPayment(p)}
                              >
                                Approve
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
                    onClick={() => setSemEndOpen(true)}
                  >
                    Semester end
                  </Button>
                </div>
              </div>

              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]">
                    {(
                      [
                        ['all', 'Active'],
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
                  <div className="overflow-x-auto">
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
                        {filteredResidents.map(({ s, fin }) => {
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
                                    <div className="font-semibold text-[var(--ui-heading)]">
                                      {s.name}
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
                                onClick={() => approvePendingPayment(p)}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Approve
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
                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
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
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                    Standard rental rate configuration
                  </h3>
                  <p className="text-xs text-[var(--ui-muted)]">
                    Configure rental rates before admitting residents. Changing rates preserves existing agreements.
                  </p>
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
              notify={notify}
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

          {/* ---------------- CALENDAR & EVENTS TAB ---------------- */}
          {tab === 'calendar' && (
            <CalendarEventsView
              state={state}
              updateState={updateState}
              notify={notify}
            />
          )}

          {/* ---------------- NOTIFICATIONS TAB ---------------- */}
          {tab === 'notifications' && (
            <NotificationsPanel
              role="admin"
              notifications={adminNotifications}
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

          {/* ---------------- SETTINGS TAB ---------------- */}
          {tab === 'settings' && (
            <SettingsPanel
              state={state}
              updateState={updateState}
              onReplaceState={onReplaceState}
              onOpenAudit={() => setAuditOpen(true)}
              onOpenLoadSample={() => setConfirmSampleOpen(true)}
              onOpenClearAll={() => setConfirmClearOpen(true)}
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
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[var(--ui-surface)] border-t border-[var(--ui-border)] grid grid-cols-5 h-16 px-1 no-print">
        {(
          [
            ['overview', 'Home', <LayoutDashboard key="o" className="w-5 h-5" />],
            ['residents', 'Residents', <Users key="r" className="w-5 h-5" />],
            ['payments', 'Payments', <ArrowLeftRight key="p" className="w-5 h-5" />],
            ['accounts', 'Accounts', <BarChart3 key="a" className="w-5 h-5" />],
            ['customize', 'Theme', <Palette key="c" className="w-5 h-5" />],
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
      />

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
        maxWidth="max-w-lg"
      >
        <div className="space-y-2.5">
          {reminders.length === 0 && defaulters.length === 0 ? (
            <p className="text-xs text-[var(--ui-muted)] py-4 text-center">
              All residents are up to date right now.
            </p>
          ) : (
            reminders.map((item) => {
              const msg = `Hello ${item.resident.name}, reminder from ${state.cfg.name}: ${fmtMoney(
                item.amount,
                cur
              )} (${item.label}) is ${
                item.kind === 'overdue'
                  ? `${-item.days} day(s) overdue`
                  : item.kind === 'today'
                    ? 'due today'
                    : `due on ${item.dueDate}`
              }. Thank you.`;
              return (
                <div
                  key={item.key}
                  className="rounded-lg border border-[var(--ui-border)] p-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-sm font-semibold text-[var(--ui-heading)]">
                      {item.resident.name}
                    </div>
                    <div className="text-xs text-[var(--ui-muted)]">
                      {fmtMoney(item.amount, cur)} · {item.label} · {item.dueDate}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {item.resident.phone && (
                      <a
                        href={waLink(item.resident.phone, msg, state.cfg.cc)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => {
                            updateState((d) => {
                              if (!d.rem.includes(item.key)) d.rem.push(item.key);
                            });
                          }}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </Button>
                      </a>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        updateState((d) => {
                          if (!d.rem.includes(item.key)) d.rem.push(item.key);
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
        title="Annual academic year advancement"
        subtitle="Update active student years ahead of a new academic year (Year 1 → Year 5 Honours)."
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
                Advance selected students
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

      {/* Semester End Rollover Modal */}
      <Modal
        open={semEndOpen}
        onClose={() => setSemEndOpen(false)}
        title={`Semester end · ${state.cfg.end}`}
        subtitle="Approve continuing renewals before starting the next semester."
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          {activeResidents.map((s) => {
            const fin = getResidentFinancials(state, s);
            const owed = fin.outstandingBalance + fin.damageOutstanding;
            return (
              <div
                key={s.id}
                className="rounded-lg border border-[var(--ui-border)] p-3 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <div className="font-semibold text-sm text-[var(--ui-heading)]">{s.name}</div>
                  <div className="text-xs text-[var(--ui-muted)]">
                    {s.ren?.st || 'No response yet'} ·{' '}
                    {owed > 0 ? `Owes ${fmtMoney(owed, cur)}` : 'Settled'}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      updateState((d) => {
                        const target = d.students.find((x) => x.id === s.id);
                        if (target) target.ren = { st: 'Renewal approved', at: today() };
                      })
                    }
                  >
                    Approve renewal
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      updateState((d) => {
                        const target = d.students.find((x) => x.id === s.id);
                        if (target) target.ren = { st: 'Leaving', at: today() };
                      })
                    }
                  >
                    Leaving
                  </Button>
                </div>
              </div>
            );
          })}
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setSemEndOpen(false)}>
              Close
            </Button>
            <Button variant="gold" onClick={handleRollSemester}>
              Start next semester
            </Button>
          </div>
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
    </div>
  );
};

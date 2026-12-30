import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  History,
  Plus,
  Trash2,
  KeyRound,
  FileArchive,
  X,
  Cloud,
  RefreshCw,
  Clock,
  RotateCcw,
  Eye,
  CheckCircle2,
  Images,
  ShieldAlert,
  Sparkles,
  Palette,
  Settings as SettingsIcon,
} from 'lucide-react';
import {
  PLAN_LABELS,
  hashPw,
  today,
  uid,
} from '../lib/constants';
import {
  DEFAULT_PLAN_TIMEFRAMES,
  formatPlanTimeframeSummary,
  normalizePlanTimeframes,
} from '../lib/paymentTimeframes';
import { downloadJson, listBackups } from '../lib/storage';
import { getCohortTagDisplayStatus, type CohortTagMode } from '../lib/greetings';
import type { BannerSlide, HostelState, PaymentPlanTimeframesConfig, SyncOutcome } from '../types';
import { CloudStatusBadge, PWAInstallButton, type CloudSyncState } from './PWAControls';
import { GoogleSheetsCard } from './GoogleSheetsCard';
import { SecurityCenterCard } from './SecurityCenterCard';
import { SampleResidentCard } from './SampleResidentCard';
import { SlideshowManagerContent } from './BannerSlideshow';
import type { SampleSandboxSummary, SampleScenario } from '../lib/sampleResidentSandbox';
import { Button, Field, StatusLabel, inputCls } from './ui';

interface SettingsPanelProps {
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  onReplaceState: (next: HostelState) => void;
  onOpenAudit: () => void;
  onOpenLoadSample: () => void;
  onOpenClearAll: () => void;
  onOpenSlidesManager?: () => void;
  onOpenSemesterManager?: () => void;
  onSaveSlides?: (nextSlides: BannerSlide[]) => Promise<SyncOutcome | void> | SyncOutcome | void;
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
  sampleSummary?: SampleSandboxSummary;
  onOpenSampleResident?: () => void;
  onChangeSampleScenario?: (scenario: SampleScenario) => void;
  onResetSampleResident?: () => void;
  onApproveSamplePending?: () => void;
  activeSection?: 'general' | 'greetings' | 'customize';
  onSectionChange?: (section: 'general' | 'greetings' | 'customize') => void;
  greetingsContent?: React.ReactNode;
  customizeContent?: React.ReactNode;
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  state,
  updateState,
  onReplaceState,
  onOpenAudit,
  onOpenLoadSample,
  onOpenClearAll,
  onOpenSlidesManager,
  onOpenSemesterManager,
  onSaveSlides,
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
  sampleSummary,
  onOpenSampleResident,
  onChangeSampleScenario,
  onResetSampleResident,
  onApproveSamplePending,
  activeSection = 'general',
  onSectionChange,
  greetingsContent,
  customizeContent,
}) => {
  const [localSection, setLocalSection] = useState<'general' | 'greetings' | 'customize'>(activeSection);
  const currentSection = onSectionChange ? activeSection : localSection;
  const setSection = (sec: 'general' | 'greetings' | 'customize') => {
    if (onSectionChange) onSectionChange(sec);
    else setLocalSection(sec);
  };
  const [cfgCurfewTime, setCfgCurfewTime] = useState(state.cfg.visitorCurfewTime || '21:00');
  const [cfgMaxVisitHours, setCfgMaxVisitHours] = useState(String(state.cfg.visitorMaxDurationHours ?? 4));
  const [cfgBackupDays, setCfgBackupDays] = useState(String(state.cfg.backupReminderDays ?? 7));

  const [cfgName, setCfgName] = useState(state.cfg.name);
  const [cfgSlogan, setCfgSlogan] = useState(state.cfg.slogan);
  const [cfgLocation, setCfgLocation] = useState(state.cfg.location);
  const [cfgCur, setCfgCur] = useState(state.cfg.cur);
  const [cfgCc, setCfgCc] = useState(state.cfg.cc);
  const [semName, setSemName] = useState(state.cfg.sem);
  const [semStart, setSemStart] = useState(state.cfg.start);
  const [semEnd, setSemEnd] = useState(state.cfg.end);
  const [cfgLead, setCfgLead] = useState(String(state.cfg.lead));
  const [cfgForm, setCfgForm] = useState(state.cfg.form);
  const [cfgTerms, setCfgTerms] = useState(state.cfg.terms);
  const [cfgInstructions, setCfgInstructions] = useState(
    state.cfg.paymentInstructions || ''
  );
  const [cfgFooter, setCfgFooter] = useState(state.cfg.receiptFooter || '');
  const [planTf, setPlanTf] = useState<PaymentPlanTimeframesConfig>(() =>
    normalizePlanTimeframes(state.cfg.planTimeframes)
  );
  const [semStatus, setSemStatus] = useState<'active' | 'holiday'>(
    state.cfg.semesterStatus === 'holiday' ? 'holiday' : 'active'
  );
  const [holidayNote, setHolidayNote] = useState(state.cfg.holidayNotice || '');
  const [rentalAdjNote, setRentalAdjNote] = useState(
    state.cfg.rentalAdjustmentNotice || ''
  );

  // Custom list builders
  const [newMethod, setNewMethod] = useState('');
  const [newExpCat, setNewExpCat] = useState('');
  const [newSettingKey, setNewSettingKey] = useState('');
  const [newSettingValue, setNewSettingValue] = useState('');

  // Admin password change
  const [curAdminPw, setCurAdminPw] = useState('');
  const [newAdminPw, setNewAdminPw] = useState('');
  const [newAdminPw2, setNewAdminPw2] = useState('');
  const [pwErr, setPwErr] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCfgName(state.cfg.name);
    setCfgSlogan(state.cfg.slogan);
    setCfgLocation(state.cfg.location);
    setCfgCur(state.cfg.cur);
    setCfgCc(state.cfg.cc);
    setSemName(state.cfg.sem);
    setSemStart(state.cfg.start);
    setSemEnd(state.cfg.end);
    setCfgLead(String(state.cfg.lead));
    setCfgForm(state.cfg.form);
    setCfgTerms(state.cfg.terms);
    setCfgInstructions(state.cfg.paymentInstructions || '');
    setCfgFooter(state.cfg.receiptFooter || '');
    setPlanTf(normalizePlanTimeframes(state.cfg.planTimeframes));
    setSemStatus(state.cfg.semesterStatus === 'holiday' ? 'holiday' : 'active');
    setHolidayNote(state.cfg.holidayNotice || '');
    setRentalAdjNote(state.cfg.rentalAdjustmentNotice || '');
    setCfgCurfewTime(state.cfg.visitorCurfewTime || '21:00');
    setCfgMaxVisitHours(String(state.cfg.visitorMaxDurationHours ?? 4));
    setCfgBackupDays(String(state.cfg.backupReminderDays ?? 7));
  }, [
    state.cfg.name,
    state.cfg.slogan,
    state.cfg.location,
    state.cfg.cur,
    state.cfg.cc,
    state.cfg.sem,
    state.cfg.start,
    state.cfg.end,
    state.cfg.lead,
    state.cfg.form,
    state.cfg.terms,
    state.cfg.paymentInstructions,
    state.cfg.receiptFooter,
    state.cfg.planTimeframes,
    state.cfg.semesterStatus,
    state.cfg.holidayNotice,
    state.cfg.rentalAdjustmentNotice,
    state.cfg.visitorCurfewTime,
    state.cfg.visitorMaxDurationHours,
    state.cfg.backupReminderDays,
  ]);

  const paymentMethods = state.cfg.paymentMethods || [];
  const expenseCategories = state.cfg.expenseCategories || [];
  const customSettings = state.cfg.customSettings || [];

  const handleSaveIdentity = () => {
    if (semEnd <= semStart) {
      notify('Semester end date must be after the start date.', 'error');
      return;
    }
    const ok = updateState((d) => {
      if (cfgTerms.trim() !== d.cfg.terms.trim()) {
        d.cfg.termsV += 1;
        d.cfg.termsPublishedAt = today();
      }
      d.cfg.name = cfgName.trim() || d.cfg.name;
      d.cfg.slogan = cfgSlogan.trim() || d.cfg.slogan;
      d.cfg.location = cfgLocation.trim() || d.cfg.location;
      d.cfg.cur = cfgCur.trim() || d.cfg.cur;
      d.cfg.cc = cfgCc.trim() || d.cfg.cc;
      d.cfg.sem = semName.trim() || d.cfg.sem;
      d.cfg.start = semStart;
      d.cfg.end = semEnd;
      d.cfg.lead = Math.max(1, Number(cfgLead) || 3);
      d.cfg.form = cfgForm.trim();
      d.cfg.terms = cfgTerms;
      d.cfg.paymentInstructions = cfgInstructions.trim();
      d.cfg.receiptFooter = cfgFooter.trim();
      d.log.push({
        t: new Date().toISOString(),
        m: 'Hostel settings, payment instructions, and rules updated',
        actor: 'Administrator',
        cat: 'System',
      });
    });
    if (ok) notify('Settings saved.', 'success');
  };

  const currentCohortTagMode: CohortTagMode =
    state.cfg.cohortTagMode === 'always' || state.cfg.cohortTagMode === 'off'
      ? state.cfg.cohortTagMode
      : 'auto';

  const cohortTagStatus = getCohortTagDisplayStatus({
    start: semStart || state.cfg.start,
    end: semEnd || state.cfg.end,
    semesterStatus: semStatus,
    semesterWelcomeDays: state.cfg.semesterWelcomeDays || 14,
    cohortTagMode: currentCohortTagMode,
  });

  const handleSetCohortTagMode = (mode: CohortTagMode) => {
    const ok = updateState((d) => {
      d.cfg.cohortTagMode = mode;
      d.log.push({
        t: new Date().toISOString(),
        m: `Student header cohort tag mode updated to: ${mode}`,
        actor: 'Administrator',
        cat: 'System',
      });
    });
    if (ok) {
      notify(
        mode === 'auto'
          ? 'Cohort tags set to Auto (visible in first & last 14 days of semester).'
          : mode === 'always'
            ? 'Cohort tags set to Always On (shown throughout semester).'
            : 'Cohort tags turned Off (student top bar greeting stays plain and serious at all times).',
        'success'
      );
    }
  };

  const handleSavePlanTimeframes = () => {
    const clean = normalizePlanTimeframes(planTf);
    setPlanTf(clean);
    const ok = updateState((d) => {
      d.cfg.planTimeframes = clean;
      d.log.push({
        t: new Date().toISOString(),
        m: `Updated payment plan timeframes & late reminder interval (repeat every ${clean.repeatReminderDays} day(s))`,
        actor: 'Administrator',
        cat: 'System',
      });
    });
    if (ok) {
      notify('Payment plan timeframes saved. Student due dates and late reminders updated.', 'success');
    }
  };

  const handleResetPlanTimeframes = () => {
    setPlanTf({
      full: { ...DEFAULT_PLAN_TIMEFRAMES.full },
      twice: { ...DEFAULT_PLAN_TIMEFRAMES.twice },
      monthly: { ...DEFAULT_PLAN_TIMEFRAMES.monthly },
      strict: { ...DEFAULT_PLAN_TIMEFRAMES.strict },
      special: { ...DEFAULT_PLAN_TIMEFRAMES.special },
      repeatReminderDays: DEFAULT_PLAN_TIMEFRAMES.repeatReminderDays,
    });
    notify('Timeframes reset to defaults. Click Save timeframes to apply.', 'info');
  };

  const addPaymentMethod = () => {
    const clean = newMethod.trim();
    if (!clean) return;
    if (paymentMethods.some((m) => m.toLowerCase() === clean.toLowerCase())) {
      notify('That payment method already exists.', 'error');
      return;
    }
    updateState((d) => {
      d.cfg.paymentMethods = [...(d.cfg.paymentMethods || []), clean];
      d.log.push({
        t: new Date().toISOString(),
        m: `Custom payment method added: ${clean}`,
        actor: 'Administrator',
        cat: 'System',
      });
    });
    setNewMethod('');
    notify(`Added payment method "${clean}".`, 'success');
  };

  const removePaymentMethod = (name: string) => {
    if (paymentMethods.length <= 1) {
      notify('Keep at least one payment method.', 'error');
      return;
    }
    updateState((d) => {
      d.cfg.paymentMethods = (d.cfg.paymentMethods || []).filter((m) => m !== name);
    });
    notify(`Removed "${name}".`, 'info');
  };

  const addExpenseCategory = () => {
    const clean = newExpCat.trim();
    if (!clean) return;
    if (expenseCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      notify('That expense category already exists.', 'error');
      return;
    }
    updateState((d) => {
      d.cfg.expenseCategories = [...(d.cfg.expenseCategories || []), clean];
      d.log.push({
        t: new Date().toISOString(),
        m: `Custom expense category added: ${clean}`,
        actor: 'Administrator',
        cat: 'System',
      });
    });
    setNewExpCat('');
    notify(`Added category "${clean}".`, 'success');
  };

  const removeExpenseCategory = (name: string) => {
    if (expenseCategories.length <= 1) {
      notify('Keep at least one expense category.', 'error');
      return;
    }
    updateState((d) => {
      d.cfg.expenseCategories = (d.cfg.expenseCategories || []).filter((c) => c !== name);
    });
    notify(`Removed "${name}".`, 'info');
  };

  const addCustomSetting = () => {
    const k = newSettingKey.trim();
    const v = newSettingValue.trim();
    if (!k || !v) {
      notify('Enter both a setting name and its value.', 'error');
      return;
    }
    updateState((d) => {
      d.cfg.customSettings = [
        ...(d.cfg.customSettings || []),
        { id: `cs_${uid()}`, key: k, value: v },
      ];
      d.log.push({
        t: new Date().toISOString(),
        m: `Custom setting added: ${k} = ${v}`,
        actor: 'Administrator',
        cat: 'System',
      });
    });
    setNewSettingKey('');
    setNewSettingValue('');
    notify(`Saved custom setting "${k}".`, 'success');
  };

  const updateCustomSettingValue = (id: string, value: string) => {
    updateState((d) => {
      const target = (d.cfg.customSettings || []).find((x) => x.id === id);
      if (target) target.value = value;
    });
  };

  const removeCustomSetting = (id: string) => {
    updateState((d) => {
      d.cfg.customSettings = (d.cfg.customSettings || []).filter((x) => x.id !== id);
    });
    notify('Custom setting removed.', 'info');
  };

  const handleChangeAdminPassword = (e: React.FormEvent) => {
    e.preventDefault();
    setPwErr('');
    if (state.cfg.ah && hashPw(curAdminPw) !== state.cfg.ah) {
      setPwErr('Current administrator password is incorrect.');
      return;
    }
    if (newAdminPw.length < 6) {
      setPwErr('Use at least 6 characters.');
      return;
    }
    if (newAdminPw !== newAdminPw2) {
      setPwErr('New passwords do not match.');
      return;
    }
    const ok = updateState((d) => {
      d.cfg.ah = hashPw(newAdminPw);
      d.log.push({
        t: new Date().toISOString(),
        m: 'Administrator password changed',
        actor: 'Administrator',
        cat: 'Security',
      });
    });
    if (ok) {
      setCurAdminPw('');
      setNewAdminPw('');
      setNewAdminPw2('');
      notify('Administrator password updated.', 'success');
    }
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

  const handleSaveSecurityAndBackup = () => {
    const curfew = /^\d{2}:\d{2}$/.test(cfgCurfewTime.trim()) ? cfgCurfewTime.trim() : '21:00';
    const maxHrs = Math.max(0.5, Math.min(24, Number(cfgMaxVisitHours) || 4));
    const remindDays = Math.max(1, Math.min(90, Math.round(Number(cfgBackupDays) || 7)));
    const ok = updateState((d) => {
      d.cfg.visitorCurfewTime = curfew;
      d.cfg.visitorMaxDurationHours = maxHrs;
      d.cfg.backupReminderDays = remindDays;
      d.log.push({
        t: new Date().toISOString(),
        m: `Security & backup schedule updated (Curfew ${curfew}, Max visit ${maxHrs}h, Backup reminder every ${remindDays}d)`,
        actor: 'Administrator',
        cat: 'Security',
      });
    });
    if (ok) notify('Security curfew and backup reminder settings saved.', 'success');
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
          ? 'Security Mode activated — high-alert banner is now visible on gate scanners.'
          : 'Security Mode deactivated — normal gate checks resumed.',
        nextVal ? 'info' : 'success'
      );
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

  const hasSubTabs = Boolean(greetingsContent || customizeContent);
  const lastBackupStr = state.cfg.lastBackupDate || state.cfg.lastDl;

  return (
    <div className="space-y-5 animate-view-in">
      {hasSubTabs && (
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]">
          {(
            [
              { id: 'general', label: 'General & Security', icon: <SettingsIcon className="w-3.5 h-3.5" /> },
              ...(greetingsContent
                ? [{ id: 'greetings' as const, label: 'Greetings & Campaigns', icon: <Sparkles className="w-3.5 h-3.5" /> }]
                : []),
              ...(customizeContent
                ? [{ id: 'customize' as const, label: 'Appearance & Profile', icon: <Palette className="w-3.5 h-3.5" /> }]
                : []),
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                currentSection === item.id
                  ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] font-semibold shadow-sm'
                  : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}

      {currentSection === 'greetings' && greetingsContent && <div>{greetingsContent}</div>}
      {currentSection === 'customize' && customizeContent && <div>{customizeContent}</div>}

      {currentSection === 'general' && (
    <div className="grid lg:grid-cols-12 gap-5">
      {/* Visitor Curfew, Security Mode & Automated Backup Reminders */}
      <div
        className={`lg:col-span-12 rounded-xl border p-5 space-y-4 ${
          state.cfg.securityModeEnabled
            ? 'border-red-500/70 bg-red-50/70 dark:bg-red-950/30'
            : 'bg-[var(--ui-surface)] border-[var(--ui-border)]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert
                className={`w-4 h-4 ${
                  state.cfg.securityModeEnabled ? 'text-red-600' : 'text-[var(--ui-accent)]'
                }`}
              />
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                Gate Security, Visitor Curfew &amp; Backup Reminders
              </h3>
              <StatusLabel tone={state.cfg.securityModeEnabled ? 'red' : 'green'}>
                {state.cfg.securityModeEnabled ? 'Security Mode ON' : 'Normal Mode'}
              </StatusLabel>
            </div>
            <p className="text-xs text-[var(--ui-muted)]">
              Configure the visitor closing curfew and maximum stay limit enforced by red flashing alerts at the gate, plus scheduled JSON backup reminders.
            </p>
          </div>
          <Button
            variant={state.cfg.securityModeEnabled ? 'danger' : 'secondary'}
            size="sm"
            onClick={handleToggleSecurityMode}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            {state.cfg.securityModeEnabled ? 'Deactivate Security Mode' : 'Activate Security Mode'}
          </Button>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="Visitor closing curfew (HH:mm)">
            <input
              type="time"
              value={cfgCurfewTime}
              onChange={(e) => setCfgCurfewTime(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Max visit duration (hours)">
            <input
              type="number"
              min={0.5}
              max={24}
              step={0.5}
              value={cfgMaxVisitHours}
              onChange={(e) => setCfgMaxVisitHours(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Backup reminder every (days)">
            <input
              type="number"
              min={1}
              max={90}
              value={cfgBackupDays}
              onChange={(e) => setCfgBackupDays(e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-[var(--ui-muted)]">
            Last downloaded backup:{' '}
            <span className="font-semibold text-[var(--ui-heading)] tabular-nums">
              {lastBackupStr || 'Never'}
            </span>
          </div>
          <Button variant="primary" size="sm" onClick={handleSaveSecurityAndBackup}>
            Save security &amp; backup settings
          </Button>
        </div>
      </div>

      {sampleSummary &&
        onOpenSampleResident &&
        onChangeSampleScenario &&
        onResetSampleResident && (
          <div className="lg:col-span-12">
            <SampleResidentCard
              summary={sampleSummary}
              currency={state.cfg.cur}
              onOpenPortal={onOpenSampleResident}
              onChangeScenario={onChangeSampleScenario}
              onReset={onResetSampleResident}
              onApprovePending={onApproveSamplePending}
            />
          </div>
        )}

      {/* Semester / Holiday Status Control Card */}
      <div className="lg:col-span-12 bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                Semester &amp; holiday status
              </h3>
              <StatusLabel tone={semStatus === 'holiday' ? 'amber' : 'green'}>
                {semStatus === 'holiday' ? 'Holiday Mode' : 'Active Semester'}
              </StatusLabel>
            </div>
            <p className="text-xs text-[var(--ui-muted)]">
              Resident accounts remain active even during holidays so residents can still sign in, view history, and make payments while seeing a clear semester/holiday status bar.
            </p>
          </div>
          {onOpenSemesterManager && (
            <Button variant="secondary" size="sm" onClick={onOpenSemesterManager}>
              Open Semester &amp; Rates updater
            </Button>
          )}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setSemStatus('active')}
            className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
              semStatus === 'active'
                ? 'border-[#226B4C] dark:border-[#7AD3A8] bg-[#ECF6F1] dark:bg-[#173528] ring-1 ring-[#226B4C]'
                : 'border-[var(--ui-border-strong)] hover:bg-[var(--ui-surface-subtle)]'
            }`}
          >
            <div className="font-semibold text-xs text-[var(--ui-heading)]">Active Semester</div>
            <div className="text-[11px] text-[var(--ui-muted)] mt-0.5">
              Normal in-session status ({state.cfg.sem}) shown across resident portals.
            </div>
          </button>
          <button
            type="button"
            onClick={() => setSemStatus('holiday')}
            className={`p-3.5 rounded-lg border text-left transition-all cursor-pointer ${
              semStatus === 'holiday'
                ? 'border-[#C28A28] bg-[#FCF7EC] dark:bg-[#3A2B12] ring-1 ring-[#C28A28]'
                : 'border-[var(--ui-border-strong)] hover:bg-[var(--ui-surface-subtle)]'
            }`}
          >
            <div className="font-semibold text-xs text-[var(--ui-heading)]">Holiday / Between Semesters</div>
            <div className="text-[11px] text-[var(--ui-muted)] mt-0.5">
              Shows holiday banner on all active portals while still accepting payments.
            </div>
          </button>
        </div>
        <Field label="Optional holiday status message shown to residents">
          <input
            value={holidayNote}
            maxLength={300}
            onChange={(e) => setHolidayNote(e.target.value)}
            placeholder="e.g. Holiday break until 15 September. Portal stays open for payments and room reservations."
            className={inputCls}
          />
        </Field>
        <Field label="Optional rental adjustment message shown on student portals">
          <textarea
            rows={2}
            value={rentalAdjNote}
            maxLength={600}
            onChange={(e) => setRentalAdjNote(e.target.value)}
            placeholder="e.g. Semester 2 single rooms adjust to MWK 480,000 and shared beds to MWK 320,000."
            className={inputCls}
          />
        </Field>
        <div className="flex justify-end">
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              const ok = updateState((d) => {
                d.cfg.semesterStatus = semStatus;
                d.cfg.holidayNotice = holidayNote.trim();
                d.cfg.rentalAdjustmentNotice = rentalAdjNote.trim();
                d.log.push({
                  t: new Date().toISOString(),
                  m: `Semester status saved as ${semStatus === 'holiday' ? 'Holiday Mode' : 'Active Semester'}`,
                  actor: 'Administrator',
                  cat: 'System',
                });
              });
              if (ok) notify('Semester, holiday & rental notice saved.', 'success');
            }}
          >
            Save semester status
          </Button>
        </div>
      </div>

      {/* Dedicated Home Slideshow Pictures Arrangement Section */}
      <div className="lg:col-span-12 bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-sm font-semibold text-[var(--ui-heading)] flex items-center gap-2">
              <Images className="w-4 h-4 text-[var(--ui-accent)]" />
              Home slideshow pictures
            </h3>
            <p className="text-xs text-[var(--ui-muted)]">
              Add, arrange, hide, or remove the pictures displayed in the frameless slideshow at the top of Resident &amp; Admin portals.
            </p>
          </div>
          {onOpenSlidesManager && (
            <button
              type="button"
              onClick={onOpenSlidesManager}
              className="text-xs font-medium text-[var(--ui-accent)] underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              Open full editor
            </button>
          )}
        </div>
        <SlideshowManagerContent
          slides={state.slides || []}
          columns={3}
          notify={notify}
          onSaveSlides={(nextSlides) => {
            if (onSaveSlides) {
              return onSaveSlides(nextSlides);
            }
            const ok = updateState((d) => {
              d.slides = nextSlides;
              d.log.push({
                t: new Date().toISOString(),
                m: `Home slideshow updated (${nextSlides.filter((s) => s.active).length} active slides)`,
                actor: 'Administrator',
                cat: 'System',
              });
            });
            return {
              localOk: ok,
              cloudStatus: ok ? 'local_only' : 'error',
              message: ok ? 'Saved locally.' : 'Could not save slides.',
            };
          }}
        />
      </div>
      {/* Left column: Identity, Terms, Custom Lists, Custom Settings */}
      <div className="lg:col-span-7 space-y-5">
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
            Hostel identity, semester & receipts
          </h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Official hostel name">
              <input
                value={cfgName}
                onChange={(e) => setCfgName(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Slogan">
              <input
                value={cfgSlogan}
                onChange={(e) => setCfgSlogan(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Location">
              <input
                value={cfgLocation}
                onChange={(e) => setCfgLocation(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Currency label">
              <input
                value={cfgCur}
                onChange={(e) => setCfgCur(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="WhatsApp country code (Malawi: 265)">
              <input
                value={cfgCc}
                onChange={(e) => setCfgCc(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Reminder lead days before due">
              <input
                type="number"
                min="1"
                value={cfgLead}
                onChange={(e) => setCfgLead(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Current semester name">
              <input
                value={semName}
                onChange={(e) => setSemName(e.target.value)}
                className={inputCls}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Start">
                <input
                  type="date"
                  value={semStart}
                  onChange={(e) => setSemStart(e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="End">
                <input
                  type="date"
                  value={semEnd}
                  onChange={(e) => setSemEnd(e.target.value)}
                  className={inputCls}
                />
              </Field>
            </div>
          </div>

          <Field
            label="Payment instructions shown to residents"
            hint="Appears inside the resident Submit Payment dialog (e.g. Airtel Money / Mpamba / bank account details)."
          >
            <textarea
              rows={2}
              value={cfgInstructions}
              onChange={(e) => setCfgInstructions(e.target.value)}
              className={inputCls}
            />
          </Field>

          <Field label="Official receipt footer message">
            <input
              value={cfgFooter}
              onChange={(e) => setCfgFooter(e.target.value)}
              placeholder="Thank you for staying with TENACITY Hostel."
              className={inputCls}
            />
          </Field>

          <Field label="Anonymous suggestion box link (Google Form URL)">
            <input
              value={cfgForm}
              onChange={(e) => setCfgForm(e.target.value)}
              placeholder="https://docs.google.com/forms/..."
              className={inputCls}
            />
          </Field>

          <Field
            label={`Hostel rules & rental terms (Version ${state.cfg.termsV})`}
            hint="Publishing changes increments the version and requires residents to accept again."
          >
            <textarea
              rows={5}
              value={cfgTerms}
              onChange={(e) => setCfgTerms(e.target.value)}
              className={inputCls}
            />
          </Field>

          <Button variant="primary" onClick={handleSaveIdentity}>
            Save settings & publish terms
          </Button>
        </div>

        {/* Student Header Cohort Tags (On / Auto / Off) */}
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Student header cohort tags
                </h3>
                <StatusLabel tone={cohortTagStatus.show ? 'green' : 'neutral'}>
                  {cohortTagStatus.show ? 'Active today' : 'Inactive today'}
                </StatusLabel>
              </div>
              <p className="text-xs text-[var(--ui-muted)]">
                Controls the student portal top bar greeting (e.g.{' '}
                <strong className="text-[var(--ui-heading)]">
                  Hello, AMBUYE FINALE Chikondi
                </strong>{' '}
                vs serious{' '}
                <strong className="text-[var(--ui-heading)]">Hello, Chikondi</strong>).
              </p>
            </div>
            <div className="text-xs text-[var(--ui-muted)] font-mono">
              Status:{' '}
              <span className="font-semibold text-[var(--ui-heading)]">
                {cohortTagStatus.label}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => handleSetCohortTagMode('auto')}
              className={`flex flex-col items-start gap-1 p-3 rounded-lg border text-left transition-all cursor-pointer ${
                currentCohortTagMode === 'auto'
                  ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-heading)] ring-1 ring-[var(--ui-accent)]'
                  : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] hover:bg-[var(--ui-surface-subtle)]'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="font-semibold text-xs text-[var(--ui-heading)]">
                  ⚡ Auto (Recommended)
                </span>
                {currentCohortTagMode === 'auto' && (
                  <CheckCircle2 className="w-4 h-4 text-[var(--ui-accent)] shrink-0" />
                )}
              </div>
              <span className="text-[11px] text-[var(--ui-muted)] leading-snug">
                Shows tags in first &amp; last 14 days of semester; serious mid-semester.
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSetCohortTagMode('always')}
              className={`flex flex-col items-start gap-1 p-3 rounded-lg border text-left transition-all cursor-pointer ${
                currentCohortTagMode === 'always'
                  ? 'border-[#226B4C] dark:border-[#7AD3A8] bg-[#ECF6F1] dark:bg-[#173528] text-[var(--ui-heading)] ring-1 ring-[#226B4C]'
                  : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] hover:bg-[var(--ui-surface-subtle)]'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="font-semibold text-xs text-[#226B4C] dark:text-[#7AD3A8]">
                  🟢 Always On
                </span>
                {currentCohortTagMode === 'always' && (
                  <CheckCircle2 className="w-4 h-4 text-[#226B4C] dark:text-[#7AD3A8] shrink-0" />
                )}
              </div>
              <span className="text-[11px] text-[var(--ui-muted)] leading-snug">
                Always displays cohort tags throughout the entire semester.
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSetCohortTagMode('off')}
              className={`flex flex-col items-start gap-1 p-3 rounded-lg border text-left transition-all cursor-pointer ${
                currentCohortTagMode === 'off'
                  ? 'border-[#B84B46] dark:border-[#F28B82] bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[var(--ui-heading)] ring-1 ring-[#B84B46]'
                  : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] hover:bg-[var(--ui-surface-subtle)]'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="font-semibold text-xs text-[#B84B46] dark:text-[#F28B82]">
                  ⚪ Off (Plain name only)
                </span>
                {currentCohortTagMode === 'off' && (
                  <CheckCircle2 className="w-4 h-4 text-[#B84B46] dark:text-[#F28B82] shrink-0" />
                )}
              </div>
              <span className="text-[11px] text-[var(--ui-muted)] leading-snug">
                Disabled at all times. Greetings only show student name.
              </span>
            </button>
          </div>
        </div>

        {/* Payment Plan Timeframes & Late Payment Reminders */}
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ui-heading)] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[var(--ui-accent)]" />
                Payment plan timeframes & late reminders
              </h3>
              <p className="text-xs text-[var(--ui-muted)] mt-0.5 leading-relaxed">
                Set when each payment plan is due and how many grace days apply before a student is marked late and reminded about missed months.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={handleResetPlanTimeframes}>
              <RotateCcw className="w-3.5 h-3.5" />
              Defaults
            </Button>
          </div>

          <div className="space-y-3">
            {/* Full upfront */}
            <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-semibold text-[var(--ui-heading)]">
                  {PLAN_LABELS.full}
                </span>
                <span className="text-[11px] text-[var(--ui-muted)]">
                  {formatPlanTimeframeSummary('full', { planTimeframes: planTf })}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Due days after start">
                  <input
                    type="number"
                    min="0"
                    max="90"
                    value={planTf.full.dueDaysAfterStart}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        full: {
                          ...p.full,
                          dueDaysAfterStart: Math.max(0, Math.min(90, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
                <Field label="Grace days before late">
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={planTf.full.graceDays}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        full: {
                          ...p.full,
                          graceDays: Math.max(0, Math.min(60, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
              </div>
            </div>

            {/* Two instalments */}
            <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-semibold text-[var(--ui-heading)]">
                  {PLAN_LABELS.twice}
                </span>
                <span className="text-[11px] text-[var(--ui-muted)]">
                  {formatPlanTimeframeSummary('twice', { planTimeframes: planTf })}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Field label="Part 1 days after start">
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={planTf.twice.firstDueDaysAfterStart}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        twice: {
                          ...p.twice,
                          firstDueDaysAfterStart: Math.max(0, Math.min(60, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
                <Field label="Part 2 after (months)">
                  <input
                    type="number"
                    min="1"
                    max="8"
                    value={planTf.twice.secondDueMonthsAfterStart}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        twice: {
                          ...p.twice,
                          secondDueMonthsAfterStart: Math.max(1, Math.min(8, Math.round(Number(e.target.value) || 1))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
                <Field label="Grace days">
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={planTf.twice.graceDays}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        twice: {
                          ...p.twice,
                          graceDays: Math.max(0, Math.min(60, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
              </div>
            </div>

            {/* Monthly instalments */}
            <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-semibold text-[var(--ui-heading)]">
                  {PLAN_LABELS.monthly}
                </span>
                <span className="text-[11px] text-[var(--ui-muted)]">
                  {formatPlanTimeframeSummary('monthly', { planTimeframes: planTf })}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Due day of month (0 = start day, 1–28)">
                  <input
                    type="number"
                    min="0"
                    max="28"
                    value={planTf.monthly.dueDayOfMonth}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        monthly: {
                          ...p.monthly,
                          dueDayOfMonth: Math.max(0, Math.min(28, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
                <Field label="Grace days before late">
                  <input
                    type="number"
                    min="0"
                    max="31"
                    value={planTf.monthly.graceDays}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        monthly: {
                          ...p.monthly,
                          graceDays: Math.max(0, Math.min(31, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
              </div>
            </div>

            {/* Strictly monthly */}
            <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-semibold text-[var(--ui-heading)]">
                  {PLAN_LABELS.strict}
                </span>
                <span className="text-[11px] text-[var(--ui-muted)]">
                  {formatPlanTimeframeSummary('strict', { planTimeframes: planTf })}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Due day of month (0 = alloc. day, 1–28)">
                  <input
                    type="number"
                    min="0"
                    max="28"
                    value={planTf.strict.dueDayOfMonth}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        strict: {
                          ...p.strict,
                          dueDayOfMonth: Math.max(0, Math.min(28, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
                <Field label="Grace days before late">
                  <input
                    type="number"
                    min="0"
                    max="31"
                    value={planTf.strict.graceDays}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        strict: {
                          ...p.strict,
                          graceDays: Math.max(0, Math.min(31, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
              </div>
            </div>

            {/* Special agreement */}
            <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-semibold text-[var(--ui-heading)]">
                  {PLAN_LABELS.special}
                </span>
                <span className="text-[11px] text-[var(--ui-muted)]">
                  {formatPlanTimeframeSummary('special', { planTimeframes: planTf })}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Due days after start">
                  <input
                    type="number"
                    min="0"
                    max="120"
                    value={planTf.special.dueDaysAfterStart}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        special: {
                          ...p.special,
                          dueDaysAfterStart: Math.max(0, Math.min(120, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
                <Field label="Grace days before late">
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={planTf.special.graceDays}
                    onChange={(e) =>
                      setPlanTf((p) => ({
                        ...p,
                        special: {
                          ...p.special,
                          graceDays: Math.max(0, Math.min(60, Math.round(Number(e.target.value) || 0))),
                        },
                      }))
                    }
                    className={`${inputCls} text-xs py-1.5`}
                  />
                </Field>
              </div>
            </div>

            <Field
              label="Repeat late-payment notification every (days)"
              hint="Students with missed months receive another in-app reminder at this interval until paid."
            >
              <input
                type="number"
                min="1"
                max="60"
                value={planTf.repeatReminderDays}
                onChange={(e) =>
                  setPlanTf((p) => ({
                    ...p,
                    repeatReminderDays: Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 7))),
                  }))
                }
                className={`${inputCls} text-xs py-1.5 max-w-[160px]`}
              />
            </Field>
          </div>

          <p className="text-[11px] text-[var(--ui-subtle)]">
            These timeframes guide due-date schedules and late-payment notifications only—existing receipts, ledger balances, and double-entry accounting are never altered.
          </p>

          <Button variant="primary" size="sm" onClick={handleSavePlanTimeframes}>
            Save payment timeframes
          </Button>
        </div>

        {/* Custom Settings (Add / Edit / Delete any setting) */}
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Custom hostel settings
            </h3>
            <p className="text-xs text-[var(--ui-muted)]">
              Add, edit, or remove your own operational settings (e.g. caretaker phone, quiet hours, gate closing time).
            </p>
          </div>
          <div className="divide-y divide-[var(--ui-divider)]">
            {customSettings.length === 0 ? (
              <p className="text-xs text-[var(--ui-subtle)] py-2">No custom settings added yet.</p>
            ) : (
              customSettings.map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2"
                >
                  <span className="text-xs font-semibold text-[var(--ui-heading)] sm:w-44 shrink-0">
                    {item.key}
                  </span>
                  <input
                    value={item.value}
                    onChange={(e) => updateCustomSettingValue(item.id, e.target.value)}
                    className={`${inputCls} text-xs py-1.5`}
                  />
                  <button
                    type="button"
                    onClick={() => removeCustomSetting(item.id)}
                    aria-label={`Remove ${item.key}`}
                    className="p-2 rounded-lg text-[#B84B46] dark:text-[#F49B96] hover:bg-[#FAE9E8] dark:hover:bg-[#3B1E1D] transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="grid sm:grid-cols-12 gap-2 pt-2 border-t border-[var(--ui-divider)]">
            <input
              value={newSettingKey}
              onChange={(e) => setNewSettingKey(e.target.value)}
              placeholder="Setting name (e.g. Gate closing)"
              className={`${inputCls} sm:col-span-5`}
            />
            <input
              value={newSettingValue}
              onChange={(e) => setNewSettingValue(e.target.value)}
              placeholder="Value (e.g. 22:00)"
              className={`${inputCls} sm:col-span-5`}
            />
            <Button
              variant="primary"
              size="sm"
              onClick={addCustomSetting}
              className="sm:col-span-2"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </Button>
          </div>
        </div>

        {/* Custom Payment Methods & Expense Categories */}
        <div className="grid sm:grid-cols-2 gap-5">
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Payment methods
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {paymentMethods.map((m) => (
                <span
                  key={m}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ui-heading)]"
                >
                  {m}
                  <button
                    type="button"
                    onClick={() => removePaymentMethod(m)}
                    aria-label={`Remove ${m}`}
                    className="text-[var(--ui-subtle)] hover:text-[#B84B46] dark:hover:text-[#F49B96] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newMethod}
                onChange={(e) => setNewMethod(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addPaymentMethod())}
                placeholder="e.g. NBM Mo626"
                className={`${inputCls} text-xs`}
              />
              <Button variant="secondary" size="sm" onClick={addPaymentMethod}>
                Add
              </Button>
            </div>
          </div>

          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Expense categories
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {expenseCategories.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ui-heading)]"
                >
                  {c}
                  <button
                    type="button"
                    onClick={() => removeExpenseCategory(c)}
                    aria-label={`Remove ${c}`}
                    className="text-[var(--ui-subtle)] hover:text-[#B84B46] dark:hover:text-[#F49B96] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newExpCat}
                onChange={(e) => setNewExpCat(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addExpenseCategory())}
                placeholder="e.g. Internet"
                className={`${inputCls} text-xs`}
              />
              <Button variant="secondary" size="sm" onClick={addExpenseCategory}>
                Add
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Right column: Security Center, Cloud Sync, Source ZIP, Password, Backups, Maintenance */}
      <div className="lg:col-span-5 space-y-5">
        <SecurityCenterCard
          state={state}
          updateState={updateState}
          cloudEmail={cloudEmail}
          notify={notify}
        />

        {/* Online Cloud Sync & Offline Autonomy */}
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ui-heading)] flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[var(--ui-accent)]" />
                Online cloud sync & offline access
              </h3>
              <p className="text-xs text-[var(--ui-muted)] mt-1 leading-relaxed">
                Synced with your free Firebase Firestore database with built-in offline
                caching. Even if servers are down, local storage and the installed app
                keep working independently.
              </p>
            </div>
            <CloudStatusBadge
              syncState={syncState}
              cloudEmail={cloudEmail}
              pendingCount={pendingSyncCount}
              conflictCount={conflictCount}
              onRetrySync={onRetrySync}
              onOpenConflicts={onOpenConflicts}
            />
          </div>

          {cloudEmail && (
            <div className="text-[11px] text-[var(--ui-muted)] rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3 py-2 space-y-0.5">
              <div>
                Connected account: <strong className="text-[var(--ui-heading)]">{cloudEmail}</strong>
              </div>
              {lastCloudSync && (
                <div className="tabular-nums">
                  Last synced: {new Date(lastCloudSync).toLocaleString()}
                </div>
              )}
              {pendingSyncCount > 0 && (
                <div className="text-[#8F7030] dark:text-[#F4C46B] font-medium">
                  {pendingSyncCount} change(s) queued to sync automatically when online.
                </div>
              )}
              {conflictCount > 0 && (
                <div className="text-[#A23B36] dark:text-[#F49B96] font-medium">
                  {conflictCount} sync conflict(s) awaiting your decision.
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {!cloudEmail && onGoogleSignIn && (
              <Button variant="primary" size="sm" onClick={onGoogleSignIn}>
                <Cloud className="w-3.5 h-3.5" />
                Connect Google Cloud Sync
              </Button>
            )}
            {conflictCount > 0 && onOpenConflicts && (
              <Button variant="danger" size="sm" onClick={onOpenConflicts}>
                Resolve conflicts ({conflictCount})
              </Button>
            )}
            {cloudEmail && pendingSyncCount > 0 && onRetrySync && (
              <Button variant="primary" size="sm" onClick={onRetrySync}>
                <RefreshCw className="w-3.5 h-3.5" />
                Retry pending sync ({pendingSyncCount})
              </Button>
            )}
            {cloudEmail && onPullCloud && (
              <Button variant="secondary" size="sm" onClick={onPullCloud}>
                <RefreshCw className="w-3.5 h-3.5" />
                Pull latest from cloud
              </Button>
            )}
            {cloudEmail && cloudIsAdmin && onPushCloud && (
              <Button variant="primary" size="sm" onClick={onPushCloud}>
                <Upload className="w-3.5 h-3.5" />
                Push local data to cloud
              </Button>
            )}
            <PWAInstallButton variant="light" />
          </div>
          <p className="text-[11px] text-[var(--ui-subtle)] leading-relaxed">
            Tip: Review and tighten your <span className="font-mono">firestore.rules</span>{' '}
            file before sharing the online platform widely.
          </p>
        </div>

        {/* Google Sheets & Drive Export / Sync */}
        <GoogleSheetsCard state={state} notify={notify} />

        {/* Source Code Ownership (Private — removed from public web access) */}
        <div className="bg-[var(--ui-sidebar)] text-[var(--ui-sidebar-text)] rounded-xl p-5 space-y-3 border border-[var(--ui-secondary)]/40">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-white/10 shrink-0">
              <FileArchive className="w-5 h-5 text-[var(--ui-secondary)]" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[var(--ui-sidebar-text)]">
                Private source code & recovery guide
              </h3>
              <p className="text-xs text-[var(--ui-sidebar-muted)] mt-1 leading-relaxed">
                For your security, the source code ZIP and{' '}
                <span className="font-mono text-[#F4E3B7]">RECOVERY_AND_MANUAL.md</span>{' '}
                are <strong>no longer hosted at a public web URL</strong>. Access and
                export them privately from your project workspace or private GitHub
                repository so no visitor can download them online.
              </p>
            </div>
          </div>
          <div className="rounded-lg bg-white/8 border border-white/12 px-3 py-2 text-[11px] text-[var(--ui-sidebar-muted)]">
            Private archive location: <span className="font-mono">private-backups/tenacity-hostel-source.zip</span>
          </div>
        </div>

        {/* Change / Set Offline Admin Password */}
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--ui-heading)] flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[var(--ui-accent)]" />
            {state.cfg.ah ? 'Administrator password' : 'Set offline administrator password'}
          </h3>
          <form onSubmit={handleChangeAdminPassword} className="space-y-3">
            {state.cfg.ah && (
              <Field label="Current password">
                <input
                  type="password"
                  value={curAdminPw}
                  onChange={(e) => setCurAdminPw(e.target.value)}
                  className={inputCls}
                />
              </Field>
            )}
            <Field label="New password (6+ characters)">
              <input
                type="password"
                value={newAdminPw}
                onChange={(e) => setNewAdminPw(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Confirm new password">
              <input
                type="password"
                value={newAdminPw2}
                onChange={(e) => setNewAdminPw2(e.target.value)}
                className={inputCls}
              />
            </Field>
            {pwErr && <div className="text-xs text-[#B84B46] dark:text-[#F49B96] font-medium">{pwErr}</div>}
            <Button type="submit" variant="secondary" size="sm">
              {state.cfg.ah ? 'Update admin password' : 'Save offline admin password'}
            </Button>
          </form>
        </div>

        {/* Backups & Data Recovery */}
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
            Backups & data recovery
          </h3>
          <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
            Automatic daily snapshots are stored in this browser (last 14 days).
            Download a JSON backup weekly and keep an independent copy.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={handleDownloadBackup}>
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="w-3.5 h-3.5" />
              Restore JSON
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              hidden
              onChange={handleRestoreFile}
            />
          </div>
          <div className="divide-y divide-[var(--ui-divider)] text-xs max-h-48 overflow-y-auto">
            {Object.keys(listBackups())
              .sort()
              .reverse()
              .map((dateKey) => (
                <div
                  key={dateKey}
                  className="py-2 flex items-center justify-between"
                >
                  <span className="tabular-nums">{dateKey}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const raw = listBackups()[dateKey];
                      if (raw) {
                        onReplaceState(JSON.parse(raw));
                        notify(`Restored snapshot from ${dateKey}.`, 'success');
                      }
                    }}
                  >
                    Restore
                  </Button>
                </div>
              ))}
          </div>
        </div>

        {/* Audit & Maintenance */}
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
            Audit & maintenance
          </h3>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={onOpenAudit}>
              <History className="w-3.5 h-3.5" />
              View audit log ({state.log.length})
            </Button>
            {onOpenSampleResident && (
              <Button variant="secondary" size="sm" onClick={onOpenSampleResident}>
                <Eye className="w-3.5 h-3.5" />
                Open sample resident app
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={onOpenLoadSample}>
              Load sample data
            </Button>
            <Button variant="danger" size="sm" onClick={onOpenClearAll}>
              Clear all data
            </Button>
          </div>
        </div>
      </div>
    </div>
      )}
    </div>
  );
};

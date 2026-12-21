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
} from 'lucide-react';
import {
  hashPw,
  today,
  uid,
} from '../lib/constants';
import { downloadJson, listBackups } from '../lib/storage';
import type { HostelState } from '../types';
import { CloudStatusBadge, PWAInstallButton, type CloudSyncState } from './PWAControls';
import { GoogleSheetsCard } from './GoogleSheetsCard';
import { SecurityCenterCard } from './SecurityCenterCard';
import { Button, Field, inputCls } from './ui';

interface SettingsPanelProps {
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  onReplaceState: (next: HostelState) => void;
  onOpenAudit: () => void;
  onOpenLoadSample: () => void;
  onOpenClearAll: () => void;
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
}

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  state,
  updateState,
  onReplaceState,
  onOpenAudit,
  onOpenLoadSample,
  onOpenClearAll,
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
}) => {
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

  return (
    <div className="grid lg:grid-cols-12 gap-5 animate-view-in">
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
        <div className="bg-[var(--ui-sidebar)] text-[var(--ui-sidebar-text)] rounded-xl p-5 space-y-3 border border-[var(--ui-gold)]/40">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-white/10 shrink-0">
              <FileArchive className="w-5 h-5 text-[var(--ui-gold)]" />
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
  );
};

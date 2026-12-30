import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  ClipboardList,
  Clock,
  Copy,
  Download,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type {
  HostelState,
  StaffAccount,
  StaffPermission,
  StaffRolePreset,
  SyncOutcome,
  VisitorPass,
} from '../types';
import {
  STAFF_PERMISSIONS,
  STAFF_ROLE_PRESETS,
  buildStaffCredentialsWhatsAppUrl,
  computeEffectivePassStatus,
  deleteStaffAccount,
  fetchAllStaffAccounts,
  fetchAllVisitorPasses,
  formatGateTime,
  formatVisitDuration,
  revokeVisitorPassCloud,
  saveStaffAccount,
} from '../lib/visitorPass';
import { exportRowsToCsv } from '../lib/reports';
import { GateScannerView } from './GateScannerView';
import {
  Button,
  EmptyState,
  Field,
  Modal,
  StatusLabel,
  inputCls,
} from './ui';

type SubTab = 'staff' | 'scanner' | 'log';

interface AdminStaffManagerProps {
  state: HostelState;
  cloudLinked: boolean;
  cloudUid?: string;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  updateStateAndSync?: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  initialGatePassCode?: string;
}

const ROLE_PRESET_NAMES = Object.keys(STAFF_ROLE_PRESETS) as StaffRolePreset[];

function deriveUsernameFromEmail(email: string, existing: StaffAccount[], currentId?: string): string {
  const local = email.split('@')[0] || 'staff';
  const base = local
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 48);
  const root = base.length >= 2 ? base : 'staff';
  let candidate = root;
  let counter = 2;
  while (
    existing.some(
      (s) => s.username.toLowerCase() === candidate && s.id !== currentId
    )
  ) {
    candidate = `${root.slice(0, 44)}.${counter}`;
    counter += 1;
  }
  return candidate;
}

export const AdminStaffManager: React.FC<AdminStaffManagerProps> = ({
  state,
  cloudLinked,
  cloudUid,
  updateState,
  updateStateAndSync,
  notify,
  initialGatePassCode,
}) => {
  const [subTab, setSubTab] = useState<SubTab>(initialGatePassCode ? 'scanner' : 'staff');
  const [syncing, setSyncing] = useState(false);

  // Create / Edit Staff Modal
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffAccount | null>(null);
  const [staffName, setStaffName] = useState('');
  const [roleLabel, setRoleLabel] = useState<StaffRolePreset>('Security Guard');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [active, setActive] = useState(true);
  const [permissions, setPermissions] = useState<StaffPermission[]>(
    STAFF_ROLE_PRESETS['Security Guard']
  );
  const [saving, setSaving] = useState(false);

  // Google Sign-In invite modal after creating a staff account
  const [shareStaff, setShareStaff] = useState<StaffAccount | null>(null);
  const [copiedField, setCopiedField] = useState<'all' | 'email' | null>(null);

  // Confirm delete modal
  const [deleteTarget, setDeleteTarget] = useState<StaffAccount | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Visitor log filters
  const [logSearch, setLogSearch] = useState('');
  const [logFilter, setLogFilter] = useState<
    'all' | 'Active' | 'Checked In' | 'Used' | 'Expired' | 'Revoked'
  >('all');
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const staffList = useMemo(() => state.staffAccounts || [], [state.staffAccounts]);
  const passes = useMemo(() => state.visitorPasses || [], [state.visitorPasses]);

  const activeStaffCount = useMemo(
    () => staffList.filter((s) => s.active).length,
    [staffList]
  );

  const insideCount = useMemo(
    () => passes.filter((p) => computeEffectivePassStatus(p) === 'Checked In').length,
    [passes]
  );

  const activePassCount = useMemo(
    () => passes.filter((p) => computeEffectivePassStatus(p) === 'Active').length,
    [passes]
  );

  const syncFromCloud = useCallback(
    async (showToast = false) => {
      if (!cloudLinked) return;
      setSyncing(true);
      try {
        const [remoteStaff, remotePasses] = await Promise.all([
          fetchAllStaffAccounts(),
          fetchAllVisitorPasses(),
        ]);
        updateState((d) => {
          if (remoteStaff.length > 0 || (d.staffAccounts || []).length === 0) {
            d.staffAccounts = remoteStaff;
          } else {
            const byId = new Map<string, StaffAccount>();
            for (const s of d.staffAccounts || []) byId.set(s.id, s);
            for (const s of remoteStaff) byId.set(s.id, s);
            d.staffAccounts = Array.from(byId.values());
          }
          d.visitorPasses = remotePasses;
        });
        if (showToast) {
          notify('Staff accounts and visitor logs refreshed.', 'success');
        }
      } catch (err) {
        if (showToast) {
          notify(
            err instanceof Error ? err.message : 'Could not refresh cloud staff records.',
            'error'
          );
        }
      } finally {
        setSyncing(false);
      }
    },
    [cloudLinked, notify, updateState]
  );

  useEffect(() => {
    void syncFromCloud(false);
  }, [syncFromCloud]);

  const openCreateModal = () => {
    setEditingStaff(null);
    setStaffName('');
    setRoleLabel('Security Guard');
    setEmail('');
    setPhone('');
    setActive(true);
    setPermissions([...STAFF_ROLE_PRESETS['Security Guard']]);
    setEditorOpen(true);
  };

  const openEditModal = (staff: StaffAccount) => {
    setEditingStaff(staff);
    setStaffName(staff.name);
    setRoleLabel(staff.roleLabel);
    setEmail(staff.email || '');
    setPhone(staff.phone || '');
    setActive(staff.active);
    setPermissions([...staff.permissions]);
    setEditorOpen(true);
  };

  const handleRolePresetChange = (nextPreset: StaffRolePreset) => {
    setRoleLabel(nextPreset);
    if (nextPreset !== 'Custom') {
      setPermissions([...STAFF_ROLE_PRESETS[nextPreset]]);
    }
  };

  const togglePermission = (perm: StaffPermission) => {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
    setRoleLabel('Custom');
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = staffName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();

    if (!cleanName) {
      notify('Enter the staff member’s full name.', 'error');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      notify('Enter a valid Google email address for this staff member.', 'error');
      return;
    }
    const dupEmail = staffList.find(
      (s) => (s.email || '').toLowerCase() === cleanEmail && s.id !== editingStaff?.id
    );
    if (dupEmail) {
      notify(`Email "${cleanEmail}" is already linked to ${dupEmail.name}.`, 'error');
      return;
    }
    if (permissions.length === 0) {
      notify('Assign at least one portal permission for this staff account.', 'error');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      const derivedUsername =
        editingStaff && (editingStaff.email || '').toLowerCase() === cleanEmail
          ? editingStaff.username
          : deriveUsernameFromEmail(cleanEmail, staffList, editingStaff?.id);
      const emailChanged =
        editingStaff && (editingStaff.email || '').toLowerCase() !== cleanEmail;
      const ownerUid = emailChanged ? undefined : editingStaff?.ownerUid;

      const record: StaffAccount = {
        id: editingStaff?.id || `staff_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        roleLabel,
        username: derivedUsername,
        passwordHash: 'google-auth',
        email: cleanEmail,
        phone: cleanPhone || undefined,
        ownerUid,
        permissions: Array.from(new Set(permissions)),
        active,
        createdAt: editingStaff?.createdAt || now,
        updatedAt: now,
        lastLoginAt: editingStaff?.lastLoginAt,
      };

      if (cloudLinked) {
        await saveStaffAccount(record);
      }

      const applyLocal = (d: HostelState) => {
        const list = [...(d.staffAccounts || [])];
        const idx = list.findIndex((s) => s.id === record.id);
        if (idx >= 0) list[idx] = record;
        else list.unshift(record);
        d.staffAccounts = list;
        d.log.push({
          t: now,
          m: editingStaff
            ? `Updated staff portal account: ${record.name} (${record.roleLabel})`
            : `Created staff portal account: ${record.name} (${record.roleLabel})`,
          actor: 'Administrator',
          cat: 'Security',
        });
      };

      if (updateStateAndSync) {
        await updateStateAndSync(applyLocal);
      } else {
        updateState(applyLocal);
      }

      setEditorOpen(false);
      notify(
        editingStaff
          ? `Updated ${record.name}’s portal account.`
          : `Added ${record.name}. Share the Google sign-in invite below.`,
        'success'
      );

      if (!editingStaff || emailChanged) {
        setShareStaff(record);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to save staff account.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (staff: StaffAccount) => {
    const updated: StaffAccount = {
      ...staff,
      active: !staff.active,
      updatedAt: new Date().toISOString(),
    };
    try {
      if (cloudLinked) {
        await saveStaffAccount(updated);
      }
      const applyLocal = (d: HostelState) => {
        d.staffAccounts = (d.staffAccounts || []).map((s) =>
          s.id === updated.id ? updated : s
        );
        d.log.push({
          t: new Date().toISOString(),
          m: `${updated.active ? 'Reactivated' : 'Suspended'} staff account: ${updated.name}`,
          actor: 'Administrator',
          cat: 'Security',
        });
      };
      if (updateStateAndSync) {
        await updateStateAndSync(applyLocal);
      } else {
        updateState(applyLocal);
      }
      notify(
        updated.active
          ? `${updated.name} reactivated and can sign in.`
          : `${updated.name} suspended. Access is revoked immediately.`,
        updated.active ? 'success' : 'info'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update staff status.', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (cloudLinked) {
        await deleteStaffAccount(deleteTarget);
      }
      const applyLocal = (d: HostelState) => {
        d.staffAccounts = (d.staffAccounts || []).filter((s) => s.id !== deleteTarget.id);
        d.log.push({
          t: new Date().toISOString(),
          m: `Removed staff portal account: ${deleteTarget.name}`,
          actor: 'Administrator',
          cat: 'Security',
        });
      };
      if (updateStateAndSync) {
        await updateStateAndSync(applyLocal);
      } else {
        updateState(applyLocal);
      }
      notify(`Removed ${deleteTarget.name} from staff portals.`, 'success');
      setDeleteTarget(null);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete staff account.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleRevokePass = async (pass: VisitorPass) => {
    setRevokingId(pass.id);
    try {
      const updated = cloudLinked
        ? await revokeVisitorPassCloud(pass)
        : ({
            ...pass,
            status: 'Revoked' as const,
            revokedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          } as VisitorPass);
      updateState((d) => {
        d.visitorPasses = (d.visitorPasses || []).map((p) =>
          p.id === updated.id ? updated : p
        );
      });
      notify(`Revoked pass ${pass.code} for ${pass.visitorName}.`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not revoke pass.', 'error');
    } finally {
      setRevokingId(null);
    }
  };

  const copyText = async (text: string, field: 'all' | 'email') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      notify('Could not copy automatically. Please copy the text manually.', 'error');
    }
  };

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return passes
      .map((p) => ({ pass: p, effective: computeEffectivePassStatus(p) }))
      .filter(({ pass, effective }) => {
        if (logFilter !== 'all' && effective !== logFilter) return false;
        if (!q) return true;
        return (
          pass.code.toLowerCase().includes(q) ||
          pass.visitorName.toLowerCase().includes(q) ||
          (pass.visitorRelationship || '').toLowerCase().includes(q) ||
          pass.hostName.toLowerCase().includes(q) ||
          (pass.hostCode || '').toLowerCase().includes(q) ||
          (pass.hostRoom || '').toLowerCase().includes(q) ||
          pass.visitorCategory.toLowerCase().includes(q) ||
          (pass.checkInByName || '').toLowerCase().includes(q) ||
          (pass.checkOutByName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.pass.createdAt || '').localeCompare(a.pass.createdAt || ''));
  }, [passes, logFilter, logSearch]);

  const handleExportSecurityCsv = () => {
    if (filteredLogs.length === 0) {
      notify('No visitor log records to export.', 'info');
      return;
    }
    exportRowsToCsv(
      `tncty-visitor-security-report-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        [
          'Pass Code',
          'Status',
          'Visitor Name',
          'Visitor Category',
          'Relationship',
          'Visitor Phone',
          'Purpose',
          'Responsible Resident',
          'Resident ID',
          'Room',
          'Valid Date',
          'Valid Window',
          'Check-In Time',
          'Check-In Gate Staff',
          'Check-Out Time',
          'Check-Out Gate Staff',
          'Duration Inside',
          'Gate Note',
        ],
        ...filteredLogs.map(({ pass, effective }) => [
          pass.code,
          effective,
          pass.visitorName,
          pass.visitorCategory,
          pass.visitorRelationship || '—',
          pass.visitorPhone || '—',
          pass.purpose || '—',
          pass.hostName,
          pass.hostCode || '—',
          pass.hostRoom || '—',
          pass.validDate,
          `${pass.validFrom || '00:00'} - ${pass.validUntil || '23:59'}`,
          pass.checkInAt ? formatGateTime(pass.checkInAt) : '—',
          pass.checkInByName || '—',
          pass.checkOutAt ? formatGateTime(pass.checkOutAt) : '—',
          pass.checkOutByName || '—',
          formatVisitDuration(pass.checkInAt, pass.checkOutAt),
          pass.gateNote || '—',
        ]),
      ]
    );
    notify('Visitor security report CSV downloaded.', 'success');
  };

  const statusTone = (status: ReturnType<typeof computeEffectivePassStatus>) => {
    if (status === 'Active') return 'green' as const;
    if (status === 'Checked In') return 'amber' as const;
    if (status === 'Revoked') return 'red' as const;
    return 'neutral' as const;
  };

  return (
    <div className="space-y-6 animate-view-in">
      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--ui-muted)]">Active Staff Portals</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[var(--ui-heading)]">
              {activeStaffCount}
              <span className="ml-1.5 text-sm font-normal text-[var(--ui-muted)]">
                / {staffList.length}
              </span>
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]">
            <ShieldCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--ui-muted)]">Visitors Inside Now</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#9A631A] dark:text-[#F4C46B]">
              {insideCount}
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FCF2DF] dark:bg-[#3A2B12] text-[#8E5B16] dark:text-[#F4C46B]">
            <Clock className="h-5 w-5" />
          </div>
        </div>

        <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[var(--ui-muted)]">Unused Active Passes</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-[#226B4C] dark:text-[#7AD3A8]">
              {activePassCount}
            </p>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E6F4ED] dark:bg-[#173528] text-[#226B4C] dark:text-[#7AD3A8]">
            <QrCode className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--ui-border)] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('staff')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition cursor-pointer ${
              subTab === 'staff'
                ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] shadow-xs'
                : 'bg-[var(--ui-surface)] text-[var(--ui-heading)] border border-[var(--ui-border)] hover:bg-[var(--ui-surface-subtle)]'
            }`}
          >
            <Users className="h-4 w-4" />
            Staff Accounts
          </button>
          <button
            type="button"
            onClick={() => setSubTab('scanner')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition cursor-pointer ${
              subTab === 'scanner'
                ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] shadow-xs'
                : 'bg-[var(--ui-surface)] text-[var(--ui-heading)] border border-[var(--ui-border)] hover:bg-[var(--ui-surface-subtle)]'
            }`}
          >
            <QrCode className="h-4 w-4" />
            Gate Scanner
          </button>
          <button
            type="button"
            onClick={() => setSubTab('log')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition cursor-pointer ${
              subTab === 'log'
                ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] shadow-xs'
                : 'bg-[var(--ui-surface)] text-[var(--ui-heading)] border border-[var(--ui-border)] hover:bg-[var(--ui-surface-subtle)]'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Security &amp; Visitor Log
          </button>
        </div>

        <div className="flex items-center gap-2">
          {cloudLinked && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void syncFromCloud(true)}
              disabled={syncing}
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          )}
          {subTab === 'staff' && (
            <Button variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Add Staff Portal
            </Button>
          )}
        </div>
      </div>

      {/* STAFF ACCOUNTS TAB */}
      {subTab === 'staff' && (
        <div className="space-y-4">
          {staffList.length === 0 ? (
            <EmptyState
              title="No staff accounts yet"
              description="Create accounts for security guards, caretakers, maintenance staff, or front-desk helpers. Each account only sees the tools you assign."
              action={
                <Button variant="primary" onClick={openCreateModal}>
                  <Plus className="h-4 w-4" />
                  Create First Staff Account
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {staffList.map((staff) => (
                <div
                  key={staff.id}
                  className={`rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 space-y-3 ${
                    !staff.active ? 'opacity-75' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-semibold text-[var(--ui-heading)]">
                          {staff.name}
                        </h3>
                        <StatusLabel tone={staff.active ? 'green' : 'red'}>
                          {staff.active ? 'Active' : 'Suspended'}
                        </StatusLabel>
                      </div>
                      <p className="mt-0.5 text-sm text-[var(--ui-muted)]">
                        {staff.roleLabel}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setShareStaff(staff)}
                        title="Share Google sign-in invite"
                      >
                        <MessageCircle className="h-4 w-4 text-[#226B4C] dark:text-[#7AD3A8]" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditModal(staff)}
                        title="Edit account and permissions"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleToggleActive(staff)}
                        title={staff.active ? 'Suspend account' : 'Reactivate account'}
                      >
                        {staff.active ? (
                          <UserX className="h-4 w-4 text-[#9A631A] dark:text-[#F4C46B]" />
                        ) : (
                          <UserCheck className="h-4 w-4 text-[#226B4C] dark:text-[#7AD3A8]" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteTarget(staff)}
                        title="Remove staff account"
                      >
                        <Trash2 className="h-4 w-4 text-[#B84B46] dark:text-[#F28B82]" />
                      </Button>
                    </div>
                  </div>

                  <div className="text-xs text-[var(--ui-muted)] space-y-1">
                    <p>
                      Google Sign-In:{' '}
                      <span
                        className={`font-medium ${
                          staff.ownerUid
                            ? 'text-[#226B4C] dark:text-[#7AD3A8]'
                            : 'text-[#9A631A] dark:text-[#F4C46B]'
                        }`}
                      >
                        {staff.ownerUid
                          ? 'Google connected'
                          : 'Awaiting first Google sign-in'}
                      </span>
                    </p>
                    {staff.email && (
                      <p>
                        Gmail:{' '}
                        <span className="font-medium text-[var(--ui-heading)]">{staff.email}</span>
                      </p>
                    )}
                    {staff.phone && (
                      <p>
                        Phone:{' '}
                        <span className="font-medium text-[var(--ui-heading)]">{staff.phone}</span>
                      </p>
                    )}
                    {staff.lastLoginAt && (
                      <p>
                        Last sign-in:{' '}
                        <span className="tabular-nums text-[var(--ui-heading)]">
                          {formatGateTime(staff.lastLoginAt)}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="border-t border-[var(--ui-border)] pt-2.5">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--ui-muted)]">
                      Assigned Portal Access ({staff.permissions.length})
                    </p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--ui-ink)]">
                      {staff.permissions.map((perm) => {
                        const meta = STAFF_PERMISSIONS.find((p) => p.key === perm);
                        return (
                          <span key={perm} className="inline-flex items-center gap-1">
                            <Check className="h-3.5 w-3.5 text-[var(--ui-accent)]" />
                            {meta?.label || perm}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* GATE SCANNER TAB */}
      {subTab === 'scanner' && (
        <GateScannerView
          state={state}
          cloudLinked={cloudLinked}
          actorId={cloudUid || 'admin'}
          actorName="Administrator"
          updateState={updateState}
          notify={notify}
          initialCode={initialGatePassCode || null}
        />
      )}

      {/* SECURITY & VISITOR REPORT TAB */}
      {subTab === 'log' && (
        <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] overflow-hidden print-only-area">
          <div className="flex flex-col gap-3 p-4 border-b border-[var(--ui-border)] lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-base font-semibold text-[var(--ui-heading)]">
                Security &amp; Visitor Pass Report
              </h3>
              <p className="text-xs text-[var(--ui-muted)]">
                Full gate audit trail tracking responsible resident, visitor relationship, gate staff on duty (in/out), timestamps, and time spent inside.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ui-muted)]" />
                <input
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search code, visitor, resident, guard..."
                  className={`${inputCls} pl-8 w-60`}
                />
              </div>
              <select
                value={logFilter}
                onChange={(e) =>
                  setLogFilter(
                    e.target.value as
                      | 'all'
                      | 'Active'
                      | 'Checked In'
                      | 'Used'
                      | 'Expired'
                      | 'Revoked'
                  )
                }
                className={`${inputCls} w-36`}
              >
                <option value="all">All statuses</option>
                <option value="Active">Active</option>
                <option value="Checked In">Checked In</option>
                <option value="Used">Used (Closed)</option>
                <option value="Expired">Expired</option>
                <option value="Revoked">Revoked</option>
              </select>
              <Button variant="secondary" size="sm" onClick={handleExportSecurityCsv}>
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Print
              </Button>
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No visitor passes found"
                description="When residents generate one-off QR codes for visitors, they appear here and at the guard gate."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[var(--ui-border)] text-sm">
                <thead className="bg-[var(--ui-surface-subtle)] text-left text-xs font-semibold uppercase tracking-wide text-[var(--ui-muted)]">
                  <tr>
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Visitor &amp; Relationship</th>
                    <th className="px-4 py-3">Responsible Resident</th>
                    <th className="px-4 py-3">Gate Staff (In / Out)</th>
                    <th className="px-4 py-3">Check-In / Out &amp; Duration</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right print:hidden">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)] bg-[var(--ui-surface)]">
                  {filteredLogs.map(({ pass, effective }) => (
                    <tr key={pass.id} className="hover:bg-[var(--ui-surface-subtle)]/60">
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-[var(--ui-heading)] tabular-nums">
                        {pass.code}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--ui-heading)]">
                          {pass.visitorName}
                        </div>
                        <div className="text-xs font-medium text-[var(--ui-accent)]">
                          {pass.visitorRelationship || 'Relationship not set'} · {pass.visitorCategory}
                        </div>
                        {pass.visitorPhone && (
                          <div className="text-[11px] text-[var(--ui-muted)] font-mono">
                            {pass.visitorPhone}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-[var(--ui-heading)]">
                          {pass.hostName}
                          {pass.hostCode ? (
                            <span className="ml-1 font-mono text-xs font-normal text-[var(--ui-muted)]">
                              ({pass.hostCode})
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-[var(--ui-muted)]">
                          {pass.hostRoom ? `Room ${pass.hostRoom}` : 'Unassigned'}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--ui-muted)]">
                        <div>
                          <span className="font-medium text-[var(--ui-heading)]">In:</span>{' '}
                          {pass.checkInByName || '—'}
                        </div>
                        <div>
                          <span className="font-medium text-[var(--ui-heading)]">Out:</span>{' '}
                          {pass.checkOutByName || '—'}
                        </div>
                        {pass.gateNote && (
                          <div className="mt-0.5 max-w-[200px] truncate text-[11px] italic" title={pass.gateNote}>
                            Note: {pass.gateNote}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-[var(--ui-muted)] tabular-nums">
                        {pass.checkInAt ? (
                          <div>In: {formatGateTime(pass.checkInAt)}</div>
                        ) : (
                          <div className="opacity-70">Valid {pass.validDate} ({pass.validFrom || '00:00'}–{pass.validUntil || '23:59'})</div>
                        )}
                        {pass.checkOutAt && <div>Out: {formatGateTime(pass.checkOutAt)}</div>}
                        {pass.checkInAt && (
                          <div className="mt-0.5 font-semibold text-[var(--ui-heading)]">
                            Duration: {formatVisitDuration(pass.checkInAt, pass.checkOutAt)}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusLabel tone={statusTone(effective)}>{effective}</StatusLabel>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right print:hidden">
                        {effective === 'Active' ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={revokingId === pass.id}
                            onClick={() => void handleRevokePass(pass)}
                          >
                            <Ban className="h-4 w-4 text-[#B84B46] dark:text-[#F28B82]" />
                            Revoke
                          </Button>
                        ) : (
                          <span className="text-xs text-[var(--ui-muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* CREATE / EDIT STAFF MODAL */}
      <Modal
        open={editorOpen}
        onClose={() => !saving && setEditorOpen(false)}
        title={editingStaff ? `Edit ${editingStaff.name}` : 'Add Staff Portal Account'}
        subtitle="Staff accounts sign in on the main portal and only see assigned tools."
        maxWidth="max-w-xl"
      >
        <form onSubmit={(e) => void handleSaveStaff(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Full Name *">
              <input
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="e.g. Tatenda Moyo"
                required
                className={inputCls}
              />
            </Field>
            <Field label="Role Preset">
              <select
                value={roleLabel}
                onChange={(e) => handleRolePresetChange(e.target.value as StaffRolePreset)}
                className={inputCls}
              >
                {ROLE_PRESET_NAMES.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label="Google Email (Gmail) *"
              hint="They tap Continue with Google using this exact Gmail address."
            >
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="guard@gmail.com"
                required
                className={inputCls}
              />
            </Field>
            <Field label="Phone / WhatsApp (optional)">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+265 99 123 4567"
                className={inputCls}
              />
            </Field>
          </div>

          <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3.5">
            <div className="mb-2.5 flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ui-heading)]">
                What Can This Staff Member Access?
              </p>
              <span className="text-xs text-[var(--ui-muted)] tabular-nums">
                {permissions.length} selected
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STAFF_PERMISSIONS.map((perm) => {
                const checked = permissions.includes(perm.key);
                return (
                  <label
                    key={perm.key}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 text-sm transition ${
                      checked
                        ? 'border-[var(--ui-accent)] bg-[var(--ui-surface)] text-[var(--ui-heading)]'
                        : 'border-[var(--ui-border)] bg-[var(--ui-surface)]/60 text-[var(--ui-muted)] hover:border-[var(--ui-border-strong)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePermission(perm.key)}
                      className="mt-0.5 h-4 w-4 rounded border-[var(--ui-border-strong)] accent-[var(--ui-accent)]"
                    />
                    <span className="min-w-0">
                      <span className="block font-medium text-[var(--ui-heading)]">
                        {perm.label}
                      </span>
                      <span className="block text-xs text-[var(--ui-muted)]">
                        {perm.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="mt-2.5 text-xs text-[var(--ui-muted)]">
              Financial records, rent balances, receipts, and admin settings are never visible in staff portals.
            </p>
          </div>

          <label className="flex items-center gap-2 text-sm text-[var(--ui-ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--ui-border-strong)] accent-[var(--ui-accent)]"
            />
            Account active (uncheck to suspend access without deleting)
          </label>

          <div className="flex items-center justify-end gap-2 border-t border-[var(--ui-border)] pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditorOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Saving...' : editingStaff ? 'Save Changes' : 'Create Staff Account'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* SHARE GOOGLE INVITE MODAL */}
      <Modal
        open={Boolean(shareStaff)}
        onClose={() => setShareStaff(null)}
        title="Staff Google Invite Ready"
        maxWidth="max-w-md"
      >
        {shareStaff && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--ui-muted)]">
              Send this link to{' '}
              <span className="font-semibold text-[var(--ui-heading)]">
                {shareStaff.name}
              </span>
              . They just open the portal and tap{' '}
              <span className="font-semibold text-[var(--ui-heading)]">
                Continue with Google
              </span>{' '}
              using their linked Gmail — no password needed.
            </p>

            <div className="space-y-2 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--ui-muted)]">Portal URL</span>
                <span className="truncate font-mono text-xs text-[var(--ui-heading)]">
                  {typeof window !== 'undefined' ? window.location.origin : ''}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--ui-muted)]">Linked Gmail</span>
                <button
                  type="button"
                  onClick={() => void copyText(shareStaff.email || '', 'email')}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--ui-heading)] hover:text-[var(--ui-accent)] cursor-pointer truncate"
                >
                  <span className="truncate">{shareStaff.email || '—'}</span>
                  {copiedField === 'email' ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#226B4C]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--ui-muted)]" />
                  )}
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--ui-muted)]">Assigned Role</span>
                <span className="font-medium text-[var(--ui-heading)]">
                  {shareStaff.roleLabel}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  const origin = typeof window !== 'undefined' ? window.location.origin : '';
                  const msg = `${state.cfg.name} Staff Portal\nHello ${shareStaff.name} (${shareStaff.roleLabel}),\n1. Open: ${origin}\n2. Tap "Continue with Google"\n3. Sign in with: ${shareStaff.email || ''}`;
                  void copyText(msg, 'all');
                }}
              >
                {copiedField === 'all' ? (
                  <Check className="h-4 w-4 text-[#226B4C]" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedField === 'all' ? 'Copied' : 'Copy Invite'}
              </Button>
              <a
                href={buildStaffCredentialsWhatsAppUrl(
                  shareStaff,
                  state.cfg.name,
                  state.cfg.cc || '265'
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-[#226B4C] px-3.5 py-2 text-sm font-medium text-white transition hover:brightness-95"
              >
                <MessageCircle className="h-4 w-4" />
                Send via WhatsApp
              </a>
              <Button variant="primary" onClick={() => setShareStaff(null)}>
                Done
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* DELETE CONFIRMATION MODAL */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Remove Staff Account?"
        maxWidth="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--ui-muted)]">
              Are you sure you want to permanently remove{' '}
              <span className="font-semibold text-[var(--ui-heading)]">{deleteTarget.name}</span> (
              <span className="font-mono">{deleteTarget.username}</span>)? They will lose portal
              access immediately.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                <X className="h-4 w-4" />
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
              >
                <Trash2 className="h-4 w-4" />
                {deleting ? 'Removing...' : 'Remove Account'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

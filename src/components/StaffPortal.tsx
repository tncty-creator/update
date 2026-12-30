import React, { useMemo, useState } from 'react';
import {
  BedDouble,
  CalendarDays,
  LogOut,
  Megaphone,
  QrCode,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { STAFF_PERMISSIONS } from '../lib/visitorPass';
import type { HostelState, StaffAccount, StaffPermission, SyncOutcome } from '../types';
import { GateScannerView } from './GateScannerView';
import { NoticeboardView } from './NoticeboardView';
import { BrandLogo, Button, EmptyState, StatusLabel, inputCls } from './ui';

interface StaffPortalProps {
  state: HostelState;
  staffId: string;
  cloudLinked: boolean;
  cloudUid?: string | null;
  initialGatePassCode?: string | null;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  updateStateAndSync?: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  onSignOut: () => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

type StaffTab = StaffPermission | 'profile';

export const StaffPortal: React.FC<StaffPortalProps> = ({
  state,
  staffId,
  cloudLinked,
  cloudUid,
  initialGatePassCode = null,
  updateState,
  updateStateAndSync,
  onSignOut,
  notify,
}) => {
  const staff = useMemo<StaffAccount | undefined>(
    () => (state.staffAccounts || []).find((s) => s.id === staffId),
    [state.staffAccounts, staffId]
  );

  const permissions = useMemo<StaffPermission[]>(
    () => staff?.permissions || [],
    [staff]
  );

  const navItems = useMemo(() => {
    const items: Array<{ id: StaffTab; label: string; icon: React.ReactNode }> = [];
    if (permissions.includes('gate_scanner')) {
      items.push({ id: 'gate_scanner', label: 'Gate Scanner', icon: <QrCode className="w-4 h-4" /> });
    }
    if (permissions.includes('noticeboard')) {
      items.push({ id: 'noticeboard', label: 'Noticeboard', icon: <Megaphone className="w-4 h-4" /> });
    }
    if (permissions.includes('inventory_maintenance')) {
      items.push({
        id: 'inventory_maintenance',
        label: 'Maintenance',
        icon: <Wrench className="w-4 h-4" />,
      });
    }
    if (permissions.includes('rooms_directory')) {
      items.push({ id: 'rooms_directory', label: 'Rooms', icon: <BedDouble className="w-4 h-4" /> });
    }
    if (permissions.includes('calendar')) {
      items.push({ id: 'calendar', label: 'Calendar', icon: <CalendarDays className="w-4 h-4" /> });
    }
    items.push({ id: 'profile', label: 'Account', icon: <UserCheck className="w-4 h-4" /> });
    return items;
  }, [permissions]);

  const [tab, setTab] = useState<StaffTab>(
    () => navItems[0]?.id || 'profile'
  );
  const activeTab = navItems.some((i) => i.id === tab) ? tab : navItems[0]?.id || 'profile';

  if (!staff || !staff.active) {
    return (
      <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-6 text-center space-y-4">
          <BrandLogo className="h-12 w-auto mx-auto" />
          <h2 className="font-display text-lg font-bold text-[var(--ui-heading)]">
            Staff access inactive
          </h2>
          <p className="text-xs text-[var(--ui-muted)]">
            This staff account has been deactivated or removed by the hostel administrator.
          </p>
          <Button variant="primary" onClick={onSignOut} className="w-full">
            Return to sign in
          </Button>
        </div>
      </div>
    );
  }

  const maintenanceTasks = (state.maintenanceTasks || []).slice().sort((a, b) =>
    (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
  );
  const hostelEvents = (state.hostelEvents || []).slice().sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  return (
    <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)]">
      {/* Compact mobile-first header */}
      <header className="sticky top-0 z-30 bg-[var(--ui-surface)] border-b border-[var(--ui-border)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo className="h-8 w-auto shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--ui-heading)] truncate">
                {staff.name}
              </div>
              <div className="text-[11px] text-[var(--ui-muted)] truncate">
                {staff.roleLabel} · {state.cfg.shortName || state.cfg.name}
              </div>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={onSignOut}>
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </Button>
        </div>

        {/* Scrollable role-scoped nav bar */}
        <div className="max-w-5xl mx-auto px-4 sm:px-6 border-t border-[var(--ui-border)] overflow-x-auto">
          <nav className="flex items-center gap-1 py-2">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-[var(--ui-accent)] text-white'
                    : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)]'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {activeTab === 'gate_scanner' && (
          <GateScannerView
            state={state}
            cloudLinked={cloudLinked}
            actorId={staff.id}
            actorName={`${staff.name} (${staff.roleLabel})`}
            initialCode={initialGatePassCode}
            updateState={updateState}
            notify={notify}
          />
        )}

        {activeTab === 'noticeboard' && (
          <NoticeboardView
            role="admin"
            state={state}
            cloudLinked={cloudLinked}
            cloudUid={cloudUid}
            updateState={updateState}
            updateStateAndSync={updateStateAndSync}
            notify={notify}
          />
        )}

        {activeTab === 'inventory_maintenance' && (
          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] overflow-hidden">
            <div className="p-5 border-b border-[var(--ui-border)]">
              <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
                Maintenance &amp; Repair Queue
              </h3>
              <p className="text-xs text-[var(--ui-muted)] mt-0.5">
                Update repair status as work progresses.
              </p>
            </div>
            {maintenanceTasks.length === 0 ? (
              <EmptyState
                title="No maintenance tasks"
                description="Repair requests reported by residents or admin will appear here."
              />
            ) : (
              <div className="divide-y divide-[var(--ui-border)]">
                {maintenanceTasks.map((task) => {
                  const roomLabel =
                    state.rooms.find((r) => r.id === task.roomId)?.name || 'General';
                  return (
                    <div
                      key={task.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-semibold text-[var(--ui-heading)]">
                          {task.title}
                        </div>
                        <div className="text-[var(--ui-muted)]">
                          {roomLabel} · Priority: {task.priority}
                          {task.description ? ` · ${task.description}` : ''}
                        </div>
                      </div>
                      <select
                        value={task.status}
                        onChange={(e) => {
                          const nextStatus = e.target.value as typeof task.status;
                          updateState((d) => {
                            const target = (d.maintenanceTasks || []).find(
                              (t) => t.id === task.id
                            );
                            if (target) {
                              target.status = nextStatus;
                              target.updatedAt = new Date().toISOString();
                            }
                          });
                          notify('Maintenance status updated.', 'success');
                        }}
                        className={`${inputCls} w-auto text-xs py-1.5`}
                      >
                        <option value="Open">Open</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Resolved">Resolved</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === 'rooms_directory' && (
          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] overflow-hidden">
            <div className="p-5 border-b border-[var(--ui-border)]">
              <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
                Room Capacity Directory
              </h3>
              <p className="text-xs text-[var(--ui-muted)] mt-0.5">
                Read-only room overview for operational checks. Financial and personal records remain private to administration.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
              {state.rooms.map((rm) => {
                const count = (state.students || []).filter(
                  (s) => !s.former && !s.suspended && s.room === rm.id
                ).length;
                return (
                  <div
                    key={rm.id}
                    className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-4 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-sm text-[var(--ui-heading)]">{rm.name}</div>
                      <div className="text-xs text-[var(--ui-muted)]">{rm.type}</div>
                    </div>
                    <StatusLabel tone={count >= rm.cap ? 'amber' : 'teal'}>
                      {count} / {rm.cap} beds
                    </StatusLabel>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {activeTab === 'calendar' && (
          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] overflow-hidden">
            <div className="p-5 border-b border-[var(--ui-border)]">
              <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
                Hostel Calendar &amp; Schedule
              </h3>
            </div>
            {hostelEvents.length === 0 ? (
              <EmptyState
                title="No scheduled events"
                description="Official hostel meetings, cleaning schedules, and announcements will appear here."
              />
            ) : (
              <div className="divide-y divide-[var(--ui-border)]">
                {hostelEvents.map((ev) => (
                  <div key={ev.id} className="p-4 flex flex-wrap items-start justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-sm text-[var(--ui-heading)]">
                        {ev.title}
                      </div>
                      <div className="text-[var(--ui-muted)]">
                        {ev.date}
                        {ev.startTime ? ` · ${ev.startTime}` : ''}
                        {ev.location ? ` · ${ev.location}` : ''}
                      </div>
                      {ev.description && (
                        <p className="text-[var(--ui-ink)] pt-1">{ev.description}</p>
                      )}
                    </div>
                    <StatusLabel tone="teal">{ev.category}</StatusLabel>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
                    Google Account
                  </h3>
                  <p className="text-xs text-[var(--ui-muted)]">
                    Signed in securely via verified Google sign-in. No separate password is required.
                  </p>
                </div>
                <StatusLabel tone="green">Verified</StatusLabel>
              </div>
              <dl className="space-y-2.5 text-xs pt-2 border-t border-[var(--ui-border)]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--ui-muted)]">Name</dt>
                  <dd className="font-medium text-[var(--ui-heading)] truncate">{staff.name}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--ui-muted)]">Role</dt>
                  <dd className="font-medium text-[var(--ui-heading)] truncate">{staff.roleLabel}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--ui-muted)]">Linked Google Email</dt>
                  <dd className="font-medium text-[var(--ui-heading)] truncate">
                    {staff.email || '—'}
                  </dd>
                </div>
              </dl>
              <div className="pt-2 border-t border-[var(--ui-border)]">
                <Button variant="secondary" onClick={onSignOut} className="w-full sm:w-auto">
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </Button>
              </div>
            </section>

            <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
                Assigned Permissions
              </h3>
              <p className="text-xs text-[var(--ui-muted)]">
                Financial records, rent balances, receipts, and admin settings are private to administration.
              </p>
              <div className="space-y-2 pt-2 border-t border-[var(--ui-border)]">
                {STAFF_PERMISSIONS.filter((p) => permissions.includes(p.key)).map((p) => (
                  <div key={p.key} className="text-xs">
                    <div className="font-semibold text-[var(--ui-heading)]">{p.label}</div>
                    <div className="text-[var(--ui-muted)]">{p.description}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};

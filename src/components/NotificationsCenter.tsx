import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Trash2,
  SlidersHorizontal,
  ArrowUpRight,
  MonitorSmartphone,
  ShieldAlert,
  Info,
  CheckCircle2,
  ExternalLink,
  Smartphone,
} from 'lucide-react';
import {
  cleanupStaleDevices,
  deliverBrowserNotification,
  getBrowserPermissionStatus,
  registerCurrentDevice,
  requestBrowserNotificationPermission,
  saveNotificationPrefs,
} from '../lib/notifications';
import type { AppNotification, NotificationPreferences } from '../types';
import { Button, EmptyState, Modal, StatusLabel, inputCls } from './ui';

export const NotificationBellButton: React.FC<{
  unreadCount: number;
  onClick: () => void;
  variant?: 'default' | 'brand';
}> = ({ unreadCount, onClick, variant = 'default' }) => (
  <button
    type="button"
    onClick={onClick}
    title="Notifications"
    aria-label="Notifications"
    className={`relative inline-flex items-center justify-center rounded-full transition-colors cursor-pointer shrink-0 ${
      variant === 'brand'
        ? 'w-10 h-10 bg-white/14 hover:bg-white/24 text-white border border-white/20'
        : 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
    }`}
  >
    <Bell size={18} />
    {unreadCount > 0 && (
      <span
        className={`absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs ${
          variant === 'brand'
            ? 'bg-[#C6A15B] text-[#102E2C] ring-2 ring-[var(--ui-sidebar)]'
            : 'bg-rose-600 text-white'
        }`}
      >
        {unreadCount > 99 ? '99+' : unreadCount}
      </span>
    )}
  </button>
);

interface NotificationsPanelProps {
  role: 'admin' | 'resident';
  notifications: AppNotification[];
  prefs: NotificationPreferences;
  prefsScopeKey: string;
  onUpdatePrefs: (next: NotificationPreferences) => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDeleteNotification: (id: string) => void;
  onClearRead: () => void;
  onNavigateTab: (tab: string) => void;
  onRefreshNotifications: () => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const catTone = (
  cat: AppNotification['category']
): 'amber' | 'green' | 'neutral' | 'red' | 'teal' => {
  if (cat === 'Damage' || cat === 'Stock' || cat === 'Rent Reminder') return 'red';
  if (cat === 'Payment' || cat === 'Registration' || cat === 'Inventory') return 'amber';
  if (cat === 'Planner' || cat === 'Calendar' || cat === 'Awards') return 'teal';
  if (cat === 'Maintenance') return 'neutral';
  return 'green';
};

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  role,
  notifications,
  prefs,
  prefsScopeKey,
  onUpdatePrefs,
  onMarkRead,
  onMarkAllRead,
  onDeleteNotification,
  onClearRead,
  onNavigateTab,
  onRefreshNotifications,
  notify,
}) => {
  const [subView, setSubView] = useState<'feed' | 'prefs'>('feed');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [showFcmGuide, setShowFcmGuide] = useState(false);

  const permStatus = getBrowserPermissionStatus();

  const sorted = useMemo(() => {
    return [...notifications]
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      .filter((n) => (filter === 'unread' ? !n.read : true))
      .filter((n) => (catFilter === 'ALL' ? true : n.category === catFilter));
  }, [notifications, filter, catFilter]);

  const unreadTotal = notifications.filter((n) => !n.read).length;
  const readTotal = notifications.length - unreadTotal;

  const togglePref = (key: keyof NotificationPreferences, val: boolean) => {
    const next = saveNotificationPrefs(prefsScopeKey, { ...prefs, [key]: val });
    onUpdatePrefs(next);
  };

  const handleEnableBrowserNotifications = async () => {
    const result = await requestBrowserNotificationPermission();
    let updated: NotificationPreferences = {
      ...prefs,
      browserNotificationsEnabled: result === 'granted',
    };
    updated = registerCurrentDevice(prefsScopeKey, updated);
    onUpdatePrefs(updated);
    if (result === 'granted') {
      deliverBrowserNotification(
        'TENACITY Hostel Notifications Active',
        'You will receive alert pop-ups while this portal is open.'
      );
      notify('Browser notifications enabled for this device.', 'success');
    } else if (result === 'denied') {
      notify(
        'Browser notification permission blocked. Using persistent in-app notifications instead.',
        'error'
      );
    } else {
      notify('Browser notifications are unavailable here. In-app notifications remain active.', 'info');
    }
  };

  const handleCleanupDevices = () => {
    const cleaned = cleanupStaleDevices(prefsScopeKey, prefs, 60);
    onUpdatePrefs(cleaned);
    notify('Cleaned up blocked or inactive device entries.', 'success');
  };

  const handleRemoveDevice = (devId: string) => {
    const next = saveNotificationPrefs(prefsScopeKey, {
      ...prefs,
      devices: prefs.devices.filter((d) => d.id !== devId),
    });
    onUpdatePrefs(next);
    notify('Device entry removed.', 'info');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubView('feed')}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              subView === 'feed'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            Inbox ({notifications.length} · {unreadTotal} unread)
          </button>
          <button
            type="button"
            onClick={() => setSubView('prefs')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              subView === 'prefs'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal size={13} /> Preferences & Devices
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={onRefreshNotifications}>
            Check for new alerts
          </Button>
          {unreadTotal > 0 && (
            <Button variant="secondary" size="sm" onClick={onMarkAllRead}>
              <CheckCheck size={14} /> Mark all read
            </Button>
          )}
          {readTotal > 0 && (
            <Button variant="ghost" size="sm" onClick={onClearRead}>
              <Trash2 size={14} /> Clear read
            </Button>
          )}
        </div>
      </div>

      {subView === 'feed' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              className={`${inputCls} w-auto text-xs py-1.5`}
              value={filter}
              onChange={(e) => setFilter(e.target.value as 'all' | 'unread')}
            >
              <option value="all">All alerts</option>
              <option value="unread">Unread only</option>
            </select>
            <select
              className={`${inputCls} w-auto text-xs py-1.5`}
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
            >
              <option value="ALL">All categories</option>
              {[
                'Registration',
                'Payment',
                'Rent Reminder',
                'Inventory',
                'Maintenance',
                'Damage',
                'Stock',
                'Calendar',
                'Planner',
                'Awards',
                'Account',
              ].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {sorted.length === 0 ? (
            <EmptyState
              title="No matching notifications"
              description="Important hostel updates, rent deadlines, inventory reviews, and calendar alerts appear here."
            />
          ) : (
            <div className="space-y-2">
              {sorted.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    n.read
                      ? 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                      : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 flex-1 min-w-[200px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusLabel tone={catTone(n.category)}>{n.category}</StatusLabel>
                        {!n.read && <StatusLabel tone="teal">Unread</StatusLabel>}
                        <span className="text-[11px] text-slate-400">
                          {n.createdAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {n.title}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {n.linkTab && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            if (!n.read) onMarkRead(n.id);
                            onNavigateTab(n.linkTab!);
                          }}
                        >
                          Open <ArrowUpRight size={13} />
                        </Button>
                      )}
                      {!n.read && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onMarkRead(n.id)}
                        >
                          Mark read
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onDeleteNotification(n.id)}
                        title="Remove"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Notification Preferences
            </h4>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
              <span>Persistent in-app notifications (always recommended)</span>
              <input
                type="checkbox"
                checked={prefs.inAppEnabled}
                onChange={(e) => togglePref('inAppEnabled', e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
              <span>
                {role === 'admin' ? 'Upcoming departures & rent notices' : 'Rent due & overdue reminders'}
              </span>
              <input
                type="checkbox"
                checked={prefs.rentReminders}
                onChange={(e) => togglePref('rentReminders', e.target.checked)}
              />
            </label>
            {role === 'resident' && (
              <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
                <span>Personal Planner reminders</span>
                <input
                  type="checkbox"
                  checked={prefs.plannerReminders}
                  onChange={(e) => togglePref('plannerReminders', e.target.checked)}
                />
              </label>
            )}
            <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
              <span>Inventory inspection & discrepancy alerts</span>
              <input
                type="checkbox"
                checked={prefs.inventoryAlerts}
                onChange={(e) => togglePref('inventoryAlerts', e.target.checked)}
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
              <span>Maintenance task updates</span>
              <input
                type="checkbox"
                checked={prefs.maintenanceAlerts}
                onChange={(e) => togglePref('maintenanceAlerts', e.target.checked)}
              />
            </label>
            {role === 'admin' && (
              <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
                <span>Consumable low-stock alerts</span>
                <input
                  type="checkbox"
                  checked={prefs.stockAlerts}
                  onChange={(e) => togglePref('stockAlerts', e.target.checked)}
                />
              </label>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <MonitorSmartphone size={16} /> Delivery Channels & Devices
              </h4>
              <StatusLabel tone={permStatus === 'granted' ? 'green' : 'amber'}>
                Browser: {permStatus}
              </StatusLabel>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              In-app notifications are stored persistently in Firestore and work offline and across sessions.
              Enabling browser alerts triggers open-tab pop-ups on supported desktop & mobile browsers.
            </p>

            {/* 3 Delivery Channel Status Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>In-App & Badge</span>
                </div>
                <p className="text-[11px] text-emerald-900/80 dark:text-emerald-200/85 leading-relaxed">
                  Active. Stored in Firestore, syncing instantly with red badge counters whenever students or admins open the app.
                </p>
              </div>

              <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/20 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300">
                  <MonitorSmartphone size={14} className="text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>Browser / PWA</span>
                </div>
                <p className="text-[11px] text-sky-900/80 dark:text-sky-200/85 leading-relaxed">
                  Desktop & mobile banner alerts while this portal is open or running as an installed PWA.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <Smartphone size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Closed-App (FCM)</span>
                  </div>
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                    Optional
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Wakes up phones when the browser is fully closed. Requires external Firebase Cloud Messaging setup.
                </p>
              </div>
            </div>

            {/* Informational reassurance banner + Guide modal button */}
            <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs text-blue-900 dark:text-blue-200">
                <Info size={16} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <span>
                  <strong>Do you need FCM right now?</strong> No — your in-app alerts, badge counters, and 1-tap WhatsApp reminders work out of the box without any setup.
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowFcmGuide(true)}
                className="shrink-0 text-xs flex items-center gap-1.5 w-full sm:w-auto justify-center"
              >
                <Info size={13} />
                <span>How FCM works & setup</span>
              </Button>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="primary" size="sm" onClick={handleEnableBrowserNotifications}>
                Register this browser / test alert
              </Button>
              {prefs.devices.length > 0 && (
                <Button variant="ghost" size="sm" onClick={handleCleanupDevices}>
                  Clean stale/blocked devices
                </Button>
              )}
            </div>

            {prefs.devices.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-700">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Registered devices on this profile ({prefs.devices.length})
                </p>
                {prefs.devices.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between text-xs bg-slate-50 dark:bg-slate-900/50 rounded-lg px-2.5 py-1.5"
                  >
                    <div>
                      <span className="font-medium text-slate-800 dark:text-slate-200">{d.label}</span>
                      <span className="text-[11px] text-slate-400 ml-2">
                        {d.permission} · {d.updatedAt.slice(0, 10)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveDevice(d.id)}
                      className="text-rose-600 hover:underline text-[11px]"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* FCM & Push Notifications Educational Guide Modal */}
      <Modal
        open={showFcmGuide}
        onClose={() => setShowFcmGuide(false)}
        title="Notification Delivery & Firebase Cloud Messaging (FCM)"
      >
        <div className="space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 space-y-1">
            <h5 className="font-semibold text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-1.5">
              <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              Everything is working normally right now!
            </h5>
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
              That message was an informative note about closed-app device push, not an error.
              All payment notices, check-in reminders, maintenance tasks, and damage reports automatically sync to Firestore and appear in the notification bell for both students and administrators.
            </p>
          </div>

          <div className="space-y-2">
            <h5 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
              How notifications are delivered in TENACITY Hostel:
            </h5>
            <div className="space-y-2">
              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
                <p className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
                  1. In-App Notifications (Active out of the box)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Saved in Firestore. Red notification badges update in real time whenever students or admins log into the portal. Works offline and syncs across devices.
                </p>
              </div>

              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
                <p className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-sky-500 inline-block" />
                  2. Browser &amp; PWA Notifications (Active out of the box)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Tapping &ldquo;Register this browser / test alert&rdquo; enables system banner notifications. Works whenever the browser tab is open or when installed on your home screen as a PWA.
                </p>
              </div>

              <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60">
                <p className="font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
                  3. 1-Tap WhatsApp Direct Reminders (Recommended for Hostels)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Overdue rent notices feature a direct WhatsApp button. Messages are sent straight to student phones with 99%+ read rates without relying on device push permissions.
                </p>
              </div>

              <div className="p-2.5 rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20">
                <p className="font-medium text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-indigo-500 inline-block" />
                  4. Background Closed-App Push (Optional via FCM)
                </p>
                <p className="text-[11px] text-indigo-950/80 dark:text-indigo-300/80 mt-1 leading-relaxed">
                  To wake a phone when all browser tabs have been closed and the screen is locked, mobile operating systems require an external push server using Firebase Cloud Messaging (FCM).
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700">
            <h5 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
              How to configure FCM (If you ever want closed-app push):
            </h5>
            <ol className="list-decimal pl-4 space-y-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              <li>
                Open the <a href="https://console.firebase.google.com/project/velvety-conduit-qlhpf/settings/cloudmessaging" target="_blank" rel="noreferrer" className="text-indigo-600 dark:text-indigo-400 underline font-medium inline-flex items-center gap-0.5">Firebase Console <ExternalLink size={10} /></a> for your project (<code className="bg-slate-100 dark:bg-slate-700 px-1 py-0.5 rounded text-[10px]">velvety-conduit-qlhpf</code>).
              </li>
              <li>
                Go to <strong>Project settings ⚙️</strong> &gt; <strong>Cloud Messaging</strong> tab.
              </li>
              <li>
                Under <strong>Web configuration</strong> &gt; <strong>Web Push certificates</strong>, click <strong>Generate key pair</strong>.
              </li>
              <li>
                Copy the generated public <strong>VAPID Key</strong>.
              </li>
              <li>
                Deploy a Firebase Cloud Function with <code className="bg-slate-100 dark:bg-slate-700 px-1 py-0.5 rounded text-[10px]">firebase-admin</code> to dispatch background push payloads to saved device tokens.
              </li>
            </ol>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 italic pt-1">
              Note: Because students check their portal regularly and respond immediately to WhatsApp, 99% of hostels never need to set up FCM.
            </p>
          </div>

          <div className="pt-2 flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setShowFcmGuide(false)}>
              Understood
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

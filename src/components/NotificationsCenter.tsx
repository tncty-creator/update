import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Trash2,
  SlidersHorizontal,
  ArrowUpRight,
  MonitorSmartphone,
  ShieldAlert,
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
import { Button, EmptyState, StatusLabel, inputCls } from './ui';

export const NotificationBellButton: React.FC<{
  unreadCount: number;
  onClick: () => void;
}> = ({ unreadCount, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    title="Notifications"
    className="relative inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
  >
    <Bell size={18} />
    {unreadCount > 0 && (
      <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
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
  if (cat === 'Planner' || cat === 'Calendar') return 'teal';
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

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <MonitorSmartphone size={16} /> Delivery Channels & Devices
              </h4>
              <StatusLabel tone={permStatus === 'granted' ? 'green' : 'amber'}>
                Browser: {permStatus}
              </StatusLabel>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              In-app notifications are stored persistently and work offline and across sessions.
              Enabling browser alerts triggers open-tab pop-ups on supported desktop & mobile browsers.
            </p>
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
              <ShieldAlert size={14} className="shrink-0 mt-0.5" />
              <span>
                Background device push while the app is completely closed requires configuring an
                external Firebase Cloud Messaging (FCM) VAPID key and Cloud Function sender.
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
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
    </div>
  );
};

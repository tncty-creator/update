import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  CheckCheck,
  ExternalLink,
  Inbox,
  Info,
  Mail,
  Megaphone,
  MessageSquarePlus,
  MonitorSmartphone,
  Search,
  Send,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import {
  cleanupStaleDevices,
  deliverBrowserNotification,
  getBrowserPermissionStatus,
  registerCurrentDevice,
  requestBrowserNotificationPermission,
  saveNotificationPrefs,
} from '../lib/notifications';
import type {
  AppNotification,
  NotificationPreferences,
  PortalMessage,
  PortalMessageTopic,
  Resident,
} from '../types';
import { Button, EmptyState, Modal, StatusLabel, inputCls } from './ui';

export const NotificationBellButton: React.FC<{
  unreadCount: number;
  onClick: () => void;
  variant?: 'default' | 'brand';
}> = ({ unreadCount, onClick, variant = 'default' }) => (
  <button
    type="button"
    onClick={onClick}
    title="Portal Inbox (Messages & Updates)"
    aria-label="Portal Inbox (Messages & Updates)"
    className={`relative inline-flex items-center justify-center rounded-full transition-colors cursor-pointer shrink-0 ${
      variant === 'brand'
        ? 'w-10 h-10 bg-white/14 hover:bg-white/24 text-white border border-white/20'
        : 'rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
    }`}
  >
    <Inbox size={18} />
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

export interface SendPortalMessageInput {
  targetSid?: string | 'ALL';
  threadId?: string;
  kind: PortalMessage['kind'];
  topic: PortalMessageTopic;
  subject: string;
  body: string;
}

interface NotificationsPanelProps {
  role: 'admin' | 'resident';
  notifications: AppNotification[];
  messages?: PortalMessage[];
  students?: Resident[];
  currentResident?: Resident;
  readBroadcastIds?: string[];
  onMarkBroadcastRead?: (id: string) => void;
  onSendMessage?: (draft: SendPortalMessageInput) => Promise<boolean | void> | boolean | void;
  onMarkMessageRead?: (id: string) => void;
  onDeleteMessage?: (id: string) => void;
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

type InboxFeedItem =
  | {
      entryType: 'thread';
      id: string;
      threadId: string;
      subject: string;
      topic: string;
      preview: string;
      timestamp: string;
      unread: boolean;
      senderLabel: string;
      counterpartName: string;
      residentSid?: string;
      messages: PortalMessage[];
    }
  | {
      entryType: 'broadcast';
      id: string;
      subject: string;
      topic: string;
      preview: string;
      timestamp: string;
      unread: boolean;
      senderLabel: string;
      message: PortalMessage;
    }
  | {
      entryType: 'alert';
      id: string;
      subject: string;
      topic: string;
      preview: string;
      timestamp: string;
      unread: boolean;
      senderLabel: string;
      notification: AppNotification;
    };

const catTone = (
  cat: string
): 'amber' | 'green' | 'neutral' | 'red' | 'teal' => {
  if (cat === 'Damage' || cat === 'Stock' || cat === 'Rent Reminder') return 'red';
  if (cat === 'Payment' || cat === 'Registration' || cat === 'Inventory') return 'amber';
  if (
    cat === 'Planner' ||
    cat === 'Calendar' ||
    cat === 'Awards' ||
    cat === 'Birthday' ||
    cat === 'Announcement' ||
    cat === 'Hostel Update'
  ) {
    return 'teal';
  }
  if (cat === 'Maintenance') return 'neutral';
  return 'green';
};

const formatStamp = (iso: string): string => {
  if (!iso) return '';
  return iso.slice(0, 16).replace('T', ' ');
};

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  role,
  notifications,
  messages = [],
  students = [],
  currentResident,
  readBroadcastIds = [],
  onMarkBroadcastRead,
  onSendMessage,
  onMarkMessageRead,
  onDeleteMessage,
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
  const [subView, setSubView] = useState<'all' | 'messages' | 'updates' | 'prefs'>('all');
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTargetSid, setComposeTargetSid] = useState<string>('ALL');
  const [composeTopic, setComposeTopic] = useState<PortalMessageTopic>(
    role === 'admin' ? 'Hostel Update' : 'Direct Message'
  );
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [sendingCompose, setSendingCompose] = useState(false);

  const [showFcmGuide, setShowFcmGuide] = useState(false);

  const permStatus = getBrowserPermissionStatus();
  const readBroadcastSet = useMemo(() => new Set(readBroadcastIds), [readBroadcastIds]);
  const studentById = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );
  const activeStudents = useMemo(
    () =>
      students
        .filter((s) => !s.former)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

  // Build unified inbox entries:
  // 1) Direct message threads (grouped by threadId)
  // 2) Hostel broadcasts (recipientRole === 'all_residents')
  // 3) System & portal notifications (AppNotification)
  const feedItems = useMemo<InboxFeedItem[]>(() => {
    const items: InboxFeedItem[] = [];
    const threadMap = new Map<string, PortalMessage[]>();

    for (const m of messages) {
      if (m.recipientRole === 'all_residents') {
        const unread = role === 'resident' ? !readBroadcastSet.has(m.id) : !m.readByAdmin;
        items.push({
          entryType: 'broadcast',
          id: `b_${m.id}`,
          subject: m.subject,
          topic: m.topic || (m.kind === 'announcement' ? 'Announcement' : 'Hostel Update'),
          preview: m.body,
          timestamp: m.createdAt || '',
          unread,
          senderLabel: m.senderName || 'Hostel Management',
          message: m,
        });
        continue;
      }

      // Filter direct messages relevant to current portal role
      if (role === 'resident' && currentResident) {
        const matchesMe =
          m.sid === currentResident.id ||
          m.senderSid === currentResident.id ||
          (currentResident.ownerUid && m.ownerUid === currentResident.ownerUid) ||
          (currentResident.email &&
            m.ownerEmail &&
            m.ownerEmail.toLowerCase() === currentResident.email.toLowerCase());
        if (!matchesMe) continue;
      }

      const tId = m.threadId || m.id;
      const list = threadMap.get(tId) || [];
      list.push(m);
      threadMap.set(tId, list);
    }

    for (const [threadId, msgs] of threadMap) {
      const sortedMsgs = [...msgs].sort((a, b) =>
        (a.createdAt || '').localeCompare(b.createdAt || '')
      );
      const first = sortedMsgs[0];
      const latest = sortedMsgs[sortedMsgs.length - 1];
      const residentSid =
        sortedMsgs.find((x) => x.sid)?.sid ||
        sortedMsgs.find((x) => x.senderSid)?.senderSid;
      const resObj = residentSid ? studentById.get(residentSid) : undefined;
      const counterpartName =
        role === 'admin'
          ? resObj
            ? `${resObj.name} (${resObj.un})`
            : sortedMsgs.find((x) => x.senderRole === 'resident')?.senderName || 'Resident'
          : 'Hostel Management';

      const unread = sortedMsgs.some((x) =>
        role === 'admin'
          ? x.recipientRole === 'admin' && !x.readByAdmin
          : x.recipientRole === 'resident' && !x.readByResident
      );

      items.push({
        entryType: 'thread',
        id: `t_${threadId}`,
        threadId,
        subject: first.subject || latest.subject || 'Direct Message',
        topic: first.topic || 'Direct Message',
        preview: `${latest.senderRole === 'admin' ? 'Admin' : latest.senderName}: ${latest.body}`,
        timestamp: latest.createdAt || first.createdAt || '',
        unread,
        senderLabel: counterpartName,
        counterpartName,
        residentSid,
        messages: sortedMsgs,
      });
    }

    for (const n of notifications) {
      items.push({
        entryType: 'alert',
        id: `n_${n.id}`,
        subject: n.title,
        topic: n.category,
        preview: n.body,
        timestamp: n.createdAt || '',
        unread: !n.read,
        senderLabel: 'Portal Update',
        notification: n,
      });
    }

    return items.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  }, [messages, notifications, role, currentResident, readBroadcastSet, studentById]);

  const counts = useMemo(() => {
    let totalUnread = 0;
    let msgCount = 0;
    let msgUnread = 0;
    let updCount = 0;
    let updUnread = 0;
    for (const it of feedItems) {
      if (it.unread) totalUnread += 1;
      if (it.entryType === 'thread') {
        msgCount += 1;
        if (it.unread) msgUnread += 1;
      } else {
        updCount += 1;
        if (it.unread) updUnread += 1;
      }
    }
    return {
      all: feedItems.length,
      totalUnread,
      msgCount,
      msgUnread,
      updCount,
      updUnread,
    };
  }, [feedItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return feedItems.filter((it) => {
      if (subView === 'messages' && it.entryType !== 'thread') return false;
      if (subView === 'updates' && it.entryType === 'thread') return false;
      if (filter === 'unread' && !it.unread) return false;
      if (catFilter !== 'ALL' && it.topic !== catFilter) return false;
      if (q) {
        const hay = `${it.subject} ${it.preview} ${it.senderLabel} ${it.topic}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [feedItems, subView, filter, catFilter, searchQuery]);

  const activeItem = useMemo(() => {
    if (filteredItems.length === 0) return null;
    if (selectedKey) {
      const exact = filteredItems.find((it) => it.id === selectedKey);
      if (exact) return exact;
    }
    return filteredItems[0];
  }, [filteredItems, selectedKey]);

  const unreadNotifCount = notifications.filter((n) => !n.read).length;
  const readNotifCount = notifications.length - unreadNotifCount;

  const markItemRead = (item: InboxFeedItem) => {
    if (item.entryType === 'alert') {
      if (!item.notification.read) onMarkRead(item.notification.id);
    } else if (item.entryType === 'broadcast') {
      if (role === 'resident') {
        onMarkBroadcastRead?.(item.message.id);
      } else if (!item.message.readByAdmin) {
        onMarkMessageRead?.(item.message.id);
      }
    } else {
      for (const m of item.messages) {
        const needsRead =
          role === 'admin'
            ? m.recipientRole === 'admin' && !m.readByAdmin
            : m.recipientRole === 'resident' && !m.readByResident;
        if (needsRead) onMarkMessageRead?.(m.id);
      }
    }
  };

  const handleSelectItem = (item: InboxFeedItem) => {
    setSelectedKey(item.id);
    if (item.unread) markItemRead(item);
  };

  const handleMarkEverythingRead = () => {
    onMarkAllRead();
    for (const item of feedItems) {
      if (item.entryType === 'broadcast' && role === 'resident') {
        onMarkBroadcastRead?.(item.message.id);
      } else if (item.entryType === 'thread') {
        for (const m of item.messages) {
          const needsRead =
            role === 'admin'
              ? m.recipientRole === 'admin' && !m.readByAdmin
              : m.recipientRole === 'resident' && !m.readByResident;
          if (needsRead) onMarkMessageRead?.(m.id);
        }
      }
    }
  };

  const handleSendThreadReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSendMessage || !activeItem || activeItem.entryType !== 'thread' || !replyText.trim()) {
      return;
    }
    setSendingReply(true);
    try {
      await onSendMessage({
        targetSid: role === 'admin' ? activeItem.residentSid : currentResident?.id,
        threadId: activeItem.threadId,
        kind: 'message',
        topic: (activeItem.topic as PortalMessageTopic) || 'Direct Message',
        subject: activeItem.subject,
        body: replyText.trim(),
      });
      setReplyText('');
    } finally {
      setSendingReply(false);
    }
  };

  const handleSubmitCompose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSendMessage || !composeSubject.trim() || !composeBody.trim()) return;
    if (role === 'admin' && composeTargetSid !== 'ALL' && !studentById.has(composeTargetSid)) {
      notify('Choose a resident or "All Active Residents".', 'error');
      return;
    }
    setSendingCompose(true);
    try {
      const targetSid = role === 'admin' ? composeTargetSid : currentResident?.id;
      const isBroadcast = role === 'admin' && targetSid === 'ALL';
      const kind: PortalMessage['kind'] = isBroadcast
        ? composeTopic === 'Announcement'
          ? 'announcement'
          : 'update'
        : 'message';
      await onSendMessage({
        targetSid,
        kind,
        topic: composeTopic,
        subject: composeSubject.trim(),
        body: composeBody.trim(),
      });
      setComposeOpen(false);
      setComposeSubject('');
      setComposeBody('');
      if (subView === 'prefs') setSubView('all');
    } finally {
      setSendingCompose(false);
    }
  };

  const openComposeModal = (presetBroadcast = false) => {
    if (role === 'admin') {
      if (presetBroadcast) {
        setComposeTargetSid('ALL');
        setComposeTopic('Announcement');
      } else if (activeStudents.length > 0 && composeTargetSid !== 'ALL' && !studentById.has(composeTargetSid)) {
        setComposeTargetSid(activeStudents[0].id);
      }
    } else {
      setComposeTopic('Direct Message');
    }
    setComposeOpen(true);
  };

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
        'TENACITY Hostel Inbox Active',
        'You will receive alert pop-ups for new messages and updates while this portal is open.'
      );
      notify('Browser alerts enabled for this device.', 'success');
    } else if (result === 'denied') {
      notify(
        'Browser notification permission blocked. Using persistent portal Inbox instead.',
        'error'
      );
    } else {
      notify('Browser alerts are unavailable here. Your portal Inbox remains active.', 'info');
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
      {/* Unified Inbox Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]">
          <button
            type="button"
            onClick={() => setSubView('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              subView === 'all'
                ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
            }`}
          >
            All Inbox ({counts.all}
            {counts.totalUnread > 0 ? ` · ${counts.totalUnread} new` : ''})
          </button>
          <button
            type="button"
            onClick={() => setSubView('messages')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              subView === 'messages'
                ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
            }`}
          >
            <Mail size={13} />
            Messages ({counts.msgCount}
            {counts.msgUnread > 0 ? ` · ${counts.msgUnread} new` : ''})
          </button>
          <button
            type="button"
            onClick={() => setSubView('updates')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              subView === 'updates'
                ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
            }`}
          >
            <Megaphone size={13} />
            Updates & Alerts ({counts.updCount}
            {counts.updUnread > 0 ? ` · ${counts.updUnread} new` : ''})
          </button>
          <button
            type="button"
            onClick={() => setSubView('prefs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              subView === 'prefs'
                ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
            }`}
          >
            <SlidersHorizontal size={13} /> Preferences
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSendMessage && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => openComposeModal(false)}
            >
              <MessageSquarePlus size={14} />
              {role === 'admin' ? 'New message / update' : 'Message admin'}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onRefreshNotifications}>
            Refresh
          </Button>
          {counts.totalUnread > 0 && (
            <Button variant="secondary" size="sm" onClick={handleMarkEverythingRead}>
              <CheckCheck size={14} /> Mark all read
            </Button>
          )}
          {readNotifCount > 0 && (
            <Button variant="ghost" size="sm" onClick={onClearRead}>
              <Trash2 size={14} /> Clear read alerts
            </Button>
          )}
        </div>
      </div>

      {subView !== 'prefs' ? (
        <div className="space-y-3">
          {/* Search + Status/Category Filter Strip */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ui-muted)] pointer-events-none"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search inbox subject, message, or resident…"
                className={`${inputCls} pl-8 py-1.5 text-xs`}
              />
            </div>
            <select
              className={`${inputCls} w-auto text-xs py-1.5`}
              value={filter}
              onChange={(e) => setFilter(e.target.value as 'all' | 'unread')}
            >
              <option value="all">All items</option>
              <option value="unread">Unread only</option>
            </select>
            <select
              className={`${inputCls} w-auto text-xs py-1.5`}
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
            >
              <option value="ALL">All topics</option>
              {[
                'Direct Message',
                'Hostel Update',
                'Announcement',
                'Payments & Billing',
                'Room & Facilities',
                'Stay & Leave',
                'Registration',
                'Payment',
                'Rent Reminder',
                'Inventory',
                'Maintenance',
                'Damage',
                'Stock',
                'Calendar',
                'Birthday',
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

          {filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-8">
              <EmptyState
                title={
                  subView === 'messages'
                    ? 'No messages yet'
                    : 'Your Inbox is caught up'
                }
                description={
                  role === 'admin'
                    ? 'Direct messages from residents, broadcast announcements, and automatic hostel updates will stay organized here.'
                    : 'Send a direct message to Hostel Management or receive announcements, payment updates, inspection results, and calendar alerts here.'
                }
                action={
                  onSendMessage ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => openComposeModal(false)}
                    >
                      <MessageSquarePlus size={14} />
                      {role === 'admin' ? 'Send a message or update' : 'Write to Hostel Management'}
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left Column: Chronological Inbox List */}
              <div className="lg:col-span-5 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] divide-y divide-[var(--ui-border)] overflow-hidden">
                {filteredItems.map((it) => {
                  const selected = activeItem?.id === it.id;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => handleSelectItem(it)}
                      className={`w-full text-left p-3.5 transition-colors cursor-pointer block ${
                        selected
                          ? 'bg-[var(--ui-accent)]/8 dark:bg-[var(--ui-accent)]/14'
                          : it.unread
                            ? 'bg-emerald-50/45 dark:bg-emerald-950/20 hover:bg-[var(--ui-surface-subtle)]'
                            : 'hover:bg-[var(--ui-surface-subtle)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ui-muted)]">
                        <span className="truncate font-medium text-[var(--ui-heading)]">
                          {it.senderLabel}
                          <span aria-hidden="true" className="mx-1.5 opacity-50">·</span>
                          <span className="font-normal text-[var(--ui-muted)]">{it.topic}</span>
                        </span>
                        <span className="shrink-0 font-mono tabular-nums text-[10px]">
                          {formatStamp(it.timestamp)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <p
                          className={`text-xs sm:text-[13px] truncate ${
                            it.unread
                              ? 'font-bold text-[var(--ui-heading)]'
                              : 'font-semibold text-[var(--ui-ink)]'
                          }`}
                        >
                          {it.subject}
                        </p>
                        {it.unread && (
                          <StatusLabel tone="teal">Unread</StatusLabel>
                        )}
                      </div>
                      <p className="text-xs text-[var(--ui-muted)] line-clamp-2 mt-1 leading-relaxed">
                        {it.preview}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Right Column: Conversation Thread / Update Detail Pane */}
              {activeItem && (
                <div className="lg:col-span-7 rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] overflow-hidden">
                  <div className="p-4 sm:p-5 border-b border-[var(--ui-border)] flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ui-muted)]">
                        <StatusLabel tone={catTone(activeItem.topic)}>
                          {activeItem.topic}
                        </StatusLabel>
                        <span>{activeItem.senderLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatStamp(activeItem.timestamp)}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-bold text-[var(--ui-heading)] leading-snug">
                        {activeItem.subject}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {activeItem.unread && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => markItemRead(activeItem)}
                        >
                          Mark read
                        </Button>
                      )}
                      {activeItem.entryType === 'alert' && activeItem.notification.linkTab && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            if (activeItem.unread) markItemRead(activeItem);
                            onNavigateTab(activeItem.notification.linkTab!);
                          }}
                        >
                          Open section <ArrowUpRight size={13} />
                        </Button>
                      )}
                      {activeItem.entryType === 'alert' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            onDeleteNotification(activeItem.notification.id);
                            setSelectedKey(null);
                          }}
                          title="Delete alert"
                        >
                          <Trash2 size={13} />
                        </Button>
                      )}
                      {activeItem.entryType === 'broadcast' &&
                        role === 'admin' &&
                        onDeleteMessage && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              onDeleteMessage(activeItem.message.id);
                              setSelectedKey(null);
                            }}
                            title="Delete announcement"
                          >
                            <Trash2 size={13} />
                          </Button>
                        )}
                    </div>
                  </div>

                  {/* Detail Body */}
                  {activeItem.entryType === 'thread' ? (
                    <div className="flex flex-col">
                      <div className="p-4 sm:p-5 space-y-3 max-h-[420px] overflow-y-auto">
                        {activeItem.messages.map((m) => {
                          const isOwnSide =
                            (role === 'admin' && m.senderRole === 'admin') ||
                            (role === 'resident' && m.senderRole === 'resident');
                          return (
                            <div
                              key={m.id}
                              className={`flex flex-col ${isOwnSide ? 'items-end' : 'items-start'}`}
                            >
                              <div
                                className={`max-w-[90%] sm:max-w-[80%] rounded-2xl border px-3.5 py-2.5 space-y-1 ${
                                  isOwnSide
                                    ? 'bg-[#103F3D]/8 dark:bg-[#239488]/18 border-[#103F3D]/25 dark:border-[#5EEAD4]/30'
                                    : 'bg-[var(--ui-surface-subtle)] border-[var(--ui-border)]'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--ui-muted)]">
                                  <span className="font-semibold text-[var(--ui-heading)]">
                                    {m.senderName}
                                  </span>
                                  <span className="font-mono tabular-nums text-[10px]">
                                    {formatStamp(m.createdAt)}
                                  </span>
                                </div>
                                <p className="text-xs sm:text-sm text-[var(--ui-ink)] whitespace-pre-wrap leading-relaxed">
                                  {m.body}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {onSendMessage && (
                        <form
                          onSubmit={handleSendThreadReply}
                          className="p-3.5 sm:p-4 border-t border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] flex items-end gap-2"
                        >
                          <textarea
                            rows={2}
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder={
                              role === 'admin'
                                ? `Reply to ${activeItem.counterpartName}…`
                                : 'Write a follow-up reply to Hostel Management…'
                            }
                            maxLength={2000}
                            className={`${inputCls} resize-none text-xs sm:text-sm flex-1`}
                          />
                          <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            disabled={sendingReply || !replyText.trim()}
                            className="shrink-0"
                          >
                            <Send size={13} />
                            {sendingReply ? 'Sending…' : 'Reply'}
                          </Button>
                        </form>
                      )}
                    </div>
                  ) : activeItem.entryType === 'broadcast' ? (
                    <div className="p-4 sm:p-5 space-y-4">
                      <p className="text-sm text-[var(--ui-ink)] whitespace-pre-wrap leading-relaxed">
                        {activeItem.message.body}
                      </p>
                      <div className="text-xs text-[var(--ui-muted)] pt-3 border-t border-[var(--ui-border)] flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Sent to all active residents by {activeItem.message.senderName}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatStamp(activeItem.message.createdAt)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 sm:p-5 space-y-4">
                      <p className="text-sm text-[var(--ui-ink)] whitespace-pre-wrap leading-relaxed">
                        {activeItem.notification.body}
                      </p>
                      {activeItem.notification.linkTab && (
                        <div className="pt-2">
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              if (!activeItem.notification.read) {
                                onMarkRead(activeItem.notification.id);
                              }
                              onNavigateTab(activeItem.notification.linkTab!);
                            }}
                          >
                            Go to update details <ArrowUpRight size={14} />
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-4 space-y-3">
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Inbox &amp; Update Preferences
            </h4>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
              <span>Automatic portal updates in Inbox (always recommended)</span>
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
              <span>Inventory inspection &amp; discrepancy alerts</span>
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
                <MonitorSmartphone size={16} /> Delivery Channels &amp; Devices
              </h4>
              <StatusLabel tone={permStatus === 'granted' ? 'green' : 'amber'}>
                Browser: {permStatus}
              </StatusLabel>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Portal Inbox messages and updates sync persistently to Firestore across devices.
              Enabling browser alerts triggers open-tab pop-ups on desktop and mobile browsers.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Inbox &amp; Badges</span>
                </div>
                <p className="text-[11px] text-emerald-900/80 dark:text-emerald-200/85 leading-relaxed">
                  Active. All direct messages, broadcasts, and updates persist across logins.
                </p>
              </div>

              <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/60 dark:bg-sky-950/20 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300">
                  <MonitorSmartphone size={14} className="text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>Browser / PWA</span>
                </div>
                <p className="text-[11px] text-sky-900/80 dark:text-sky-200/85 leading-relaxed">
                  Banner alerts while the portal tab or installed PWA is active.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 p-3 space-y-1">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <Smartphone size={14} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                    <span>Closed-App Push</span>
                  </div>
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                    Optional
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Optional Web Push (FCM) for background device wake-up.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs text-blue-900 dark:text-blue-200">
                <Info size={16} className="text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <span>
                  Your persistent Portal Inbox and 1-tap WhatsApp reminders work immediately with zero external push keys required.
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowFcmGuide(true)}
                className="shrink-0 text-xs flex items-center gap-1.5 w-full sm:w-auto justify-center"
              >
                <Info size={13} />
                <span>Push details</span>
              </Button>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="primary" size="sm" onClick={handleEnableBrowserNotifications}>
                Enable browser alerts
              </Button>
              {prefs.devices.length > 0 && (
                <Button variant="ghost" size="sm" onClick={handleCleanupDevices}>
                  Clean inactive devices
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
                      className="text-rose-600 hover:underline text-[11px] cursor-pointer"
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

      {/* Compose Message / Broadcast Update Modal */}
      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title={
          role === 'admin'
            ? 'Send Inbox Message or Hostel Update'
            : 'Message Hostel Management'
        }
        subtitle={
          role === 'admin'
            ? 'Send a direct message to an individual resident or publish a hostel-wide update to every resident inbox.'
            : 'Your message will appear in Hostel Management’s Inbox and keep your conversation thread here.'
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmitCompose} className="space-y-3.5">
          {role === 'admin' && (
            <div>
              <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
                Recipient
              </label>
              <select
                value={composeTargetSid}
                onChange={(e) => setComposeTargetSid(e.target.value)}
                className={inputCls}
              >
                <option value="ALL">All Active Residents (Hostel Announcement / Update)</option>
                {activeStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.un})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
              Topic
            </label>
            <select
              value={composeTopic}
              onChange={(e) => setComposeTopic(e.target.value as PortalMessageTopic)}
              className={inputCls}
            >
              {(role === 'admin'
                ? [
                    'Hostel Update',
                    'Announcement',
                    'Direct Message',
                    'Payments & Billing',
                    'Room & Facilities',
                    'Stay & Leave',
                    'General',
                  ]
                : [
                    'Direct Message',
                    'Room & Facilities',
                    'Payments & Billing',
                    'Stay & Leave',
                    'General',
                  ]
              ).map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
              Subject
            </label>
            <input
              type="text"
              value={composeSubject}
              onChange={(e) => setComposeSubject(e.target.value)}
              placeholder={
                role === 'admin'
                  ? 'e.g. Scheduled water maintenance · Saturday 9 AM'
                  : 'e.g. Question about semester payment schedule'
              }
              maxLength={180}
              required
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
              Message ({composeBody.length}/2000)
            </label>
            <textarea
              rows={5}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              placeholder="Write your clear message or update…"
              maxLength={2000}
              required
              className={inputCls}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setComposeOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={sendingCompose || !composeSubject.trim() || !composeBody.trim()}
            >
              <Send size={13} />
              {sendingCompose
                ? 'Sending…'
                : role === 'admin' && composeTargetSid === 'ALL'
                  ? 'Publish Update'
                  : 'Send Message'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Push Delivery Info Modal */}
      <Modal
        open={showFcmGuide}
        onClose={() => setShowFcmGuide(false)}
        title="How Inbox Delivery Works"
      >
        <div className="space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 space-y-1">
            <h5 className="font-semibold text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-1.5">
              <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
              Portal Inbox &amp; Cloud Sync are active out of the box
            </h5>
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-relaxed">
              Every direct message, hostel update, payment notice, inspection report, and birthday message syncs automatically across sessions and devices in Firestore.
            </p>
          </div>

          <div className="space-y-2 pt-1">
            <h5 className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
              Optional background push (FCM):
            </h5>
            <p className="text-[11px] leading-relaxed">
              If you ever want push alerts to wake phones while the browser is completely closed, generate a Web Push VAPID key in{' '}
              <a
                href="https://console.firebase.google.com"
                target="_blank"
                rel="noreferrer"
                className="text-indigo-600 dark:text-indigo-400 underline font-medium inline-flex items-center gap-0.5"
              >
                Firebase Console <ExternalLink size={10} />
              </a>{' '}
              Cloud Messaging settings and connect a Cloud Function.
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

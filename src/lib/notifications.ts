import { addDays, fmtMoney, today, uid } from './constants';
import { isLowStock } from './inventory';
import { getNextDue, getResidentFinancials } from './ledger';
import type {
  AppNotification,
  HostelState,
  NotificationPreferences,
  Resident,
} from '../types';

const daysBetween = (fromDate: string, toDate: string): number => {
  const a = new Date(`${fromDate}T00:00:00Z`).getTime();
  const b = new Date(`${toDate}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
};

const PREFS_PREFIX = 'tncty_notif_prefs_v1_';

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  inAppEnabled: true,
  browserNotificationsEnabled: false,
  rentReminders: true,
  plannerReminders: true,
  inventoryAlerts: true,
  maintenanceAlerts: true,
  stockAlerts: true,
  devices: [],
};

export function getBrowserPermissionStatus(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function loadNotificationPrefs(scopeKey: string): NotificationPreferences {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_NOTIFICATION_PREFS };
    const raw = localStorage.getItem(`${PREFS_PREFIX}${scopeKey}`);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...parsed,
      devices: Array.isArray(parsed.devices) ? parsed.devices : [],
    };
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function saveNotificationPrefs(
  scopeKey: string,
  prefs: NotificationPreferences
): NotificationPreferences {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${PREFS_PREFIX}${scopeKey}`, JSON.stringify(prefs));
    }
  } catch {
    // Ignore quota issues cleanly
  }
  return prefs;
}

export function registerCurrentDevice(
  scopeKey: string,
  prefs: NotificationPreferences
): NotificationPreferences {
  const perm = getBrowserPermissionStatus();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Browser';
  const platform =
    typeof navigator !== 'undefined' && 'platform' in navigator
      ? String(navigator.platform || 'Web')
      : 'Web';
  const shortUa = ua.includes('Android')
    ? 'Android Browser'
    : ua.includes('iPhone') || ua.includes('iPad')
      ? 'iOS Safari/PWA'
      : ua.includes('Mac')
        ? 'Mac Desktop'
        : ua.includes('Win')
          ? 'Windows Desktop'
          : 'Web Browser';

  const deviceId = `dev_${shortUa.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()}`;
  const nowIso = new Date().toISOString();
  const others = prefs.devices.filter((d) => d.id !== deviceId);
  const next: NotificationPreferences = {
    ...prefs,
    devices: [
      {
        id: deviceId,
        label: shortUa,
        platform,
        permission: perm,
        updatedAt: nowIso,
      },
      ...others,
    ].slice(0, 10),
  };
  return saveNotificationPrefs(scopeKey, next);
}

export function cleanupStaleDevices(
  scopeKey: string,
  prefs: NotificationPreferences,
  maxAgeDays = 60
): NotificationPreferences {
  const cutoffMs = Date.now() - maxAgeDays * 86400000;
  const filtered = prefs.devices.filter((d) => {
    const t = Date.parse(d.updatedAt);
    return !Number.isNaN(t) && t >= cutoffMs && d.permission !== 'denied';
  });
  return saveNotificationPrefs(scopeKey, { ...prefs, devices: filtered });
}

export function deliverBrowserNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, { body, tag: `tncty_${title.slice(0, 24)}` });
    return true;
  } catch {
    return false;
  }
}

export function generateRoleNotifications(
  state: HostelState,
  options: {
    role: 'admin' | 'resident';
    resident?: Resident;
    ownerUid?: string;
    ownerEmail?: string;
    todayStr?: string;
    prefs?: NotificationPreferences;
  }
): AppNotification[] {
  const t = options.todayStr || today();
  const nowIso = new Date().toISOString();
  const prefs = options.prefs || DEFAULT_NOTIFICATION_PREFS;
  const existingKeys = new Set((state.notifications || []).map((n) => n.dedupeKey));
  const created: AppNotification[] = [];
  const cur = state.cfg.cur;

  const pushIfNew = (
    dedupeKey: string,
    payload: Omit<AppNotification, 'id' | 'read' | 'createdAt' | 'dedupeKey'>
  ) => {
    if (existingKeys.has(dedupeKey)) return;
    existingKeys.add(dedupeKey);
    created.push({
      ...payload,
      id: `notif_${uid()}`,
      read: false,
      createdAt: nowIso,
      dedupeKey,
    });
  };

  if (options.role === 'admin') {
    // 1. Pending registrations
    const awaitRegs = state.regs.filter((r) => r.st === 'Awaiting approval');
    awaitRegs.forEach((r) => {
      pushIfNew(`adm_reg_${r.id}`, {
        recipientRole: 'admin',
        title: `Registration awaiting approval: ${r.name}`,
        body: `${r.cat} · Submitted ${r.date}. Review and issue an activation code or reject.`,
        category: 'Registration',
        linkTab: 'residents',
      });
    });

    // 2. Pending payment proofs
    const pendPays = state.pend.filter((p) => p.status === 'Pending');
    pendPays.forEach((p) => {
      const stu = state.students.find((s) => s.id === p.sid);
      pushIfNew(`adm_pendpay_${p.id}`, {
        recipientRole: 'admin',
        sid: p.sid,
        title: `Payment proof submitted: ${fmtMoney(p.amt, cur)}`,
        body: `${stu?.name || 'Resident'} submitted ${p.method} ref "${p.ref}" for ${p.periodLabel}.`,
        category: 'Payment',
        linkTab: 'payments',
      });
    });

    // 3. Submitted room inventory inspections & flagged discrepancies
    if (prefs.inventoryAlerts) {
      (state.inventoryInspections || [])
        .filter((i) => i.status === 'Submitted')
        .forEach((insp) => {
          const stu = state.students.find((s) => s.id === insp.sid);
          const issues = insp.items.filter(
            (it) => it.declaration === 'Present but damaged' || it.declaration === 'Missing'
          );
          pushIfNew(`adm_insp_${insp.id}_${insp.items.length}`, {
            recipientRole: 'admin',
            sid: insp.sid,
            title:
              issues.length > 0
                ? `${insp.type === 'check_in' ? 'Check-in' : 'Check-out'} discrepancies (${issues.length})`
                : `New ${insp.type === 'check_in' ? 'check-in' : 'check-out'} inspection`,
            body: `${stu?.name || 'Resident'} submitted room inspection${issues.length > 0 ? ` flagging ${issues.length} item(s).` : '.'}`,
            category: 'Inventory',
            linkTab: 'inventory',
          });
        });
    }

    // 4. Open maintenance requests
    if (prefs.maintenanceAlerts) {
      (state.maintenanceTasks || [])
        .filter((m) => m.status === 'Open')
        .forEach((task) => {
          pushIfNew(`adm_maint_${task.id}`, {
            recipientRole: 'admin',
            sid: task.sid,
            title: `Maintenance request (${task.priority}): ${task.title}`,
            body: `${task.category} · Reported by ${task.reportedBy} on ${task.createdAt.slice(0, 10)}.`,
            category: 'Maintenance',
            linkTab: 'inventory',
          });
        });
    }

    // 5. Recent damages
    state.dmg
      .filter((d) => d.date >= addDays(t, -14))
      .forEach((d) => {
        const stu = state.students.find((s) => s.id === d.sid);
        pushIfNew(`adm_dmg_${d.id}`, {
          recipientRole: 'admin',
          sid: d.sid,
          title: `Damage charge posted: ${fmtMoney(d.amt, cur)}`,
          body: `${stu?.name || 'Resident'} · ${d.desc}`,
          category: 'Damage',
          linkTab: 'damages',
        });
      });

    // 6. Low consumable stock
    if (prefs.stockAlerts) {
      (state.consumables || [])
        .filter((c) => isLowStock(c))
        .forEach((c) => {
          pushIfNew(`adm_stock_low_${c.id}_${c.currentStock}`, {
            recipientRole: 'admin',
            title: `Low consumable stock: ${c.name}`,
            body: `Remaining: ${c.currentStock} ${c.unit} (reorder threshold ${c.reorderThreshold}).`,
            category: 'Stock',
            linkTab: 'inventory',
          });
        });
    }

    // 7. Upcoming departures / accommodation expiries
    if (prefs.rentReminders) {
      state.students
        .filter((s) => !s.former && s.leave && daysBetween(t, s.leave) >= 0 && daysBetween(t, s.leave) <= (state.cfg.lead || 3))
        .forEach((s) => {
          pushIfNew(`adm_dep_${s.id}_${s.leave}`, {
            recipientRole: 'admin',
            sid: s.id,
            title: `Upcoming departure notice: ${s.name}`,
            body: `Scheduled departure on ${s.leave}. Arrange check-out inspection and clearance.`,
            category: 'Account',
            linkTab: 'residents',
          });
        });
    }

    return created;
  }

  // ---------- RESIDENT NOTIFICATIONS ----------
  const res = options.resident;
  if (!res) return created;
  const baseOwner = {
    sid: res.id,
    ownerUid: options.ownerUid || res.ownerUid,
    ownerEmail: (options.ownerEmail || res.email || '').toLowerCase(),
  };

  // 1. Terms / Password reminders
  if (res.must) {
    pushIfNew(`res_pw_${res.id}`, {
      recipientRole: 'resident',
      ...baseOwner,
      title: 'Please update your temporary password',
      body: 'Open Profile & Security to replace your temporary password.',
      category: 'Account',
      linkTab: 'profile',
    });
  }

  // 2. Approved payments & receipt availability
  state.pays
    .filter((p) => p.sid === res.id && !p.rev)
    .forEach((p) => {
      pushIfNew(`res_pay_${p.id}`, {
        recipientRole: 'resident',
        ...baseOwner,
        title: `Receipt ${p.rc} available (${fmtMoney(p.amt, cur)})`,
        body: `Your ${p.type} payment (${p.periodLabel}) via ${p.method} on ${p.date} is verified.`,
        category: 'Payment',
        linkTab: 'receipts',
      });
    });

  // 3. Rejected pending payments
  state.pend
    .filter((p) => p.sid === res.id && p.status === 'Rejected')
    .forEach((p) => {
      pushIfNew(`res_rej_${p.id}`, {
        recipientRole: 'resident',
        ...baseOwner,
        title: `Payment proof declined (${fmtMoney(p.amt, cur)})`,
        body: p.rejectReason || `Reference "${p.ref}" was declined. Please check and resubmit.`,
        category: 'Payment',
        linkTab: 'payments',
      });
    });

  // 4. Upcoming rent deadlines & overdue balance
  if (prefs.rentReminders && !res.former) {
    const fin = getResidentFinancials(state, res);
    const nextDue = getNextDue(state, res);
    if (nextDue) {
      const daysUntil = daysBetween(t, nextDue.date);
      if (daysUntil < 0) {
        pushIfNew(`res_rent_ov_${res.id}_${nextDue.date}`, {
          recipientRole: 'resident',
          ...baseOwner,
          title: `Overdue rental instalment: ${nextDue.label}`,
          body: `${fmtMoney(nextDue.amount, cur)} due since ${nextDue.date}. Please settle or submit proof.`,
          category: 'Rent Reminder',
          linkTab: 'payments',
        });
      } else if (daysUntil <= (state.cfg.lead || 3)) {
        pushIfNew(`res_rent_due_${res.id}_${nextDue.date}`, {
          recipientRole: 'resident',
          ...baseOwner,
          title: `Upcoming rent due: ${nextDue.label}`,
          body: `${fmtMoney(nextDue.amount, cur)} due on ${nextDue.date}.`,
          category: 'Rent Reminder',
          linkTab: 'payments',
        });
      }
    } else if (fin.outstandingBalance > 0) {
      pushIfNew(`res_bal_${res.id}_${state.cfg.sid}`, {
        recipientRole: 'resident',
        ...baseOwner,
        title: `Outstanding rental balance: ${fmtMoney(fin.outstandingBalance, cur)}`,
        body: `Open Payments & Schedule to view your current statement.`,
        category: 'Rent Reminder',
        linkTab: 'payments',
      });
    }
  }

  // 5. Damage charges
  state.dmg
    .filter((d) => d.sid === res.id)
    .forEach((d) => {
      pushIfNew(`res_dmg_${d.id}`, {
        recipientRole: 'resident',
        ...baseOwner,
        title: `Damage charge posted: ${fmtMoney(d.amt, cur)}`,
        body: `${d.desc} (${d.date}). View details in Damages.`,
        category: 'Damage',
        linkTab: 'damages',
      });
    });

  // 6. Check-in missing or admin inspection review updates
  if (prefs.inventoryAlerts) {
    const myCheckIn = (state.inventoryInspections || []).find(
      (i) => i.sid === res.id && i.semId === state.cfg.sid && i.type === 'check_in'
    );
    if (!myCheckIn && !res.former) {
      pushIfNew(`res_checkin_due_${res.id}_${state.cfg.sid}`, {
        recipientRole: 'resident',
        ...baseOwner,
        title: 'Room check-in inventory checklist pending',
        body: 'Inspect every room item carefully and submit your check-in confirmation.',
        category: 'Inventory',
        linkTab: 'inventory',
      });
    }
    (state.inventoryInspections || [])
      .filter((i) => i.sid === res.id && i.status !== 'Submitted')
      .forEach((insp) => {
        pushIfNew(`res_insp_rev_${insp.id}_${insp.status}`, {
          recipientRole: 'resident',
          ...baseOwner,
          title: `Inventory inspection ${insp.status.toLowerCase()}`,
          body: `Administrator reviewed your ${insp.type === 'check_in' ? 'check-in' : 'check-out'} inspection.`,
          category: 'Inventory',
          linkTab: 'inventory',
        });
      });
  }

  // 7. Maintenance updates
  if (prefs.maintenanceAlerts) {
    (state.maintenanceTasks || [])
      .filter((m) => m.sid === res.id && m.status !== 'Open')
      .forEach((m) => {
        pushIfNew(`res_maint_${m.id}_${m.status}`, {
          recipientRole: 'resident',
          ...baseOwner,
          title: `Maintenance ${m.status}: ${m.title}`,
          body: m.resolutionNote || `Status updated to ${m.status}.`,
          category: 'Maintenance',
          linkTab: 'inventory',
        });
      });
  }

  // 8. Official Hostel & Academic Calendar events within 7 days
  (state.hostelEvents || [])
    .filter((ev) => {
      const diff = daysBetween(t, ev.date);
      return diff >= 0 && diff <= 7;
    })
    .forEach((ev) => {
      pushIfNew(`res_ev_${ev.id}_${ev.date}`, {
        recipientRole: 'resident',
        ...baseOwner,
        title: `${ev.category}: ${ev.title}`,
        body: `Scheduled for ${ev.date}${ev.startTime ? ` at ${ev.startTime}` : ''}${ev.location ? ` · ${ev.location}` : ''}.`,
        category: 'Calendar',
        linkTab: 'planner',
      });
    });

  // 9. Personal Planner due/upcoming-tomorrow/overdue reminders
  if (prefs.plannerReminders) {
    (state.plannerItems || [])
      .filter(
        (pi) =>
          (pi.sid === res.id || (options.ownerUid && pi.ownerUid === options.ownerUid)) &&
          pi.reminderEnabled &&
          !pi.completed &&
          daysBetween(t, pi.date) <= 1
      )
      .forEach((pi) => {
        const d = daysBetween(t, pi.date);
        const timing =
          d === 1 ? 'Due tomorrow' : d === 0 ? 'Due today' : `From ${pi.date}`;
        pushIfNew(`res_plan_${pi.id}_${pi.date}`, {
          recipientRole: 'resident',
          ...baseOwner,
          title: `Planner ${pi.kind}: ${pi.title}`,
          body: `${timing}${pi.time ? ` at ${pi.time}` : ''}.`,
          category: 'Planner',
          linkTab: 'planner',
        });
      });
  }

  return created;
}

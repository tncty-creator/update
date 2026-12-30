import { addDays, fmtMoney, today, uid } from './constants';
import { isLowStock } from './inventory';
import { getResidentFinancials } from './ledger';
import { getLatePaymentStatus } from './paymentTimeframes';
import {
  getExpiredUnreservedResidents,
  getReservationGraceStatus,
  isResidentReserved,
} from './semester';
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

export function isBirthdayOnDate(dob: string | undefined, isoDate: string): boolean {
  if (!dob || !isoDate) return false;
  const isoParts = isoDate.split('-');
  if (isoParts.length < 3) return false;
  const mmdd = `${isoParts[1]}-${isoParts[2]}`;
  const dobParts = dob.trim().split('-');
  if (dobParts.length < 2) return false;
  const resMmDd =
    dobParts.length >= 3 ? `${dobParts[1]}-${dobParts[2]}` : `${dobParts[0]}-${dobParts[1]}`;
  return resMmDd === mmdd;
}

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
    const safeKey = dedupeKey.slice(0, 180);
    if (existingKeys.has(safeKey)) return;
    existingKeys.add(safeKey);
    created.push({
      ...payload,
      title: payload.title.slice(0, 200),
      body: payload.body.slice(0, 600),
      id: `notif_${uid()}`,
      read: false,
      createdAt: nowIso,
      dedupeKey: safeKey,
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

    // 7. Upcoming departures & overdue resident rent alerts (timeframe-aware)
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

      state.students
        .filter((s) => !s.former && !s.suspended)
        .forEach((s) => {
          const late = getLatePaymentStatus(state, s, t);
          if (late.missedItems.length === 0) return;
          const bucket = Math.floor(late.maxDaysLate / Math.max(1, late.repeatReminderDays));
          const latestPeriod = late.missedItems[late.missedItems.length - 1].period.replace(/[^a-zA-Z0-9_-]/g, '');
          const monthsText = late.missedMonthLabels.join(', ');
          pushIfNew(`adm_rent_ov_${s.id}_${latestPeriod}_${bucket}`, {
            recipientRole: 'admin',
            sid: s.id,
            title: `Late rent (${late.missedItems.length} overdue): ${s.name}`,
            body: `${fmtMoney(late.totalLateAmount, cur)} overdue for ${monthsText} (${late.maxDaysLate} day(s) past grace period).`,
            category: 'Rent Reminder',
            linkTab: 'payments',
          });
        });
    }

    // 8. Holiday Mode 20-day room reservation grace expiry alert
    if (state.cfg.semesterStatus === 'holiday') {
      const grace = getReservationGraceStatus(state.cfg, t);
      const expiredList = getExpiredUnreservedResidents(state, t);
      if (expiredList.length > 0) {
        pushIfNew(
          `adm_hol_grace_exp_${state.cfg.sid}_${grace.activatedAt}_${expiredList.length}`,
          {
            recipientRole: 'admin',
            title: `${expiredList.length} unreserved room(s) past ${grace.graceDays}-day grace`,
            body: `Holiday reservation grace ended on ${grace.deadlineDate}. Release unreserved rooms in Rooms or Overview so spaces can be allocated to incoming residents.`,
            category: 'Account',
            linkTab: 'rooms',
          }
        );
      }
    }

    // 9. Resident birthdays today
    const currentYear = t.slice(0, 4);
    state.students
      .filter((s) => !s.former && isBirthdayOnDate(s.dob, t))
      .forEach((s) => {
        pushIfNew(`adm_bday_${s.id}_${currentYear}`, {
          recipientRole: 'admin',
          sid: s.id,
          title: `🎂 Resident Birthday Today: ${s.name}`,
          body: `${s.preferredName || s.name.split(' ')[0]} celebrates their birthday today (${t}). An automatic Happy Birthday wish has been sent to their portal.`,
          category: 'Birthday',
          linkTab: 'calendar',
        });
      });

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

  // 1. Terms / Password / Academic Year Confirmation & Holiday Grace reminders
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

  if (res.yearConfirmationPending) {
    pushIfNew(`res_yr_confirm_${res.id}_${state.cfg.sid}`, {
      recipientRole: 'resident',
      ...baseOwner,
      title: 'Please confirm your academic year progression',
      body: `Confirm whether you progressed to Year ${res.yearRolloverToYear || ((res.academicYear || 1) + 1)} or are repeating Year ${res.yearRolloverFromYear || res.academicYear || 1}. Cohort tags stay hidden until you confirm.`,
      category: 'Account',
      linkTab: 'home',
    });
  }

  if (!res.former && state.cfg.semesterStatus === 'holiday') {
    const grace = getReservationGraceStatus(state.cfg, t);
    const targetSemId = (Number(state.cfg.sid) || 1) + 1;
    if (!isResidentReserved(res, targetSemId)) {
      if (grace.isExpired) {
        pushIfNew(`res_hol_grace_exp_${res.id}_${state.cfg.sid}_${grace.deadlineDate}`, {
          recipientRole: 'resident',
          ...baseOwner,
          title: 'Room reservation grace period expired',
          body: `The ${grace.graceDays}-day holiday reservation window ended on ${grace.deadlineDate}. Contact management immediately before your room is allocated to someone else.`,
          category: 'Account',
          linkTab: 'payments',
        });
      } else if (grace.daysRemaining <= 5) {
        pushIfNew(`res_hol_grace_warn_${res.id}_${state.cfg.sid}_${grace.deadlineDate}`, {
          recipientRole: 'resident',
          ...baseOwner,
          title: `Reserve your room within ${grace.daysRemaining} day(s)`,
          body: `Holiday ${grace.graceDays}-day reservation grace ends ${grace.deadlineDate}. Reserve your space in Payments & Reservations before your room is released.`,
          category: 'Account',
          linkTab: 'payments',
        });
      }
    }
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

  // 4. Timeframe-aware upcoming deadlines, grace period notices & missed-month late reminders
  if (prefs.rentReminders && !res.former) {
    const fin = getResidentFinancials(state, res);
    const late = getLatePaymentStatus(state, res, t);

    if (late.missedItems.length > 0) {
      const repeatDays = Math.max(1, late.repeatReminderDays);
      const bucket = Math.floor(late.maxDaysLate / repeatDays);
      const missedCount = late.missedItems.length;
      const monthsText = late.missedMonthLabels.join(', ');
      const oldest = late.missedItems[0];

      // Repeating summary reminder until missed months are settled
      pushIfNew(`res_rent_late_${res.id}_${missedCount}_${oldest.period}_${bucket}`, {
        recipientRole: 'resident',
        ...baseOwner,
        title:
          missedCount === 1
            ? `Late payment reminder: ${monthsText}`
            : `Late payment reminder: ${missedCount} missed periods`,
        body: `${fmtMoney(late.totalLateAmount, cur)} is overdue for ${monthsText} (${late.maxDaysLate} day(s) past grace period ending ${oldest.graceEndDate}). Plan rule: ${late.timeframeSummary}. Please settle or submit payment proof.`,
        category: 'Rent Reminder',
        linkTab: 'payments',
      });

      // Individual alert for each newly missed month/instalment
      late.missedItems.forEach((item) => {
        const safePeriod = item.period.replace(/[^a-zA-Z0-9_-]/g, '');
        pushIfNew(`res_rent_miss_${res.id}_${safePeriod}`, {
          recipientRole: 'resident',
          ...baseOwner,
          title: `Missed payment: ${item.monthLabel}`,
          body: `${fmtMoney(item.amountRemaining, cur)} for ${item.label} was due on ${item.date} (grace ended ${item.graceEndDate}). Submit payment proof to clear arrears.`,
          category: 'Rent Reminder',
          linkTab: 'payments',
        });
      });
    } else if (late.graceItems.length > 0) {
      const firstGrace = late.graceItems[0];
      pushIfNew(`res_rent_grace_${res.id}_${firstGrace.date}`, {
        recipientRole: 'resident',
        ...baseOwner,
        title: `Grace period active: ${firstGrace.monthLabel}`,
        body: `${fmtMoney(firstGrace.amountRemaining, cur)} for ${firstGrace.label} was due on ${firstGrace.date}. Please pay by ${firstGrace.graceEndDate} to avoid being marked late.`,
        category: 'Rent Reminder',
        linkTab: 'payments',
      });
    } else if (late.nextUnpaid && late.nextUnpaid.daysUntilDue >= 0 && late.nextUnpaid.daysUntilDue <= (state.cfg.lead || 3)) {
      const nextDue = late.nextUnpaid;
      pushIfNew(`res_rent_due_${res.id}_${nextDue.date}`, {
        recipientRole: 'resident',
        ...baseOwner,
        title: `Upcoming rent due: ${nextDue.label}`,
        body: `${fmtMoney(nextDue.amountRemaining, cur)} due on ${nextDue.date} (grace ends ${nextDue.graceEndDate}).`,
        category: 'Rent Reminder',
        linkTab: 'payments',
      });
    } else if (!late.nextUnpaid && fin.outstandingBalance > 0) {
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

  // 10. Automatic Happy Birthday greeting on resident's birthday
  if (!res.former && isBirthdayOnDate(res.dob, t)) {
    const currentYear = t.slice(0, 4);
    const hostelName = state.cfg.name || 'TENACITY Hostel';
    pushIfNew(`bday_${res.id}_${currentYear}`, {
      recipientRole: 'resident',
      ...baseOwner,
      title: `🎉 Happy Birthday, ${res.preferredName || res.name.split(' ')[0]}!`,
      body: `Wishing you a wonderful and joyous birthday filled with success and great memories at ${hostelName}! 🎂`,
      category: 'Birthday',
      linkTab: 'planner',
    });
  }

  return created;
}

/**
 * Builds an explicit admin-sent in-app late/due payment reminder notification
 * for a resident, including exact missed months and plan timeframe details.
 */
export function buildManualLateReminderNotification(
  state: HostelState,
  resident: Resident,
  todayStr?: string
): AppNotification | null {
  const t = todayStr || today();
  const late = getLatePaymentStatus(state, resident, t);
  const targetItem = late.missedItems[0] || late.graceItems[0] || late.nextUnpaid;
  if (!targetItem) return null;

  const cur = state.cfg.cur;
  const isLate = late.missedItems.length > 0;
  const isGrace = !isLate && late.graceItems.length > 0;
  const monthsText = late.missedMonthLabels.join(', ');

  const title = isLate
    ? late.missedItems.length === 1
      ? `Reminder: Late payment for ${monthsText}`
      : `Reminder: ${late.missedItems.length} overdue payment periods`
    : isGrace
      ? `Reminder: ${targetItem.monthLabel} in grace period`
      : `Payment reminder: ${targetItem.label}`;

  const body = isLate
    ? `Management reminder: ${fmtMoney(late.totalLateAmount, cur)} is overdue for ${monthsText} (${late.maxDaysLate} day(s) past grace ending ${targetItem.graceEndDate}). Please submit your payment proof in Payments.`
    : isGrace
      ? `Management reminder: ${fmtMoney(targetItem.amountRemaining, cur)} for ${targetItem.label} was due on ${targetItem.date}. Grace period ends ${targetItem.graceEndDate}.`
      : `Management reminder: ${fmtMoney(targetItem.amountRemaining, cur)} for ${targetItem.label} is due on ${targetItem.date}.`;

  return {
    id: `notif_${uid()}`,
    recipientRole: 'resident',
    sid: resident.id,
    ownerUid: resident.ownerUid,
    ownerEmail: resident.email ? resident.email.toLowerCase() : undefined,
    title: title.slice(0, 200),
    body: body.slice(0, 600),
    category: 'Rent Reminder',
    linkTab: 'payments',
    read: false,
    createdAt: new Date().toISOString(),
    dedupeKey: `manual_rent_${resident.id}_${t}_${uid()}`.slice(0, 180),
  };
}

/**
 * Checks all active residents for today's date of birth and automatically
 * sends a Happy Birthday notification/message to the resident.
 */
export function checkAndPushBirthdayNotifications(state: HostelState, todayStr?: string): number {
  const t = todayStr || today();
  const currentYear = t.split('-')[0];
  if (!currentYear) return 0;
  let addedCount = 0;

  if (!state.notifications) state.notifications = [];
  const existingKeys = new Set(state.notifications.map((n) => n.dedupeKey));

  for (const res of state.students || []) {
    if (res.former || !isBirthdayOnDate(res.dob, t)) continue;
    const dedupeKey = `bday_${res.id}_${currentYear}`;
    if (!existingKeys.has(dedupeKey)) {
      const hostelName = state.cfg.name || 'TENACITY Hostel';
      state.notifications.push({
        id: `notif_${uid()}`,
        recipientRole: 'resident',
        sid: res.id,
        ...(res.ownerUid ? { ownerUid: res.ownerUid } : {}),
        ...(res.email ? { ownerEmail: res.email.toLowerCase() } : {}),
        title: `🎉 Happy Birthday, ${res.preferredName || res.name.split(' ')[0]}!`,
        body: `Wishing you a wonderful and joyous birthday filled with success and great memories at ${hostelName}! 🎂`,
        category: 'Birthday',
        linkTab: 'planner',
        read: false,
        createdAt: new Date().toISOString(),
        dedupeKey,
      });
      existingKeys.add(dedupeKey);
      addedCount++;
    }
  }
  return addedCount;
}



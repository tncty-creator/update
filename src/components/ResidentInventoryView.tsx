import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Wrench,
  Camera,
  CheckCircle2,
  Plus,
  LogOut,
  ShieldCheck,
  CalendarCheck2,
  Clock,
  AlertTriangle,
  BookmarkCheck,
} from 'lucide-react';
import { fmtMoney, today, uid } from '../lib/constants';
import {
  buildBlankInspectionItems,
  compressPhotoFile,
  getTemplateForRoom,
} from '../lib/inventory';
import type {
  HostelState,
  InspectionDeclaration,
  InspectionItemRecord,
  InventoryInspection,
  MaintenancePriority,
  Resident,
  SyncOutcome,
} from '../types';
import { Button, EmptyState, Field, Modal, StatusLabel, inputCls } from './ui';

const CONDITION_BUTTONS: Array<{
  value: InspectionDeclaration;
  label: string;
  activeCls: string;
}> = [
  {
    value: 'Present and satisfactory',
    label: 'Satisfactory',
    activeCls:
      'border-[#226B4C] bg-[#ECF6F1] text-[#226B4C] dark:border-[#7AD3A8] dark:bg-[#173528] dark:text-[#7AD3A8]',
  },
  {
    value: 'Present but damaged',
    label: 'Damaged',
    activeCls:
      'border-[#C28A28] bg-[#FCF7EC] text-[#7D5E23] dark:border-[#F4C46B] dark:bg-[#3A2B12] dark:text-[#F4C46B]',
  },
  {
    value: 'Missing',
    label: 'Missing',
    activeCls:
      'border-[#B84B46] bg-[#FAE9E8] text-[#A23B36] dark:border-[#F49B96] dark:bg-[#3B1E1D] dark:text-[#F49B96]',
  },
  {
    value: 'Not applicable',
    label: 'N/A',
    activeCls:
      'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]',
  },
];

export const ResidentInventoryView: React.FC<{
  state: HostelState;
  resident: Resident;
  runSyncedMutation: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  autoOpenType?: 'check_in' | 'check_out' | null;
  onAutoOpenHandled?: () => void;
}> = ({
  state,
  resident,
  runSyncedMutation,
  notify,
  autoOpenType = null,
  onAutoOpenHandled,
}) => {
  const room = state.rooms.find((r) => r.id === resident.room);
  const templateInfo = useMemo(
    () => getTemplateForRoom(state, resident.room),
    [state, resident.room]
  );

  const myInspections = useMemo(
    () =>
      (state.inventoryInspections || [])
        .filter((i) => i.sid === resident.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
    [state.inventoryInspections, resident.id]
  );

  // Latest submitted check-in inspection shown as baseline before staff checkout inspection
  const latestCheckIn: InventoryInspection | undefined = useMemo(
    () => myInspections.find((i) => i.type === 'check_in'),
    [myInspections]
  );

  const pendingCheckoutReq: InventoryInspection | undefined = useMemo(
    () =>
      myInspections.find(
        (i) =>
          i.type === 'check_out' &&
          i.inspectionMode === 'checkout_request' &&
          i.status !== 'Resolved'
      ),
    [myInspections]
  );

  const myMaintenance = useMemo(
    () =>
      (state.maintenanceTasks || [])
        .filter((t) => t.sid === resident.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.maintenanceTasks, resident.id]
  );

  // Active panel mode: check-in self-checklist OR staff checkout request
  const [panelMode, setPanelMode] = useState<'check_in' | 'check_out' | null>(null);
  const [items, setItems] = useState<InspectionItemRecord[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [summaryNote, setSummaryNote] = useState('');
  const [checkoutIntent, setCheckoutIntent] = useState<
    'reserve_next_semester' | 'leaving_permanently'
  >(
    resident.ren?.st === 'Leaving'
      ? 'leaving_permanently'
      : 'reserve_next_semester'
  );
  const [checkoutDate, setCheckoutDate] = useState(resident.leave || today());
  const [submitting, setSubmitting] = useState(false);
  const [checkError, setCheckError] = useState('');

  // Maintenance Submission Modal
  const [maintOpen, setMaintOpen] = useState(false);
  const [mTitle, setMTitle] = useState('');
  const [mCat, setMCat] = useState('Room Fittings & Furniture');
  const [mPrio, setMPrio] = useState<MaintenancePriority>('Medium');
  const [mDesc, setMDesc] = useState('');

  const openPanel = (type: 'check_in' | 'check_out') => {
    setCheckError('');
    setConfirmed(false);
    setSummaryNote('');
    if (type === 'check_in') {
      setItems(buildBlankInspectionItems(templateInfo.items));
    } else {
      setCheckoutIntent(
        resident.ren?.st === 'Leaving'
          ? 'leaving_permanently'
          : 'reserve_next_semester'
      );
      setCheckoutDate(resident.leave || today());
    }
    setPanelMode(type);
  };

  useEffect(() => {
    if (autoOpenType) {
      openPanel(autoOpenType);
      onAutoOpenHandled?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenType]);

  const updateItemDecl = (idx: number, declaration: InspectionDeclaration) => {
    setItems((prev) =>
      prev.map((it, i) =>
        i === idx
          ? {
              ...it,
              declaration,
              discrepancyFlagged:
                declaration === 'Present but damaged' || declaration === 'Missing',
            }
          : it
      )
    );
  };

  const updateItemField = (
    idx: number,
    patch: Partial<Pick<InspectionItemRecord, 'comment' | 'photo'>>
  ) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const handleSubmitCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setCheckError('');

    const unchecked = items.filter((it) => it.declaration === 'Unchecked');
    if (unchecked.length > 0) {
      setCheckError(
        `Select a condition for every item (${unchecked.length} item(s) still Unchecked).`
      );
      return;
    }
    if (!confirmed) {
      setCheckError('Tick the confirmation checkbox to verify your check-in checklist before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const outcome = await runSyncedMutation((d) => {
        if (!d.inventoryInspections) d.inventoryInspections = [];
        d.inventoryInspections.unshift({
          id: `insp_${uid()}`,
          type: 'check_in',
          inspectionMode: 'resident_checkin',
          sid: resident.id,
          ownerUid: resident.ownerUid,
          ownerEmail: resident.email?.toLowerCase(),
          roomId: resident.room || 'pending_allocation',
          semId: Math.max(1, Number(d.cfg.sid) || 1),
          templateId: templateInfo.templateId,
          residentConfirmed: true,
          submittedAt: nowIso,
          status: 'Submitted',
          items,
          summaryNote: summaryNote.trim() || undefined,
        });
        d.log.push({
          t: nowIso,
          m: `Resident submitted check-in inventory checklist (${resident.name} · ${room?.name || resident.room})`,
          actor: resident.name,
          cat: 'Room',
        });
      });

      if (outcome.localOk) {
        setPanelMode(null);
        notify(
          outcome.cloudStatus === 'synced'
            ? 'Check-In checklist submitted and synced to administrator.'
            : outcome.message,
          outcome.cloudStatus === 'synced' ? 'success' : 'info'
        );
      } else {
        setCheckError(outcome.message || 'Could not submit check-in checklist.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestStaffCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setCheckError('');

    if (!checkoutDate) {
      setCheckError('Choose your expected checkout date.');
      return;
    }
    if (!confirmed) {
      setCheckError('Tick the confirmation box to request your administrator/staff checkout inspection.');
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const baselineItems =
        latestCheckIn && latestCheckIn.items.length > 0
          ? latestCheckIn.items.map((it) => ({
              itemId: it.itemId,
              itemName: it.itemName,
              expectedQty: it.expectedQty,
              expectedCondition: it.expectedCondition,
              declaration: it.declaration,
              comment: it.comment,
              discrepancyFlagged: it.discrepancyFlagged,
            }))
          : buildBlankInspectionItems(templateInfo.items);

      const renStatus =
        checkoutIntent === 'reserve_next_semester'
          ? 'Space reservation requested'
          : 'Leaving';

      const outcome = await runSyncedMutation((d) => {
        if (!d.inventoryInspections) d.inventoryInspections = [];
        d.inventoryInspections.unshift({
          id: `insp_${uid()}`,
          type: 'check_out',
          inspectionMode: 'checkout_request',
          checkoutIntent,
          checkoutDate,
          reservationDecision: 'pending',
          sid: resident.id,
          ownerUid: resident.ownerUid,
          ownerEmail: resident.email?.toLowerCase(),
          roomId: resident.room || 'pending_allocation',
          semId: Math.max(1, Number(d.cfg.sid) || 1),
          templateId: latestCheckIn?.templateId || templateInfo.templateId,
          residentConfirmed: true,
          submittedAt: nowIso,
          status: 'Submitted',
          items: baselineItems,
          summaryNote: summaryNote.trim() || undefined,
        });

        const target = d.students.find((s) => s.id === resident.id);
        if (target) {
          target.notice = today();
          target.leave = checkoutDate;
          target.ren = { st: renStatus, at: today() };
          target.leaving = checkoutIntent === 'leaving_permanently';
        }

        d.log.push({
          t: nowIso,
          m: `Checkout inspection requested by ${resident.name} (${room?.name || resident.room}) for ${checkoutDate} — ${
            checkoutIntent === 'reserve_next_semester'
              ? 'Reserving space for next semester'
              : 'Leaving permanently'
          }`,
          actor: resident.name,
          cat: 'Room',
        });
      });

      if (outcome.localOk) {
        setPanelMode(null);
        notify(
          checkoutIntent === 'reserve_next_semester'
            ? 'Staff checkout inspection requested and next semester space reservation sent to administrator.'
            : 'Staff checkout inspection requested. An administrator or staff member will inspect your room before departure.',
          outcome.cloudStatus === 'synced' ? 'success' : 'info'
        );
      } else {
        setCheckError(outcome.message || 'Could not submit checkout inspection request.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mTitle.trim() || !mDesc.trim() || submitting) return;
    setSubmitting(true);
    try {
      const outcome = await runSyncedMutation((d) => {
        if (!d.maintenanceTasks) d.maintenanceTasks = [];
        d.maintenanceTasks.unshift({
          id: `mnt_${uid()}`,
          title: mTitle.trim(),
          category: mCat,
          roomId: resident.room || 'pending_allocation',
          sid: resident.id,
          ownerUid: resident.ownerUid,
          ownerEmail: resident.email?.toLowerCase(),
          reportedBy: 'resident',
          priority: mPrio,
          status: 'Open',
          description: mDesc.trim(),
          createdAt: today(),
          updatedAt: today(),
        });
        d.log.push({
          t: new Date().toISOString(),
          m: `Maintenance request submitted by ${resident.name}: ${mTitle.trim()}`,
          actor: resident.name,
          cat: 'Room',
        });
      });
      if (outcome.localOk) {
        setMaintOpen(false);
        setMTitle('');
        setMDesc('');
        notify('Maintenance request submitted.', 'success');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const checkedCount = items.filter((i) => i.declaration !== 'Unchecked').length;

  return (
    <div className="space-y-6 animate-view-in">
      {/* Room Check-In & Staff Checkout Inspection Request Card */}
      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Room Check-In &amp; Checkout · {room ? room.name : resident.room || 'Pending room'}
            </h3>
            <p className="text-xs text-[var(--ui-muted)]">
              Submit your Check-In checklist on arrival. At checkout, an <strong>administrator or staff member</strong> conducts the room inspection using your saved check-in record.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => openPanel('check_in')}>
              <ClipboardCheck className="w-3.5 h-3.5" /> Check-In Checklist
            </Button>
            <Button variant="primary" size="sm" onClick={() => openPanel('check_out')}>
              <LogOut className="w-3.5 h-3.5" /> Room Checkout
            </Button>
          </div>
        </div>

        {/* Live Next Semester Reservation / Pending Checkout Banner */}
        {(resident.ren?.st || pendingCheckoutReq) && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
              resident.ren?.st === 'Space reserved' || resident.ren?.st === 'Renewal approved'
                ? 'border-[#CBE5D8] bg-[#ECF6F1] text-[#1D5A40] dark:border-[#245942] dark:bg-[#173528] dark:text-[#7AD3A8]'
                : pendingCheckoutReq
                  ? 'border-[#E6D5AE] bg-[#FCF7EC] text-[#7D5E23] dark:border-[#6E5322] dark:bg-[#3A2B12] dark:text-[#F4C46B]'
                  : 'border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] text-[var(--ui-heading)]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {pendingCheckoutReq ? (
                <Clock className="w-4 h-4 shrink-0" />
              ) : (
                <CalendarCheck2 className="w-4 h-4 shrink-0" />
              )}
              <span>
                {pendingCheckoutReq ? (
                  <>
                    <strong>Staff checkout inspection requested</strong> for{' '}
                    <span className="tabular-nums font-semibold">
                      {pendingCheckoutReq.checkoutDate || resident.leave || today()}
                    </span>{' '}
                    (
                    {pendingCheckoutReq.checkoutIntent === 'reserve_next_semester'
                      ? 'Reserving space for next semester'
                      : 'Leaving permanently'}
                    ).
                  </>
                ) : (
                  <>
                    <strong>Next semester status:</strong> {resident.ren?.st}
                    {resident.ren?.at ? ` (${resident.ren.at})` : ''}
                  </>
                )}
              </span>
            </div>
            {pendingCheckoutReq && (
              <StatusLabel tone="amber">Awaiting staff inspection</StatusLabel>
            )}
          </div>
        )}

        {/* Active Check-In Form */}
        {panelMode === 'check_in' && (
          <form
            onSubmit={handleSubmitCheckIn}
            className="mt-4 pt-4 border-t border-[var(--ui-border)] space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-[var(--ui-heading)] flex items-center gap-2">
                <span>Check-In Inventory Checklist</span>
                <StatusLabel tone={checkedCount === items.length ? 'green' : 'amber'}>
                  {checkedCount}/{items.length} checked
                </StatusLabel>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPanelMode(null)}
              >
                Cancel
              </Button>
            </div>

            <div className="divide-y divide-[var(--ui-border)]">
              {items.map((item, idx) => (
                <div key={item.itemId} className="py-3.5 space-y-2.5 text-xs">
                  <div className="font-semibold text-sm text-[var(--ui-heading)] flex flex-wrap items-center gap-2">
                    <span>{item.itemName}</span>
                    <span className="text-xs font-normal text-[var(--ui-muted)]">
                      (×{item.expectedQty})
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {CONDITION_BUTTONS.map((opt) => {
                      const active = item.declaration === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateItemDecl(idx, opt.value)}
                          className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                            active
                              ? opt.activeCls
                              : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] hover:bg-[var(--ui-surface-subtle)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={item.comment || ''}
                      onChange={(e) => updateItemField(idx, { comment: e.target.value })}
                      placeholder="Optional comment or pre-existing issue"
                      className={`${inputCls} flex-1 min-w-[200px]`}
                    />
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--ui-border-strong)] text-xs cursor-pointer hover:bg-[var(--ui-surface-subtle)]">
                      <Camera className="w-3.5 h-3.5" /> Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const url = await compressPhotoFile(f);
                            updateItemField(idx, { photo: url });
                          }
                        }}
                      />
                    </label>
                  </div>
                  {item.photo && (
                    <img
                      src={item.photo}
                      alt={item.itemName}
                      className="max-h-28 rounded border border-[var(--ui-border)]"
                    />
                  )}
                </div>
              ))}
            </div>

            <Field label="Additional notes / key handover summary (optional)">
              <input
                value={summaryNote}
                onChange={(e) => setSummaryNote(e.target.value)}
                placeholder="Any overall notes about room readiness or keys"
                className={inputCls}
              />
            </Field>

            <label className="flex items-start gap-2 rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3 text-xs text-[var(--ui-heading)] cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm that I have personally inspected each room item above and my declarations accurately reflect the condition of my room on check-in.
              </span>
            </label>

            {checkError && (
              <div className="rounded-lg bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96] text-xs px-3 py-2">
                {checkError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setPanelMode(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                <CheckCircle2 className="w-3.5 h-3.5" />
                {submitting ? 'Submitting...' : 'Confirm & submit check-in'}
              </Button>
            </div>
          </form>
        )}

        {/* Request Staff Checkout Inspection & Next Semester Reservation Form */}
        {/* Request Staff Checkout Inspection & Next Semester Reservation Form */}
        {panelMode === 'check_out' && (
          <form
            onSubmit={handleRequestStaffCheckout}
            className="mt-4 pt-4 border-t border-[var(--ui-border)] space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="text-sm font-bold text-[var(--ui-heading)] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--ui-accent)]" />
                  <span>Room Checkout &amp; Handover Process</span>
                </div>
                <p className="text-xs text-[var(--ui-muted)]">
                  Follow this 3-step departure process to declare your plans, review your room inventory, and request official staff sign-off.
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPanelMode(null)}
              >
                Cancel
              </Button>
            </div>

            {/* Step 1: Future Plans */}
            <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[var(--ui-accent)] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  1
                </span>
                <span className="text-xs font-bold text-[var(--ui-heading)] uppercase tracking-wide">
                  Step 1: What are your plans for next semester?
                </span>
              </div>
              <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
                Tell us whether you are taking a holiday break and returning next semester, or vacating the hostel permanently.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setCheckoutIntent('reserve_next_semester')}
                  className={`text-left rounded-xl border p-3.5 space-y-1.5 transition-all cursor-pointer ${
                    checkoutIntent === 'reserve_next_semester'
                      ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] shadow-xs'
                      : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-subtle)]'
                  }`}
                >
                  <div className="text-xs font-bold text-[var(--ui-heading)] flex items-center gap-1.5">
                    <CalendarCheck2 className="w-4 h-4 text-[var(--ui-accent)]" />
                    Returning Next Semester (Reserve Space)
                  </div>
                  <p className="text-[11px] text-[var(--ui-muted)] leading-relaxed">
                    Leaving for the holiday and returning next term. Your portal remains active, your account is kept open, and you can reserve your room right away.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setCheckoutIntent('leaving_permanently')}
                  className={`text-left rounded-xl border p-3.5 space-y-1.5 transition-all cursor-pointer ${
                    checkoutIntent === 'leaving_permanently'
                      ? 'border-[#C28A28] bg-[#FCF7EC] dark:border-[#F4C46B] dark:bg-[#3A2B12] shadow-xs'
                      : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-subtle)]'
                  }`}
                >
                  <div className="text-xs font-bold text-[var(--ui-heading)] flex items-center gap-1.5">
                    <LogOut className="w-4 h-4 text-[#9A631A] dark:text-[#F4C46B]" />
                    Leaving Permanently (Exit &amp; Clearance)
                  </div>
                  <p className="text-[11px] text-[var(--ui-muted)] leading-relaxed">
                    Not returning next semester. Staff will complete your final exit inspection, verify that all rental and damage accounts are balanced, and issue clearance.
                  </p>
                </button>
              </div>

              {checkoutIntent === 'reserve_next_semester' && (
                <div className="rounded-lg bg-[var(--ui-accent-soft)] border border-[var(--ui-border)] p-3 text-xs text-[var(--ui-ink)] space-y-1">
                  <div className="font-semibold text-[var(--ui-heading)] flex items-center gap-1.5">
                    <BookmarkCheck className="w-4 h-4 text-[var(--ui-accent)]" />
                    Room Reservation Reminder
                  </div>
                  <p className="text-[11px] text-[var(--ui-muted)] leading-relaxed">
                    Under hostel policy, continuing residents reserve their room every semester with a non-refundable fee of{' '}
                    <strong>{fmtMoney(state.cfg.reservationFeeAmount ?? 20000, state.cfg.cur)}</strong> (credited to Revenue Account 4300). Be sure to submit your reservation within the 20-day holiday grace window so your bed is not given to someone else.
                  </p>
                </div>
              )}
            </div>

            {/* Step 2: Departure Date & Handover Note */}
            <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[var(--ui-accent)] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  2
                </span>
                <span className="text-xs font-bold text-[var(--ui-heading)] uppercase tracking-wide">
                  Step 2: Expected Departure Date &amp; Key Handover Note
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <Field label="Expected checkout date *">
                  <input
                    type="date"
                    value={checkoutDate}
                    onChange={(e) => setCheckoutDate(e.target.value)}
                    className={inputCls}
                    required
                  />
                </Field>
                <Field label="Handover / key drop-off note (optional)">
                  <input
                    value={summaryNote}
                    onChange={(e) => setSummaryNote(e.target.value)}
                    placeholder="e.g. Leaving Friday 10:00 AM, key at office"
                    className={inputCls}
                  />
                </Field>
              </div>
            </div>

            {/* Step 3: Room Inventory Verification & Clearance Sign-Off */}
            <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-[var(--ui-accent)] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                  3
                </span>
                <span className="text-xs font-bold text-[var(--ui-heading)] uppercase tracking-wide">
                  Step 3: Room Inventory Inspection &amp; Clearance Sign-Off
                </span>
              </div>

              {/* Read-only preview of submitted Check-In Checklist */}
              <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[var(--ui-heading)]">
                    Saved Check-In Baseline (Staff will verify these fixtures)
                  </div>
                  <span className="text-[11px] text-[var(--ui-muted)]">
                    {latestCheckIn
                      ? `Submitted ${latestCheckIn.submittedAt.slice(0, 10)}`
                      : 'Standard template preview'}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ui-muted)]">
                  Staff inspects items against your arrival record. Normal wear and tear is never charged.
                </p>

                {!latestCheckIn ? (
                  <div className="flex items-start gap-2 text-xs text-[#7D5E23] dark:text-[#F4C46B]">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      No check-in checklist was found on your record. Staff will inspect using the standard room template.
                    </span>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--ui-border)] text-xs">
                    {latestCheckIn.items.map((it) => {
                      const isIssue =
                        it.declaration === 'Present but damaged' ||
                        it.declaration === 'Missing';
                      return (
                        <div
                          key={it.itemId}
                          className="py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {it.photo && (
                              <img
                                src={it.photo}
                                alt={it.itemName}
                                className="h-9 w-9 rounded border border-[var(--ui-border)] object-cover shrink-0"
                              />
                            )}
                            <div>
                              <div className="font-semibold text-[var(--ui-heading)]">
                                {it.itemName} (×{it.expectedQty})
                              </div>
                              {it.comment && (
                                <div className="text-[11px] text-[var(--ui-muted)] italic">
                                  &ldquo;{it.comment}&rdquo;
                                </div>
                              )}
                            </div>
                          </div>
                          <StatusLabel
                            tone={
                              isIssue
                                ? 'red'
                                : it.declaration === 'Present and satisfactory'
                                  ? 'green'
                                  : 'neutral'
                            }
                          >
                            {it.declaration}
                          </StatusLabel>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3 text-xs text-[var(--ui-heading)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="leading-relaxed">
                  I understand that an administrator or staff member will conduct the official physical checkout inspection against the inventory above on my expected departure date ({checkoutDate}). All keys must be returned to management.
                </span>
              </label>

              {checkError && (
                <div className="rounded-xl bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96] text-xs px-3.5 py-2.5">
                  {checkError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
                <Button type="button" variant="secondary" onClick={() => setPanelMode(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={submitting}>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {submitting
                    ? 'Submitting checkout request...'
                    : checkoutIntent === 'reserve_next_semester'
                      ? 'Request checkout & reserve space'
                      : 'Request staff checkout inspection'}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Past Check-In Checklists, Checkout Requests & Official Staff Inspection Reports */}
      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
          My room checklists &amp; checkout inspections ({myInspections.length})
        </h3>
        {myInspections.length === 0 ? (
          <EmptyState
            title="No checklists or inspections yet"
            description="Complete a Check-In checklist when moving in, and request a Staff Checkout Inspection before leaving or going on holiday."
          />
        ) : (
          <div className="divide-y divide-[var(--ui-border)] text-xs">
            {myInspections.map((insp) => {
              const isStaffCheckout =
                insp.type === 'check_out' && insp.inspectionMode === 'staff_inspection';
              const isCheckoutReq =
                insp.type === 'check_out' && insp.inspectionMode === 'checkout_request';
              const issues = insp.items.filter(
                (i) => i.declaration === 'Present but damaged' || i.declaration === 'Missing'
              );
              return (
                <div key={insp.id} className="py-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[var(--ui-heading)]">
                        {isStaffCheckout
                          ? 'Official Staff Checkout Inspection'
                          : isCheckoutReq
                            ? 'Staff Checkout Request'
                            : insp.type === 'check_out'
                              ? 'Check-Out Inspection'
                              : 'Check-In Checklist'}
                      </span>
                      <StatusLabel
                        tone={
                          insp.status === 'Resolved'
                            ? 'green'
                            : isCheckoutReq
                              ? 'amber'
                              : 'teal'
                        }
                      >
                        {insp.inspectionOutcome || insp.status}
                      </StatusLabel>
                      {insp.checkoutIntent === 'reserve_next_semester' && (
                        <StatusLabel tone="teal">Reserving next semester</StatusLabel>
                      )}
                      {insp.reservationDecision === 'reserved' && (
                        <StatusLabel tone="green">Space reserved</StatusLabel>
                      )}
                    </div>
                    <span className="text-[var(--ui-muted)]">
                      {(insp.inspectedAt || insp.submittedAt).slice(0, 10)}
                    </span>
                  </div>
                  {isStaffCheckout && insp.inspectedBy && (
                    <div className="text-[var(--ui-muted)]">
                      Inspected by <b className="text-[var(--ui-heading)]">{insp.inspectedBy}</b>
                      {insp.staffNote ? ` · “${insp.staffNote}”` : ''}
                    </div>
                  )}
                  {isCheckoutReq && insp.summaryNote && (
                    <div className="text-[var(--ui-muted)]">Note: “{insp.summaryNote}”</div>
                  )}
                  {issues.length > 0 && (
                    <div className="space-y-1 pl-2 border-l-2 border-[var(--ui-accent)]">
                      {issues.map((it) => (
                        <div key={it.itemId} className="text-[var(--ui-muted)]">
                          <b>{it.itemName}</b>: {it.declaration}
                          {it.reviewAction ? ` → Staff: ${it.reviewAction}` : ''}
                          {it.reviewNote ? ` (${it.reviewNote})` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Maintenance Requests */}
      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Maintenance &amp; repair requests ({myMaintenance.length})
            </h3>
            <p className="text-xs text-[var(--ui-muted)]">
              Report electrical, plumbing, lock, or furniture repairs needed in your room.
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={() => setMaintOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Report repair
          </Button>
        </div>

        {myMaintenance.length === 0 ? (
          <EmptyState
            title="No maintenance requests submitted"
            description="Tap Report repair anytime something in your room needs maintenance."
          />
        ) : (
          <div className="divide-y divide-[var(--ui-border)] text-xs">
            {myMaintenance.map((t) => (
              <div key={t.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm text-[var(--ui-heading)]">{t.title}</div>
                  <div className="text-[var(--ui-muted)]">{t.description}</div>
                  <div className="text-[11px] text-[var(--ui-subtle)]">
                    {t.category} · {t.createdAt}
                  </div>
                </div>
                <StatusLabel
                  tone={t.status === 'Completed' ? 'green' : t.status === 'In Progress' ? 'teal' : 'amber'}
                >
                  {t.status}
                </StatusLabel>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Submit Maintenance Modal */}
      <Modal
        open={maintOpen}
        onClose={() => setMaintOpen(false)}
        title="Submit maintenance request"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSubmitMaintenance} className="space-y-3">
          <Field label="Issue summary *">
            <input
              value={mTitle}
              onChange={(e) => setMTitle(e.target.value)}
              placeholder="e.g. Flickering ceiling bulb or loose door latch"
              className={inputCls}
              required
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <select value={mCat} onChange={(e) => setMCat(e.target.value)} className={inputCls}>
                <option>Room Fittings &amp; Furniture</option>
                <option>Electrical &amp; Lighting</option>
                <option>Plumbing / Water</option>
                <option>Doors, Locks &amp; Windows</option>
                <option>Other</option>
              </select>
            </Field>
            <Field label="Priority">
              <select
                value={mPrio}
                onChange={(e) => setMPrio(e.target.value as MaintenancePriority)}
                className={inputCls}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </Field>
          </div>
          <Field label="Details *">
            <textarea
              rows={3}
              value={mDesc}
              onChange={(e) => setMDesc(e.target.value)}
              placeholder="Describe the issue clearly"
              className={inputCls}
              required
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setMaintOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              <Wrench className="w-3.5 h-3.5" /> Submit request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

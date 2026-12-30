import React, { useState } from 'react';
import {
  Printer,
  MessageCircle,
  RotateCcw,
  KeyRound,
  ShieldAlert,
  CheckCircle2,
  Edit3,
  Banknote,
  CalendarPlus,
  AlertTriangle,
  UserX,
  UserCheck,
  FileText,
} from 'lucide-react';
import {
  PLAN_LABELS,
  addDays,
  fmtMoney,
  genActivationCode,
  genTempPassword,
  hashPw,
  parseAcademicYearFromStage,
  stageFromAcademicYear,
  today,
  uid,
  waLink,
} from '../lib/constants';
import {
  getResidentFinancials,
  getRoomOccupancyCount,
  postJournal,
  residentStayRange,
} from '../lib/ledger';
import { getLatePaymentStatus } from '../lib/paymentTimeframes';
import type {
  HostelState,
  Payment,
  PaymentPurpose,
  RentalPlan,
  Resident,
  SyncOutcome,
} from '../types';
import { BackButton, Button, Field, Modal, ProfileAvatar, StatusLabel, inputCls } from './ui';

interface ResidentDetailModalProps {
  open: boolean;
  onClose: () => void;
  state: HostelState;
  resident: Resident | null;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  updateStateAndSync?: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onOpenPayment: (purpose: PaymentPurpose, residentId: string, asPending?: boolean) => void;
  onOpenDamage: (residentId: string) => void;
  onEditResident: (resident: Resident) => void;
  onOpenReceipt: (payment: Payment) => void;
  onReversePayment: (payment: Payment) => void;
  onIssuedPassword: (resident: Resident, tempPw: string) => void;
  onIssuedActivation?: (resident: Resident, activationCode: string) => void;
  onOpenSponsorStatement?: (resident: Resident) => void;
}

export const ResidentDetailModal: React.FC<ResidentDetailModalProps> = ({
  open,
  onClose,
  state,
  resident,
  updateState,
  updateStateAndSync,
  notify,
  onOpenPayment,
  onOpenDamage,
  onEditResident,
  onOpenReceipt,
  onReversePayment,
  onIssuedPassword,
  onIssuedActivation,
  onOpenSponsorStatement,
}) => {
  const [subTab, setSubTab] = useState<'summary' | 'payments' | 'damages' | 'profile'>('summary');
  const [idReason, setIdReason] = useState('');
  const [suspendReason, setSuspendReason] = useState('');
  const [showSuspendBox, setShowSuspendBox] = useState(false);
  const [issuingPw, setIssuingPw] = useState(false);
  const [prefNameDraft, setPrefNameDraft] = useState('');
  const [yearDraft, setYearDraft] = useState('');
  const [dobDraft, setDobDraft] = useState('');
  const [reactivateOpen, setReactivateOpen] = useState(false);
  const [reactRoomId, setReactRoomId] = useState('');
  const [reactPlan, setReactPlan] = useState<RentalPlan>('monthly');
  const [reactRate, setReactRate] = useState('');
  const [reactSince, setReactSince] = useState(today());
  const [reactAccess, setReactAccess] = useState<'keep' | 'activation_link' | 'temp_password'>('keep');
  const [reactErr, setReactErr] = useState('');

  React.useEffect(() => {
    if (!resident || !open) return;
    setPrefNameDraft(resident.preferredName || '');
    setDobDraft(resident.dob || '');
    const yr = resident.academicYear ?? parseAcademicYearFromStage(resident.stg);
    setYearDraft(yr ? String(yr) : '');
    setReactivateOpen(false);
    setReactErr('');
    const firstRoom = state.rooms.find(
      (r) => getRoomOccupancyCount(state, r.id, state.cfg.start, state.cfg.end, resident.id) < r.cap
    );
    const chosenRoom =
      state.rooms.find((r) => r.id === resident.room) || firstRoom;
    setReactRoomId(chosenRoom?.id || '');
    const p = resident.plan === 'strict' ? 'strict' : 'monthly';
    setReactPlan(p);
    const rate =
      p === 'strict'
        ? state.cfg.rM
        : chosenRoom && chosenRoom.cap > 1
          ? state.cfg.rD
          : state.cfg.rS;
    setReactRate(rate > 0 ? String(rate) : '');
    setReactSince(today());
    setReactAccess('keep');
  }, [resident, open, state]);

  if (!resident) return null;

  const cur = state.cfg.cur;
  const fin = getResidentFinancials(state, resident);
  const room = state.rooms.find((r) => r.id === resident.room);
  const lateStatus = getLatePaymentStatus(state, resident);
  const payments = state.pays
    .filter((p) => p.sid === resident.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const damages = state.dmg
    .filter((d) => d.sid === resident.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const setIdStatus = (status: 'Verified' | 'Rejected' | 'Replacement requested') => {
    if (status !== 'Verified' && !idReason.trim()) {
      notify('Enter a reason for rejecting or requesting a replacement ID.', 'error');
      return;
    }
    const ok = updateState((d) => {
      const target = d.students.find((x) => x.id === resident.id);
      if (target) {
        target.idStatus = status;
        target.idReason = status === 'Verified' ? undefined : idReason.trim();
        d.log.push({
          t: new Date().toISOString(),
          m: `ID marked ${status} for ${target.name}${idReason.trim() ? `: ${idReason.trim()}` : ''}`,
          actor: 'Administrator',
          cat: 'Resident',
        });
      }
    });
    if (ok) {
      setIdReason('');
      notify(`Identity document marked as ${status}.`, 'success');
    }
  };

  const issueNewTempPassword = async () => {
    if (issuingPw) return;
    setIssuingPw(true);
    try {
      const tmp = genTempPassword();
      let updated: Resident | null = null;
      const mutator = (d: HostelState) => {
        const target = d.students.find((x) => x.id === resident.id);
        if (target) {
          target.pin = hashPw(tmp);
          target.must = true;
          target.tmpExp = addDays(today(), 7);
          d.log.push({
            t: new Date().toISOString(),
            m: `New temporary password issued for ${target.name}`,
            actor: 'Administrator',
            cat: 'Security',
          });
          updated = target;
        }
      };

      const outcome = updateStateAndSync
        ? await updateStateAndSync(mutator)
        : {
            localOk: updateState(mutator),
            cloudStatus: 'local_only' as const,
            message: 'Saved locally.',
          };

      if (outcome.localOk && updated) {
        if (outcome.cloudStatus === 'synced') {
          notify('Temporary password saved and confirmed in cloud.', 'success');
        } else if (outcome.cloudStatus === 'queued') {
          notify(
            'Temporary password saved locally and queued to sync when online.',
            'info'
          );
        } else if (outcome.cloudStatus === 'local_only') {
          notify(
            'Saved locally only. Connect Google Cloud Sync so the resident can sign in from another device.',
            'info'
          );
        } else if (outcome.cloudStatus !== 'conflict') {
          notify(outcome.message, 'error');
        }
        onIssuedPassword(updated, tmp);
      }
    } finally {
      setIssuingPw(false);
    }
  };

  const toggleSuspend = () => {
    const ok = updateState((d) => {
      const target = d.students.find((x) => x.id === resident.id);
      if (!target) return;
      if (target.suspended) {
        target.suspended = false;
        target.suspendReason = undefined;
        d.log.push({
          t: new Date().toISOString(),
          m: `Portal access restored for ${target.name}`,
          actor: 'Administrator',
          cat: 'Security',
        });
      } else {
        target.suspended = true;
        target.suspendReason = suspendReason.trim() || 'Suspended by administrator';
        d.log.push({
          t: new Date().toISOString(),
          m: `Portal access suspended for ${target.name} (financial history retained)`,
          actor: 'Administrator',
          cat: 'Security',
        });
      }
    });
    if (ok) {
      setShowSuspendBox(false);
      setSuspendReason('');
      notify(
        resident.suspended
          ? 'Resident access restored.'
          : 'Access suspended. All financial records remain intact.',
        'info'
      );
    }
  };

  const issueNewActivationLink = async () => {
    if (issuingPw) return;
    setIssuingPw(true);
    try {
      const code = genActivationCode();
      let updated: Resident | null = null;
      const mutator = (d: HostelState) => {
        const target = d.students.find((x) => x.id === resident.id);
        if (target) {
          target.activated = false;
          target.actTokenHash = hashPw(code);
          target.actExp = addDays(today(), 7);
          target.pin = '';
          target.must = false;
          d.log.push({
            t: new Date().toISOString(),
            m: `New 7-day activation link/code issued for ${target.name}`,
            actor: 'Administrator',
            cat: 'Security',
          });
          updated = target;
        }
      };

      const outcome = updateStateAndSync
        ? await updateStateAndSync(mutator)
        : {
            localOk: updateState(mutator),
            cloudStatus: 'local_only' as const,
            message: 'Saved locally.',
          };

      if (outcome.localOk && updated) {
        notify(
          outcome.cloudStatus === 'synced'
            ? 'Activation code saved and synced to cloud.'
            : outcome.message,
          outcome.cloudStatus === 'synced' ? 'success' : 'info'
        );
        onIssuedActivation?.(updated, code);
      }
    } finally {
      setIssuingPw(false);
    }
  };

  const handleSaveAcademicProfile = () => {
    const parsedYear =
      ['1', '2', '3', '4', '5'].includes(yearDraft)
        ? (Number(yearDraft) as 1 | 2 | 3 | 4 | 5)
        : undefined;
    const ok = updateState((d) => {
      const target = d.students.find((x) => x.id === resident.id);
      if (!target) return;
      target.preferredName = prefNameDraft.trim() || undefined;
      target.dob = dobDraft.trim() || undefined;
      if (target.cat !== 'Non-student resident') {
        target.academicYear = parsedYear;
        if (parsedYear) {
          target.stg = stageFromAcademicYear(parsedYear);
          target.academicYearUpdatedAt = today();
        }
      }
      d.log.push({
        t: new Date().toISOString(),
        m: `Updated profile/DOB/year for ${target.name}${parsedYear ? ` (Year ${parsedYear})` : ''}`,
        actor: 'Administrator',
        cat: 'Resident',
      });
    });
    if (ok) notify('Profile details, date of birth, and academic year updated.', 'success');
  };

  const handleReactivateResident = (e: React.FormEvent) => {
    e.preventDefault();
    setReactErr('');
    const chosenRoom = state.rooms.find((r) => r.id === reactRoomId);
    if (!chosenRoom) {
      setReactErr('Choose an available room.');
      return;
    }
    const stayRange = residentStayRange(state, { plan: reactPlan, since: reactSince });
    const occupied = getRoomOccupancyCount(
      state,
      chosenRoom.id,
      stayRange.start,
      stayRange.end,
      resident.id
    );
    if (occupied >= chosenRoom.cap) {
      setReactErr(`${chosenRoom.name} is at full capacity (${occupied}/${chosenRoom.cap}) for those dates.`);
      return;
    }
    const finalRate = Number(reactRate);
    if (!(finalRate > 0)) {
      setReactErr('Enter a valid rental rate greater than 0.');
      return;
    }

    const actCode = reactAccess === 'activation_link' ? genActivationCode() : undefined;
    const tempPw = reactAccess === 'temp_password' ? genTempPassword() : undefined;
    let updated: Resident | null = null;

    const ok = updateState((d) => {
      const target = d.students.find((x) => x.id === resident.id);
      if (!target) return;

      const hist = [...(target.stayHistory || [])];
      const alreadyHasCurrent = hist.some(
        (h) => h.startDate === target.since && h.roomId === target.room
      );
      if (!alreadyHasCurrent && target.room) {
        const oldRoomName = d.rooms.find((r) => r.id === target.room)?.name || target.room;
        hist.push({
          id: uid(),
          semId: Math.max(1, d.cfg.sid - 1),
          semName: 'Previous stay',
          roomId: target.room,
          roomName: oldRoomName,
          plan: target.plan,
          rentalRate: target.rentalRate,
          startDate: target.since,
          endDate: target.departureDate || target.leave || today(),
          departureDate: target.departureDate || target.leave || today(),
          clearanceStatus:
            target.clearanceStatus ||
            (fin.outstandingBalance > 0.5 || fin.damageOutstanding > 0.5
              ? 'Outstanding Balance'
              : 'Cleared'),
        });
      }
      hist.push({
        id: uid(),
        semId: d.cfg.sid,
        semName: d.cfg.sem,
        roomId: chosenRoom.id,
        roomName: chosenRoom.name,
        plan: reactPlan,
        rentalRate: finalRate,
        startDate: reactSince || today(),
        clearanceStatus: 'Active',
      });

      target.stayHistory = hist;
      target.former = false;
      target.leaving = false;
      target.suspended = false;
      delete target.suspendReason;
      delete target.departureDate;
      delete target.clearanceStatus;
      delete target.notice;
      delete target.leave;
      delete target.ren;
      target.room = chosenRoom.id;
      target.plan = reactPlan;
      target.rentalRate = finalRate;
      target.since = reactSince || today();

      if (actCode) {
        target.activated = false;
        target.actTokenHash = hashPw(actCode);
        target.actExp = addDays(today(), 7);
        target.pin = '';
        target.must = false;
      } else if (tempPw) {
        target.activated = true;
        target.pin = hashPw(tempPw);
        target.must = true;
        target.tmpExp = addDays(today(), 7);
      }

      // Post ONLY the new semester/opening month rental charge (never duplicating old balances!)
      postJournal(d, {
        date: reactSince || today(),
        description:
          reactPlan === 'strict'
            ? `Opening month rental (returning) · ${target.name}`
            : `Returning semester rental · ${target.name} (${d.cfg.sem})`,
        sourceType: 'rental_charge',
        sourceId: target.id,
        postedBy: 'Administrator',
        lines: [
          { accountCode: '1100', debit: finalRate, credit: 0, residentId: target.id },
          { accountCode: '4000', debit: 0, credit: finalRate, residentId: target.id },
        ],
      });

      d.log.push({
        t: new Date().toISOString(),
        m: `Returning resident reactivated: ${target.name} (${target.un}) · ${chosenRoom.name} · ${fmtMoney(finalRate, d.cfg.cur)}`,
        actor: 'Administrator',
        cat: 'Resident',
      });
      updated = target;
    });

    if (ok && updated) {
      setReactivateOpen(false);
      notify(`${resident.name} reactivated cleanly with full history preserved.`, 'success');
      if (actCode) onIssuedActivation?.(updated, actCode);
      else if (tempPw) onIssuedPassword(updated, tempPw);
    }
  };

  const reminderMsg = `Hello ${resident.preferredName || resident.name}, a friendly reminder from ${state.cfg.name}: ${fmtMoney(
    fin.overdueAmount,
    cur
  )} is currently overdue for ${state.cfg.sem} (total rental balance ${fmtMoney(
    fin.outstandingBalance,
    cur
  )}). Kindly pay and submit your proof of payment. Thank you. ${state.cfg.slogan}.`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={resident.name}
      subtitle={`${resident.un} · ${room ? room.name : 'No room'} · ${PLAN_LABELS[resident.plan]}`}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Profile avatar + Status strip */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3">
          <ProfileAvatar photo={resident.photo} name={resident.name} size="md" />
          <div className="flex-1 min-w-[180px] flex flex-wrap items-center gap-2">
            <StatusLabel
              tone={
                fin.status === 'Defaulter'
                  ? 'red'
                  : fin.status === 'Paid up' || fin.status === 'Credit'
                    ? 'green'
                    : fin.status === 'Former'
                      ? 'neutral'
                      : 'amber'
              }
            >
              {fin.status}
            </StatusLabel>
            {resident.activated === false && (
              <StatusLabel tone="amber">Pending activation</StatusLabel>
            )}
            {resident.suspended && <StatusLabel tone="red">Access suspended</StatusLabel>}
            {resident.terms?.v === state.cfg.termsV ? (
              <StatusLabel tone="teal">Terms v{state.cfg.termsV} accepted</StatusLabel>
            ) : (
              <StatusLabel tone="amber">Terms pending</StatusLabel>
            )}
            {resident.clearanceStatus && (
              <StatusLabel tone={resident.clearanceStatus === 'Cleared' ? 'green' : 'amber'}>
                {resident.clearanceStatus}
              </StatusLabel>
            )}
            {resident.referralPriorityBadge && (
              <StatusLabel tone="teal">Priority room selection</StatusLabel>
            )}
            {resident.referredByCode && (
              <span className="text-xs text-[var(--ui-muted)]">
                Referred via {resident.referredByCode}
              </span>
            )}
            {resident.notice && (
              <span className="text-xs text-[var(--ui-muted)]">
                Notice given {resident.notice} · Leaving {resident.leave}
              </span>
            )}
          </div>
          {(resident.former || resident.leaving) && !reactivateOpen && (
            <Button variant="primary" size="sm" onClick={() => setReactivateOpen(true)}>
              Reactivate returning resident
            </Button>
          )}
        </div>

        {reactivateOpen && (
          <form
            onSubmit={handleReactivateResident}
            className="rounded-xl border border-[var(--ui-accent)] bg-[var(--ui-accent-soft)]/40 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Reactivate permanent account ({resident.un})
                </h4>
                <p className="text-xs text-[var(--ui-muted)]">
                  Preserves all historical payments, receipts, damages &amp; balance. Posts only the new semester/month rental agreement.
                </p>
              </div>
              <BackButton onClick={() => setReactivateOpen(false)} label="Back" />
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Room allocation *">
                <select
                  value={reactRoomId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setReactRoomId(id);
                    const rm = state.rooms.find((r) => r.id === id);
                    if (rm && reactPlan !== 'strict') {
                      setReactRate(String(rm.cap > 1 ? state.cfg.rD : state.cfg.rS));
                    }
                  }}
                  className={inputCls}
                >
                  <option value="">Choose room</option>
                  {state.rooms.map((r) => {
                    const occ = getRoomOccupancyCount(state, r.id, state.cfg.start, state.cfg.end, resident.id);
                    return (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.type} · {occ}/{r.cap} occupied)
                      </option>
                    );
                  })}
                </select>
              </Field>
              <Field label="Rental plan *">
                <select
                  value={reactPlan}
                  onChange={(e) => {
                    const p = e.target.value as RentalPlan;
                    setReactPlan(p);
                    const rm = state.rooms.find((r) => r.id === reactRoomId);
                    if (p === 'strict') setReactRate(String(state.cfg.rM || ''));
                    else if (rm && p !== 'special') setReactRate(String(rm.cap > 1 ? state.cfg.rD : state.cfg.rS));
                  }}
                  className={inputCls}
                >
                  {(Object.entries(PLAN_LABELS) as Array<[RentalPlan, string]>).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={reactPlan === 'strict' ? `Monthly rate (${cur}) *` : `Semester rental (${cur}) *`}>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={reactRate}
                  onChange={(e) => setReactRate(e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="Return / start date">
                <input
                  type="date"
                  value={reactSince}
                  onChange={(e) => setReactSince(e.target.value)}
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label="Sign-in access on return">
              <select
                value={reactAccess}
                onChange={(e) =>
                  setReactAccess(e.target.value as 'keep' | 'activation_link' | 'temp_password')
                }
                className={inputCls}
              >
                <option value="keep">Keep existing password &amp; Google link</option>
                <option value="activation_link">Issue fresh 7-day activation link &amp; code</option>
                <option value="temp_password">Issue fresh 7-day temporary password</option>
              </select>
            </Field>
            {reactErr && (
              <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]">
                {reactErr}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button type="submit" variant="primary" size="sm">
                Confirm return &amp; post new rental
              </Button>
            </div>
          </form>
        )}

        {/* Authoritative Balance Grid — NEVER confusing payment with negative debt! */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3">
            <div className="text-[11px] text-[var(--ui-muted)]">Agreed rental</div>
            <div className="text-base font-bold tabular-nums text-[var(--ui-heading)] mt-0.5">
              {fmtMoney(fin.agreedRental, cur)}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3">
            <div className="text-[11px] text-[var(--ui-muted)]">Rentals received</div>
            <div className="text-base font-bold tabular-nums text-[#226B4C] dark:text-[#7AD3A8] mt-0.5">
              {fmtMoney(fin.totalReceived, cur)}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3">
            <div className="text-[11px] text-[var(--ui-muted)]">
              {fin.creditBalance > 0 ? 'Advance credit' : 'Rental balance'}
            </div>
            <div
              className={`text-base font-bold tabular-nums mt-0.5 ${
                fin.creditBalance > 0
                  ? 'text-[#226B4C] dark:text-[#7AD3A8]'
                  : fin.isDefaulter
                    ? 'text-[#B84B46] dark:text-[#F49B96]'
                    : 'text-[var(--ui-heading)]'
              }`}
            >
              {fmtMoney(
                fin.creditBalance > 0 ? fin.creditBalance : fin.outstandingBalance,
                cur
              )}
            </div>
          </div>
          <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3">
            <div className="text-[11px] text-[var(--ui-muted)]">Damages owed (separate)</div>
            <div
              className={`text-base font-bold tabular-nums mt-0.5 ${
                fin.damageOutstanding > 0
                  ? 'text-[#9A631A] dark:text-[#F4C46B]'
                  : 'text-[#226B4C] dark:text-[#7AD3A8]'
              }`}
            >
              {fmtMoney(fin.damageOutstanding, cur)}
            </div>
          </div>
        </div>

        {/* Separate, clearly labelled financial actions */}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => onOpenPayment('rent', resident.id)}
          >
            <Banknote className="w-3.5 h-3.5" />
            Receive rental
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenPayment('advance', resident.id)}
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            Advance rental
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenDamage(resident.id)}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Add damage
          </Button>
          {fin.damageOutstanding > 0 && (
            <Button
              variant="gold"
              size="sm"
              onClick={() => onOpenPayment('damage', resident.id)}
            >
              Pay damage
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenPayment('refund', resident.id)}
          >
            Record refund
          </Button>
          {onOpenSponsorStatement && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onOpenSponsorStatement(resident)}
            >
              <FileText className="w-3.5 h-3.5" />
              Sponsor statement
            </Button>
          )}
          {fin.isDefaulter && resident.phone && (
            <a
              href={waLink(resident.phone, reminderMsg, state.cfg.cc)}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="secondary" size="sm">
                <MessageCircle className="w-3.5 h-3.5" />
                Remind on WhatsApp
              </Button>
            </a>
          )}
        </div>

        {/* Sub-navigation tabs */}
        <div className="flex gap-1 border-b border-[var(--ui-border)] pt-1 overflow-x-auto">
          {(
            [
              ['summary', 'Schedule & summary'],
              ['payments', `Payments (${payments.length})`],
              ['damages', `Damages (${damages.length})`],
              ['profile', 'Profile & ID'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k)}
              className={`px-3.5 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                subTab === k
                  ? 'border-[var(--ui-accent)] text-[var(--ui-heading)]'
                  : 'border-transparent text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {subTab !== 'summary' && (
          <div className="flex items-center justify-between gap-2 animate-slide-left">
            <BackButton onClick={() => setSubTab('summary')} label="Back to Schedule & Summary" />
          </div>
        )}

        {subTab === 'summary' && (
          <div className="space-y-3">
            <div className="text-[11px] text-[var(--ui-muted)] rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3 py-2">
              Plan timeframe: <strong className="text-[var(--ui-heading)]">{lateStatus.timeframeSummary}</strong>
            </div>
            {fin.isDefaulter && (
              <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3.5 py-2.5 text-xs text-[#A23B36] dark:text-[#F49B96] font-medium">
                Overdue now: {fmtMoney(fin.overdueAmount, cur)}. (Total remaining rental
                balance is {fmtMoney(fin.outstandingBalance, cur)}.)
              </div>
            )}
            <div className="rounded-lg border border-[var(--ui-border)] overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)]">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium whitespace-nowrap">Due date</th>
                    <th className="text-left px-3 py-2 font-medium whitespace-nowrap">Grace ends</th>
                    <th className="text-left px-3 py-2 font-medium">Instalment / month</th>
                    <th className="text-right px-3 py-2 font-medium whitespace-nowrap">Amount</th>
                    <th className="text-right px-3 py-2 font-medium whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-divider)]">
                  {lateStatus.items.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-4 text-center text-[var(--ui-subtle)]">
                        No scheduled rental charges.
                      </td>
                    </tr>
                  ) : (
                    lateStatus.items.map((item) => (
                      <tr key={`${item.period}-${item.date}-${item.label}`}>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap">{item.date}</td>
                        <td className="px-3 py-2 tabular-nums whitespace-nowrap text-[var(--ui-muted)]">
                          {item.graceEndDate}
                        </td>
                        <td className="px-3 py-2">{item.label}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {fmtMoney(item.amount, cur)}
                          {item.partial && (
                            <div className="text-[10px] text-[var(--ui-muted)]">
                              Rem: {fmtMoney(item.amountRemaining, cur)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <StatusLabel
                            tone={
                              item.status === 'Paid'
                                ? 'green'
                                : item.status === 'Late'
                                  ? 'red'
                                  : item.status === 'Grace period' ||
                                      item.status === 'Due soon' ||
                                      item.status === 'Part paid'
                                    ? 'amber'
                                    : 'neutral'
                            }
                          >
                            {item.status === 'Late'
                              ? `Late ${item.daysPastGrace}d`
                              : item.status}
                          </StatusLabel>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subTab === 'payments' && (
          <div className="space-y-2">
            {payments.length === 0 ? (
              <p className="text-xs text-[var(--ui-subtle)] py-4 text-center">
                No approved payments recorded for this resident yet.
              </p>
            ) : (
              payments.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-lg border border-[var(--ui-border)] p-3 flex flex-wrap items-center justify-between gap-3 ${
                    p.rev ? 'bg-[var(--ui-surface-subtle)] opacity-75' : 'bg-[var(--ui-surface)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-semibold ${
                        p.rev ? 'line-through text-[var(--ui-subtle)]' : 'text-[var(--ui-heading)]'
                      }`}
                    >
                      {fmtMoney(p.amt, cur)}{' '}
                      <span className="font-mono text-xs font-normal text-[var(--ui-muted)]">
                        · {p.rc}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--ui-muted)] mt-0.5">
                      {p.date} ·{' '}
                      {p.type === 'damage'
                        ? 'Damage payment'
                        : p.type === 'advance'
                          ? 'Advance rental'
                          : p.type === 'reservation'
                            ? 'Reservation fee (non-refundable)'
                            : p.type === 'refund'
                              ? 'Refund'
                              : 'Rental payment'}{' '}
                      · {p.periodLabel} · {p.ref}
                    </div>
                    {p.rev && (
                      <div className="text-xs text-[#B84B46] dark:text-[#F49B96] mt-0.5">
                        Reversed on {p.rev.date}: {p.rev.why}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenReceipt(p)}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Receipt
                    </Button>
                    {!p.rev && (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => onReversePayment(p)}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reverse
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'damages' && (
          <div className="space-y-2">
            {damages.length === 0 ? (
              <p className="text-xs text-[var(--ui-subtle)] py-4 text-center">
                No damage charges recorded for this resident.
              </p>
            ) : (
              damages.map((d) => (
                <div
                  key={d.id}
                  className="rounded-lg border border-[var(--ui-border)] p-3 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-[var(--ui-heading)]">
                      {d.desc}
                    </div>
                    <div className="text-xs text-[var(--ui-muted)]">
                      {d.date} · Recorded by {d.recordedBy}
                      {d.evidenceNote ? ` · ${d.evidenceNote}` : ''}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-sm tabular-nums text-[#9A631A] dark:text-[#F4C46B]">
                    {fmtMoney(d.amt, cur)}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'profile' && (
          <div className="space-y-4 text-xs">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="rounded-lg border border-[var(--ui-border)] p-3.5 space-y-1.5">
                <div className="font-semibold text-[var(--ui-heading)]">Personal &amp; academic</div>
                <div>Category: {resident.cat || 'Student'}</div>
                <div>Preferred name: {resident.preferredName || resident.name.split(' ')[0]}</div>
                <div>Date of birth: {resident.dob || 'Not recorded'}</div>
                <div>Phone: {resident.phone || '-'}</div>
                <div>Email: {resident.email || '-'}</div>
                <div>
                  Account status:{' '}
                  <b>
                    {resident.suspended
                      ? 'Suspended'
                      : resident.former
                        ? `Former (${resident.clearanceStatus || 'Left'})`
                        : resident.activated === false
                          ? 'Pending activation'
                          : 'Active'}
                  </b>
                  {resident.departureDate ? ` · Departed ${resident.departureDate}` : ''}
                </div>
                {resident.cat !== 'Non-student resident' && (
                  <>
                    <div>Institution: {resident.inst || '-'}</div>
                    <div>Programme: {resident.prog || '-'}</div>
                    <div>
                      Level / Stage: {resident.lvl || '-'} · {resident.stg || '-'}
                      {resident.academicYear ? ` (Year ${resident.academicYear})` : ''}
                    </div>
                    <div>Reg no.: {resident.reg || '-'}</div>
                  </>
                )}
              </div>
              <div className="rounded-lg border border-[var(--ui-border)] p-3.5 space-y-1.5">
                <div className="font-semibold text-[var(--ui-heading)]">Sponsor &amp; next of kin</div>
                <div>
                  Sponsor: {resident.sn || '-'} ({resident.srel || '-'})
                </div>
                <div>Sponsor phone: {resident.sp1 || '-'}</div>
                <div>Funding: {resident.fund || '-'}</div>
                <div className="h-px bg-[var(--ui-divider)] my-1.5" />
                <div>
                  Next of kin: {resident.nn || '-'} ({resident.nrel || '-'})
                </div>
                <div>NOK phone: {resident.np1 || '-'}</div>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3.5 space-y-2.5">
              <div className="font-semibold text-[var(--ui-heading)]">
                Quick update: Greeting name, Date of Birth &amp; academic year
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 items-end">
                <Field label="Preferred first name">
                  <input
                    value={prefNameDraft}
                    onChange={(e) => setPrefNameDraft(e.target.value)}
                    placeholder="First name / nickname"
                    className={inputCls}
                  />
                </Field>
                <Field label="Date of birth">
                  <input
                    type="date"
                    max={today()}
                    value={dobDraft}
                    onChange={(e) => setDobDraft(e.target.value)}
                    className={inputCls}
                  />
                </Field>
                {resident.cat !== 'Non-student resident' ? (
                  <Field label="Current academic year">
                    <select
                      value={yearDraft}
                      onChange={(e) => setYearDraft(e.target.value)}
                      className={inputCls}
                    >
                      <option value="1">Year 1 (FRESHMAN)</option>
                      <option value="2">Year 2 (CONTIE)</option>
                      <option value="3">Year 3 (ASSOCIATE)</option>
                      <option value="4">Year 4 (AMBUYE FINALE)</option>
                      <option value="5">Year 5 (GALANTA)</option>
                      <option value="">Research / Other stage</option>
                    </select>
                  </Field>
                ) : (
                  <div />
                )}
                <Button variant="secondary" size="sm" onClick={handleSaveAcademicProfile}>
                  Save profile
                </Button>
              </div>
            </div>

            <div className="rounded-lg border border-[var(--ui-border)] p-3.5 space-y-2">
              <div className="font-semibold text-[var(--ui-heading)]">
                Accommodation stay history ({(resident.stayHistory || []).length})
              </div>
              {!resident.stayHistory || resident.stayHistory.length === 0 ? (
                <p className="text-[var(--ui-muted)]">
                  Current stay: {room ? room.name : resident.room} · {PLAN_LABELS[resident.plan]} · since {resident.since}
                </p>
              ) : (
                <div className="divide-y divide-[var(--ui-divider)]">
                  {resident.stayHistory.map((h, idx) => (
                    <div key={h.id || `${h.startDate}-${idx}`} className="py-2 flex flex-wrap justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[var(--ui-heading)]">{h.semName}</span>{' '}
                        · {h.roomName} · {PLAN_LABELS[h.plan]}
                        <div className="text-[11px] text-[var(--ui-muted)]">
                          Started {h.startDate}
                          {h.departureDate || h.endDate ? ` · Left ${h.departureDate || h.endDate}` : ' · Current / latest'}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono font-semibold">{fmtMoney(h.rentalRate, cur)}</div>
                        {h.clearanceStatus && (
                          <div className="text-[11px] text-[var(--ui-muted)]">{h.clearanceStatus}</div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[var(--ui-border)] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-[var(--ui-heading)]">
                  Identity document: {resident.idt || 'Not submitted'}{' '}
                  {resident.idn ? `(${resident.idn})` : ''}
                </div>
                <StatusLabel
                  tone={
                    resident.idStatus === 'Verified'
                      ? 'green'
                      : resident.idStatus === 'Rejected'
                        ? 'red'
                        : 'amber'
                  }
                >
                  {resident.idStatus || 'Pending'}
                </StatusLabel>
              </div>
              {resident.idimg && (
                <img
                  src={resident.idimg}
                  alt="Resident identity document"
                  className="max-h-52 rounded-lg border border-[var(--ui-border)] object-contain"
                />
              )}
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 min-w-[200px]">
                  <Field label="Reason (required for reject / replacement)">
                    <input
                      value={idReason}
                      onChange={(e) => setIdReason(e.target.value)}
                      placeholder="Optional note"
                      className={inputCls}
                    />
                  </Field>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setIdStatus('Verified')}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Verify
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setIdStatus('Rejected')}
                >
                  Reject
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setIdStatus('Replacement requested')}
                >
                  Request replacement
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Footer Management Actions */}
        <div className="pt-3 border-t border-[var(--ui-border)] space-y-3">
          {showSuspendBox && !resident.suspended && (
            <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8]/60 dark:bg-[#3B1E1D]/70 p-3 flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[180px]">
                <Field label="Suspension reason (financial history is preserved)">
                  <input
                    value={suspendReason}
                    onChange={(e) => setSuspendReason(e.target.value)}
                    placeholder="Reason for suspending access"
                    className={inputCls}
                  />
                </Field>
              </div>
              <Button variant="danger" size="sm" onClick={toggleSuspend}>
                Confirm suspend
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowSuspendBox(false)}
              >
                Cancel
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  onEditResident(resident);
                }}
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit details
              </Button>
              {onIssuedActivation && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={issuingPw}
                  onClick={issueNewActivationLink}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  {resident.activated === false ? 'Reissue activation link' : 'New activation link'}
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                disabled={issuingPw}
                onClick={issueNewTempPassword}
              >
                <KeyRound className="w-3.5 h-3.5" />
                {issuingPw ? 'Issuing & syncing...' : 'New temp password'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onOpenPayment('rent', resident.id, true)}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Mark pending
              </Button>
              {resident.suspended ? (
                <Button variant="secondary" size="sm" onClick={toggleSuspend}>
                  <UserCheck className="w-3.5 h-3.5" />
                  Restore access
                </Button>
              ) : (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setShowSuspendBox(true)}
                >
                  <UserX className="w-3.5 h-3.5" />
                  Suspend access
                </Button>
              )}
            </div>
            <BackButton onClick={onClose} label="Back to Residents" />
          </div>
        </div>
      </div>
    </Modal>
  );
};

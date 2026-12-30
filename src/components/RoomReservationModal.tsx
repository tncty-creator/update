import React, { useState } from 'react';
import {
  BookmarkCheck,
  CalendarCheck2,
  Clock,
  ShieldCheck,
  ReceiptText,
  AlertCircle,
  HelpCircle,
  Wallet,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { Modal, Button, Field, StatusLabel, BackButton } from './ui';
import { triggerConfetti } from '../lib/celebrate';
import { fmtMoney, today, PAYMENT_METHODS } from '../lib/constants';
import { computeNextSemesterDraft, getReservationGraceStatus, isResidentReserved } from '../lib/semester';
import type { HostelState, Resident, Room, Payment } from '../types';

interface RoomReservationModalProps {
  open: boolean;
  onClose: () => void;
  state: HostelState;
  resident: Resident;
  room?: Room | null;
  runSyncedMutation: (
    mutator: (draft: HostelState) => void
  ) => Promise<{ localOk: boolean; cloudStatus: 'synced' | 'pending' | 'conflict'; message?: string }>;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onViewReceipt?: (payment: Payment) => void;
  onOpenGuide?: () => void;
}

export const RoomReservationModal: React.FC<RoomReservationModalProps> = ({
  open,
  onClose,
  state,
  resident,
  room,
  runSyncedMutation,
  notify,
  onViewReceipt,
  onOpenGuide,
}) => {
  const cur = state.cfg.cur;
  const nextSem = computeNextSemesterDraft(state.cfg);
  const holidayGrace = getReservationGraceStatus(state.cfg);

  const reservationFeeRequired = Math.max(0, Number(state.cfg.reservationFeeAmount ?? 20000));
  const isConfirmedReserved = isResidentReserved(resident, nextSem.nextSid);

  const pendingReservationPayment = state.pend.find(
    (p) =>
      p.sid === resident.id &&
      (!p.status || p.status === 'Pending') &&
      p.type === 'reservation'
  );
  const hasPendingResFee = Boolean(pendingReservationPayment);

  const approvedReservationPayment = state.pays.find(
    (p) =>
      !p.rev &&
      p.sid === resident.id &&
      p.type === 'reservation' &&
      (p.sem === nextSem.nextSid || p.periodLabel.toLowerCase().includes('reservation'))
  );

  const [payDate, setPayDate] = useState(today());
  const [payMethod, setPayMethod] = useState(state.cfg.paymentMethods?.[0] || 'Airtel Money');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const inputCls =
    'w-full px-3 py-2 text-xs rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-ink)] placeholder:text-[var(--ui-muted)] focus:outline-none focus:border-[var(--ui-accent)]';

  const handleSubmitReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (reservationFeeRequired > 0 && !payRef.trim()) {
      setError('Please enter your payment transaction reference or mobile money ID.');
      return;
    }

    setSubmitting(true);
    try {
      const cleanRef = payRef.trim() || `RES-PROMISE-${resident.id.slice(-4)}`;
      const cleanPeriod = `Room reservation · ${nextSem.nextSemName}`;

      const outcome = await runSyncedMutation((d) => {
        if (reservationFeeRequired > 0) {
          d.pend.push({
            id: `pend_res_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            sid: resident.id,
            ownerUid: resident.ownerUid,
            ownerEmail: resident.email,
            type: 'reservation',
            date: payDate,
            amt: reservationFeeRequired,
            method: payMethod,
            ref: cleanRef,
            note: payNote.trim() ? `${payNote.trim()} · Room ${room?.name || resident.room}` : `Room ${room?.name || resident.room}`,
            periodLabel: cleanPeriod,
            by: 'resident',
            status: 'Pending',
            submittedAt: new Date().toISOString(),
          });
        }

        const target = d.students.find((x) => x.id === resident.id);
        if (target) {
          target.ren = {
            st: reservationFeeRequired > 0 ? 'Reservation fee pending verification' : 'Space reserved',
            at: payDate,
          };
          target.leaving = false;
          if (reservationFeeRequired === 0) {
            target.reservationFeePaidSemId = nextSem.nextSid;
            target.reservationFeeAmount = 0;
            target.reservationFeePaidAt = payDate;
          }
        }

        d.log.push({
          t: new Date().toISOString(),
          m: `Room reservation submitted by ${resident.name} (${room?.name || resident.room}) for ${nextSem.nextSemName}`,
          actor: resident.name,
          cat: 'Resident',
        });
      });

      if (outcome.localOk) {
        triggerConfetti();
        notify(
          reservationFeeRequired > 0
            ? 'Room reservation fee submitted for verification. Your bed is secured once approved!'
            : 'Your room has been reserved for next semester.',
          'success'
        );
        onClose();
      } else {
        setError(outcome.message || 'Could not submit room reservation.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reserve Room for Next Semester"
      subtitle={`Continuing student room booking for ${nextSem.nextSemName}.`}
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-[var(--ui-heading)]">
                {room ? room.name : resident.room || 'Room pending'}
              </span>
              <StatusLabel tone="teal">{room?.type || 'Standard'}</StatusLabel>
            </div>
            <div className="text-xs text-[var(--ui-muted)]">
              Current: <span className="font-medium text-[var(--ui-heading)]">{state.cfg.sem}</span> → Target:{' '}
              <span className="font-semibold text-[var(--ui-accent)]">{nextSem.nextSemName}</span>
            </div>
          </div>

          <div>
            {isConfirmedReserved ? (
              <StatusLabel tone="green">
                <CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />
                Space Officially Reserved
              </StatusLabel>
            ) : hasPendingResFee ? (
              <StatusLabel tone="amber">
                <Clock className="w-3.5 h-3.5 inline mr-1" />
                Verification Pending
              </StatusLabel>
            ) : holidayGrace.active ? (
              <StatusLabel tone={holidayGrace.isExpired ? 'red' : 'amber'}>
                {holidayGrace.isExpired ? 'Grace Expired' : `${holidayGrace.daysRemaining} days left in grace`}
              </StatusLabel>
            ) : (
              <StatusLabel tone="neutral">Reservation Open</StatusLabel>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-accent-soft)] p-4 space-y-2 text-xs">
          <div className="font-bold text-[var(--ui-heading)] flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <BookmarkCheck className="w-4 h-4 text-[var(--ui-accent)]" />
              How Room Reservation & Accounting Works
            </span>
            {onOpenGuide && (
              <button
                type="button"
                onClick={onOpenGuide}
                className="text-[11px] font-medium text-[var(--ui-accent)] underline hover:opacity-80 flex items-center gap-1 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" /> Full Guide
              </button>
            )}
          </div>
          <p className="text-[var(--ui-ink)] leading-relaxed">
            • <strong>Every Semester Policy:</strong> Rooms are reserved every semester so continuing residents can hold their preferred bed before new applicants arrive.
          </p>
          <p className="text-[var(--ui-ink)] leading-relaxed">
            • <strong>Non-Refundable Accounting:</strong> The reservation fee of{' '}
            <strong>{fmtMoney(reservationFeeRequired, cur)}</strong> is non-refundable and accounted for under{' '}
            <strong>Revenue Account 4300 (Room Reservation Fees)</strong>. It is kept completely separate from your semester rental balance (Account 1100), ensuring your rental statement remains clean.
          </p>
          <p className="text-[var(--ui-ink)] leading-relaxed">
            • <strong>Holiday Grace Window:</strong> After Holiday Mode is activated, continuing residents have a {holidayGrace.graceDays}-day grace window to reserve their space before unreserved rooms may be reassigned.
          </p>
        </div>

        {isConfirmedReserved ? (
          <div className="rounded-2xl border border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#1D5A40] dark:text-[#7AD3A8]">
              <ShieldCheck className="w-5 h-5 text-[#226B4C] dark:text-[#7AD3A8]" />
              <span>Your bed is locked and confirmed for {nextSem.nextSemName}!</span>
            </div>
            <p className="text-xs text-[#1D5A40]/90 dark:text-[#7AD3A8]/90 leading-relaxed">
              Administration has recorded your room reservation. Your room cannot be assigned to any other resident or incoming applicant for the upcoming semester.
              {resident.reservationFeePaidAt && (
                <> Recorded on {resident.reservationFeePaidAt} ({fmtMoney(resident.reservationFeeAmount || reservationFeeRequired, cur)}).</>
              )}
            </p>
            {approvedReservationPayment && onViewReceipt && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => onViewReceipt(approvedReservationPayment)}
                className="bg-white dark:bg-[#1D2D2B]"
              >
                <ReceiptText className="w-3.5 h-3.5" />
                View Official Reservation Receipt ({approvedReservationPayment.rc})
              </Button>
            )}
          </div>
        ) : hasPendingResFee ? (
          <div className="rounded-2xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#7D5E23] dark:text-[#F4C46B]">
              <Clock className="w-5 h-5" />
              <span>Reservation Proof Awaiting Review</span>
            </div>
            <p className="text-xs text-[#7D5E23]/90 dark:text-[#F4C46B]/90 leading-relaxed">
              Your room reservation payment (Ref: <b>{pendingReservationPayment?.ref}</b>, Amount: <b>{fmtMoney(pendingReservationPayment?.amt || reservationFeeRequired, cur)}</b>) has been submitted. As soon as administration verifies the receipt, your room status will update to "Space Officially Reserved".
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmitReservation} className="space-y-3.5">
            {state.cfg.paymentInstructions && (
              <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3 text-xs text-[var(--ui-muted)] leading-relaxed">
                <span className="font-semibold text-[var(--ui-heading)] block mb-0.5">Payment instructions:</span>
                {state.cfg.paymentInstructions}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Reservation fee (non-refundable)">
                <input
                  type="text"
                  readOnly
                  value={fmtMoney(reservationFeeRequired, cur)}
                  className={`${inputCls} font-mono font-bold bg-[var(--ui-surface-subtle)] text-[var(--ui-heading)]`}
                />
              </Field>

              <Field label="Payment date *">
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className={inputCls}
                  required
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Payment method *">
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className={inputCls}
                  required
                >
                  {(state.cfg.paymentMethods?.length
                    ? state.cfg.paymentMethods
                    : PAYMENT_METHODS
                  ).map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Transaction reference / Mobile money ID *">
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="e.g. AM-99201 or MP-4401"
                  className={inputCls}
                  required={reservationFeeRequired > 0}
                />
              </Field>
            </div>

            <Field label="Optional notes / key handover comments">
              <input
                type="text"
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="e.g. Returning 2 days before semester start"
                className={inputCls}
              />
            </Field>

            {error && (
              <div className="rounded-xl border border-[#E7C8C6] dark:border-[#6E5322] bg-[#FAE9E8] dark:bg-[#3B1E1D] p-3 text-xs text-[#A23B36] dark:text-[#F49B96] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--ui-border)]">
              <BackButton onClick={onClose} label="Back" />
              <Button type="submit" variant="primary" disabled={submitting}>
                <BookmarkCheck className="w-4 h-4" />
                {submitting
                  ? 'Saving reservation...'
                  : reservationFeeRequired > 0
                    ? `Submit reservation fee (${fmtMoney(reservationFeeRequired, cur)})`
                    : 'Confirm room reservation'}
              </Button>
            </div>
          </form>
        )}

        {isConfirmedReserved && (
          <div className="flex justify-between items-center pt-2 border-t border-[var(--ui-border)]">
            <BackButton onClick={onClose} label="Back" />
            <Button variant="secondary" onClick={onClose}>
              Done
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
};

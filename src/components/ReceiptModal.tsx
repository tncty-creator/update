import React from 'react';
import { Printer, Download, MessageCircle } from 'lucide-react';
import { PLAN_LABELS, fmtMoney, waLink } from '../lib/constants';
import { getResidentFinancials } from '../lib/ledger';
import { downloadReceiptPdf } from '../lib/pdf';
import type { HostelState, Payment } from '../types';
import { BrandLogo, Button, Modal } from './ui';

interface ReceiptModalProps {
  open: boolean;
  onClose: () => void;
  state: HostelState;
  payment: Payment | null;
  isResident?: boolean;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  open,
  onClose,
  state,
  payment,
  isResident = false,
}) => {
  if (!payment) return null;
  const resident = state.students.find((s) => s.id === payment.sid);
  if (!resident) return null;

  const room = state.rooms.find((r) => r.id === resident.room);
  const fin = getResidentFinancials(state, resident);
  const cur = state.cfg.cur;
  const purposeLabel =
    payment.type === 'damage'
      ? 'Damage Charge Payment'
      : payment.type === 'advance'
        ? 'Advance Rental Payment'
        : payment.type === 'reservation'
          ? 'Non-Refundable Room Reservation Fee'
          : payment.type === 'refund'
            ? 'Rental Refund Issued'
            : 'Accommodation Rental Payment';

  const shareText = `Hello ${resident.name}, ${state.cfg.name} confirms we received your ${purposeLabel.toLowerCase()} of ${fmtMoney(payment.amt, cur)} on ${payment.date} for ${payment.periodLabel}. Receipt no: ${payment.rc}. ${
    payment.type === 'damage'
      ? `Remaining damage balance: ${fmtMoney(fin.damageOutstanding, cur)}.`
      : payment.type === 'reservation'
        ? `Non-refundable booking fee recorded separately. Remaining rental balance: ${fmtMoney(fin.outstandingBalance, cur)}.`
        : `Remaining rental balance: ${fmtMoney(fin.outstandingBalance, cur)}.`
  } ${state.cfg.slogan}.`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Official payment receipt"
      subtitle={`${payment.rc} · ${payment.date}`}
      maxWidth="max-w-lg"
    >
      <div className="bg-white border border-[#E2E8E5] rounded-xl p-6 text-[#1D2D2B] space-y-5">
        {/* Letterhead with original TNCTY emblem */}
        <div className="text-center space-y-1.5 pb-4 border-b border-[#C6A15B]/50">
          <BrandLogo className="h-20 w-auto mx-auto" />
          <h2 className="text-lg font-bold tracking-wide text-[#103F3D]">
            {state.cfg.name}
          </h2>
          <p className="text-xs italic text-[#8F7030]">{state.cfg.slogan}</p>
        </div>

        <div className="flex items-start justify-between gap-4 text-xs">
          <div>
            <div className="font-semibold uppercase tracking-wider text-[#17665E]">
              Official Receipt
            </div>
            <div className="font-mono font-semibold text-sm text-[#103F3D] mt-0.5">
              {payment.rc}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[#5D6F6C]">Date received</div>
            <div className="font-semibold tabular-nums mt-0.5">{payment.date}</div>
          </div>
        </div>

        {payment.rev && (
          <div className="rounded-lg border border-[#E7C8C6] bg-[#FAE9E8] px-3 py-2 text-xs text-[#A23B36] font-medium">
            REVERSED on {payment.rev.date} — {payment.rev.why}
          </div>
        )}

        <div className="divide-y divide-[#EDF1EF] text-sm">
          <div className="py-2 flex justify-between gap-4">
            <span className="text-[#5D6F6C]">Resident</span>
            <span className="font-semibold text-right">
              {resident.name}{' '}
              <span className="font-mono text-xs font-normal text-[#5D6F6C]">
                ({resident.un})
              </span>
            </span>
          </div>
          <div className="py-2 flex justify-between gap-4">
            <span className="text-[#5D6F6C]">Room &amp; arrangement</span>
            <span className="font-medium text-right">
              {room ? room.name : 'Not assigned'} · {PLAN_LABELS[resident.plan]}
            </span>
          </div>
          <div className="py-2 flex justify-between gap-4">
            <span className="text-[#5D6F6C]">Purpose</span>
            <span className="font-medium">{purposeLabel}</span>
          </div>
          <div className="py-2 flex justify-between gap-4">
            <span className="text-[#5D6F6C]">
              {resident.plan === 'strict' && (payment.type === 'rent' || payment.type === 'advance')
                ? 'Rental month(s) covered'
                : 'Rental period covered'}
            </span>
            <span className="font-semibold text-[#103F3D] text-right">
              {payment.periodLabel ||
                (resident.plan === 'strict' ? payment.date.slice(0, 7) : state.cfg.sem)}
            </span>
          </div>
          <div className="py-2 flex justify-between gap-4">
            <span className="text-[#5D6F6C]">Method / reference</span>
            <span className="font-mono text-xs">
              {payment.method} · {payment.ref || '-'}
            </span>
          </div>
        </div>

        {payment.allocations && payment.allocations.length > 0 && (
          <div className="rounded-lg bg-[#F6F8F7] border border-[#E2E8E5] p-3 space-y-1">
            <div className="text-xs font-semibold text-[#103F3D] mb-1">
              Period allocation
            </div>
            {payment.allocations.map((a, i) => (
              <div
                key={`${a.period}-${i}`}
                className="flex justify-between text-xs text-[#4E5F5C]"
              >
                <span>{a.period}</span>
                <span className="font-mono font-medium tabular-nums">
                  {fmtMoney(a.amount, cur)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-lg bg-[#EAF2F0] px-4 py-3 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#17665E]">
            Amount Received
          </span>
          <span className="text-xl font-bold font-mono tabular-nums text-[#103F3D]">
            {fmtMoney(payment.amt, cur)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs pt-1">
          {payment.type === 'damage' ? (
            <>
              <div>
                <div className="text-[#5D6F6C]">Damage balance owed</div>
                <div className="font-bold font-mono tabular-nums text-[#103F3D] mt-0.5">
                  {fmtMoney(fin.damageOutstanding, cur)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[#5D6F6C]">Rental balance (separate)</div>
                <div className="font-bold font-mono tabular-nums text-[#103F3D] mt-0.5">
                  {fmtMoney(fin.outstandingBalance, cur)}
                </div>
              </div>
            </>
          ) : payment.type === 'reservation' ? (
            <>
              <div>
                <div className="text-[#5D6F6C]">Reservation fee status</div>
                <div className="font-bold text-[#103F3D] mt-0.5">
                  Non-refundable · Separate from rent
                </div>
              </div>
              <div className="text-right">
                <div className="text-[#5D6F6C]">Rental balance (unaffected)</div>
                <div className="font-bold font-mono tabular-nums text-[#103F3D] mt-0.5">
                  {fmtMoney(fin.outstandingBalance, cur)}
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="text-[#5D6F6C]">Rental balance remaining</div>
                <div className="font-bold font-mono tabular-nums text-[#103F3D] mt-0.5">
                  {fmtMoney(fin.outstandingBalance, cur)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[#5D6F6C]">
                  {fin.creditBalance > 0
                    ? 'Advance / credit balance'
                    : 'Damage balance owed'}
                </div>
                <div className="font-bold font-mono tabular-nums text-[#103F3D] mt-0.5">
                  {fmtMoney(
                    fin.creditBalance > 0
                      ? fin.creditBalance
                      : fin.damageOutstanding,
                    cur
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="pt-3 border-t border-[#E2E8E5] text-center text-[11px] text-[#6B7C79]">
          Recorded by {payment.by} ·{' '}
          {state.cfg.receiptFooter || `Thank you for staying with ${state.cfg.name}.`}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 mt-4 no-print">
        <Button variant="primary" size="sm" onClick={() => window.print()}>
          <Printer className="w-3.5 h-3.5" />
          Print
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => downloadReceiptPdf(state, payment)}
        >
          <Download className="w-3.5 h-3.5" />
          Download PDF
        </Button>
        {!isResident && resident.phone && (
          <a
            href={waLink(resident.phone, shareText, state.cfg.cc)}
            target="_blank"
            rel="noreferrer"
          >
            <Button variant="secondary" size="sm">
              <MessageCircle className="w-3.5 h-3.5" />
              Share on WhatsApp
            </Button>
          </a>
        )}
        <Button variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
    </Modal>
  );
};

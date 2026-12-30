import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileWarning,
  Loader2,
  MessageCircle,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { fmtMoney, waLink } from '../lib/constants';
import { downloadSponsorStatementPdf } from '../lib/pdf';
import {
  buildSponsorWhatsAppSummary,
  fetchSponsorStatementByToken,
  getStatementShareUrl,
} from '../lib/sponsorStatement';
import type { SponsorStatementSnapshot } from '../types';
import { BrandLogo, Button } from './ui';

const purposeText = (type: string): string => {
  if (type === 'damage') return 'Damage Charge';
  if (type === 'advance') return 'Advance Rental';
  if (type === 'reservation') return 'Reservation Fee';
  if (type === 'refund') return 'Rental Refund';
  return 'Accommodation Rent';
};

export const SponsorStatementDocument: React.FC<{
  snapshot: SponsorStatementSnapshot;
  isPreview?: boolean;
}> = ({ snapshot, isPreview = false }) => {
  const cur = snapshot.currency;
  const f = snapshot.financials;
  const activeReceipts = snapshot.receipts.filter((r) => !r.reversed);
  const statusAccent =
    snapshot.status === 'Paid up' || snapshot.status === 'Credit'
      ? 'text-[#226B4C]'
      : snapshot.status === 'Defaulter'
        ? 'text-[#A23B36]'
        : snapshot.status === 'Former'
          ? 'text-[#5D6F6C]'
          : 'text-[#8F7030]';

  return (
    <article
      className={`bg-white text-[#1C1917] rounded-xl border border-[#DFDBD2] shadow-[0_12px_40px_-24px_rgba(16,63,61,0.18)] ${
        isPreview ? 'p-5 sm:p-7' : 'p-6 sm:p-10 lg:p-12'
      } space-y-8 print-only-area`}
    >
      {/* Archival Institutional Letterhead */}
      <header className="pb-6 border-b border-[#D6CEBE] flex flex-col sm:flex-row sm:items-start justify-between gap-5">
        <div className="flex items-start gap-4">
          <div className="shrink-0 pt-0.5">
            <BrandLogo className="h-14 sm:h-16 w-auto" alt={snapshot.hostelName} />
          </div>
          <div className="space-y-1">
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold tracking-tight text-[#103F3D] leading-tight">
              {snapshot.hostelName}
            </h1>
            {snapshot.hostelSlogan && (
              <p className="text-xs italic text-[#7C6740]">{snapshot.hostelSlogan}</p>
            )}
            <div className="text-[11px] text-[#6A655D] flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
              {snapshot.hostelLocation && <span>{snapshot.hostelLocation}</span>}
              {snapshot.hostelLocation && <span aria-hidden="true">·</span>}
              <span>Official Student Accommodation Statement</span>
            </div>
          </div>
        </div>

        <div className="sm:text-right space-y-1 shrink-0 text-xs text-[#57534E]">
          <div className="font-semibold text-[#103F3D] tracking-wide">
            {isPreview ? 'Statement Preview' : 'Read-Only Verified Statement'}
          </div>
          <div className="tabular-nums font-mono text-[11px]">
            Ref: {snapshot.id.slice(0, 14)}
          </div>
          <div className="tabular-nums">
            Issued: {snapshot.generatedAt.slice(0, 10)}
          </div>
          {!isPreview && (
            <div className="tabular-nums">
              Valid until: {snapshot.expiresAt.slice(0, 10)}
            </div>
          )}
        </div>
      </header>

      {/* Resident & Term Accession Summary */}
      <section className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 pb-6 border-b border-[#E8E3D9] text-sm">
        <div>
          <div className="text-[11px] tracking-wide text-[#78716C]">Resident</div>
          <div className="font-semibold text-[#103F3D] mt-0.5">{snapshot.residentName}</div>
          <div className="font-mono text-xs text-[#57534E]">{snapshot.residentCode}</div>
        </div>
        <div>
          <div className="text-[11px] tracking-wide text-[#78716C]">Room &amp; Arrangement</div>
          <div className="font-medium text-[#1C1917] mt-0.5">{snapshot.roomName}</div>
          <div className="text-xs text-[#57534E]">{snapshot.planLabel}</div>
        </div>
        <div>
          <div className="text-[11px] tracking-wide text-[#78716C]">Semester / Term</div>
          <div className="font-medium text-[#1C1917] mt-0.5">{snapshot.semesterLabel}</div>
          {snapshot.semesterStart && (
            <div className="text-xs text-[#57534E] tabular-nums">
              {snapshot.semesterStart} to {snapshot.semesterEnd || 'Present'}
            </div>
          )}
        </div>
        <div>
          <div className="text-[11px] tracking-wide text-[#78716C]">Account Standing</div>
          <div className={`font-semibold mt-0.5 ${statusAccent}`}>{snapshot.status}</div>
          <div className="text-xs text-[#57534E] tabular-nums">
            Move-in: {snapshot.since || '—'}
          </div>
        </div>
      </section>

      {snapshot.noteToSponsor && (
        <section className="py-3 px-4 rounded-lg bg-[#F7F4EE] border border-[#E8E3D9] text-xs text-[#44403C] leading-relaxed">
          <span className="font-semibold text-[#103F3D]">Note: </span>
          {snapshot.noteToSponsor}
        </section>
      )}

      {/* Key Financial Figures Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-lg border border-[#E8E3D9] bg-[#FAF8F4] p-4 space-y-1">
          <div className="text-[11px] text-[#78716C]">Total Rental Charged</div>
          <div className="font-mono font-bold text-lg text-[#103F3D] tabular-nums">
            {fmtMoney(f.totalCharged, cur)}
          </div>
          <div className="text-[11px] text-[#78716C]">
            Agreed rate: {fmtMoney(f.agreedRental, cur)}
          </div>
        </div>

        <div className="rounded-lg border border-[#D4E6DC] bg-[#F2F8F5] p-4 space-y-1">
          <div className="text-[11px] text-[#226B4C]">Official Payments Verified</div>
          <div className="font-mono font-bold text-lg text-[#226B4C] tabular-nums">
            {fmtMoney(f.totalReceived, cur)}
          </div>
          <div className="text-[11px] text-[#3F6B56] tabular-nums">
            {activeReceipts.length} verified receipt{activeReceipts.length === 1 ? '' : 's'}
          </div>
        </div>

        <div
          className={`rounded-lg border p-4 space-y-1 ${
            f.outstandingBalance > 0
              ? 'border-[#E6D5AE] bg-[#FCF7EC]'
              : 'border-[#E8E3D9] bg-[#FAF8F4]'
          }`}
        >
          <div className="text-[11px] text-[#78716C]">Rental Balance Remaining</div>
          <div
            className={`font-mono font-bold text-lg tabular-nums ${
              f.outstandingBalance > 0 ? 'text-[#8F5B12]' : 'text-[#226B4C]'
            }`}
          >
            {fmtMoney(f.outstandingBalance, cur)}
          </div>
          <div className="text-[11px] text-[#78716C] tabular-nums">
            {f.creditBalance > 0
              ? `Credit held: ${fmtMoney(f.creditBalance, cur)}`
              : f.overdueAmount > 0
                ? `Past due: ${fmtMoney(f.overdueAmount, cur)}`
                : 'No overdue balance'}
          </div>
        </div>

        <div className="rounded-lg border border-[#E8E3D9] bg-[#FAF8F4] p-4 space-y-1">
          <div className="text-[11px] text-[#78716C]">
            {snapshot.showDamages ? 'Separate Damage Balance' : 'Room Reservation Fee'}
          </div>
          <div
            className={`font-mono font-bold text-lg tabular-nums ${
              snapshot.showDamages && f.damageOutstanding > 0
                ? 'text-[#A23B36]'
                : 'text-[#103F3D]'
            }`}
          >
            {snapshot.showDamages
              ? fmtMoney(f.damageOutstanding, cur)
              : fmtMoney(f.reservationFeePaid, cur)}
          </div>
          <div className="text-[11px] text-[#78716C]">
            {snapshot.showDamages
              ? 'Tracked separately from rent'
              : 'Non-refundable booking fee'}
          </div>
        </div>
      </section>

      {f.reservationFeePaid > 0 && snapshot.showDamages && (
        <div className="text-xs text-[#57534E] -mt-4">
          Room reservation fee recorded separately (non-refundable, excluded from rental balance):{' '}
          <span className="font-mono font-semibold text-[#103F3D] tabular-nums">
            {fmtMoney(f.reservationFeePaid, cur)}
          </span>
        </div>
      )}

      {/* Official Receipts Summary */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[#D6CEBE]">
          <h2 className="font-serif text-lg font-semibold text-[#103F3D]">
            Official Verified Receipts Summary
          </h2>
          <span className="text-xs text-[#78716C] tabular-nums">
            {activeReceipts.length} verified · {snapshot.receipts.length - activeReceipts.length > 0 ? `${snapshot.receipts.length - activeReceipts.length} reversed · ` : ''}Total {fmtMoney(f.totalReceived, cur)}
          </span>
        </div>

        {snapshot.receipts.length === 0 ? (
          <p className="text-xs text-[#78716C] py-4">
            No official verified receipts have been posted for this resident yet. Pending submissions appear only after Hostel Management verifies receipt of funds.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DFDBD2] text-[#78716C] font-medium">
                  <th className="py-2 pr-3 whitespace-nowrap">Receipt No</th>
                  <th className="py-2 px-2 whitespace-nowrap">Date</th>
                  <th className="py-2 px-2">Purpose / Period</th>
                  <th className="py-2 px-2">Method &amp; Ref</th>
                  <th className="py-2 pl-2 text-right whitespace-nowrap">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {snapshot.receipts.map((r) => (
                  <tr
                    key={`${r.rc}-${r.date}-${r.amt}`}
                    className={r.reversed ? 'opacity-65' : undefined}
                  >
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#103F3D] whitespace-nowrap align-top">
                      {r.rc}
                      {r.reversed && (
                        <div className="text-[10px] font-sans font-medium text-[#A23B36] mt-0.5">
                          Reversed {r.reversedDate || ''}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 tabular-nums text-[#57534E] whitespace-nowrap align-top">
                      {r.date}
                    </td>
                    <td className="py-2.5 px-2 align-top">
                      <div className="font-medium text-[#1C1917]">{purposeText(r.type)}</div>
                      <div className="text-[11px] text-[#78716C]">{r.periodLabel}</div>
                      {r.allocations && r.allocations.length > 0 && (
                        <div className="text-[11px] text-[#57534E] mt-1">
                          {r.allocations
                            .map((a) => `${a.period}: ${fmtMoney(a.amount, cur)}`)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-[#57534E] align-top">
                      <div>{r.method}</div>
                      {r.ref && (
                        <div className="font-mono text-[10px] text-[#78716C] truncate max-w-[160px]">
                          {r.ref}
                        </div>
                      )}
                    </td>
                    <td
                      className={`py-2.5 pl-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap align-top ${
                        r.reversed ? 'line-through text-[#78716C]' : 'text-[#226B4C]'
                      }`}
                    >
                      {fmtMoney(r.amt, cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Rental Payment Schedule */}
      {snapshot.schedule.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[#D6CEBE]">
            <h2 className="font-serif text-lg font-semibold text-[#103F3D]">
              Rental Schedule Milestones
            </h2>
            <span className="text-xs text-[#78716C] tabular-nums">
              {snapshot.schedule.length} instalment{snapshot.schedule.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DFDBD2] text-[#78716C] font-medium">
                  <th className="py-2 pr-3 whitespace-nowrap">Due Date</th>
                  <th className="py-2 px-2">Milestone</th>
                  <th className="py-2 pl-2 text-right whitespace-nowrap">Scheduled Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {snapshot.schedule.map((item, idx) => (
                  <tr key={`${item.date}-${item.period}-${idx}`}>
                    <td className="py-2 pr-3 font-mono tabular-nums text-[#57534E] whitespace-nowrap">
                      {item.date}
                    </td>
                    <td className="py-2 px-2 text-[#1C1917]">{item.label}</td>
                    <td className="py-2 pl-2 text-right font-mono font-medium tabular-nums text-[#103F3D] whitespace-nowrap">
                      {fmtMoney(item.amount, cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Separate Damage Charges */}
      {snapshot.showDamages && snapshot.damages.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-[#D6CEBE]">
            <h2 className="font-serif text-lg font-semibold text-[#103F3D]">
              Property Damage Register
            </h2>
            <span className="text-xs text-[#78716C]">
              Billed &amp; settled separately from rent
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[#DFDBD2] text-[#78716C] font-medium">
                  <th className="py-2 pr-3 whitespace-nowrap">Date</th>
                  <th className="py-2 px-2">Item / Description</th>
                  <th className="py-2 px-2 whitespace-nowrap">Status</th>
                  <th className="py-2 pl-2 text-right whitespace-nowrap">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {snapshot.damages.map((d, idx) => (
                  <tr key={`${d.date}-${d.item}-${idx}`}>
                    <td className="py-2 pr-3 font-mono tabular-nums text-[#57534E] whitespace-nowrap">
                      {d.date}
                    </td>
                    <td className="py-2 px-2 text-[#1C1917]">{d.item}</td>
                    <td className="py-2 px-2 whitespace-nowrap text-[#57534E]">{d.status}</td>
                    <td className="py-2 pl-2 text-right font-mono font-medium tabular-nums text-[#103F3D] whitespace-nowrap">
                      {fmtMoney(d.amount, cur)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Official Payment Instructions */}
      {snapshot.showPaymentInstructions && snapshot.paymentInstructions && (
        <section className="rounded-lg border border-[#E8E3D9] bg-[#FAF8F4] p-4 space-y-1.5">
          <h3 className="text-xs font-semibold text-[#103F3D] tracking-wide">
            Official Payment Instructions
          </h3>
          <p className="text-xs text-[#44403C] whitespace-pre-wrap leading-relaxed">
            {snapshot.paymentInstructions}
          </p>
        </section>
      )}

      {/* Institutional Verification Footer */}
      <footer className="pt-5 border-t border-[#D6CEBE] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11px] text-[#6A655D]">
        <div className="flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-[#17665E] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            This read-only statement reflects official verified records from the{' '}
            <span className="font-medium text-[#103F3D]">{snapshot.hostelName}</span> ledger.
            Personal contact details and identity documents are intentionally omitted for resident privacy.
          </p>
        </div>
        {snapshot.receiptFooter && (
          <div className="sm:text-right italic text-[#7C6740] shrink-0">
            {snapshot.receiptFooter}
          </div>
        )}
      </footer>
    </article>
  );
};

export const SponsorStatementPublicPage: React.FC<{
  token: string;
  onExit: () => void;
}> = ({ token, onExit }) => {
  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<SponsorStatementSnapshot | null>(null);
  const [errorState, setErrorState] = useState<'invalid' | 'unavailable' | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorState(null);
    void fetchSponsorStatementByToken(token).then((res) => {
      if (!active) return;
      if (res.status === 'ok') {
        setSnapshot(res.snapshot);
      } else {
        setErrorState(res.status);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [token]);

  const shareUrl = typeof window !== 'undefined' ? getStatementShareUrl(token) : '';

  return (
    <div className="min-h-screen bg-[#F5F2EC] text-[#1C1917]">
      {/* Clean Action Bar (hidden when printing) */}
      <div className="sticky top-0 z-20 bg-[#103F3D] text-white border-b border-white/10 no-print">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-white/85 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Portal
            </button>
            <span className="hidden sm:inline text-white/30" aria-hidden="true">·</span>
            <span className="hidden sm:inline text-xs text-[#F0D38E] truncate">
              Parent &amp; Sponsor Statement
            </span>
          </div>

          {snapshot && (
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="secondary"
                size="sm"
                className="!bg-white/12 !text-white !border-white/25 hover:!bg-white/22"
                onClick={() => window.print()}
              >
                <Printer className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Print</span>
              </Button>
              <Button
                variant="gold"
                size="sm"
                onClick={() => downloadSponsorStatementPdf(snapshot)}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </Button>
              <a
                href={waLink('', buildSponsorWhatsAppSummary(snapshot, shareUrl))}
                target="_blank"
                rel="noreferrer"
                aria-label="Share statement summary on WhatsApp"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-white/12 hover:bg-white/22 border border-white/25 text-white transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
              </a>
            </div>
          )}
        </div>
      </div>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-4">
        {loading ? (
          <div className="bg-white rounded-xl border border-[#DFDBD2] p-12 text-center space-y-3">
            <Loader2 className="w-6 h-6 text-[#17665E] animate-spin mx-auto" />
            <p className="text-sm text-[#57534E]">Loading verified statement...</p>
          </div>
        ) : snapshot ? (
          <>
            <div className="flex items-center justify-between gap-2 text-xs text-[#57534E] no-print px-1">
              <span className="inline-flex items-center gap-1.5 text-[#226B4C] font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Verified read-only snapshot from official hostel ledger
              </span>
              <span className="tabular-nums">
                Expires {snapshot.expiresAt.slice(0, 10)}
              </span>
            </div>
            <SponsorStatementDocument snapshot={snapshot} />
          </>
        ) : (
          <div className="bg-white rounded-xl border border-[#DFDBD2] p-8 sm:p-12 text-center max-w-lg mx-auto space-y-4">
            <div className="w-12 h-12 rounded-full bg-[#FCF7EC] border border-[#E6D5AE] flex items-center justify-center mx-auto text-[#8F5B12]">
              <FileWarning className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-serif text-xl font-semibold text-[#103F3D]">
                {errorState === 'invalid'
                  ? 'Invalid Statement Link'
                  : 'Statement Link Unavailable'}
              </h1>
              <p className="text-sm text-[#57534E] leading-relaxed">
                This parent or sponsor statement link may have expired, been revoked by the resident, or contain a typo. Please ask the resident to share a fresh link from their portal.
              </p>
            </div>
            <div className="pt-2">
              <Button variant="primary" size="sm" onClick={onExit}>
                Return to Portal
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

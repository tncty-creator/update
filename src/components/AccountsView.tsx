import React, { useMemo, useState } from 'react';
import {
  Printer,
  Download,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Scale,
  RotateCcw,
} from 'lucide-react';
import { CHART_OF_ACCOUNTS, fmtMoney, today, uid } from '../lib/constants';
import {
  getDateRange,
  getReportData,
  runReconciliation,
} from '../lib/ledger';
import { downloadReportCsv } from '../lib/pdf';
import type { HolidayStay, HostelState } from '../types';
import { BackButton, Button, EmptyState, Field, StatCard, StatusLabel, inputCls } from './ui';
import { triggerConfetti } from '../lib/celebrate';

interface AccountsViewProps {
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onAddExpense: () => void;
  onAddStay: () => void;
  onCheckoutStay: (stay: HolidayStay) => void;
}

export const AccountsView: React.FC<AccountsViewProps> = ({
  state,
  updateState,
  notify,
  onAddExpense,
  onAddStay,
  onCheckoutStay,
}) => {
  const [subTab, setSubTab] = useState<
    'summary' | 'expenses' | 'stays' | 'ledger' | 'reconcile'
  >('summary');

  const [periodMode, setPeriodMode] = useState<'month' | 'sem' | 'year' | 'custom'>('month');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [year, setYear] = useState(today().slice(0, 4));
  const [fromDate, setFromDate] = useState(state.cfg.start);
  const [toDate, setToDate] = useState(today());
  const [signNote, setSignNote] = useState('');

  const cur = state.cfg.cur;
  const [rangeStart, rangeEnd] = getDateRange(periodMode, state, {
    month,
    year,
    from: fromDate,
    to: toDate,
  });

  const report = useMemo(
    () => getReportData(state, rangeStart, rangeEnd),
    [state, rangeStart, rangeEnd]
  );

  const recon = useMemo(() => runReconciliation(state), [state]);

  const activeExpenses = useMemo(
    () =>
      state.exp
        .filter((e) => e.date >= rangeStart && e.date <= rangeEnd)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.exp, rangeStart, rangeEnd]
  );

  const handleSignReconciliation = () => {
    if (!recon.balanced) {
      notify(
        'Cannot complete reconciliation while material discrepancies exist.',
        'error'
      );
      return;
    }
    const ok = updateState((d) => {
      d.reconciliations.unshift({
        id: `rec_${uid()}`,
        date: today(),
        periodLabel: `${rangeStart} to ${rangeEnd}`,
        totalDebits: recon.totalDebits,
        totalCredits: recon.totalCredits,
        discrepancy: recon.discrepancy,
        status: 'Balanced',
        signedBy: 'Administrator',
        notes: signNote.trim() || 'All ledger controls verified and balanced.',
      });
      d.log.push({
        t: new Date().toISOString(),
        m: `Reconciliation signed off for ${rangeStart} to ${rangeEnd} (balanced)`,
        actor: 'Administrator',
        cat: 'Finance',
      });
    });
    if (ok) {
      setSignNote('');
      triggerConfetti();
      notify('Reconciliation sign-off saved.', 'success');
    }
  };

  return (
    <div className="space-y-5 animate-view-in">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[var(--ui-surface)] border border-[var(--ui-border)]">
          {(
            [
              ['summary', 'Summary & reports'],
              ['expenses', `Expenses (${activeExpenses.length})`],
              ['stays', `Holiday stays (${state.stays.length})`],
              ['ledger', `Journal ledger (${state.journal.length})`],
              ['reconcile', 'Reconciliation'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap ${
                subTab === id
                  ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] shadow-xs'
                  : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Period controls */}
        {subTab !== 'reconcile' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={periodMode}
              onChange={(e) =>
                setPeriodMode(e.target.value as 'month' | 'sem' | 'year' | 'custom')
              }
              className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ui-heading)]"
            >
              <option value="month">Monthly</option>
              <option value="sem">Semester</option>
              <option value="year">Yearly</option>
              <option value="custom">Custom range</option>
            </select>
            {periodMode === 'month' && (
              <input
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value || month)}
                className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] px-3 py-1.5 text-xs"
              />
            )}
            {periodMode === 'year' && (
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value || year)}
                className="w-24 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] px-3 py-1.5 text-xs tabular-nums"
              />
            )}
            {periodMode === 'custom' && (
              <>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] px-2.5 py-1.5 text-xs"
                />
                <span className="text-xs text-[var(--ui-muted)]">to</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] px-2.5 py-1.5 text-xs"
                />
              </>
            )}
          </div>
        )}
      </div>

      {/* Main 4 figures */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          label="Expected rental income"
          value={fmtMoney(report.expectedIncome, cur)}
          meta={`${rangeStart} to ${rangeEnd}`}
        />
        <StatCard
          label="Actual collections"
          value={fmtMoney(report.actualCollections, cur)}
          meta="Approved receipts only"
          tone="green"
        />
        <StatCard
          label="Expenses paid"
          value={fmtMoney(report.expensesPaid, cur)}
          meta="Cash & bank outflows"
          tone={report.expensesPaid > 0 ? 'red' : 'default'}
        />
        <StatCard
          label="Net cash position"
          value={fmtMoney(report.netCashPosition, cur)}
          meta="Collections less paid expenses"
          tone={report.netCashPosition < 0 ? 'red' : 'green'}
        />
      </div>

      {/* Separate accounting disclosures strip */}
      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
        <div>
          <div className="text-[var(--ui-muted)]">Outstanding rentals</div>
          <div className="font-mono font-bold text-sm text-[var(--ui-heading)] tabular-nums mt-0.5">
            {fmtMoney(report.outstandingRentalsNow, cur)}
          </div>
        </div>
        <div>
          <div className="text-[var(--ui-muted)]">Advance rentals (liability)</div>
          <div className="font-mono font-bold text-sm text-[var(--ui-accent)] tabular-nums mt-0.5">
            {fmtMoney(report.advanceRentalsNow, cur)}
          </div>
        </div>
        <div>
          <div className="text-[var(--ui-muted)]">Deposits held (not income)</div>
          <div className="font-mono font-bold text-sm text-[#8F7030] dark:text-[#F4C46B] tabular-nums mt-0.5">
            {fmtMoney(report.depositsHeldNow, cur)}
          </div>
        </div>
        <div>
          <div className="text-[var(--ui-muted)]">Unpaid damages</div>
          <div className="font-mono font-bold text-sm text-[#9A631A] dark:text-[#F4C46B] tabular-nums mt-0.5">
            {fmtMoney(report.damageOutstandingNow, cur)}
          </div>
        </div>
        <div>
          <div className="text-[var(--ui-muted)]">Pending (excluded)</div>
          <div className="font-mono font-bold text-sm text-[var(--ui-muted)] tabular-nums mt-0.5">
            {fmtMoney(report.pendingTotalNow, cur)}
          </div>
        </div>
      </div>

      {subTab !== 'summary' && (
        <div className="flex items-center justify-between gap-3 animate-slide-left no-print">
          <BackButton onClick={() => setSubTab('summary')} label="Back to Summary & Reports" />
        </div>
      )}

      {/* SUMMARY & REPORTS */}
      {subTab === 'summary' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Statement & transaction listing ({rangeStart} to {rangeEnd})
            </h3>
            <div className="flex gap-2 no-print">
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                <Printer className="w-3.5 h-3.5" />
                Print
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => downloadReportCsv(state, report)}
              >
                <Download className="w-3.5 h-3.5" />
                Download CSV
              </Button>
              <Button variant="primary" size="sm" onClick={onAddExpense}>
                <Plus className="w-3.5 h-3.5" />
                Add expense
              </Button>
            </div>
          </div>

          {/* Category breakdown */}
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)] mb-3">
              By accounting category
            </h4>
            {Object.keys(report.byCategory).length === 0 ? (
              <p className="text-xs text-[var(--ui-muted)]">
                No approved transactions recorded during this period.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-2 text-sm">
                {Object.entries(report.byCategory).map(([cat, amount]) => (
                  <div
                    key={cat}
                    className="flex items-center justify-between py-1.5 border-b border-[var(--ui-border)]"
                  >
                    <span className="text-[var(--ui-ink)]">{cat}</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        amount < 0
                          ? 'text-[#B84B46] dark:text-[#F49B96]'
                          : 'text-[var(--ui-heading)]'
                      }`}
                    >
                      {fmtMoney(amount, cur)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Transaction register */}
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[640px]">
                <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Date</th>
                    <th className="text-left px-4 py-2.5 font-medium">Description</th>
                    <th className="text-left px-4 py-2.5 font-medium">Category</th>
                    <th className="text-right px-4 py-2.5 font-medium">Income</th>
                    <th className="text-right px-4 py-2.5 font-medium">Expense</th>
                    <th className="text-right px-4 py-2.5 font-medium">Running cash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {report.rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[var(--ui-muted)]">
                        No cash transactions fall inside this period.
                      </td>
                    </tr>
                  ) : (
                    report.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[var(--ui-surface-subtle)] transition-colors">
                        <td className="px-4 py-2.5 tabular-nums whitespace-nowrap">
                          {row.date}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-[var(--ui-ink)]">
                          {row.description}
                        </td>
                        <td className="px-4 py-2.5 text-[var(--ui-muted)]">{row.category}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#226B4C] dark:text-[#7AD3A8]">
                          {row.income ? fmtMoney(row.income, cur) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#B84B46] dark:text-[#F49B96]">
                          {row.expense ? fmtMoney(row.expense, cur) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--ui-heading)]">
                          {fmtMoney(row.runningCash, cur)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* EXPENSES */}
      {subTab === 'expenses' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Paid operating expenses
            </h3>
            <Button variant="primary" size="sm" onClick={onAddExpense}>
              <Plus className="w-3.5 h-3.5" />
              Add expense
            </Button>
          </div>
          {activeExpenses.length === 0 ? (
            <EmptyState
              title="No expenses in this period"
              description="Record paid security, cleaning, maintenance, and utility expenses to track your true net cash position."
              action={
                <Button variant="primary" size="sm" onClick={onAddExpense}>
                  Add first expense
                </Button>
              }
            />
          ) : (
            <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl divide-y divide-[var(--ui-border)]">
              {activeExpenses.map((e) => (
                <div
                  key={e.id}
                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-semibold text-[var(--ui-heading)]">
                      {e.cat}{' '}
                      <span className="font-normal text-[var(--ui-muted)]">· {e.desc}</span>
                    </div>
                    <div className="text-xs text-[var(--ui-muted)]">
                      {e.date} · {e.method}
                      {e.ref ? ` · ${e.ref}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-sm tabular-nums text-[#B84B46] dark:text-[#F49B96]">
                      {fmtMoney(e.amt, cur)}
                    </span>
                    {!e.rev ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          updateState((d) => {
                            const target = d.exp.find((x) => x.id === e.id);
                            if (target && !target.rev) {
                              target.rev = {
                                date: today(),
                                why: 'Voided by administrator',
                                by: 'Administrator',
                              };
                              // Post balancing reversal entry
                              if (target.journalId) {
                                const orig = d.journal.find((j) => j.id === target.journalId);
                                if (orig && !orig.reversedBy) {
                                  d.cfg.je += 1;
                                  const revId = `je_${uid()}`;
                                  d.journal.push({
                                    id: revId,
                                    entryNo: `JE-${String(d.cfg.je).padStart(5, '0')}`,
                                    date: today(),
                                    timestamp: new Date().toISOString(),
                                    description: `Reversal of expense ${target.cat}: ${target.desc}`,
                                    sourceType: 'reversal',
                                    sourceId: target.id,
                                    postedBy: 'Administrator',
                                    reversalOf: orig.id,
                                    lines: orig.lines.map((l) => ({
                                      ...l,
                                      debit: l.credit,
                                      credit: l.debit,
                                    })),
                                  });
                                  orig.reversedBy = revId;
                                }
                              }
                              d.log.push({
                                t: new Date().toISOString(),
                                m: `Expense reversed: ${target.cat} (${fmtMoney(target.amt, d.cfg.cur)})`,
                                actor: 'Administrator',
                                cat: 'Finance',
                              });
                            }
                          });
                          notify('Expense reversed with balanced journal entry.', 'info');
                        }}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reverse
                      </Button>
                    ) : (
                      <StatusLabel tone="neutral">Reversed</StatusLabel>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* HOLIDAY & SHORT STAYS */}
      {subTab === 'stays' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                Holiday & short-stay arrangements
              </h3>
              <p className="text-xs text-[var(--ui-muted)]">
                Separate from ordinary resident accounts. Deposits held are liabilities, not income.
              </p>
            </div>
            <Button variant="primary" size="sm" onClick={onAddStay}>
              <Plus className="w-3.5 h-3.5" />
              New short stay
            </Button>
          </div>
          {state.stays.length === 0 ? (
            <EmptyState
              title="No holiday or short-stay arrangements"
              description="Register holiday accommodation, supplementary exam stays, and refundable security deposits here."
              action={
                <Button variant="primary" size="sm" onClick={onAddStay}>
                  Register short stay
                </Button>
              }
            />
          ) : (
            <div className="grid md:grid-cols-2 gap-3">
              {state.stays.map((h) => {
                const room = state.rooms.find((r) => r.id === h.room);
                return (
                  <div
                    key={h.id}
                    className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-[var(--ui-heading)]">
                          {h.name}
                        </div>
                        <div className="text-xs text-[var(--ui-muted)]">
                          {h.ref} · {h.stayType} · {room ? room.name : 'No room'}
                        </div>
                      </div>
                      <StatusLabel tone={h.out ? 'neutral' : 'green'}>
                        {h.out ? 'Departed' : 'Active'}
                      </StatusLabel>
                    </div>
                    <div className="text-xs text-[var(--ui-muted)]">
                      {h.arr} to {h.out || h.dep} · {h.charging} · {h.idt} {h.idn}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--ui-border)] text-xs">
                      <div>
                        <div className="text-[var(--ui-muted)]">Accommodation</div>
                        <div className="font-mono font-bold tabular-nums text-[var(--ui-heading)]">
                          {fmtMoney(h.acc, cur)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[var(--ui-muted)]">
                          {h.out ? 'Deposit refunded' : 'Deposit held (liability)'}
                        </div>
                        <div className="font-mono font-bold tabular-nums text-[#8F7030] dark:text-[#F4C46B]">
                          {fmtMoney(
                            h.out ? h.refunded ?? Math.max(0, h.depo - (h.ded || 0)) : h.depo,
                            cur
                          )}
                        </div>
                      </div>
                    </div>
                    {h.wr && (
                      <div className="text-xs text-[#8F7030] dark:text-[#F4C46B]">
                        Deposit waived: {h.wr}
                      </div>
                    )}
                    {h.out && (h.ded || 0) > 0 && (
                      <div className="text-xs text-[#B84B46] dark:text-[#F49B96]">
                        Damage deduction: {fmtMoney(h.ded || 0, cur)} ({h.dedWhy})
                      </div>
                    )}
                    {!h.out && (
                      <div className="pt-1">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => onCheckoutStay(h)}
                        >
                          Check out & settle deposit
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DOUBLE-ENTRY JOURNAL LEDGER */}
      {subTab === 'ledger' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                Immutable double-entry journal ledger
              </h3>
              <p className="text-xs text-[var(--ui-muted)]">
                Every entry satisfies Total Debits = Total Credits. Reversals append new entries.
              </p>
            </div>
            <StatusLabel tone={recon.balanced ? 'green' : 'red'}>
              {recon.balanced ? 'Balanced' : 'Discrepancy detected'}
            </StatusLabel>
          </div>
          {state.journal.length === 0 ? (
            <EmptyState
              title="No journal entries yet"
              description="Admit a resident or record a rental payment to post balanced double-entry journal records."
            />
          ) : (
            <div className="space-y-2.5">
              {[...state.journal].reverse().map((je) => {
                const jd = je.lines.reduce((a, b) => a + b.debit, 0);
                const jc = je.lines.reduce((a, b) => a + b.credit, 0);
                return (
                  <div
                    key={je.id}
                    className={`bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 ${
                      je.reversedBy ? 'opacity-70' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--ui-border)]">
                      <div className="text-xs">
                        <span className="font-mono font-bold text-[var(--ui-heading)]">
                          {je.entryNo}
                        </span>
                        <span className="mx-1.5 text-[var(--ui-muted)]">·</span>
                        <span className="tabular-nums text-[var(--ui-muted)]">{je.date}</span>
                        <span className="mx-1.5 text-[var(--ui-muted)]">·</span>
                        <span className="font-medium text-[var(--ui-ink)]">
                          {je.description}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {je.reversedBy && <StatusLabel tone="neutral">Reversed</StatusLabel>}
                        {je.reversalOf && <StatusLabel tone="amber">Reversal entry</StatusLabel>}
                        <span className="font-mono text-xs tabular-nums text-[#226B4C] dark:text-[#7AD3A8] font-medium">
                          Dr {fmtMoney(jd, cur)} = Cr {fmtMoney(jc, cur)}
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 divide-y divide-[var(--ui-border)] text-xs">
                      {je.lines.map((line, i) => (
                        <div
                          key={i}
                          className="py-1.5 grid grid-cols-12 gap-2 items-center"
                        >
                          <div className="col-span-6 sm:col-span-7 text-[var(--ui-ink)]">
                            <span className="font-mono font-semibold text-[var(--ui-accent)]">
                              {line.accountCode}
                            </span>{' '}
                            {CHART_OF_ACCOUNTS[line.accountCode]?.name || line.accountCode}
                          </div>
                          <div className="col-span-3 sm:col-span-2 text-right font-mono tabular-nums">
                            {line.debit > 0 ? fmtMoney(line.debit, cur) : ''}
                          </div>
                          <div className="col-span-3 sm:col-span-3 text-right font-mono tabular-nums">
                            {line.credit > 0 ? fmtMoney(line.credit, cur) : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* RECONCILIATION */}
      {subTab === 'reconcile' && (
        <div className="space-y-4">
          <div
            className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4 ${
              recon.balanced
                ? 'bg-[#E6F4ED] dark:bg-[#173528] border-[#B7DEC9] dark:border-[#2B5E47] text-[#1D5C41] dark:text-[#7AD3A8]'
                : 'bg-[#FAE9E8] dark:bg-[#3B1E1D] border-[#E7C8C6] dark:border-[#6E3532] text-[#A23B36] dark:text-[#F49B96]'
            }`}
          >
            <div className="flex items-center gap-3">
              {recon.balanced ? (
                <CheckCircle2 className="w-6 h-6 shrink-0" />
              ) : (
                <AlertTriangle className="w-6 h-6 shrink-0" />
              )}
              <div>
                <div className="font-semibold text-sm">
                  {recon.balanced
                    ? 'Accounting system reconciles and balances.'
                    : 'Reconciliation discrepancy detected — review checks below.'}
                </div>
                <div className="text-xs opacity-90 mt-0.5 tabular-nums">
                  Total Debits: {fmtMoney(recon.totalDebits, cur)} · Total Credits:{' '}
                  {fmtMoney(recon.totalCredits, cur)} · Discrepancy:{' '}
                  {fmtMoney(recon.discrepancy, cur)}
                </div>
              </div>
            </div>
            <Scale className="w-5 h-5 opacity-70" />
          </div>

          {/* Invariant checks */}
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl divide-y divide-[var(--ui-border)]">
            {recon.checks.map((c) => (
              <div
                key={c.id}
                className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-medium text-[var(--ui-heading)]">{c.label}</div>
                  <div className="text-xs text-[var(--ui-muted)]">{c.detail}</div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs tabular-nums text-[var(--ui-muted)]">
                    Diff: {c.id === 'receipts-unique' || c.id === 'no-negative-debt' || c.id === 'duplicate-refs' ? c.diff : fmtMoney(c.diff, cur)}
                  </span>
                  <StatusLabel tone={c.ok ? 'green' : 'red'}>
                    {c.ok ? 'Pass' : 'Check'}
                  </StatusLabel>
                </div>
              </div>
            ))}
          </div>

          {/* Trial Balance */}
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--ui-border)]">
              <h4 className="text-sm font-semibold text-[var(--ui-heading)]">Trial balance</h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)]">
                  <tr>
                    <th className="text-left px-4 py-2 font-medium">Code</th>
                    <th className="text-left px-4 py-2 font-medium">Account</th>
                    <th className="text-left px-4 py-2 font-medium">Type</th>
                    <th className="text-right px-4 py-2 font-medium">Debits</th>
                    <th className="text-right px-4 py-2 font-medium">Credits</th>
                    <th className="text-right px-4 py-2 font-medium">Net balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {recon.trialBalance.map((row) => (
                    <tr key={row.code}>
                      <td className="px-4 py-2 font-mono font-semibold text-[var(--ui-accent)]">
                        {row.code}
                      </td>
                      <td className="px-4 py-2">{row.name}</td>
                      <td className="px-4 py-2 text-[var(--ui-muted)]">{row.type}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums">
                        {fmtMoney(row.debit, cur)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums">
                        {fmtMoney(row.credit, cur)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-[var(--ui-heading)]">
                        {fmtMoney(row.net, cur)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[var(--ui-surface-subtle)] font-bold text-[var(--ui-heading)]">
                    <td colSpan={3} className="px-4 py-2.5">
                      Totals
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {fmtMoney(recon.totalDebits, cur)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {fmtMoney(recon.totalCredits, cur)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {fmtMoney(recon.discrepancy, cur)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Sign-off form */}
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 space-y-3">
            <h4 className="text-sm font-semibold text-[var(--ui-heading)]">
              Record reconciliation sign-off
            </h4>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px]">
                <Field label="Notes / resolution commentary">
                  <input
                    value={signNote}
                    onChange={(e) => setSignNote(e.target.value)}
                    placeholder="e.g. Verified against bank & Airtel Money statements"
                    className={inputCls}
                  />
                </Field>
              </div>
              <Button
                variant="primary"
                onClick={handleSignReconciliation}
                disabled={!recon.balanced}
              >
                Save reconciliation sign-off
              </Button>
            </div>
            {state.reconciliations.length > 0 && (
              <div className="pt-2 space-y-1.5 text-xs">
                {state.reconciliations.slice(0, 5).map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between py-1.5 border-t border-[var(--ui-border)]"
                  >
                    <span>
                      <b>{r.date}</b> · {r.periodLabel} · {r.notes}
                    </span>
                    <StatusLabel tone="green">{r.status}</StatusLabel>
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

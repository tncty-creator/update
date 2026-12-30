import React, { useMemo, useState } from 'react';
import {
  Download,
  FileText,
  Printer,
  Search,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { PLAN_LABELS, fmtMoney, today } from '../lib/constants';
import { getResidentFinancials, runReconciliation } from '../lib/ledger';
import {
  buildMonthlyHeadcount,
  buildPeriodReport,
  buildResidentReport,
  buildSemesterSummaries,
  downloadMasterRegistersCsv,
  downloadPeriodReportCsv,
  downloadResidentReportCsv,
  downloadResidentReportPdf,
  exportRowsToCsv,
  getAvailableSemesters,
  getAvailableYears,
} from '../lib/reports';
import {
  computeEffectivePassStatus,
  formatGateTime,
  formatVisitDuration,
} from '../lib/visitorPass';
import type { HostelState, Payment, Resident } from '../types';
import { BackButton, Button, EmptyState, StatCard, StatusLabel, inputCls } from './ui';

interface ReportsViewProps {
  state: HostelState;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onOpenResident: (resident: Resident) => void;
  onOpenReceipt: (payment: Payment) => void;
}

type ReportSection = 'period' | 'resident' | 'headcount' | 'holiday' | 'registers';
type PeriodMode = 'semester' | 'year' | 'month' | 'custom';
type RegisterKey =
  | 'residents'
  | 'payments'
  | 'pending'
  | 'damages'
  | 'expenses'
  | 'stays'
  | 'journal'
  | 'reconciliations'
  | 'inspections'
  | 'assets'
  | 'consumables'
  | 'stock'
  | 'maintenance'
  | 'registrations'
  | 'applications'
  | 'requests'
  | 'semesters'
  | 'rates'
  | 'visitors'
  | 'audit';

const REGISTER_OPTIONS: Array<{ key: RegisterKey; label: string }> = [
  { key: 'residents', label: 'Residents register (active & former)' },
  { key: 'payments', label: 'Payments & official receipts register' },
  { key: 'pending', label: 'Pending & rejected submissions' },
  { key: 'damages', label: 'Damage charges register (separate)' },
  { key: 'expenses', label: 'Operating expenses register' },
  { key: 'stays', label: 'Holiday & short-stay business register' },
  { key: 'journal', label: 'Double-entry journal register' },
  { key: 'reconciliations', label: 'Trial balance & reconciliation sign-offs' },
  { key: 'inspections', label: 'Room inventory inspections' },
  { key: 'assets', label: 'Hostel assets register' },
  { key: 'consumables', label: 'Consumables stock register' },
  { key: 'stock', label: 'Stock movements log' },
  { key: 'maintenance', label: 'Maintenance & repair register' },
  { key: 'registrations', label: 'Self-registration requests' },
  { key: 'applications', label: 'Admission applications' },
  { key: 'requests', label: 'Resident change requests' },
  { key: 'semesters', label: 'Semester archives & shifts' },
  { key: 'rates', label: 'Rental rate change history' },
  { key: 'visitors', label: 'Visitor & gate security log' },
  { key: 'audit', label: 'Full administrative audit log' },
];

export const ReportsView: React.FC<ReportsViewProps> = ({
  state,
  notify,
  onOpenResident,
  onOpenReceipt,
}) => {
  const cur = state.cfg.cur;
  const semesters = useMemo(() => getAvailableSemesters(state), [state]);
  const years = useMemo(() => getAvailableYears(state), [state]);
  const recon = useMemo(() => runReconciliation(state), [state]);

  const [section, setSection] = useState<ReportSection>('period');

  // Period controls (shared across Overview & Holiday Business)
  const [periodMode, setPeriodMode] = useState<PeriodMode>('semester');
  const [selectedSid, setSelectedSid] = useState<number>(state.cfg.sid);
  const [selectedYear, setSelectedYear] = useState<string>(years[0] || today().slice(0, 4));
  const [selectedMonth, setSelectedMonth] = useState<string>(today().slice(0, 7));
  const [customFrom, setCustomFrom] = useState<string>(state.cfg.start);
  const [customTo, setCustomTo] = useState<string>(today());

  // Resident report controls
  const [residentSearch, setResidentSearch] = useState<string>('');
  const [selectedResidentId, setSelectedResidentId] = useState<string>(
    state.students[0]?.id || ''
  );
  const [resScope, setResScope] = useState<'all' | 'semester' | 'year'>('all');
  const [resSid, setResSid] = useState<number>(state.cfg.sid);
  const [resYear, setResYear] = useState<string>(years[0] || today().slice(0, 4));

  // Headcount year control
  const [headcountYear, setHeadcountYear] = useState<string>(years[0] || today().slice(0, 4));

  // Registers browser controls
  const [registerKey, setRegisterKey] = useState<RegisterKey>('residents');
  const [registerQuery, setRegisterQuery] = useState<string>('');

  const periodReport = useMemo(
    () =>
      buildPeriodReport(state, {
        mode: periodMode,
        sid: selectedSid,
        year: selectedYear,
        month: selectedMonth,
        from: customFrom,
        to: customTo,
      }),
    [state, periodMode, selectedSid, selectedYear, selectedMonth, customFrom, customTo]
  );

  const semesterSummaries = useMemo(() => buildSemesterSummaries(state), [state]);

  const annualMonthlyHeadcount = useMemo(
    () => buildMonthlyHeadcount(state, `${headcountYear}-01-01`, `${headcountYear}-12-31`),
    [state, headcountYear]
  );

  const filteredResidents = useMemo(() => {
    const q = residentSearch.trim().toLowerCase();
    const list = [...state.students].sort((a, b) => a.name.localeCompare(b.name));
    if (!q) return list;
    return list.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.un.toLowerCase().includes(q) ||
        (s.email || '').toLowerCase().includes(q)
    );
  }, [state.students, residentSearch]);

  const effectiveResidentId = useMemo(() => {
    if (state.students.some((s) => s.id === selectedResidentId)) return selectedResidentId;
    return filteredResidents[0]?.id || '';
  }, [selectedResidentId, state.students, filteredResidents]);

  const residentDossier = useMemo(
    () =>
      effectiveResidentId
        ? buildResidentReport(state, effectiveResidentId, {
            mode: resScope,
            sid: resSid,
            year: resYear,
          })
        : null,
    [state, effectiveResidentId, resScope, resSid, resYear]
  );

  // Dynamic register table builder
  const activeRegister = useMemo<{
    title: string;
    columns: string[];
    rows: Array<Array<string | number>>;
    numericCols?: number[];
  }>(() => {
    const nameOf = (id?: string) =>
      id ? state.students.find((s) => s.id === id)?.name || id : '—';
    const roomOf = (id?: string) =>
      id ? state.rooms.find((r) => r.id === id)?.name || id : '—';

    let base: {
      title: string;
      columns: string[];
      rows: Array<Array<string | number>>;
      numericCols?: number[];
    };

    switch (registerKey) {
      case 'residents':
        base = {
          title: 'Residents register',
          columns: ['ID', 'Name', 'Status', 'Category', 'Room', 'Plan', 'Since', 'Departure', 'Rental Bal.', 'Damage Bal.'],
          numericCols: [8, 9],
          rows: state.students
            .slice()
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((s) => {
              const f = getResidentFinancials(state, s);
              return [
                s.un,
                s.name,
                f.status,
                s.cat || 'Student',
                roomOf(s.room),
                PLAN_LABELS[s.plan],
                s.since,
                s.departureDate || s.leave || '—',
                fmtMoney(f.outstandingBalance, cur),
                fmtMoney(f.damageOutstanding, cur),
              ];
            }),
        };
        break;
      case 'payments':
        base = {
          title: 'Payments & official receipts register',
          columns: ['Date', 'Receipt', 'Sem.', 'Resident', 'Type', 'Period', 'Method', 'Reference', 'Amount', 'Status'],
          numericCols: [8],
          rows: state.pays
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((p) => [
              p.date,
              p.rc,
              `#${p.sem}`,
              nameOf(p.sid),
              p.type,
              p.periodLabel,
              p.method,
              p.ref || '—',
              fmtMoney(p.amt, cur),
              p.rev ? `Reversed (${p.rev.date})` : 'Approved',
            ]),
        };
        break;
      case 'pending':
        base = {
          title: 'Pending & rejected submissions',
          columns: ['Date', 'Resident', 'Type', 'Period', 'Method', 'Reference', 'Amount', 'Status', 'Note / Reason'],
          numericCols: [6],
          rows: state.pend
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((p) => [
              p.date,
              nameOf(p.sid),
              p.type,
              p.periodLabel,
              p.method,
              p.ref || '—',
              fmtMoney(p.amt, cur),
              p.status,
              p.rejectReason || p.note || '—',
            ]),
        };
        break;
      case 'damages':
        base = {
          title: 'Damage charges register',
          columns: ['Date', 'Resident', 'Description', 'Evidence', 'Recorded By', 'Amount'],
          numericCols: [5],
          rows: state.dmg
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((d) => [d.date, nameOf(d.sid), d.desc, d.evidenceNote || '—', d.recordedBy, fmtMoney(d.amt, cur)]),
        };
        break;
      case 'expenses':
        base = {
          title: 'Operating expenses register',
          columns: ['Date', 'Category', 'Description', 'Method', 'Reference', 'Recorded By', 'Amount', 'Status'],
          numericCols: [6],
          rows: state.exp
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((e) => [
              e.date,
              e.cat,
              e.desc,
              e.method,
              e.ref || '—',
              e.by,
              fmtMoney(e.amt, cur),
              e.rev ? 'Reversed' : 'Posted',
            ]),
        };
        break;
      case 'stays':
        base = {
          title: 'Holiday & short-stay register',
          columns: ['Ref', 'Guest', 'Type', 'Room', 'Arrival', 'Departure', 'Accommodation', 'Deposit', 'Deducted', 'Refunded', 'Status'],
          numericCols: [6, 7, 8, 9],
          rows: state.stays
            .slice()
            .sort((a, b) => b.arr.localeCompare(a.arr))
            .map((h) => [
              h.ref,
              h.name,
              h.stayType,
              roomOf(h.room),
              h.arr,
              h.out || h.dep,
              fmtMoney(h.acc || 0, cur),
              fmtMoney(h.depo || 0, cur),
              fmtMoney(h.ded || 0, cur),
              fmtMoney(h.out ? h.refunded ?? Math.max(0, (h.depo || 0) - (h.ded || 0)) : 0, cur),
              h.out ? 'Departed' : 'Active',
            ]),
        };
        break;
      case 'journal':
        base = {
          title: 'Double-entry journal register',
          columns: ['Entry No', 'Date', 'Source', 'Description', 'Debits', 'Credits', 'Posted By', 'Status'],
          numericCols: [4, 5],
          rows: state.journal
            .slice()
            .reverse()
            .map((j) => {
              const dr = j.lines.reduce((a, b) => a + b.debit, 0);
              const cr = j.lines.reduce((a, b) => a + b.credit, 0);
              return [
                j.entryNo,
                j.date,
                j.sourceType.replace(/_/g, ' '),
                j.description,
                fmtMoney(dr, cur),
                fmtMoney(cr, cur),
                j.postedBy,
                j.reversedBy ? 'Reversed' : j.reversalOf ? 'Reversal' : 'Posted',
              ];
            }),
        };
        break;
      case 'reconciliations':
        base = {
          title: 'Trial balance & reconciliation sign-offs',
          columns: ['Date', 'Period', 'Total Debits', 'Total Credits', 'Discrepancy', 'Status', 'Signed By', 'Notes'],
          numericCols: [2, 3, 4],
          rows: state.reconciliations.map((r) => [
            r.date,
            r.periodLabel,
            fmtMoney(r.totalDebits, cur),
            fmtMoney(r.totalCredits, cur),
            fmtMoney(r.discrepancy, cur),
            r.status,
            r.signedBy,
            r.notes,
          ]),
        };
        break;
      case 'inspections':
        base = {
          title: 'Room inventory inspections',
          columns: ['Date', 'Type', 'Resident', 'Room', 'Items', 'Issues', 'Status'],
          numericCols: [4, 5],
          rows: (state.inventoryInspections || [])
            .slice()
            .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
            .map((i) => [
              i.submittedAt.slice(0, 10),
              i.type === 'check_in' ? 'Check-in' : 'Check-out',
              nameOf(i.sid),
              roomOf(i.roomId),
              i.items.length,
              i.items.filter((x) => x.declaration === 'Present but damaged' || x.declaration === 'Missing').length,
              i.status,
            ]),
        };
        break;
      case 'assets':
        base = {
          title: 'Hostel assets register',
          columns: ['Asset No', 'Name', 'Category', 'Qty', 'Location', 'Condition', 'Status', 'Unit Price', 'Total Value'],
          numericCols: [3, 7, 8],
          rows: (state.assets || []).map((a) => [
            a.assetNo,
            a.name,
            a.category,
            a.qty,
            a.location,
            a.condition,
            a.status,
            fmtMoney(a.purchasePrice || 0, cur),
            fmtMoney((a.purchasePrice || 0) * (a.qty || 1), cur),
          ]),
        };
        break;
      case 'consumables':
        base = {
          title: 'Consumables stock register',
          columns: ['Item', 'Category', 'Unit', 'Opening', 'Current', 'Reorder At', 'Status'],
          numericCols: [3, 4, 5],
          rows: (state.consumables || []).map((c) => [
            c.name,
            c.category,
            c.unit,
            c.openingStock,
            c.currentStock,
            c.reorderThreshold,
            c.currentStock <= c.reorderThreshold ? 'Low stock' : 'Adequate',
          ]),
        };
        break;
      case 'stock':
        base = {
          title: 'Stock movements log',
          columns: ['Date', 'Item', 'Type', 'Delta', 'Balance After', 'Note', 'Recorded By'],
          numericCols: [3, 4],
          rows: (state.stockMovements || [])
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((m) => [m.date, m.itemName, m.type, m.qtyDelta, m.balanceAfter, m.note, m.recordedBy]),
        };
        break;
      case 'maintenance':
        base = {
          title: 'Maintenance & repair register',
          columns: ['Created', 'Title', 'Category', 'Room', 'Priority', 'Reported By', 'Status'],
          rows: (state.maintenanceTasks || [])
            .slice()
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((m) => [
              m.createdAt.slice(0, 10),
              m.title,
              m.category,
              roomOf(m.roomId),
              m.priority,
              m.reportedBy,
              m.status,
            ]),
        };
        break;
      case 'registrations':
        base = {
          title: 'Self-registration requests',
          columns: ['Date', 'Name', 'Category', 'Email', 'WhatsApp', 'Status', 'Reviewed By'],
          rows: state.regs
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((r) => [r.date, r.name, r.cat, r.email, r.wa, r.st, r.reviewedBy || '—']),
        };
        break;
      case 'applications':
        base = {
          title: 'Admission applications',
          columns: ['Date', 'Name', 'Category', 'Phone', 'Email', 'Status', 'Notes'],
          rows: state.apps
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((a) => [a.date, a.name, a.cat, a.phone, a.email || '—', a.st, a.notes || '—']),
        };
        break;
      case 'requests':
        base = {
          title: 'Resident change requests',
          columns: ['Date', 'Resident', 'Section', 'Request', 'Status', 'Note'],
          rows: state.req
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((r) => [r.date, nameOf(r.sid), r.sec, r.text, r.st, r.note || '—']),
        };
        break;
      case 'semesters':
        base = {
          title: 'Semester archives & shifts',
          columns: ['Semester #', 'Name', 'Year', 'Start Date', 'End Date', 'Closed On', 'Status'],
          rows: semesters.map((s) => [
            `#${s.sid}`,
            s.name,
            s.year,
            s.start,
            s.end,
            s.closed || '—',
            s.isCurrent ? 'Active' : 'Archived',
          ]),
        };
        break;
      case 'rates':
        base = {
          title: 'Rental rate change history',
          columns: ['Effective Date', 'Semester', 'Single Room', 'Shared Room', 'Monthly Rate', 'Changed By', 'Note'],
          numericCols: [2, 3, 4],
          rows: state.rateHistory
            .slice()
            .sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))
            .map((r) => [
              r.effectiveDate,
              r.sem,
              fmtMoney(r.rS, cur),
              fmtMoney(r.rD, cur),
              fmtMoney(r.rM, cur),
              r.changedBy,
              r.note || '—',
            ]),
        };
        break;
      case 'visitors':
        base = {
          title: 'Visitor & gate security log',
          columns: [
            'Pass Code',
            'Status',
            'Visitor',
            'Relationship',
            'Responsible Resident',
            'Room',
            'Check-In',
            'In Gate Staff',
            'Check-Out',
            'Out Gate Staff',
            'Duration',
          ],
          rows: (state.visitorPasses || [])
            .slice()
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
            .map((p) => [
              p.code,
              computeEffectivePassStatus(p),
              `${p.visitorName} (${p.visitorCategory})`,
              p.visitorRelationship || '—',
              `${p.hostName}${p.hostCode ? ` (${p.hostCode})` : ''}`,
              p.hostRoom || '—',
              p.checkInAt ? formatGateTime(p.checkInAt) : '—',
              p.checkInByName || '—',
              p.checkOutAt ? formatGateTime(p.checkOutAt) : '—',
              p.checkOutByName || '—',
              formatVisitDuration(p.checkInAt, p.checkOutAt),
            ]),
        };
        break;
      case 'audit':
      default:
        base = {
          title: 'Administrative audit log',
          columns: ['Timestamp', 'Category', 'Actor', 'Event'],
          rows: state.log
            .slice()
            .reverse()
            .map((l) => [l.t.slice(0, 19).replace('T', ' '), l.cat, l.actor, l.m]),
        };
        break;
    }

    const q = registerQuery.trim().toLowerCase();
    if (!q) return base;
    return {
      ...base,
      rows: base.rows.filter((row) => row.some((cell) => String(cell).toLowerCase().includes(q))),
    };
  }, [registerKey, registerQuery, state, semesters, cur]);

  const maxHeadcount = Math.max(
    1,
    ...annualMonthlyHeadcount.map((m) => m.activeResidents + m.holidayGuests)
  );

  return (
    <div className="space-y-6 animate-view-in print-only-area">
      {/* Print-only official report masthead */}
      <div className="hidden print:block border-b border-black pb-4 mb-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-bold text-black">{state.cfg.name}</h1>
            <p className="text-xs text-neutral-700">{state.cfg.slogan} · {state.cfg.location}</p>
          </div>
          <div className="text-right text-xs text-neutral-700">
            <div className="font-semibold text-black">
              {section === 'period'
                ? periodReport.title
                : section === 'resident'
                  ? `Resident Report — ${residentDossier?.resident.name || ''}`
                  : section === 'headcount'
                    ? `Headcount & Semester Shifts (${headcountYear})`
                    : section === 'holiday'
                      ? `Holiday & Short-Stay Business Report`
                      : activeRegister.title}
            </div>
            <div>Generated {today()} · Prepared by {state.cfg.adminName || 'Administrator'}</div>
          </div>
        </div>
      </div>

      {/* Top segmented navigation + global exports */}
      {section !== 'period' && (
        <div className="flex items-center justify-between gap-3 animate-slide-left no-print">
          <BackButton onClick={() => setSection('period')} label="Back to Semester & Annual" />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[var(--ui-surface)] border border-[var(--ui-border)]">
          {(
            [
              ['period', 'Semester & Annual'],
              ['resident', 'By Resident'],
              ['headcount', 'Headcount & Shifts'],
              ['holiday', 'Holiday Business'],
              ['registers', 'All Registers'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                section === id
                  ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                  : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              downloadMasterRegistersCsv(state);
              notify('Downloaded master pack containing all hostel registers.', 'success');
            }}
          >
            <Download className="w-3.5 h-3.5" />
            All Registers CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" />
            Print
          </Button>
        </div>
      </div>

      {/* Shared Period Selector for Period & Holiday sections */}
      {(section === 'period' || section === 'holiday') && (
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-semibold text-[var(--ui-heading)]">Reporting period:</span>
            <select
              value={periodMode}
              onChange={(e) => setPeriodMode(e.target.value as PeriodMode)}
              className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ui-heading)]"
            >
              <option value="semester">By semester</option>
              <option value="year">Annual (full year)</option>
              <option value="month">By month</option>
              <option value="custom">Custom date range</option>
            </select>

            {periodMode === 'semester' && (
              <select
                value={selectedSid}
                onChange={(e) => setSelectedSid(Number(e.target.value))}
                className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs text-[var(--ui-ink)]"
              >
                {semesters.map((s) => (
                  <option key={s.sid} value={s.sid}>
                    {s.name} · {s.year} ({s.start} to {s.end}){s.isCurrent ? ' — Current' : ' — Archived'}
                  </option>
                ))}
              </select>
            )}

            {periodMode === 'year' && (
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs text-[var(--ui-ink)] tabular-nums"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y} Annual Report
                  </option>
                ))}
              </select>
            )}

            {periodMode === 'month' && (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value || selectedMonth)}
                className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs text-[var(--ui-ink)]"
              />
            )}

            {periodMode === 'custom' && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs text-[var(--ui-ink)]"
                />
                <span className="text-xs text-[var(--ui-muted)]">to</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs text-[var(--ui-ink)]"
                />
              </div>
            )}
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              downloadPeriodReportCsv(state, periodReport);
              notify('Downloaded full period report CSV.', 'success');
            }}
          >
            <Download className="w-3.5 h-3.5" />
            Export Report CSV
          </Button>
        </div>
      )}

      {/* ==================== 1. SEMESTER & ANNUAL OVERVIEW ==================== */}
      {section === 'period' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--ui-border)] pb-3">
            <div>
              <h2 className="text-lg font-bold text-[var(--ui-heading)]">{periodReport.title}</h2>
              <p className="text-xs text-[var(--ui-muted)] mt-0.5">
                {periodReport.periodLabel} · {periodReport.totalActiveResidentsNow} active residents · {periodReport.totalBeds} beds total
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-medium">
              {periodReport.reconciliationBalanced ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-[#226B4C] dark:text-[#7AD3A8]" />
                  <span className="text-[#226B4C] dark:text-[#7AD3A8]">Ledger balanced</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-[#B84B46] dark:text-[#F49B96]" />
                  <span className="text-[#B84B46] dark:text-[#F49B96]">
                    Discrepancy: {fmtMoney(periodReport.reconciliationDiscrepancy, cur)}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* 4-column executive summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              label="Expected rental income"
              value={fmtMoney(periodReport.financial.expectedIncome, cur)}
              meta="Scheduled resident dues"
            />
            <StatCard
              label="Total collections"
              value={fmtMoney(periodReport.financial.actualCollections, cur)}
              meta="Rent, damages & holiday stays"
              tone="green"
            />
            <StatCard
              label="Expenses & refunds"
              value={fmtMoney(periodReport.financial.expensesPaid, cur)}
              meta="Paid outflows in period"
              tone={periodReport.financial.expensesPaid > 0 ? 'red' : 'default'}
            />
            <StatCard
              label="Net cash position"
              value={fmtMoney(periodReport.financial.netCashPosition, cur)}
              meta="Collections less outflows"
              tone={periodReport.financial.netCashPosition < 0 ? 'red' : 'green'}
            />
          </div>

          {/* Separate accounting balances & holiday business strip */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 py-4 px-5 bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl text-xs">
            <div>
              <div className="text-[var(--ui-muted)]">Holiday business income</div>
              <div className="font-mono font-semibold text-sm text-[var(--ui-heading)] tabular-nums mt-0.5">
                {fmtMoney(periodReport.holiday.accommodationIncome, cur)}
              </div>
              <div className="text-[11px] text-[var(--ui-muted)]">{periodReport.holiday.totalStays} stay(s)</div>
            </div>
            <div>
              <div className="text-[var(--ui-muted)]">Deposits held (liability)</div>
              <div className="font-mono font-semibold text-sm text-[#8F7030] dark:text-[#F4C46B] tabular-nums mt-0.5">
                {fmtMoney(periodReport.holiday.depositsHeldNow, cur)}
              </div>
              <div className="text-[11px] text-[var(--ui-muted)]">Refundable trust</div>
            </div>
            <div>
              <div className="text-[var(--ui-muted)]">Outstanding rentals</div>
              <div className="font-mono font-semibold text-sm text-[var(--ui-heading)] tabular-nums mt-0.5">
                {fmtMoney(periodReport.financial.outstandingRentalsNow, cur)}
              </div>
              <div className="text-[11px] text-[var(--ui-muted)]">Current balance</div>
            </div>
            <div>
              <div className="text-[var(--ui-muted)]">Advance rent (liability)</div>
              <div className="font-mono font-semibold text-sm text-[var(--ui-accent)] tabular-nums mt-0.5">
                {fmtMoney(periodReport.financial.advanceRentalsNow, cur)}
              </div>
              <div className="text-[11px] text-[var(--ui-muted)]">Unearned credits</div>
            </div>
            <div>
              <div className="text-[var(--ui-muted)]">Unpaid damages</div>
              <div className="font-mono font-semibold text-sm text-[#9A631A] dark:text-[#F4C46B] tabular-nums mt-0.5">
                {fmtMoney(periodReport.financial.damageOutstandingNow, cur)}
              </div>
              <div className="text-[11px] text-[var(--ui-muted)]">Separate from rent</div>
            </div>
          </div>

          {/* All accounts movement table */}
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--ui-border)] flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                All accounts movement (chart of accounts)
              </h3>
              <span className="text-[11px] text-[var(--ui-muted)]">
                Double-entry movements strictly inside selected period
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[640px]">
                <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Code</th>
                    <th className="text-left px-4 py-2.5 font-medium">Account</th>
                    <th className="text-left px-4 py-2.5 font-medium">Type</th>
                    <th className="text-right px-4 py-2.5 font-medium">Lines</th>
                    <th className="text-right px-4 py-2.5 font-medium">Debits</th>
                    <th className="text-right px-4 py-2.5 font-medium">Credits</th>
                    <th className="text-right px-4 py-2.5 font-medium">Net movement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {periodReport.accountMovements.map((a) => (
                    <tr key={a.code} className="hover:bg-[var(--ui-surface-subtle)] transition-colors">
                      <td className="px-4 py-2.5 font-mono font-semibold text-[var(--ui-accent)]">{a.code}</td>
                      <td className="px-4 py-2.5 font-medium text-[var(--ui-ink)]">{a.name}</td>
                      <td className="px-4 py-2.5 text-[var(--ui-muted)]">{a.type}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ui-muted)]">{a.lineCount}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtMoney(a.debit, cur)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtMoney(a.credit, cur)}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--ui-heading)]">
                        {fmtMoney(a.net, cur)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2-col: Payment methods + Administrative updates */}
          <div className="grid lg:grid-cols-2 gap-4 items-stretch">
            <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden flex flex-col">
              <div className="px-5 py-3.5 border-b border-[var(--ui-border)]">
                <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Cash flow by payment method
                </h3>
              </div>
              {periodReport.paymentMethods.length === 0 ? (
                <p className="p-5 text-xs text-[var(--ui-muted)]">No cash movements in this period.</p>
              ) : (
                <div className="overflow-x-auto flex-1">
                  <table className="w-full text-xs">
                    <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                      <tr>
                        <th className="text-left px-4 py-2 font-medium">Method</th>
                        <th className="text-right px-4 py-2 font-medium">Inflows</th>
                        <th className="text-right px-4 py-2 font-medium">Outflows</th>
                        <th className="text-right px-4 py-2 font-medium">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ui-border)]">
                      {periodReport.paymentMethods.map((pm) => (
                        <tr key={pm.method}>
                          <td className="px-4 py-2.5 font-medium text-[var(--ui-ink)]">{pm.method}</td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#226B4C] dark:text-[#7AD3A8]">
                            {fmtMoney(pm.inflowTotal, cur)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#B84B46] dark:text-[#F49B96]">
                            {fmtMoney(pm.outflowTotal, cur)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--ui-heading)]">
                            {fmtMoney(pm.net, cur)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
              <div className="flex items-baseline justify-between">
                <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Administrative & operational activity
                </h3>
                <span className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                  {periodReport.operations.auditEntriesCount} logged event(s)
                </span>
              </div>
              <dl className="divide-y divide-[var(--ui-border)] text-xs">
                {[
                  ['Self-registrations', `${periodReport.operations.registrationsReceived} received · ${periodReport.operations.registrationsApproved} approved · ${periodReport.operations.registrationsPending} awaiting`],
                  ['Admission applications', `${periodReport.operations.applicationsReceived} recorded in period`],
                  ['Change requests', `${periodReport.operations.changeRequestsTotal} in period · ${periodReport.operations.changeRequestsOpen} open`],
                  ['Damage charges posted', `${periodReport.operations.damagesChargedCount} charge(s) · ${fmtMoney(periodReport.operations.damagesChargedAmount, cur)}`],
                  ['Inventory inspections', `${periodReport.operations.inspectionsTotal} submitted · ${periodReport.operations.inspectionsWithIssues} with discrepancies`],
                  ['Maintenance tasks', `${periodReport.operations.maintenanceOpen} active · ${periodReport.operations.maintenanceCompleted} completed`],
                  ['Assets & stock', `${periodReport.operations.assetsCount} assets (${fmtMoney(periodReport.operations.assetsTotalValue, cur)}) · ${periodReport.operations.stockMovementsCount} stock move(s) · ${periodReport.operations.consumablesLowStock} low`],
                  ['Reconciliations & rates', `${periodReport.operations.reconciliationsCount} sign-off(s) · ${periodReport.operations.rateChangesCount} rate update(s)`],
                ].map(([label, val]) => (
                  <div key={label} className="py-2 flex flex-wrap justify-between gap-2">
                    <dt className="text-[var(--ui-muted)]">{label}</dt>
                    <dd className="font-medium text-[var(--ui-heading)] tabular-nums text-right">{val}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          {/* Monthly breakdown inside selected period */}
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--ui-border)]">
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                Monthly resident count & financial summary
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[760px]">
                <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Month</th>
                    <th className="text-right px-4 py-2.5 font-medium">Residents</th>
                    <th className="text-right px-4 py-2.5 font-medium">Move-ins</th>
                    <th className="text-right px-4 py-2.5 font-medium">Departures</th>
                    <th className="text-right px-4 py-2.5 font-medium">Holiday guests</th>
                    <th className="text-right px-4 py-2.5 font-medium">Occupancy</th>
                    <th className="text-right px-4 py-2.5 font-medium">Rent & dmg</th>
                    <th className="text-right px-4 py-2.5 font-medium">Holiday rev.</th>
                    <th className="text-right px-4 py-2.5 font-medium">Expenses</th>
                    <th className="text-right px-4 py-2.5 font-medium">Net cash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {periodReport.monthlyHeadcount.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-6 text-center text-[var(--ui-muted)]">
                        No months fall inside the selected range.
                      </td>
                    </tr>
                  ) : (
                    periodReport.monthlyHeadcount.map((m) => (
                      <tr key={m.ym} className="hover:bg-[var(--ui-surface-subtle)] transition-colors">
                        <td className="px-4 py-2.5 font-medium text-[var(--ui-ink)] whitespace-nowrap">{m.label}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">{m.activeResidents}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ui-muted)]">{m.newMoveIns}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ui-muted)]">{m.departures}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{m.holidayGuests}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{m.occupancyPct}%</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#226B4C] dark:text-[#7AD3A8]">{fmtMoney(m.rentCollected, cur)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtMoney(m.holidayRevenue, cur)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#B84B46] dark:text-[#F49B96]">{fmtMoney(m.expensesPaid, cur)}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--ui-heading)]">{fmtMoney(m.netCash, cur)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Transaction register */}
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--ui-border)] flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                Detailed cash & receipt statement
              </h3>
              <span className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                {periodReport.financial.rows.length} transaction(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[660px]">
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
                  {periodReport.financial.rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[var(--ui-muted)]">
                        No approved cash transactions fall inside this period.
                      </td>
                    </tr>
                  ) : (
                    periodReport.financial.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[var(--ui-surface-subtle)] transition-colors">
                        <td className="px-4 py-2 tabular-nums whitespace-nowrap">{row.date}</td>
                        <td className="px-4 py-2 font-medium text-[var(--ui-ink)]">{row.description}</td>
                        <td className="px-4 py-2 text-[var(--ui-muted)]">{row.category}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums text-[#226B4C] dark:text-[#7AD3A8]">
                          {row.income ? fmtMoney(row.income, cur) : '—'}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums text-[#B84B46] dark:text-[#F49B96]">
                          {row.expense ? fmtMoney(row.expense, cur) : '—'}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums text-[var(--ui-heading)]">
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

      {/* ==================== 2. INDIVIDUAL RESIDENT REPORT ==================== */}
      {section === 'resident' && (
        <div className="space-y-5">
          {/* Selector bar */}
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 flex flex-wrap items-end gap-3 no-print">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[11px] font-medium text-[var(--ui-muted)] mb-1">
                Search resident by name or ID
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--ui-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={residentSearch}
                  onChange={(e) => setResidentSearch(e.target.value)}
                  placeholder="Type name, username, or email..."
                  className={`${inputCls} pl-8 text-xs py-1.5`}
                />
              </div>
            </div>
            <div className="min-w-[220px]">
              <label className="block text-[11px] font-medium text-[var(--ui-muted)] mb-1">
                Resident
              </label>
              <select
                value={effectiveResidentId}
                onChange={(e) => setSelectedResidentId(e.target.value)}
                className={`${inputCls} text-xs py-1.5`}
              >
                {filteredResidents.length === 0 ? (
                  <option value="">No matching resident</option>
                ) : (
                  filteredResidents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.un}){s.former ? ' — Former' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--ui-muted)] mb-1">
                Report scope
              </label>
              <select
                value={resScope}
                onChange={(e) => setResScope(e.target.value as 'all' | 'semester' | 'year')}
                className={`${inputCls} text-xs py-1.5`}
              >
                <option value="all">All semesters & history</option>
                <option value="semester">Specific semester</option>
                <option value="year">Specific year</option>
              </select>
            </div>
            {resScope === 'semester' && (
              <div>
                <label className="block text-[11px] font-medium text-[var(--ui-muted)] mb-1">
                  Semester
                </label>
                <select
                  value={resSid}
                  onChange={(e) => setResSid(Number(e.target.value))}
                  className={`${inputCls} text-xs py-1.5`}
                >
                  {semesters.map((s) => (
                    <option key={s.sid} value={s.sid}>
                      {s.name} ({s.year})
                    </option>
                  ))}
                </select>
              </div>
            )}
            {resScope === 'year' && (
              <div>
                <label className="block text-[11px] font-medium text-[var(--ui-muted)] mb-1">
                  Year
                </label>
                <select
                  value={resYear}
                  onChange={(e) => setResYear(e.target.value)}
                  className={`${inputCls} text-xs py-1.5 tabular-nums`}
                >
                  {years.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {!residentDossier ? (
            <EmptyState
              title="No resident selected"
              description="Add a resident or clear the search filter to generate an individual financial and administrative report."
            />
          ) : (
            <div className="space-y-5">
              {/* Dossier header */}
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-[var(--ui-heading)]">
                      {residentDossier.resident.name}
                    </h2>
                    <p className="text-xs text-[var(--ui-muted)] mt-0.5">
                      {residentDossier.resident.un} · {residentDossier.resident.cat || 'Student'} · {residentDossier.roomName} · {PLAN_LABELS[residentDossier.resident.plan]}
                    </p>
                    <p className="text-xs text-[var(--ui-muted)] mt-0.5">
                      Scope: {residentDossier.scopeLabel} · Phone: {residentDossier.resident.phone || '—'} · Email: {residentDossier.resident.email || '—'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 no-print">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onOpenResident(residentDossier.resident)}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open profile
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        downloadResidentReportCsv(state, residentDossier);
                        notify('Resident report CSV downloaded.', 'success');
                      }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      CSV
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => {
                        downloadResidentReportPdf(state, residentDossier);
                        notify('Resident report PDF downloaded.', 'success');
                      }}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      PDF Report
                    </Button>
                  </div>
                </div>

                {/* Key balances */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4 pt-4 border-t border-[var(--ui-border)] text-xs">
                  <div>
                    <div className="text-[var(--ui-muted)]">Current status</div>
                    <div className="mt-1">
                      <StatusLabel
                        tone={
                          residentDossier.financials.status === 'Paid up' ||
                          residentDossier.financials.status === 'Credit'
                            ? 'green'
                            : residentDossier.financials.status === 'Defaulter'
                              ? 'red'
                              : residentDossier.financials.status === 'Former'
                                ? 'neutral'
                                : 'amber'
                        }
                      >
                        {residentDossier.financials.status}
                      </StatusLabel>
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ui-muted)]">Rental charged</div>
                    <div className="font-mono font-semibold text-sm tabular-nums text-[var(--ui-heading)] mt-0.5">
                      {fmtMoney(residentDossier.financials.totalCharged, cur)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ui-muted)]">Rental received</div>
                    <div className="font-mono font-semibold text-sm tabular-nums text-[#226B4C] dark:text-[#7AD3A8] mt-0.5">
                      {fmtMoney(residentDossier.financials.totalReceived, cur)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ui-muted)]">
                      {residentDossier.financials.creditBalance > 0 ? 'Credit balance' : 'Rental balance due'}
                    </div>
                    <div className="font-mono font-semibold text-sm tabular-nums text-[var(--ui-heading)] mt-0.5">
                      {fmtMoney(
                        residentDossier.financials.creditBalance > 0
                          ? residentDossier.financials.creditBalance
                          : residentDossier.financials.outstandingBalance,
                        cur
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="text-[var(--ui-muted)]">Separate damage owed</div>
                    <div className="font-mono font-semibold text-sm tabular-nums text-[#9A631A] dark:text-[#F4C46B] mt-0.5">
                      {fmtMoney(residentDossier.financials.damageOutstanding, cur)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Semester stay history */}
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-[var(--ui-border)]">
                  <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                    Semester & accommodation history
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[680px]">
                    <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                      <tr>
                        <th className="text-left px-4 py-2 font-medium">Semester</th>
                        <th className="text-left px-4 py-2 font-medium">Year</th>
                        <th className="text-left px-4 py-2 font-medium">Room</th>
                        <th className="text-left px-4 py-2 font-medium">Period</th>
                        <th className="text-right px-4 py-2 font-medium">Agreed rate</th>
                        <th className="text-right px-4 py-2 font-medium">Paid in sem.</th>
                        <th className="text-right px-4 py-2 font-medium">Clearance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ui-border)]">
                      {residentDossier.stayHistory.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-5 text-center text-[var(--ui-muted)]">
                            No stay history entries in this scope.
                          </td>
                        </tr>
                      ) : (
                        residentDossier.stayHistory.map((h) => (
                          <tr key={`${h.semId}-${h.startDate}`}>
                            <td className="px-4 py-2.5 font-medium">{h.semName}</td>
                            <td className="px-4 py-2.5 tabular-nums text-[var(--ui-muted)]">{h.year}</td>
                            <td className="px-4 py-2.5">{h.roomName}</td>
                            <td className="px-4 py-2.5 tabular-nums text-[var(--ui-muted)]">{h.startDate} to {h.endDate}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtMoney(h.rentalRate, cur)}</td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#226B4C] dark:text-[#7AD3A8]">{fmtMoney(h.paidForSemester, cur)}</td>
                            <td className="px-4 py-2.5 text-right">
                              <StatusLabel
                                tone={
                                  h.clearanceStatus === 'Cleared'
                                    ? 'green'
                                    : h.clearanceStatus === 'Outstanding Balance'
                                      ? 'red'
                                      : 'neutral'
                                }
                              >
                                {h.clearanceStatus}
                              </StatusLabel>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Payments & Receipts */}
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-[var(--ui-border)] flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                    Payments & official receipts ({residentDossier.payments.length})
                  </h3>
                  <span className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                    Rent: {fmtMoney(residentDossier.periodRentPaid, cur)} · Advance: {fmtMoney(residentDossier.periodAdvancePaid, cur)} · Damages: {fmtMoney(residentDossier.periodDamagePaid, cur)}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[660px]">
                    <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                      <tr>
                        <th className="text-left px-4 py-2 font-medium">Date</th>
                        <th className="text-left px-4 py-2 font-medium">Receipt</th>
                        <th className="text-left px-4 py-2 font-medium">Type</th>
                        <th className="text-left px-4 py-2 font-medium">Period</th>
                        <th className="text-left px-4 py-2 font-medium">Method / Ref</th>
                        <th className="text-right px-4 py-2 font-medium">Amount</th>
                        <th className="text-right px-4 py-2 font-medium no-print">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ui-border)]">
                      {residentDossier.payments.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-5 text-center text-[var(--ui-muted)]">
                            No payments recorded in this scope.
                          </td>
                        </tr>
                      ) : (
                        residentDossier.payments.map((p) => (
                          <tr key={p.id} className={p.rev ? 'opacity-65' : ''}>
                            <td className="px-4 py-2 tabular-nums whitespace-nowrap">{p.date}</td>
                            <td className="px-4 py-2 font-mono font-semibold text-[var(--ui-accent)]">{p.rc}</td>
                            <td className="px-4 py-2 capitalize">{p.type}{p.rev ? ' (Reversed)' : ''}</td>
                            <td className="px-4 py-2 text-[var(--ui-muted)]">{p.periodLabel}</td>
                            <td className="px-4 py-2 text-[var(--ui-muted)]">{p.method}{p.ref ? ` · ${p.ref}` : ''}</td>
                            <td className="px-4 py-2 text-right font-mono font-semibold tabular-nums">{fmtMoney(p.amt, cur)}</td>
                            <td className="px-4 py-2 text-right no-print">
                              <button
                                type="button"
                                onClick={() => onOpenReceipt(p)}
                                className="text-xs font-medium text-[var(--ui-accent)] hover:underline cursor-pointer"
                              >
                                Receipt
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 2-col: Schedule & Damages */}
              <div className="grid lg:grid-cols-2 gap-4 items-stretch">
                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden flex flex-col">
                  <div className="px-5 py-3 border-b border-[var(--ui-border)]">
                    <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                      Payment plan schedule & timeframes
                    </h3>
                    <p className="text-[11px] text-[var(--ui-muted)] mt-0.5">
                      {residentDossier.lateStatus.timeframeSummary}
                    </p>
                  </div>
                  <div className="overflow-x-auto flex-1">
                    <table className="w-full text-xs">
                      <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                        <tr>
                          <th className="text-left px-4 py-2 font-medium">Due</th>
                          <th className="text-left px-4 py-2 font-medium">Grace ends</th>
                          <th className="text-right px-4 py-2 font-medium">Amount</th>
                          <th className="text-right px-4 py-2 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ui-border)]">
                        {residentDossier.lateStatus.items.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-5 text-center text-[var(--ui-muted)]">
                              No scheduled instalments.
                            </td>
                          </tr>
                        ) : (
                          residentDossier.lateStatus.items.map((it) => (
                            <tr key={`${it.period}-${it.date}`}>
                              <td className="px-4 py-2 tabular-nums whitespace-nowrap">{it.date}</td>
                              <td className="px-4 py-2 tabular-nums text-[var(--ui-muted)] whitespace-nowrap">{it.graceEndDate}</td>
                              <td className="px-4 py-2 text-right font-mono tabular-nums">{fmtMoney(it.amount, cur)}</td>
                              <td className="px-4 py-2 text-right whitespace-nowrap">
                                <StatusLabel
                                  tone={
                                    it.status === 'Paid'
                                      ? 'green'
                                      : it.status === 'Late'
                                        ? 'red'
                                        : it.status === 'Grace period' || it.status === 'Due soon' || it.status === 'Part paid'
                                          ? 'amber'
                                          : 'neutral'
                                  }
                                >
                                  {it.status === 'Late' ? `Late ${it.daysPastGrace}d` : it.status}
                                </StatusLabel>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden flex flex-col">
                  <div className="px-5 py-3 border-b border-[var(--ui-border)] flex items-baseline justify-between">
                    <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                      Damage charges (separate from rent)
                    </h3>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--ui-muted)]">
                      Total: {fmtMoney(residentDossier.periodDamageCharged, cur)}
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--ui-border)] flex-1 text-xs">
                    {residentDossier.damages.length === 0 ? (
                      <p className="px-4 py-5 text-center text-[var(--ui-muted)]">
                        No damage charges recorded in this scope.
                      </p>
                    ) : (
                      residentDossier.damages.map((d) => (
                        <div key={d.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <div className="font-medium text-[var(--ui-ink)]">{d.desc}</div>
                            <div className="text-[11px] text-[var(--ui-muted)]">{d.date} · {d.recordedBy}</div>
                          </div>
                          <span className="font-mono font-semibold tabular-nums">{fmtMoney(d.amt, cur)}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Inspections, Requests, Maintenance & Audit trail */}
              <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Administrative trail & related records
                </h3>
                <div className="grid sm:grid-cols-4 gap-3 text-xs pb-3 border-b border-[var(--ui-border)]">
                  <div>
                    <span className="text-[var(--ui-muted)]">Pending/rejected proofs</span>
                    <div className="font-mono font-semibold text-sm tabular-nums mt-0.5">{residentDossier.pendingPayments.length}</div>
                  </div>
                  <div>
                    <span className="text-[var(--ui-muted)]">Room inspections</span>
                    <div className="font-mono font-semibold text-sm tabular-nums mt-0.5">{residentDossier.inspections.length}</div>
                  </div>
                  <div>
                    <span className="text-[var(--ui-muted)]">Maintenance tasks</span>
                    <div className="font-mono font-semibold text-sm tabular-nums mt-0.5">{residentDossier.maintenanceTasks.length}</div>
                  </div>
                  <div>
                    <span className="text-[var(--ui-muted)]">Change requests</span>
                    <div className="font-mono font-semibold text-sm tabular-nums mt-0.5">{residentDossier.changeRequests.length}</div>
                  </div>
                </div>
                {residentDossier.auditLogs.length === 0 ? (
                  <p className="text-xs text-[var(--ui-muted)]">
                    No matching audit log events recorded for this resident in the selected scope.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--ui-border)] text-xs max-h-64 overflow-y-auto">
                    {residentDossier.auditLogs.map((l, idx) => (
                      <div key={idx} className="py-2 flex flex-wrap justify-between gap-2">
                        <span className="text-[var(--ui-ink)]">{l.m}</span>
                        <span className="text-[var(--ui-muted)] tabular-nums whitespace-nowrap">
                          {l.t.slice(0, 10)} · {l.cat} · {l.actor}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 3. HEADCOUNT & SEMESTER SHIFTS ==================== */}
      {section === 'headcount' && (
        <div className="space-y-6">
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--ui-border)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Semester shifts summary (all semesters & years)
                </h3>
                <p className="text-xs text-[var(--ui-muted)]">
                  Automatically updates whenever a semester is closed and rolled over.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="no-print"
                onClick={() => {
                  exportRowsToCsv(`tncty-semester-shifts-${today()}.csv`, [
                    ['Semester', 'Year', 'Start', 'End', 'Status', 'Residents', 'Cleared', 'With Balance', 'Holiday Stays', 'Rent Collected', 'Damage Collected', 'Holiday Revenue', 'Expenses', 'Net Cash'],
                    ...semesterSummaries.map((s) => [
                      s.name,
                      s.year,
                      s.start,
                      s.end,
                      s.isCurrent ? 'Current' : 'Archived',
                      s.residentCount,
                      s.clearedCount,
                      s.outstandingCount,
                      s.holidayCount,
                      s.rentCollected,
                      s.damageCollected,
                      s.holidayRevenue,
                      s.expensesPaid,
                      s.netCash,
                    ]),
                  ]);
                  notify('Semester shifts summary exported.', 'success');
                }}
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[820px]">
                <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Semester</th>
                    <th className="text-left px-4 py-2.5 font-medium">Year</th>
                    <th className="text-left px-4 py-2.5 font-medium">Dates</th>
                    <th className="text-right px-4 py-2.5 font-medium">Residents</th>
                    <th className="text-right px-4 py-2.5 font-medium">Cleared</th>
                    <th className="text-right px-4 py-2.5 font-medium">Balance due</th>
                    <th className="text-right px-4 py-2.5 font-medium">Holiday stays</th>
                    <th className="text-right px-4 py-2.5 font-medium">Rent & adv.</th>
                    <th className="text-right px-4 py-2.5 font-medium">Holiday rev.</th>
                    <th className="text-right px-4 py-2.5 font-medium">Expenses</th>
                    <th className="text-right px-4 py-2.5 font-medium">Net cash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {semesterSummaries.map((s) => (
                    <tr key={s.sid} className="hover:bg-[var(--ui-surface-subtle)] transition-colors">
                      <td className="px-4 py-2.5 font-medium text-[var(--ui-heading)] whitespace-nowrap">
                        {s.name}
                        <span className="ml-2 text-[11px] font-normal text-[var(--ui-muted)]">
                          {s.isCurrent ? 'Current' : 'Archived'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">{s.year}</td>
                      <td className="px-4 py-2.5 tabular-nums text-[var(--ui-muted)] whitespace-nowrap">{s.start} to {s.end}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">{s.residentCount}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#226B4C] dark:text-[#7AD3A8]">{s.clearedCount}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#B84B46] dark:text-[#F49B96]">{s.outstandingCount}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{s.holidayCount}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtMoney(s.rentCollected, cur)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtMoney(s.holidayRevenue, cur)}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#B84B46] dark:text-[#F49B96]">{fmtMoney(s.expensesPaid, cur)}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--ui-heading)]">{fmtMoney(s.netCash, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--ui-border)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Annual monthly headcount ({headcountYear})
                </h3>
                <p className="text-xs text-[var(--ui-muted)]">
                  Residents and holiday/short-stay guests tracked per calendar month.
                </p>
              </div>
              <div className="flex items-center gap-2 no-print">
                <select
                  value={headcountYear}
                  onChange={(e) => setHeadcountYear(e.target.value)}
                  className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs tabular-nums"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    exportRowsToCsv(`tncty-monthly-headcount-${headcountYear}.csv`, [
                      ['Month', 'Active Residents', 'Move-ins', 'Departures', 'Holiday Guests', 'Occupancy %', 'Rent Collected', 'Holiday Revenue', 'Expenses', 'Net Cash'],
                      ...annualMonthlyHeadcount.map((m) => [
                        m.label,
                        m.activeResidents,
                        m.newMoveIns,
                        m.departures,
                        m.holidayGuests,
                        m.occupancyPct,
                        m.rentCollected,
                        m.holidayRevenue,
                        m.expensesPaid,
                        m.netCash,
                      ]),
                    ]);
                    notify(`Exported ${headcountYear} monthly headcount CSV.`, 'success');
                  }}
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </Button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[720px]">
                <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Month</th>
                    <th className="text-left px-4 py-2.5 font-medium w-44">Occupancy share</th>
                    <th className="text-right px-4 py-2.5 font-medium">Residents</th>
                    <th className="text-right px-4 py-2.5 font-medium">Move-ins</th>
                    <th className="text-right px-4 py-2.5 font-medium">Departures</th>
                    <th className="text-right px-4 py-2.5 font-medium">Holiday guests</th>
                    <th className="text-right px-4 py-2.5 font-medium">Occupancy</th>
                    <th className="text-right px-4 py-2.5 font-medium">Net cash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {annualMonthlyHeadcount.map((m) => {
                    const resW = Math.round((m.activeResidents / maxHeadcount) * 100);
                    const holW = Math.round((m.holidayGuests / maxHeadcount) * 100);
                    return (
                      <tr key={m.ym} className="hover:bg-[var(--ui-surface-subtle)] transition-colors">
                        <td className="px-4 py-2.5 font-medium whitespace-nowrap">{m.label}</td>
                        <td className="px-4 py-2.5">
                          <div className="h-2 w-full rounded bg-[var(--ui-surface-subtle)] overflow-hidden flex">
                            <div
                              className="h-full bg-[var(--ui-accent)]"
                              style={{ width: `${resW}%` }}
                              title={`Residents: ${m.activeResidents}`}
                            />
                            <div
                              className="h-full bg-[var(--ui-secondary)]"
                              style={{ width: `${holW}%` }}
                              title={`Holiday guests: ${m.holidayGuests}`}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">{m.activeResidents}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ui-muted)]">{m.newMoveIns}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[var(--ui-muted)]">{m.departures}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{m.holidayGuests}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{m.occupancyPct}%</td>
                        <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[var(--ui-heading)]">{fmtMoney(m.netCash, cur)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-2.5 border-t border-[var(--ui-border)] flex flex-wrap gap-5 text-[11px] text-[var(--ui-muted)]">
              <span>Solid accent bar = Ordinary residents</span>
              <span>Secondary gold bar = Holiday & short-stay guests</span>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 4. HOLIDAY BUSINESS ==================== */}
      {section === 'holiday' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              label="Total stays in period"
              value={String(periodReport.holiday.totalStays)}
              meta={`${periodReport.holiday.activeStays} active · ${periodReport.holiday.departedStays} departed`}
            />
            <StatCard
              label="Accommodation revenue (4200)"
              value={fmtMoney(periodReport.holiday.accommodationIncome, cur)}
              meta={`Holiday: ${fmtMoney(periodReport.holiday.holidayIncome, cur)}`}
              tone="green"
            />
            <StatCard
              label="Deposits held now (2100)"
              value={fmtMoney(periodReport.holiday.depositsHeldNow, cur)}
              meta="Liability, not income"
              tone="amber"
            />
            <StatCard
              label="Deposit deductions (4100)"
              value={fmtMoney(periodReport.holiday.depositDeductions, cur)}
              meta={`Refunded: ${fmtMoney(periodReport.holiday.depositsRefunded, cur)}`}
            />
          </div>

          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[var(--ui-border)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                  Holiday, supplementary & short-stay register ({periodReport.startDate} to {periodReport.endDate})
                </h3>
                <p className="text-xs text-[var(--ui-muted)]">
                  Supplementary exams: {fmtMoney(periodReport.holiday.supplementaryIncome, cur)} · Short stays: {fmtMoney(periodReport.holiday.shortStayIncome, cur)}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="no-print"
                onClick={() => {
                  exportRowsToCsv(`tncty-holiday-business-${periodReport.startDate}-to-${periodReport.endDate}.csv`, [
                    ['Ref', 'Guest', 'Phone', 'Type', 'Charging', 'Room', 'Arrival', 'Departure', 'Accommodation', 'Deposit', 'Deducted', 'Refunded', 'Method', 'Status'],
                    ...periodReport.holiday.stays.map((h) => [
                      h.ref,
                      h.name,
                      h.phone,
                      h.stayType,
                      h.charging,
                      state.rooms.find((r) => r.id === h.room)?.name || '',
                      h.arr,
                      h.out || h.dep,
                      h.acc || 0,
                      h.depo || 0,
                      h.ded || 0,
                      h.out ? h.refunded ?? Math.max(0, (h.depo || 0) - (h.ded || 0)) : 0,
                      h.method,
                      h.out ? 'Departed' : 'Active',
                    ]),
                  ]);
                  notify('Holiday business CSV exported.', 'success');
                }}
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[780px]">
                <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Ref</th>
                    <th className="text-left px-4 py-2.5 font-medium">Guest</th>
                    <th className="text-left px-4 py-2.5 font-medium">Type</th>
                    <th className="text-left px-4 py-2.5 font-medium">Room</th>
                    <th className="text-left px-4 py-2.5 font-medium">Dates</th>
                    <th className="text-right px-4 py-2.5 font-medium">Accommodation</th>
                    <th className="text-right px-4 py-2.5 font-medium">Deposit</th>
                    <th className="text-right px-4 py-2.5 font-medium">Deducted</th>
                    <th className="text-right px-4 py-2.5 font-medium">Refunded</th>
                    <th className="text-right px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {periodReport.holiday.stays.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-8 text-center text-[var(--ui-muted)]">
                        No holiday or short-stay arrangements fall inside this period.
                      </td>
                    </tr>
                  ) : (
                    periodReport.holiday.stays.map((h) => (
                      <tr key={h.id} className="hover:bg-[var(--ui-surface-subtle)] transition-colors">
                        <td className="px-4 py-2.5 font-mono font-semibold text-[var(--ui-accent)]">{h.ref}</td>
                        <td className="px-4 py-2.5 font-medium">{h.name}</td>
                        <td className="px-4 py-2.5 text-[var(--ui-muted)]">{h.stayType}</td>
                        <td className="px-4 py-2.5">{state.rooms.find((r) => r.id === h.room)?.name || '—'}</td>
                        <td className="px-4 py-2.5 tabular-nums text-[var(--ui-muted)] whitespace-nowrap">{h.arr} to {h.out || h.dep}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtMoney(h.acc || 0, cur)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtMoney(h.depo || 0, cur)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">{fmtMoney(h.ded || 0, cur)}</td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          {fmtMoney(h.out ? h.refunded ?? Math.max(0, (h.depo || 0) - (h.ded || 0)) : 0, cur)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <StatusLabel tone={h.out ? 'neutral' : 'green'}>
                            {h.out ? 'Departed' : 'Active'}
                          </StatusLabel>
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

      {/* ==================== 5. ALL REGISTERS BROWSER ==================== */}
      {section === 'registers' && (
        <div className="space-y-4">
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
              <select
                value={registerKey}
                onChange={(e) => setRegisterKey(e.target.value as RegisterKey)}
                className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ui-heading)]"
              >
                {REGISTER_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-[var(--ui-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={registerQuery}
                  onChange={(e) => setRegisterQuery(e.target.value)}
                  placeholder="Filter rows..."
                  className={`${inputCls} pl-8 text-xs py-1.5`}
                />
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                exportRowsToCsv(
                  `tncty-register-${registerKey}-${today()}.csv`,
                  [activeRegister.columns, ...activeRegister.rows]
                );
                notify(`Exported ${activeRegister.title} CSV.`, 'success');
              }}
            >
              <Download className="w-3.5 h-3.5" />
              Export Register CSV
            </Button>
          </div>

          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[var(--ui-border)] flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                {activeRegister.title}
              </h3>
              <span className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                {activeRegister.rows.length} record(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[700px]">
                <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-b border-[var(--ui-border)]">
                  <tr>
                    {activeRegister.columns.map((col, idx) => (
                      <th
                        key={col}
                        className={`px-4 py-2.5 font-medium whitespace-nowrap ${
                          activeRegister.numericCols?.includes(idx) ? 'text-right' : 'text-left'
                        }`}
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {activeRegister.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={activeRegister.columns.length}
                        className="px-4 py-8 text-center text-[var(--ui-muted)]"
                      >
                        No records found in this register.
                      </td>
                    </tr>
                  ) : (
                    activeRegister.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-[var(--ui-surface-subtle)] transition-colors">
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-4 py-2 ${
                              activeRegister.numericCols?.includes(cIdx)
                                ? 'text-right font-mono tabular-nums whitespace-nowrap'
                                : 'text-left'
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Quiet footer summarizing reconciliation integrity */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ui-muted)] pt-1 border-t border-[var(--ui-border)]">
        <span>
          Read-only view sourced directly from live hostel registers, archives, and double-entry ledger.
        </span>
        <span className="tabular-nums">
          {recon.balanced ? 'Trial balance verified' : 'Check Accounts > Reconciliation'} · {state.journal.length} journal entries · {semesters.length} semester(s)
        </span>
      </div>
    </div>
  );
};

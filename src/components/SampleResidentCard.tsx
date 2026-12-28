import React from 'react';
import { CheckCircle2, Eye, RotateCcw, ShieldCheck } from 'lucide-react';
import { PLAN_SHORT, fmtMoney } from '../lib/constants';
import {
  SAMPLE_SCENARIOS,
  type SampleSandboxSummary,
  type SampleScenario,
} from '../lib/sampleResidentSandbox';
import { Button, StatusLabel } from './ui';

interface SampleResidentCardProps {
  summary: SampleSandboxSummary;
  currency: string;
  onOpenPortal: () => void;
  onChangeScenario: (scenario: SampleScenario) => void;
  onReset: () => void;
  onApprovePending?: () => void;
  compact?: boolean;
}

export const SampleResidentCard: React.FC<SampleResidentCardProps> = ({
  summary,
  currency,
  onOpenPortal,
  onChangeScenario,
  onReset,
  onApprovePending,
  compact = false,
}) => {
  return (
    <div className="rounded-xl border border-dashed border-[var(--ui-secondary)]/70 bg-[var(--ui-surface)] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-[#FCF7EC] dark:bg-[#3A2B12] border border-[#E6D5AE] dark:border-[#6E5322] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#7D5E23] dark:text-[#F4C46B]">
              <ShieldCheck className="w-3 h-3 shrink-0" />
              Sample sandbox
            </span>
            <StatusLabel tone="neutral">{summary.scenarioMeta.shortLabel}</StatusLabel>
          </div>
          <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
            {summary.residentName} ({summary.username})
          </h3>
          <p className="text-xs text-[var(--ui-muted)]">
            {summary.roomName} · {PLAN_SHORT[summary.plan]} · Isolated preview — never affects
            real residents, reports, or accounting.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Choose sample resident scenario"
            value={summary.scenario}
            onChange={(e) => onChangeScenario(e.target.value as SampleScenario)}
            className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs text-[var(--ui-ink)] focus:border-[var(--ui-accent)] focus:outline-none"
          >
            {SAMPLE_SCENARIOS.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.label}
              </option>
            ))}
          </select>
          <Button variant="primary" size="sm" onClick={onOpenPortal}>
            <Eye className="w-3.5 h-3.5" />
            Open sample app
          </Button>
          {summary.pendingPayments > 0 && onApprovePending && (
            <Button variant="secondary" size="sm" onClick={onApprovePending}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Approve sample payment ({summary.pendingPayments})
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onReset} title="Reset sample data">
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </Button>
        </div>
      </div>

      {!compact && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3 py-2">
            <div className="text-[var(--ui-muted)]">Sample rent due</div>
            <div className="font-mono font-semibold text-[var(--ui-heading)] mt-0.5 tabular-nums">
              {fmtMoney(summary.rentalBalance, currency)}
            </div>
          </div>
          <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3 py-2">
            <div className="text-[var(--ui-muted)]">Damage due</div>
            <div className="font-mono font-semibold text-[var(--ui-heading)] mt-0.5 tabular-nums">
              {fmtMoney(summary.damageOutstanding, currency)}
            </div>
          </div>
          <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3 py-2">
            <div className="text-[var(--ui-muted)]">Overdue alerts</div>
            <div
              className={`font-semibold mt-0.5 ${
                summary.overdueCount > 0
                  ? 'text-[#A23B36] dark:text-[#F49B96]'
                  : 'text-[#226B4C] dark:text-[#7AD3A8]'
              }`}
            >
              {summary.overdueCount > 0 ? `${summary.overdueCount} overdue` : 'None'}
            </div>
          </div>
          <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3 py-2">
            <div className="text-[var(--ui-muted)]">Sandbox queue</div>
            <div className="font-semibold text-[var(--ui-heading)] mt-0.5">
              {summary.pendingPayments} pay · {summary.openRequests} req
              {summary.hasNotice ? ' · Notice' : ''}
            </div>
          </div>
        </div>
      )}

      {summary.lastAction && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ui-divider)] text-xs text-[var(--ui-muted)]">
          <span className="truncate">
            <strong className="text-[var(--ui-heading)]">Latest sample update:</strong>{' '}
            {summary.lastAction}
          </span>
          {summary.unreadNotifications > 0 && (
            <span className="font-medium text-[#A23B36] dark:text-[#F49B96] shrink-0">
              {summary.unreadNotifications} unread alert
              {summary.unreadNotifications > 1 ? 's' : ''}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

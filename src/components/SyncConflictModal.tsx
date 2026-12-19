import React, { useState } from 'react';
import { AlertTriangle, CloudDownload, UploadCloud } from 'lucide-react';
import type { SyncConflict } from '../types';
import { Button, Modal, StatusLabel } from './ui';

interface SyncConflictModalProps {
  conflicts: SyncConflict[];
  onUseCloud: (conflict: SyncConflict) => Promise<void>;
  onKeepLocal: (conflict: SyncConflict) => Promise<void>;
  onDismiss?: () => void;
}

function summarizeDiff(
  localData: Record<string, unknown> | null,
  remoteData: Record<string, unknown> | null
): Array<{ field: string; localVal: string; remoteVal: string }> {
  const skip = new Set(['updatedAt', 'idimg', 'ownerUid', 'ownerEmail']);
  const keys = new Set<string>([
    ...Object.keys(localData || {}),
    ...Object.keys(remoteData || {}),
  ]);
  const rows: Array<{ field: string; localVal: string; remoteVal: string }> = [];
  for (const k of keys) {
    if (skip.has(k)) continue;
    const lv = localData ? localData[k] : undefined;
    const rv = remoteData ? remoteData[k] : undefined;
    if (JSON.stringify(lv) === JSON.stringify(rv)) continue;
    // If localData is a partial patch, skip fields not included in the patch unless remote changed
    if (localData && !(k in localData) && !remoteData) continue;
    const fmt = (v: unknown): string => {
      if (v === undefined) return '(unchanged / unset)';
      if (k === 'pin' || k === 'factor3Hash' || k === 'totpSecret') {
        return '•••••••• (encrypted)';
      }
      if (typeof v === 'string') return v.length > 80 ? `${v.slice(0, 77)}...` : v;
      if (typeof v === 'number' || typeof v === 'boolean') return String(v);
      return JSON.stringify(v).slice(0, 90);
    };
    rows.push({
      field: k,
      localVal: localData ? fmt(lv) : '(deleted)',
      remoteVal: remoteData ? fmt(rv) : '(deleted on cloud)',
    });
    if (rows.length >= 8) break;
  }
  return rows;
}

export const SyncConflictModal: React.FC<SyncConflictModalProps> = ({
  conflicts,
  onUseCloud,
  onKeepLocal,
  onDismiss,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const current = conflicts[0];
  if (!current) return null;

  const diffRows = summarizeDiff(current.localData, current.remoteData);

  return (
    <Modal
      open={Boolean(current)}
      onClose={onDismiss || (() => {})}
      title="Cloud sync conflict detected"
      subtitle="Another device updated this record since your last sync. Choose which version to keep."
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-3.5 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#9A631A] dark:text-[#F4C46B] shrink-0 mt-0.5" />
          <div className="text-xs text-[#6B4F1B] dark:text-[#F0D59A] space-y-1">
            <div className="font-semibold text-sm text-[var(--ui-heading)] flex flex-wrap items-center gap-2">
              <span>{current.label}</span>
              <StatusLabel tone="amber">
                {conflicts.length} conflict{conflicts.length > 1 ? 's' : ''} remaining
              </StatusLabel>
            </div>
            <p>
              To protect data and accounting integrity, your change was paused before
              overwriting cloud records.
            </p>
          </div>
        </div>

        {diffRows.length > 0 && (
          <div className="rounded-lg border border-[var(--ui-border)] overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)]">
                <tr>
                  <th className="text-left px-3 py-2 font-medium">Field</th>
                  <th className="text-left px-3 py-2 font-medium">This device</th>
                  <th className="text-left px-3 py-2 font-medium">Cloud (other device)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ui-divider)]">
                {diffRows.map((row) => (
                  <tr key={row.field}>
                    <td className="px-3 py-2 font-mono text-[11px] text-[var(--ui-heading)] font-semibold">
                      {row.field}
                    </td>
                    <td className="px-3 py-2 text-[var(--ui-ink)] break-words">{row.localVal}</td>
                    <td className="px-3 py-2 text-[var(--ui-accent)] break-words">{row.remoteVal}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
          {onDismiss && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busyId !== null}
              onClick={onDismiss}
            >
              Decide later
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={busyId !== null}
            onClick={async () => {
              setBusyId(current.id);
              try {
                await onUseCloud(current);
              } finally {
                setBusyId(null);
              }
            }}
          >
            <CloudDownload className="w-3.5 h-3.5" />
            Use cloud version
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={busyId !== null}
            onClick={async () => {
              setBusyId(current.id);
              try {
                await onKeepLocal(current);
              } finally {
                setBusyId(null);
              }
            }}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            Keep my device version
          </Button>
        </div>
      </div>
    </Modal>
  );
};

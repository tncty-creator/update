import React, { useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Wrench,
  Camera,
  CheckCircle2,
  Plus,
} from 'lucide-react';
import { today, uid } from '../lib/constants';
import {
  buildBlankInspectionItems,
  compressPhotoFile,
  getTemplateForRoom,
} from '../lib/inventory';
import type {
  HostelState,
  InspectionDeclaration,
  InspectionItemRecord,
  MaintenancePriority,
  Resident,
  SyncOutcome,
} from '../types';
import { Button, EmptyState, Field, Modal, StatusLabel, inputCls } from './ui';

export const ResidentInventoryView: React.FC<{
  state: HostelState;
  resident: Resident;
  runSyncedMutation: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ state, resident, runSyncedMutation, notify }) => {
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

  const myMaintenance = useMemo(
    () =>
      (state.maintenanceTasks || [])
        .filter((t) => t.sid === resident.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.maintenanceTasks, resident.id]
  );

  // Active Checklist Form
  const [checklistType, setChecklistType] = useState<'check_in' | 'check_out' | null>(null);
  const [items, setItems] = useState<InspectionItemRecord[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [summaryNote, setSummaryNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkError, setCheckError] = useState('');

  // Maintenance Submission Modal
  const [maintOpen, setMaintOpen] = useState(false);
  const [mTitle, setMTitle] = useState('');
  const [mCat, setMCat] = useState('Room Fittings & Furniture');
  const [mPrio, setMPrio] = useState<MaintenancePriority>('Medium');
  const [mDesc, setMDesc] = useState('');

  const startChecklist = (type: 'check_in' | 'check_out') => {
    // STRICT RULE (§16): Every item MUST start as 'Unchecked', never pre-marked satisfactory.
    setItems(buildBlankInspectionItems(templateInfo.items));
    setConfirmed(false);
    setSummaryNote('');
    setCheckError('');
    setChecklistType(type);
  };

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

  const handleSubmitInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checklistType || submitting) return;
    setCheckError('');

    const unchecked = items.filter((it) => it.declaration === 'Unchecked');
    if (unchecked.length > 0) {
      setCheckError(
        `Select a condition for every item (${unchecked.length} item(s) still Unchecked).`
      );
      return;
    }
    if (!confirmed) {
      setCheckError('Tick the confirmation checkbox to verify your inspection before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const outcome = await runSyncedMutation((d) => {
        if (!d.inventoryInspections) d.inventoryInspections = [];
        d.inventoryInspections.unshift({
          id: `insp_${uid()}`,
          type: checklistType,
          sid: resident.id,
          ownerUid: resident.ownerUid,
          ownerEmail: resident.email?.toLowerCase(),
          roomId: resident.room,
          semId: d.cfg.sid,
          templateId: templateInfo.templateId,
          residentConfirmed: true,
          submittedAt: nowIso,
          status: 'Submitted',
          items,
          summaryNote: summaryNote.trim() || undefined,
        });
        d.log.push({
          t: nowIso,
          m: `Resident submitted ${checklistType.replace('_', '-')} inventory inspection (${resident.name} · ${room?.name || resident.room})`,
          actor: resident.name,
          cat: 'Room',
        });
      });

      if (outcome.localOk) {
        setChecklistType(null);
        notify(
          outcome.cloudStatus === 'synced'
            ? 'Room inspection submitted and synced to administrator.'
            : outcome.message,
          outcome.cloudStatus === 'synced' ? 'success' : 'info'
        );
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
          roomId: resident.room,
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

  return (
    <div className="space-y-6 animate-view-in">
      {/* Room Inventory Inspection Actions */}
      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Room inventory inspection · {room ? room.name : resident.room}
            </h3>
            <p className="text-xs text-[var(--ui-muted)]">
              Inspect every item independently at Check-In and Check-Out. No item is pre-marked satisfactory.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={() => startChecklist('check_in')}>
              <ClipboardCheck className="w-3.5 h-3.5" /> Start Check-In Inspection
            </Button>
            <Button variant="secondary" size="sm" onClick={() => startChecklist('check_out')}>
              <ClipboardCheck className="w-3.5 h-3.5" /> Start Check-Out Inspection
            </Button>
          </div>
        </div>

        {/* Active Checklist Form */}
        {checklistType && (
          <form
            onSubmit={handleSubmitInspection}
            className="mt-4 pt-4 border-t border-[var(--ui-border)] space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[var(--ui-heading)]">
                {checklistType === 'check_in' ? 'Check-In' : 'Check-Out'} Checklist (
                {items.filter((i) => i.declaration !== 'Unchecked').length}/{items.length}{' '}
                checked)
              </div>
              <Button variant="ghost" size="sm" onClick={() => setChecklistType(null)}>
                Cancel
              </Button>
            </div>

            <div className="divide-y divide-[var(--ui-border)]">
              {items.map((item, idx) => (
                <div key={item.itemId} className="py-3 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-sm text-[var(--ui-heading)]">
                        {item.itemName}
                      </span>{' '}
                      <span className="text-[var(--ui-muted)]">
                        (Expected ×{item.expectedQty} · {item.expectedCondition})
                      </span>
                    </div>
                    <select
                      value={item.declaration}
                      onChange={(e) =>
                        updateItemDecl(idx, e.target.value as InspectionDeclaration)
                      }
                      className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs font-medium"
                    >
                      <option value="Unchecked">-- Select condition --</option>
                      <option value="Present and satisfactory">Present and satisfactory</option>
                      <option value="Present but damaged">Present but damaged</option>
                      <option value="Missing">Missing</option>
                      <option value="Not applicable">Not applicable</option>
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={item.comment || ''}
                      onChange={(e) => updateItemField(idx, { comment: e.target.value })}
                      placeholder="Optional comment or discrepancy detail"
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

            <Field label="Additional notes / summary (optional)">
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
                I confirm that I have personally inspected each room item above and my declarations accurately reflect the condition of my room.
              </span>
            </label>

            {checkError && (
              <div className="rounded-lg bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96] text-xs px-3 py-2">
                {checkError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setChecklistType(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={submitting}>
                <CheckCircle2 className="w-3.5 h-3.5" />
                {submitting ? 'Submitting...' : 'Confirm & submit inspection'}
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* Past Submitted Inspections */}
      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
          My submitted inspections ({myInspections.length})
        </h3>
        {myInspections.length === 0 ? (
          <EmptyState
            title="No inspections submitted yet"
            description="Complete a Check-In Inspection when moving into your room to record its baseline condition."
          />
        ) : (
          <div className="divide-y divide-[var(--ui-border)] text-xs">
            {myInspections.map((insp) => {
              const issues = insp.items.filter(
                (i) => i.declaration === 'Present but damaged' || i.declaration === 'Missing'
              );
              return (
                <div key={insp.id} className="py-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-[var(--ui-heading)]">
                        {insp.type === 'check_out' ? 'Check-Out Inspection' : 'Check-In Inspection'}
                      </span>
                      <StatusLabel tone={insp.status === 'Resolved' ? 'green' : 'teal'}>
                        {insp.status}
                      </StatusLabel>
                    </div>
                    <span className="text-[var(--ui-muted)]">{insp.submittedAt.slice(0, 10)}</span>
                  </div>
                  {issues.length > 0 && (
                    <div className="space-y-1 pl-2 border-l-2 border-[var(--ui-accent)]">
                      {issues.map((it) => (
                        <div key={it.itemId} className="text-[var(--ui-muted)]">
                          <b>{it.itemName}</b>: {it.declaration}
                          {it.reviewAction ? ` → Admin: ${it.reviewAction}` : ''}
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

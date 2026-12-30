import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertOctagon,
  Check,
  Clock,
  Copy,
  Download,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { today } from '../lib/constants';
import {
  VISITOR_PASS_CATEGORIES,
  VISITOR_RELATIONSHIPS,
  buildVisitorPassWhatsAppUrl,
  buildVisitorQrPayload,
  computeEffectivePassStatus,
  fetchVisitorPassesForResident,
  formatGateTime,
  formatVisitDuration,
  generateVisitorPassCode,
  getPassOverstayInfo,
  passIdFromCode,
  revokeVisitorPassCloud,
  saveVisitorPassCloud,
} from '../lib/visitorPass';
import type {
  HostelState,
  Resident,
  VisitorPass,
  VisitorPassCategory,
  VisitorPassStatus,
} from '../types';
import { Button, EmptyState, Field, Modal, StatusLabel, inputCls } from './ui';

interface VisitorPassesViewProps {
  state: HostelState;
  resident: Resident;
  cloudLinked: boolean;
  cloudUid?: string | null;
  cloudEmail?: string | null;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

function statusTone(status: VisitorPassStatus): 'green' | 'amber' | 'red' | 'neutral' | 'teal' {
  switch (status) {
    case 'Active':
      return 'teal';
    case 'Checked In':
      return 'amber';
    case 'Used':
      return 'neutral';
    case 'Revoked':
    case 'Expired':
      return 'red';
  }
}

export const VisitorPassesView: React.FC<VisitorPassesViewProps> = ({
  state,
  resident,
  cloudLinked,
  cloudUid,
  cloudEmail,
  updateState,
  notify,
}) => {
  const [passes, setPasses] = useState<VisitorPass[]>(() =>
    (state.visitorPasses || [])
      .filter((p) => p.sid === resident.id)
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
  );
  const [loading, setLoading] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Create form state
  const [visitorName, setVisitorName] = useState('');
  const [visitorCategory, setVisitorCategory] = useState<VisitorPassCategory>('Male Visitor');
  const [relationshipPreset, setRelationshipPreset] = useState<string>('Friend');
  const [customRelationship, setCustomRelationship] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [purpose, setPurpose] = useState('');
  const [validDate, setValidDate] = useState(today());
  const curfewTime = state.cfg.visitorCurfewTime || '21:00';
  const maxDurationHours = state.cfg.visitorMaxDurationHours ?? 4;
  const [validFrom, setValidFrom] = useState('08:00');
  const [validUntil, setValidUntil] = useState(curfewTime);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    const t = window.setInterval(() => setNowTick(new Date()), 30000);
    return () => window.clearInterval(t);
  }, []);

  // Active QR modal
  const [activePass, setActivePass] = useState<VisitorPass | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const roomName = useMemo(
    () => state.rooms.find((r) => r.id === resident.room)?.name || '',
    [state.rooms, resident.room]
  );

  const refreshPasses = useCallback(async () => {
    if (!cloudLinked) {
      setPasses(
        (state.visitorPasses || [])
          .filter((p) => p.sid === resident.id)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      );
      return;
    }
    setLoading(true);
    try {
      const list = await fetchVisitorPassesForResident({
        ownerUid: cloudUid || resident.ownerUid,
        ownerEmail: cloudEmail || resident.email,
      });
      setPasses(list);
      updateState((d) => {
        const others = (d.visitorPasses || []).filter((p) => p.sid !== resident.id);
        d.visitorPasses = [...list, ...others];
      });
    } finally {
      setLoading(false);
    }
  }, [cloudLinked, cloudUid, cloudEmail, resident.id, resident.ownerUid, resident.email, state.visitorPasses, updateState]);

  useEffect(() => {
    void refreshPasses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudLinked, resident.id]);

  // Generate QR PNG whenever a pass modal is opened
  useEffect(() => {
    if (!activePass) {
      setQrDataUrl('');
      return;
    }
    let mounted = true;
    const payload = buildVisitorQrPayload(activePass.code);
    QRCode.toDataURL(payload, {
      width: 480,
      margin: 2,
      color: {
        dark: '#0D3331',
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'H',
    })
      .then((url) => {
        if (mounted) setQrDataUrl(url);
      })
      .catch(() => {
        if (mounted) setQrDataUrl('');
      });
    return () => {
      mounted = false;
    };
  }, [activePass]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = visitorName.trim();
    if (cleanName.length < 2) {
      notify('Enter the visitor’s full name.', 'error');
      return;
    }
    if (!validDate) {
      notify('Choose a valid date for this gate pass.', 'error');
      return;
    }
    if (validFrom && validUntil && validFrom >= validUntil) {
      notify('End time must be after start time.', 'error');
      return;
    }

    const cleanRelationship = (
      relationshipPreset === 'Other' ? customRelationship : relationshipPreset
    ).trim();
    if (!cleanRelationship) {
      notify('Specify the visitor’s relationship to you.', 'error');
      return;
    }

    setSaving(true);
    try {
      const code = generateVisitorPassCode();
      const nowIso = new Date().toISOString();
      const ownerUid = cloudUid || resident.ownerUid;
      const ownerEmail = (cloudEmail || resident.email || '').trim().toLowerCase() || undefined;
      const pass: VisitorPass = {
        id: passIdFromCode(code),
        code,
        sid: resident.id,
        ...(ownerUid ? { ownerUid } : {}),
        ...(ownerEmail ? { ownerEmail } : {}),
        hostName: resident.name,
        ...(resident.un ? { hostCode: resident.un } : {}),
        ...(roomName ? { hostRoom: roomName } : {}),
        visitorName: cleanName.slice(0, 140),
        visitorCategory,
        visitorRelationship: cleanRelationship.slice(0, 60),
        ...(visitorPhone.trim() ? { visitorPhone: visitorPhone.trim().slice(0, 32) } : {}),
        ...(purpose.trim() ? { purpose: purpose.trim().slice(0, 240) } : {}),
        validDate,
        ...(validFrom ? { validFrom } : {}),
        ...(validUntil ? { validUntil } : {}),
        status: 'Active',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const saved = cloudLinked ? await saveVisitorPassCloud(pass) : pass;
      setPasses((prev) => [saved, ...prev]);
      updateState((d) => {
        if (!Array.isArray(d.visitorPasses)) d.visitorPasses = [];
        d.visitorPasses = [saved, ...d.visitorPasses.filter((p) => p.id !== saved.id)];
      });
      setCreateOpen(false);
      setVisitorName('');
      setRelationshipPreset('Friend');
      setCustomRelationship('');
      setVisitorPhone('');
      setPurpose('');
      setValidDate(today());
      setActivePass(saved);
      notify(
        cloudLinked
          ? `One-off gate pass ${saved.code} created.`
          : `Gate pass ${saved.code} created locally on this device.`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create visitor pass.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (pass: VisitorPass) => {
    try {
      const updated: VisitorPass = cloudLinked
        ? await revokeVisitorPassCloud(pass)
        : {
            ...pass,
            status: 'Revoked',
            revokedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
      setPasses((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      updateState((d) => {
        d.visitorPasses = (d.visitorPasses || []).map((p) =>
          p.id === updated.id ? updated : p
        );
      });
      if (activePass?.id === updated.id) setActivePass(updated);
      notify(`Pass ${pass.code} revoked and can no longer be used.`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not revoke pass.', 'error');
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      notify('Pass code copied.', 'success');
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      notify('Please copy the code manually.', 'info');
    }
  };

  const downloadQrCard = () => {
    if (!activePass || !qrDataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1020;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = '#0F3B38';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(40, 40, 640, 940, 28);
      ctx.fill();

      ctx.fillStyle = '#0F3B38';
      ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.cfg.name || 'TNCTY Hostel', 360, 106);

      ctx.fillStyle = '#8F7030';
      ctx.font = '600 18px system-ui, -apple-system, sans-serif';
      ctx.fillText('ONE-OFF VISITOR GATE PASS', 360, 140);

      ctx.drawImage(img, 175, 168, 370, 370);

      ctx.fillStyle = '#0F3B38';
      ctx.font = 'bold 46px ui-monospace, monospace';
      ctx.fillText(activePass.code, 360, 600);

      ctx.fillStyle = '#1E293B';
      ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${activePass.visitorName} · ${activePass.visitorCategory}`, 360, 648);

      if (activePass.visitorRelationship) {
        ctx.fillStyle = '#0F3B38';
        ctx.font = '600 20px system-ui, -apple-system, sans-serif';
        ctx.fillText(`Relationship: ${activePass.visitorRelationship}`, 360, 684);
      }

      // Responsible resident box
      ctx.fillStyle = '#F2F6F5';
      ctx.beginPath();
      ctx.roundRect(80, 708, 560, 96, 16);
      ctx.fill();

      ctx.fillStyle = '#64748B';
      ctx.font = '600 14px system-ui, -apple-system, sans-serif';
      ctx.fillText('RESPONSIBLE RESIDENT', 360, 738);

      ctx.fillStyle = '#0F3B38';
      ctx.font = 'bold 21px system-ui, -apple-system, sans-serif';
      const hostLabel = `${activePass.hostName}${activePass.hostCode ? ` (${activePass.hostCode})` : ''}`;
      ctx.fillText(hostLabel, 360, 768);

      ctx.fillStyle = '#475569';
      ctx.font = '17px system-ui, -apple-system, sans-serif';
      ctx.fillText(activePass.hostRoom ? `Room ${activePass.hostRoom}` : 'Room not assigned', 360, 792);

      ctx.fillStyle = '#475569';
      ctx.font = '19px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `Valid: ${activePass.validDate}${activePass.validFrom || activePass.validUntil ? ` · ${activePass.validFrom || '00:00'}–${activePass.validUntil || '23:59'}` : ''}`,
        360,
        844
      );

      if (activePass.checkInAt) {
        ctx.fillStyle = '#0F3B38';
        ctx.font = '16px system-ui, -apple-system, sans-serif';
        ctx.fillText(
          `In: ${formatGateTime(activePass.checkInAt)}${activePass.checkOutAt ? ` · Out: ${formatGateTime(activePass.checkOutAt)}` : ''}`,
          360,
          878
        );
      }

      ctx.fillStyle = '#B84B46';
      ctx.font = '600 16px system-ui, -apple-system, sans-serif';
      ctx.fillText('Single use only: 1 entry and 1 exit recorded at the gate.', 360, 926);

      const link = document.createElement('a');
      link.download = `tncty-gate-pass-${activePass.code}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    img.src = qrDataUrl;
  };

  const activeList = passes.filter((p) => {
    const eff = computeEffectivePassStatus(p);
    return eff === 'Active' || eff === 'Checked In';
  });
  const historyList = passes.filter((p) => {
    const eff = computeEffectivePassStatus(p);
    return eff !== 'Active' && eff !== 'Checked In';
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-[var(--ui-heading)]">
            One-Off Visitor Gate Pass
          </h2>
          <p className="text-xs text-[var(--ui-muted)] mt-0.5 max-w-xl">
            Generate a single-use QR pass for a visitor (such as a male visitor, parent, delivery, or technician). Security checks the code once on entry and once on exit — after that it expires permanently. Curfew is {curfewTime} (max visit {maxDurationHours}h).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {cloudLinked && (
            <Button variant="secondary" size="sm" onClick={() => void refreshPasses()} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" />
            New visitor pass
          </Button>
        </div>
      </div>

      {/* Active & Currently Inside */}
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)]">
          Active &amp; inside hostel ({activeList.length})
        </h3>
        {activeList.length === 0 ? (
          <div className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)]">
            <EmptyState
              title="No active visitor passes"
              description="Tap New visitor pass to create a one-off QR code before your guest arrives at the gate."
              action={
                <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                  <QrCode className="w-4 h-4" />
                  Create gate pass
                </Button>
              }
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeList.map((pass) => {
              const eff = computeEffectivePassStatus(pass);
              const overstay =
                pass.status === 'Checked In'
                  ? getPassOverstayInfo(pass, curfewTime, maxDurationHours, nowTick)
                  : null;
              return (
                <div
                  key={pass.id}
                  className={`rounded-2xl bg-[var(--ui-surface)] border p-5 space-y-4 ${
                    overstay?.isOverstayed
                      ? 'border-red-500 ring-2 ring-red-500/50 bg-red-50/70 dark:bg-red-950/40'
                      : 'border-[var(--ui-border)]'
                  }`}
                >
                  {overstay?.isOverstayed && (
                    <div className="rounded-xl bg-red-600 text-white px-3.5 py-2.5 text-xs font-bold flex items-start gap-2 animate-pulse">
                      <AlertOctagon className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        CURFEW OVERSTAY (+{overstay.minutesOverdue}m): Please escort {pass.visitorName} to the gate for exit check-out immediately.
                      </span>
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="font-mono text-sm font-bold text-[var(--ui-heading)] tracking-wider">
                        {pass.code}
                      </div>
                      <div className="text-base font-semibold text-[var(--ui-heading)] truncate">
                        {pass.visitorName}
                      </div>
                      <div className="text-xs text-[var(--ui-muted)]">
                        {pass.visitorCategory}
                        {pass.visitorRelationship ? ` · ${pass.visitorRelationship}` : ''}
                        {pass.purpose ? ` · ${pass.purpose}` : ''}
                      </div>
                      <div className="text-[11px] text-[var(--ui-muted)]">
                        Responsible: <span className="font-medium text-[var(--ui-heading)]">{pass.hostName}</span>
                        {pass.hostRoom ? ` · Room ${pass.hostRoom}` : ''}
                      </div>
                    </div>
                    <StatusLabel tone={overstay?.isOverstayed ? 'red' : statusTone(eff)}>
                      {overstay?.isOverstayed
                        ? 'Overstayed'
                        : eff === 'Checked In'
                          ? 'Inside hostel'
                          : eff}
                    </StatusLabel>
                  </div>

                  <div className="text-xs text-[var(--ui-muted)] flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-[var(--ui-border)] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {pass.validDate}
                      {pass.validFrom || pass.validUntil
                        ? ` · ${pass.validFrom || '00:00'}–${pass.validUntil || '23:59'}`
                        : ''}
                    </span>
                    {pass.checkInAt && (
                      <span>
                        In: {formatGateTime(pass.checkInAt)} ({formatVisitDuration(pass.checkInAt, pass.checkOutAt)})
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="primary" size="sm" onClick={() => setActivePass(pass)}>
                      <QrCode className="w-3.5 h-3.5" />
                      View QR
                    </Button>
                    <a
                      href={buildVisitorPassWhatsAppUrl(
                        pass,
                        state.cfg.name,
                        state.cfg.cc || '265'
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] text-[var(--ui-heading)] hover:bg-[var(--ui-surface)] transition-colors"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-[#287B58]" />
                      WhatsApp
                    </a>
                    {eff === 'Active' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleRevoke(pass)}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#B84B46]" />
                        Revoke
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Past / Used / Revoked History */}
      {historyList.length > 0 && (
        <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[var(--ui-border)]">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)]">
              Past &amp; used passes ({historyList.length})
            </h3>
          </div>
          <div className="divide-y divide-[var(--ui-border)]">
            {historyList.map((pass) => {
              const eff = computeEffectivePassStatus(pass);
              return (
                <div
                  key={pass.id}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold text-[var(--ui-heading)]">
                      {pass.visitorName}{' '}
                      <span className="font-mono font-normal text-[var(--ui-muted)]">
                        · {pass.code}
                      </span>
                    </div>
                    <div className="text-[var(--ui-muted)] tabular-nums">
                      {pass.visitorCategory}
                      {pass.visitorRelationship ? ` · ${pass.visitorRelationship}` : ''} · {pass.validDate}
                      {pass.checkInAt ? ` · In ${formatGateTime(pass.checkInAt)}` : ''}
                      {pass.checkOutAt ? ` · Out ${formatGateTime(pass.checkOutAt)}` : ''}
                      {pass.checkInAt && pass.checkOutAt
                        ? ` (${formatVisitDuration(pass.checkInAt, pass.checkOutAt)})`
                        : ''}
                    </div>
                    {(pass.checkInByName || pass.checkOutByName) && (
                      <div className="text-[11px] text-[var(--ui-muted)]">
                        Gate staff: {pass.checkInByName ? `In ${pass.checkInByName}` : ''}
                        {pass.checkInByName && pass.checkOutByName ? ' · ' : ''}
                        {pass.checkOutByName ? `Out ${pass.checkOutByName}` : ''}
                      </div>
                    )}
                  </div>
                  <StatusLabel tone={statusTone(eff)}>{eff}</StatusLabel>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Create Pass Modal */}
      <Modal
        open={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        title="Create one-off visitor gate pass"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label="Visitor full name *">
            <input
              required
              value={visitorName}
              onChange={(e) => setVisitorName(e.target.value)}
              placeholder="e.g. Chifundo Banda"
              maxLength={140}
              className={inputCls}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Visitor type *">
              <select
                value={visitorCategory}
                onChange={(e) => setVisitorCategory(e.target.value as VisitorPassCategory)}
                className={inputCls}
              >
                {VISITOR_PASS_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Relationship to you *">
              <select
                value={relationshipPreset}
                onChange={(e) => setRelationshipPreset(e.target.value)}
                className={inputCls}
              >
                {VISITOR_RELATIONSHIPS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {relationshipPreset === 'Other' && (
            <Field label="Specify relationship *">
              <input
                required
                value={customRelationship}
                onChange={(e) => setCustomRelationship(e.target.value)}
                placeholder="e.g. Mentor, Uncle, Church Member"
                maxLength={60}
                className={inputCls}
              />
            </Field>
          )}
          <Field label="Visitor WhatsApp / phone">
            <input
              value={visitorPhone}
              onChange={(e) => setVisitorPhone(e.target.value)}
              placeholder="Optional"
              maxLength={32}
              className={inputCls}
            />
          </Field>
          <Field label="Purpose / note for guard (optional)">
            <input
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              placeholder="e.g. Dropping off notes, family visit"
              maxLength={240}
              className={inputCls}
            />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Valid date *">
              <input
                type="date"
                required
                value={validDate}
                onChange={(e) => setValidDate(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="From">
              <input
                type="time"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Until">
              <input
                type="time"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className={inputCls}
              />
            </Field>
          </div>
          <p className="text-xs text-[var(--ui-muted)] flex items-start gap-2 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3">
            <ShieldAlert className="w-4 h-4 text-[var(--ui-accent)] shrink-0 mt-0.5" />
            <span>
              This QR code allows <strong>one entry and one exit</strong> only. Once the guard checks your visitor out, the code can never be reused.
            </span>
          </p>
          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button variant="secondary" type="button" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" disabled={saving}>
              {saving ? 'Generating...' : 'Generate QR pass'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* QR Pass View / Share Modal */}
      <Modal
        open={Boolean(activePass)}
        onClose={() => setActivePass(null)}
        title="One-Off Gate Pass QR"
        maxWidth="max-w-sm"
      >
        {activePass && (() => {
          const eff = computeEffectivePassStatus(activePass);
          return (
            <div className="space-y-4 text-center">
              <div className="bg-white rounded-2xl p-4 border border-[var(--ui-border)] inline-block mx-auto">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR pass ${activePass.code}`}
                    className="w-56 h-56 mx-auto"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-500">
                    Generating QR code...
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-center gap-2">
                  <span className="font-mono text-2xl font-bold tracking-widest text-[var(--ui-heading)]">
                    {activePass.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyCode(activePass.code)}
                    aria-label="Copy pass code"
                    className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)] cursor-pointer"
                  >
                    {copiedCode ? (
                      <Check className="w-4 h-4 text-[#287B58]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                </div>
                <div className="text-sm font-semibold text-[var(--ui-heading)]">
                  {activePass.visitorName} · {activePass.visitorCategory}
                </div>
                {activePass.visitorRelationship && (
                  <div className="text-xs font-medium text-[var(--ui-accent)]">
                    Relationship: {activePass.visitorRelationship}
                  </div>
                )}
                <div className="rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3 text-left text-xs space-y-1 mt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--ui-muted)]">Responsible resident</span>
                    <span className="font-semibold text-[var(--ui-heading)] text-right">
                      {activePass.hostName}
                      {activePass.hostCode ? ` (${activePass.hostCode})` : ''}
                    </span>
                  </div>
                  {(activePass.hostRoom || roomName) && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--ui-muted)]">Room</span>
                      <span className="font-medium text-[var(--ui-heading)]">
                        {activePass.hostRoom || roomName}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 tabular-nums">
                    <span className="text-[var(--ui-muted)]">Valid window</span>
                    <span className="font-medium text-[var(--ui-heading)]">
                      {activePass.validDate}
                      {activePass.validFrom || activePass.validUntil
                        ? ` · ${activePass.validFrom || '00:00'}–${activePass.validUntil || '23:59'}`
                        : ''}
                    </span>
                  </div>
                  {activePass.checkInAt && (
                    <div className="flex items-center justify-between gap-2 tabular-nums pt-1 border-t border-[var(--ui-border)]">
                      <span className="text-[var(--ui-muted)]">Check-in</span>
                      <span className="font-medium text-[var(--ui-heading)] text-right">
                        {formatGateTime(activePass.checkInAt)}
                        {activePass.checkInByName ? ` · ${activePass.checkInByName}` : ''}
                      </span>
                    </div>
                  )}
                  {activePass.checkOutAt && (
                    <div className="flex items-center justify-between gap-2 tabular-nums">
                      <span className="text-[var(--ui-muted)]">Check-out</span>
                      <span className="font-medium text-[var(--ui-heading)] text-right">
                        {formatGateTime(activePass.checkOutAt)}
                        {activePass.checkOutByName ? ` · ${activePass.checkOutByName}` : ''}
                      </span>
                    </div>
                  )}
                  {activePass.checkInAt && (
                    <div className="flex items-center justify-between gap-2 tabular-nums">
                      <span className="text-[var(--ui-muted)]">Time inside</span>
                      <span className="font-semibold text-[var(--ui-heading)]">
                        {formatVisitDuration(activePass.checkInAt, activePass.checkOutAt)}
                      </span>
                    </div>
                  )}
                </div>
                <div className="pt-1 flex justify-center">
                  <StatusLabel tone={statusTone(eff)}>
                    {eff === 'Checked In' ? 'Inside hostel (scan to exit)' : eff}
                  </StatusLabel>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <Button variant="secondary" size="sm" onClick={downloadQrCard} disabled={!qrDataUrl}>
                  <Download className="w-3.5 h-3.5" />
                  Save QR PNG
                </Button>
                <a
                  href={buildVisitorPassWhatsAppUrl(
                    activePass,
                    state.cfg.name,
                    state.cfg.cc || '265'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#287B58] hover:bg-[#1F6346] text-white transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Share WhatsApp
                </a>
              </div>

              {eff === 'Active' && (
                <button
                  type="button"
                  onClick={() => void handleRevoke(activePass)}
                  className="text-xs font-medium text-[#B84B46] hover:underline cursor-pointer"
                >
                  Revoke this pass so it cannot be used
                </button>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
};

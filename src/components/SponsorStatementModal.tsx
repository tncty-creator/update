import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  MessageCircle,
  Printer,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { waLink } from '../lib/constants';
import { downloadSponsorStatementPdf } from '../lib/pdf';
import {
  buildSponsorStatementSnapshot,
  buildSponsorWhatsAppSummary,
  deleteSponsorStatement,
  getStatementShareUrl,
  listSponsorStatementsForResident,
  publishSponsorStatement,
  revokeSponsorStatement,
  type SponsorExpiryOption,
} from '../lib/sponsorStatement';
import type { HostelState, Resident, SponsorStatementSnapshot, SyncOutcome } from '../types';
import { SponsorStatementDocument } from './SponsorStatementView';
import { Button, Field, Modal, inputCls } from './ui';

interface SponsorStatementModalProps {
  open: boolean;
  onClose: () => void;
  state: HostelState;
  resident: Resident;
  role: 'resident' | 'admin';
  cloudLinked: boolean;
  ownerUid?: string | null;
  onConnectGoogleSync?: () => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const SponsorStatementModal: React.FC<SponsorStatementModalProps> = ({
  open,
  onClose,
  state,
  resident,
  role,
  cloudLinked,
  ownerUid,
  onConnectGoogleSync,
  notify,
}) => {
  const [subTab, setSubTab] = useState<'preview' | 'share'>('preview');
  const [showDamages, setShowDamages] = useState(true);
  const [showPaymentInstructions, setShowPaymentInstructions] = useState(true);
  const [expiry, setExpiry] = useState<SponsorExpiryOption>('30d');
  const [noteToSponsor, setNoteToSponsor] = useState('');

  const [links, setLinks] = useState<SponsorStatementSnapshot[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyToken, setBusyToken] = useState<string | null>(null);
  const [latestCreated, setLatestCreated] = useState<SponsorStatementSnapshot | null>(null);

  const previewSnapshot = useMemo(
    () =>
      buildSponsorStatementSnapshot(state, resident, {
        token: 'preview_statement_0000000000',
        expiry,
        showDamages,
        showPaymentInstructions,
        noteToSponsor,
        generatedBy: role,
        ownerUid: ownerUid || resident.ownerUid,
      }),
    [state, resident, expiry, showDamages, showPaymentInstructions, noteToSponsor, role, ownerUid]
  );

  useEffect(() => {
    if (!open || !cloudLinked) return;
    let active = true;
    setLoadingLinks(true);
    void listSponsorStatementsForResident({
      sid: resident.id,
      isAdmin: role === 'admin',
      ownerUid: ownerUid || resident.ownerUid,
    })
      .then((rows) => {
        if (active) setLinks(rows);
      })
      .finally(() => {
        if (active) setLoadingLinks(false);
      });
    return () => {
      active = false;
    };
  }, [open, cloudLinked, resident.id, resident.ownerUid, role, ownerUid]);

  useEffect(() => {
    if (!open) {
      setLatestCreated(null);
      setCopiedId(null);
    }
  }, [open]);

  const handleCopy = async (text: string, idKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(idKey);
      notify('Statement link copied to clipboard.', 'success');
      setTimeout(() => setCopiedId((prev) => (prev === idKey ? null : prev)), 2500);
    } catch {
      notify('Could not copy automatically. Select the link text and copy it manually.', 'info');
    }
  };

  const handleGenerateLink = async () => {
    if (!cloudLinked) {
      notify('Connect Google Cloud Sync to create a live shareable link.', 'info');
      return;
    }
    setCreatingLink(true);
    try {
      const snap = buildSponsorStatementSnapshot(state, resident, {
        expiry,
        showDamages,
        showPaymentInstructions,
        noteToSponsor,
        generatedBy: role,
        ownerUid: role === 'resident' ? ownerUid || resident.ownerUid : resident.ownerUid,
      });
      await publishSponsorStatement(snap);
      setLinks((prev) => [snap, ...prev]);
      setLatestCreated(snap);
      notify('Read-only parent / sponsor statement link created.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not publish statement link.';
      notify(
        msg.includes('permission') || msg.includes('denied')
          ? 'Could not create shareable link. Ensure your Google account matches your resident profile and try again.'
          : msg,
        'error'
      );
    } finally {
      setCreatingLink(false);
    }
  };

  const handleRevoke = async (token: string) => {
    setBusyToken(token);
    try {
      await revokeSponsorStatement(token);
      setLinks((prev) =>
        prev.map((item) =>
          item.id === token
            ? { ...item, revoked: true, updatedAt: new Date().toISOString() }
            : item
        )
      );
      if (latestCreated?.id === token) {
        setLatestCreated((prev) => (prev ? { ...prev, revoked: true } : null));
      }
      notify('Statement link revoked. Parents can no longer open it.', 'info');
    } catch {
      notify('Could not revoke link. Please try again.', 'error');
    } finally {
      setBusyToken(null);
    }
  };

  const handleDelete = async (token: string) => {
    setBusyToken(token);
    try {
      await deleteSponsorStatement(token);
      setLinks((prev) => prev.filter((item) => item.id !== token));
      if (latestCreated?.id === token) setLatestCreated(null);
      notify('Statement link deleted.', 'info');
    } catch {
      notify('Could not delete link. Please try again.', 'error');
    } finally {
      setBusyToken(null);
    }
  };

  const handleConnectGoogle = async () => {
    if (!onConnectGoogleSync) return;
    setLinkingGoogle(true);
    try {
      const res = await onConnectGoogleSync();
      notify(res.message, res.cloudStatus === 'synced' ? 'success' : res.cloudStatus === 'error' ? 'error' : 'info');
    } finally {
      setLinkingGoogle(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Parent / Sponsor Statement"
      subtitle={`${resident.name} · ${state.cfg.sem}`}
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Toolbar: Segmented tabs + Print/PDF actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]">
            <button
              type="button"
              onClick={() => setSubTab('preview')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'preview'
                  ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                  : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
              }`}
            >
              Statement Preview
            </button>
            <button
              type="button"
              onClick={() => setSubTab('share')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subTab === 'share'
                  ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                  : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              Shareable Link ({links.filter((l) => !l.revoked && Date.now() < l.expiresAtMs).length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                downloadSponsorStatementPdf(previewSnapshot);
                notify('Statement PDF downloaded.', 'success');
              }}
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </Button>
            <a
              href={waLink(
                '',
                buildSponsorWhatsAppSummary(
                  latestCreated && !latestCreated.revoked ? latestCreated : previewSnapshot,
                  latestCreated && !latestCreated.revoked
                    ? getStatementShareUrl(latestCreated.id)
                    : undefined
                )
              )}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="secondary" size="sm">
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp summary
              </Button>
            </a>
          </div>
        </div>

        {/* Shared Controls for Preview & Link Snapshot */}
        <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-4 space-y-3 no-print">
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="flex items-start gap-2 cursor-pointer text-[var(--ui-ink)]">
              <input
                type="checkbox"
                checked={showDamages}
                onChange={(e) => setShowDamages(e.target.checked)}
                className="mt-0.5 rounded border-[var(--ui-border)] accent-[var(--ui-accent)]"
              />
              <span>
                <span className="font-medium block">Include separate damage register</span>
                <span className="text-[var(--ui-muted)]">Always shown separately from rent</span>
              </span>
            </label>

            <label className="flex items-start gap-2 cursor-pointer text-[var(--ui-ink)]">
              <input
                type="checkbox"
                checked={showPaymentInstructions}
                onChange={(e) => setShowPaymentInstructions(e.target.checked)}
                className="mt-0.5 rounded border-[var(--ui-border)] accent-[var(--ui-accent)]"
              />
              <span>
                <span className="font-medium block">Include payment instructions</span>
                <span className="text-[var(--ui-muted)]">Helps sponsors pay balances directly</span>
              </span>
            </label>

            <Field label="Link expiry">
              <select
                value={expiry}
                onChange={(e) => setExpiry(e.target.value as SponsorExpiryOption)}
                className={`${inputCls} py-1.5 text-xs`}
              >
                <option value="7d">7 days</option>
                <option value="30d">30 days</option>
                <option value="90d">90 days</option>
                <option value="semester_end">End of semester ({state.cfg.end || 'auto'})</option>
              </select>
            </Field>
          </div>

          <Field label="Optional note to parent / sponsor">
            <input
              type="text"
              maxLength={240}
              value={noteToSponsor}
              onChange={(e) => setNoteToSponsor(e.target.value)}
              placeholder="e.g. Semester 1 accommodation statement & verified receipts for Mum & Dad"
              className={`${inputCls} py-1.5 text-xs`}
            />
          </Field>
        </div>

        {subTab === 'preview' ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--ui-muted)] no-print px-1">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--ui-accent)]" />
                Private contact details (phone, email, address, ID) are excluded automatically.
              </span>
              <button
                type="button"
                onClick={() => setSubTab('share')}
                className="font-semibold text-[var(--ui-accent)] hover:underline cursor-pointer whitespace-nowrap"
              >
                Create shareable link
              </button>
            </div>
            <SponsorStatementDocument snapshot={previewSnapshot} isPreview />
          </div>
        ) : (
          <div className="space-y-4 no-print">
            {!cloudLinked ? (
              <div className="rounded-xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-5 space-y-3 text-sm">
                <div className="font-semibold text-[#7D5E23] dark:text-[#F4C46B]">
                  Connect Google Cloud Sync to publish a shareable link
                </div>
                <p className="text-xs text-[#6B5426] dark:text-[#E5C98E] leading-relaxed">
                  You can already print or download the PDF statement above offline. To generate a live read-only web link that parents or sponsors can open on their phones, link your Google account first.
                </p>
                {onConnectGoogleSync && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={linkingGoogle}
                    onClick={handleConnectGoogle}
                  >
                    <Cloud className="w-3.5 h-3.5" />
                    {linkingGoogle ? 'Connecting...' : 'Connect Google & enable share links'}
                  </Button>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
                      Generate read-only sponsor link
                    </h3>
                    <p className="text-xs text-[var(--ui-muted)]">
                      Creates a private snapshot showing only the semester summary and verified official receipts. You can revoke it anytime.
                    </p>
                  </div>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={creatingLink}
                    onClick={handleGenerateLink}
                  >
                    {creatingLink ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    {creatingLink ? 'Creating link...' : 'Generate link'}
                  </Button>
                </div>

                {latestCreated && !latestCreated.revoked && (
                  <div className="rounded-lg border border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#226B4C] dark:text-[#7AD3A8]">
                        Shareable link ready · Valid until {latestCreated.expiresAt.slice(0, 10)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={getStatementShareUrl(latestCreated.id)}
                        onFocus={(e) => e.currentTarget.select()}
                        className={`${inputCls} flex-1 min-w-[200px] font-mono text-[11px] bg-white dark:bg-[#0D1414]`}
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          void handleCopy(
                            getStatementShareUrl(latestCreated.id),
                            latestCreated.id
                          )
                        }
                      >
                        {copiedId === latestCreated.id ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === latestCreated.id ? 'Copied' : 'Copy link'}
                      </Button>
                      <a
                        href={getStatementShareUrl(latestCreated.id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Button variant="secondary" size="sm">
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open
                        </Button>
                      </a>
                      <a
                        href={waLink(
                          '',
                          buildSponsorWhatsAppSummary(
                            latestCreated,
                            getStatementShareUrl(latestCreated.id)
                          )
                        )}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Button variant="secondary" size="sm">
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </Button>
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Existing Links History */}
            {cloudLinked && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h4 className="text-xs font-semibold text-[var(--ui-heading)]">
                    Previously generated links
                  </h4>
                  {loadingLinks && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ui-muted)]">
                      <Loader2 className="w-3 h-3 animate-spin" /> Loading...
                    </span>
                  )}
                </div>

                {links.length === 0 && !loadingLinks ? (
                  <p className="text-xs text-[var(--ui-muted)] rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4">
                    No shareable sponsor links have been created yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--ui-border)] rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] overflow-hidden">
                    {links.map((item) => {
                      const expired = Date.now() > item.expiresAtMs;
                      const active = !item.revoked && !expired;
                      const url = getStatementShareUrl(item.id);
                      return (
                        <div
                          key={item.id}
                          className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono font-semibold text-[var(--ui-heading)]">
                                {item.id.slice(0, 14)}
                              </span>
                              <span aria-hidden="true" className="text-[var(--ui-muted)]">·</span>
                              <span
                                className={
                                  active
                                    ? 'font-semibold text-[#226B4C] dark:text-[#7AD3A8]'
                                    : item.revoked
                                      ? 'font-medium text-[#A23B36] dark:text-[#F49B96]'
                                      : 'font-medium text-[var(--ui-muted)]'
                                }
                              >
                                {active ? 'Active' : item.revoked ? 'Revoked' : 'Expired'}
                              </span>
                              <span aria-hidden="true" className="text-[var(--ui-muted)]">·</span>
                              <span className="text-[var(--ui-muted)] tabular-nums">
                                Created {item.generatedAt.slice(0, 10)} · Valid until {item.expiresAt.slice(0, 10)}
                              </span>
                            </div>
                            <div className="text-[11px] text-[var(--ui-muted)] truncate max-w-md">
                              {item.noteToSponsor || `${item.semesterLabel} · ${item.receipts.filter((r) => !r.reversed).length} verified receipt(s)`}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {active && (
                              <>
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => void handleCopy(url, item.id)}
                                >
                                  {copiedId === item.id ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                  Copy
                                </Button>
                                <a href={url} target="_blank" rel="noreferrer">
                                  <Button variant="ghost" size="sm" aria-label="Open link">
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </Button>
                                </a>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={busyToken === item.id}
                                  onClick={() => void handleRevoke(item.id)}
                                >
                                  <XCircle className="w-3.5 h-3.5 text-[#A23B36]" />
                                  Revoke
                                </Button>
                              </>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label="Delete link"
                              disabled={busyToken === item.id}
                              onClick={() => void handleDelete(item.id)}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-[var(--ui-muted)]" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

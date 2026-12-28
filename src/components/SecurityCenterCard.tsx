import React, { useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Lock,
  Printer,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  buildOtpAuthUri,
  formatTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashSecretPbkdf2,
  verifyTotpCode,
} from '../lib/security';
import { today } from '../lib/constants';
import { downloadOwnerVaultPdf } from '../lib/pdf';
import type { AdminSecurityConfig, HostelState } from '../types';
import { Button, Field, Modal, inputCls } from './ui';

interface SecurityCenterCardProps {
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  cloudEmail?: string | null;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const DEFAULT_SEC: AdminSecurityConfig = {
  totpEnabled: false,
  factor3Enabled: false,
  autoLockMinutes: 15,
  updatedAt: '',
};

export const SecurityCenterCard: React.FC<SecurityCenterCardProps> = ({
  state,
  updateState,
  cloudEmail,
  notify,
}) => {
  const sec = state.security || DEFAULT_SEC;
  const factorCount =
    1 + (sec.totpEnabled ? 1 : 0) + (sec.factor3Enabled ? 1 : 0);

  // Factor 2 (TOTP) setup modal state
  const [totpOpen, setTotpOpen] = useState(false);
  const [draftSecret, setDraftSecret] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [totpErr, setTotpErr] = useState('');

  // Factor 3 (Passphrase + Recovery Codes) modal state
  const [f3Open, setF3Open] = useState(false);
  const [f3Pass1, setF3Pass1] = useState('');
  const [f3Pass2, setF3Pass2] = useState('');
  const [f3Err, setF3Err] = useState('');
  const [f3Busy, setF3Busy] = useState(false);

  // One-time recovery codes display modal
  const [shownCodes, setShownCodes] = useState<string[] | null>(null);

  const openTotpSetup = async () => {
    const secret = generateTotpSecret();
    const label = cloudEmail || 'm.phixy@gmail.com';
    const uri = buildOtpAuthUri(secret, label, state.cfg.name || 'TENACITY Hostel');
    const url = await QRCode.toDataURL(uri, {
      width: 220,
      margin: 2,
      color: { dark: '#103F3D', light: '#FFFFFF' },
    });
    setDraftSecret(secret);
    setQrDataUrl(url);
    setConfirmCode('');
    setTotpErr('');
    setTotpOpen(true);
  };

  const confirmTotpActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    setTotpErr('');
    const check = await verifyTotpCode(draftSecret, confirmCode);
    if (!check.valid) {
      setTotpErr(
        'That 6-digit code does not match. Check your phone clock and try the latest code.'
      );
      return;
    }

    const { plainCodes, hashes } = await generateRecoveryCodes();
    const ok = updateState((d) => {
      d.security = {
        ...(d.security || DEFAULT_SEC),
        totpEnabled: true,
        totpSecret: draftSecret,
        lastTotpStep: check.step,
        recoveryCodeHashes: hashes,
        updatedAt: new Date().toISOString(),
      };
      d.log.push({
        t: new Date().toISOString(),
        m: 'Owner enabled Factor 2 (Authenticator App 2-way verification) & generated 8 recovery codes',
        actor: 'Administrator',
        cat: 'Security',
      });
    });
    if (ok) {
      setTotpOpen(false);
      setShownCodes(plainCodes);
      notify('Authenticator App 2-way verification activated.', 'success');
    }
  };

  const disableTotp = () => {
    const ok = updateState((d) => {
      d.security = {
        ...(d.security || DEFAULT_SEC),
        totpEnabled: false,
        totpSecret: undefined,
        lastTotpStep: undefined,
        updatedAt: new Date().toISOString(),
      };
      d.log.push({
        t: new Date().toISOString(),
        m: 'Owner disabled Factor 2 (Authenticator App)',
        actor: 'Administrator',
        cat: 'Security',
      });
    });
    if (ok) notify('Authenticator App verification disabled.', 'info');
  };

  const saveFactor3 = async (e: React.FormEvent) => {
    e.preventDefault();
    setF3Err('');
    if (f3Pass1.length < 8) {
      setF3Err('Use at least 8 characters for your master security passphrase.');
      return;
    }
    if (f3Pass1 !== f3Pass2) {
      setF3Err('Passphrases do not match.');
      return;
    }
    setF3Busy(true);
    try {
      const hash = await hashSecretPbkdf2(f3Pass1);
      const ok = updateState((d) => {
        d.security = {
          ...(d.security || DEFAULT_SEC),
          factor3Enabled: true,
          factor3Hash: hash,
          updatedAt: new Date().toISOString(),
        };
        d.log.push({
          t: new Date().toISOString(),
          m: 'Owner enabled Factor 3 (Personal Master Security Passphrase)',
          actor: 'Administrator',
          cat: 'Security',
        });
      });
      if (ok) {
        setF3Open(false);
        setF3Pass1('');
        setF3Pass2('');
        notify('3-way owner security passphrase activated.', 'success');
      }
    } finally {
      setF3Busy(false);
    }
  };

  const disableFactor3 = () => {
    const ok = updateState((d) => {
      d.security = {
        ...(d.security || DEFAULT_SEC),
        factor3Enabled: false,
        factor3Hash: undefined,
        updatedAt: new Date().toISOString(),
      };
      d.log.push({
        t: new Date().toISOString(),
        m: 'Owner disabled Factor 3 (Master Security Passphrase)',
        actor: 'Administrator',
        cat: 'Security',
      });
    });
    if (ok) notify('Factor 3 passphrase disabled.', 'info');
  };

  const regenerateRecovery = async () => {
    const { plainCodes, hashes } = await generateRecoveryCodes();
    const ok = updateState((d) => {
      d.security = {
        ...(d.security || DEFAULT_SEC),
        recoveryCodeHashes: hashes,
        updatedAt: new Date().toISOString(),
      };
      d.log.push({
        t: new Date().toISOString(),
        m: 'Owner regenerated 8 one-time recovery codes',
        actor: 'Administrator',
        cat: 'Security',
      });
    });
    if (ok) {
      setShownCodes(plainCodes);
      notify('New recovery codes generated. Save them offline.', 'success');
    }
  };

  const downloadRecoveryTxt = (codes: string[]) => {
    const text = [
      `${state.cfg.name} — Emergency Recovery Codes`,
      `Generated: ${today()}`,
      `Owner: ${cloudEmail || 'm.phixy@gmail.com'}`,
      'Each code can be used ONCE if you lose your Authenticator phone.',
      '',
      ...codes.map((c, i) => `${i + 1}. ${c}`),
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tncty-recovery-codes-${today()}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="bg-[var(--ui-surface)] border border-[var(--ui-secondary)]/50 rounded-xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--ui-heading)] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--ui-secondary)]" />
            Owner Security Center (3-Way Protection)
          </h3>
          <p className="text-xs text-[var(--ui-muted)] mt-1 leading-relaxed">
            Protect your hostel portal with up to 3 independent checks: Google /
            password sign-in, Authenticator App 6-digit codes, and a salted
            Master Security Passphrase.
          </p>
        </div>
        <span
          className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
            factorCount === 3
              ? 'bg-[#ECF6F1] dark:bg-[#173528] text-[#226B4C] dark:text-[#7AD3A8] border-[#CBE4D7] dark:border-[#2B5E47]'
              : factorCount === 2
                ? 'bg-[#FCF7EC] dark:bg-[#3A2B12] text-[#8F7030] dark:text-[#F4C46B] border-[#E6D5AE] dark:border-[#6E5322]'
                : 'bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)] border-[var(--ui-border)]'
          }`}
        >
          {factorCount}-Way Active
        </span>
      </div>

      {/* Factor Checklist */}
      <div className="divide-y divide-[var(--ui-divider)] text-xs">
        <div className="py-2.5 flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-[var(--ui-heading)] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#226B4C] dark:text-[#7AD3A8]" />
              Factor 1 · Verified Google / Admin Password
            </div>
            <div className="text-[var(--ui-subtle)]">
              Owner locked to <span className="font-mono">m.phixy@gmail.com</span> · 5-attempt lockout
            </div>
          </div>
          <span className="text-[11px] font-medium text-[#226B4C] dark:text-[#7AD3A8]">Always on</span>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-[var(--ui-heading)] flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[var(--ui-accent)]" />
              Factor 2 · Authenticator App (TOTP)
            </div>
            <div className="text-[var(--ui-subtle)]">
              {sec.totpEnabled
                ? `Active · ${(sec.recoveryCodeHashes || []).length} recovery codes left`
                : 'Works offline with Google Authenticator, Authy, or Microsoft Authenticator'}
            </div>
          </div>
          <div className="flex gap-1.5 shrink-0">
            {sec.totpEnabled ? (
              <>
                <Button variant="secondary" size="sm" onClick={regenerateRecovery}>
                  New codes
                </Button>
                <Button variant="ghost" size="sm" onClick={disableTotp}>
                  Turn off
                </Button>
              </>
            ) : (
              <Button variant="primary" size="sm" onClick={openTotpSetup}>
                Enable
              </Button>
            )}
          </div>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-[var(--ui-heading)] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[var(--ui-secondary)]" />
              Factor 3 · Master Security Passphrase
            </div>
            <div className="text-[var(--ui-subtle)]">
              {sec.factor3Enabled
                ? 'Active · Stored as salted PBKDF2-SHA-256 hash (120,000 rounds)'
                : 'Extra private secret required after your Authenticator code'}
            </div>
          </div>
          <div className="flex gap-1.5 shrink-0">
            {sec.factor3Enabled ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setF3Err('');
                    setF3Open(true);
                  }}
                >
                  Change
                </Button>
                <Button variant="ghost" size="sm" onClick={disableFactor3}>
                  Turn off
                </Button>
              </>
            ) : (
              <Button
                variant="gold"
                size="sm"
                onClick={() => {
                  setF3Err('');
                  setF3Open(true);
                }}
              >
                Enable
              </Button>
            )}
          </div>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold text-[var(--ui-heading)] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[var(--ui-muted)]" />
              Inactivity auto-lock
            </div>
            <div className="text-[var(--ui-subtle)]">
              Automatically locks the Admin Portal when unattended
            </div>
          </div>
          <select
            value={String(sec.autoLockMinutes ?? 15)}
            onChange={(e) => {
              const mins = Number(e.target.value);
              updateState((d) => {
                d.security = {
                  ...(d.security || DEFAULT_SEC),
                  autoLockMinutes: mins,
                  updatedAt: new Date().toISOString(),
                };
              });
              notify(
                mins === 0
                  ? 'Auto-lock disabled.'
                  : `Auto-lock set to ${mins} minutes.`,
                'success'
              );
            }}
            className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs text-[var(--ui-heading)]"
          >
            <option value="5">5 min</option>
            <option value="15">15 min</option>
            <option value="30">30 min</option>
            <option value="0">Off</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--ui-surface-subtle)] rounded-lg px-3 py-2.5 border border-[var(--ui-border)]">
        <p className="text-[11px] text-[var(--ui-muted)] leading-relaxed flex-1 min-w-[200px]">
          Keep a blank <strong>Owner Vault Card</strong> printed offline, and keep{' '}
          <strong>Google 2-Step Verification</strong> enabled on{' '}
          <span className="font-mono">m.phixy@gmail.com</span>.
        </p>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              downloadOwnerVaultPdf(
                state.cfg.name,
                cloudEmail || 'm.phixy@gmail.com',
                today(),
                factorCount
              );
              notify('Owner Private Vault PDF downloaded. Print and store safely offline.', 'success');
            }}
          >
            <Download className="w-3.5 h-3.5" />
            Vault PDF
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => window.print()}
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </Button>
        </div>
      </div>

      {/* Factor 2 Setup Modal */}
      <Modal
        open={totpOpen}
        onClose={() => setTotpOpen(false)}
        title="Set up Authenticator App (Factor 2)"
        subtitle="Scan with Google Authenticator, Authy, or Microsoft Authenticator."
        maxWidth="max-w-md"
      >
        <form onSubmit={confirmTotpActivation} className="space-y-4">
          {qrDataUrl && (
            <div className="flex flex-col items-center gap-2 bg-[var(--ui-surface-subtle)] rounded-xl p-4 border border-[var(--ui-border)]">
              <img
                src={qrDataUrl}
                alt="Authenticator setup QR code"
                className="w-44 h-44 rounded-lg bg-white p-1 border border-[var(--ui-border)]"
              />
              <div className="text-[11px] text-[var(--ui-muted)] text-center">
                Or enter this manual setup key:
              </div>
              <div className="flex items-center gap-2">
                <code className="text-xs font-mono font-semibold text-[var(--ui-heading)] bg-[var(--ui-surface)] border border-[var(--ui-border-strong)] rounded px-2 py-1">
                  {formatTotpSecret(draftSecret)}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(draftSecret);
                    notify('Setup key copied.', 'success');
                  }}
                  aria-label="Copy setup key"
                  className="p-1.5 rounded-lg border border-[var(--ui-border-strong)] text-[var(--ui-heading)] hover:bg-[var(--ui-surface)] cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <Field label="Enter the 6-digit code shown on your phone to confirm">
            <input
              inputMode="numeric"
              maxLength={6}
              value={confirmCode}
              onChange={(e) =>
                setConfirmCode(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              placeholder="000000"
              className={`${inputCls} font-mono tracking-[0.35em] text-center text-lg`}
            />
          </Field>

          {totpErr && (
            <div className="text-xs font-medium text-[#A23B36] dark:text-[#F49B96] bg-[#FAE9E8] dark:bg-[#3B1E1D] border border-[#E7C8C6] dark:border-[#6E3532] rounded-lg px-3 py-2">
              {totpErr}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setTotpOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Verify & activate
            </Button>
          </div>
        </form>
      </Modal>

      {/* Factor 3 Setup Modal */}
      <Modal
        open={f3Open}
        onClose={() => setF3Open(false)}
        title="Master Security Passphrase (Factor 3)"
        subtitle="An extra secret required after your password/Google sign-in and Authenticator code."
        maxWidth="max-w-md"
      >
        <form onSubmit={saveFactor3} className="space-y-4">
          <Field label="New Master Security Passphrase (8+ characters)">
            <input
              type="password"
              value={f3Pass1}
              onChange={(e) => setF3Pass1(e.target.value)}
              placeholder="Make it memorable and unique"
              className={inputCls}
            />
          </Field>
          <Field label="Confirm Master Security Passphrase">
            <input
              type="password"
              value={f3Pass2}
              onChange={(e) => setF3Pass2(e.target.value)}
              placeholder="Re-enter passphrase"
              className={inputCls}
            />
          </Field>
          {f3Err && (
            <div className="text-xs font-medium text-[#A23B36] dark:text-[#F49B96] bg-[#FAE9E8] dark:bg-[#3B1E1D] border border-[#E7C8C6] dark:border-[#6E3532] rounded-lg px-3 py-2">
              {f3Err}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setF3Open(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="gold" disabled={f3Busy}>
              {f3Busy ? 'Securing...' : 'Save Factor 3 passphrase'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* One-time Recovery Codes Modal */}
      <Modal
        open={!!shownCodes}
        onClose={() => setShownCodes(null)}
        title="Save your emergency recovery codes"
        subtitle="Shown only ONCE. Each code unlocks your account once if you lose your phone."
        maxWidth="max-w-sm"
      >
        {shownCodes && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] rounded-xl p-3 font-mono text-sm font-semibold text-[var(--ui-heading)] text-center">
              {shownCodes.map((c) => (
                <div key={c} className="bg-[var(--ui-surface)] rounded-lg border border-[var(--ui-border)] py-1.5">
                  {c}
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                className="flex-1"
                onClick={() => downloadRecoveryTxt(shownCodes)}
              >
                <Download className="w-3.5 h-3.5" />
                Download .txt
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="flex-1"
                onClick={() => {
                  void navigator.clipboard?.writeText(shownCodes.join('\n'));
                  notify('Recovery codes copied.', 'success');
                }}
              >
                <Copy className="w-3.5 h-3.5" />
                Copy all
              </Button>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => setShownCodes(null)}
            >
              I have saved these codes safely
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
};

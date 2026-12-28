import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  clearFailedAuthAttempts,
  getLockoutStatus,
  recordFailedAuthAttempt,
  verifyAndConsumeRecoveryCode,
  verifySecretPbkdf2,
  verifyTotpCode,
} from '../lib/security';
import type { AdminSecurityConfig, HostelState } from '../types';
import { BrandLogo, Button, Field, inputCls } from './ui';

interface OwnerVerifyGateProps {
  security: AdminSecurityConfig;
  hostelName: string;
  onSuccess: (verifiedFactors: number, mutator?: (draft: HostelState) => void) => void;
  onCancel: () => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const OwnerVerifyGate: React.FC<OwnerVerifyGateProps> = ({
  security,
  hostelName,
  onSuccess,
  onCancel,
  notify,
}) => {
  const needsTotp = Boolean(security.totpEnabled && security.totpSecret);
  const needsFactor3 = Boolean(security.factor3Enabled && security.factor3Hash);
  const totalFactors = 1 + (needsTotp ? 1 : 0) + (needsFactor3 ? 1 : 0);

  const [step, setStep] = useState<'totp' | 'factor3'>(
    needsTotp ? 'totp' : 'factor3'
  );
  const [totpCode, setTotpCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lockSec, setLockSec] = useState(
    () => getLockoutStatus().remainingSeconds
  );
  const [pendingStepUpdate, setPendingStepUpdate] = useState<{
    lastTotpStep?: number;
    remainingRecoveryHashes?: string[];
    usedRecovery?: boolean;
  }>({});

  useEffect(() => {
    if (lockSec <= 0) return;
    const id = setInterval(() => {
      setLockSec(getLockoutStatus().remainingSeconds);
    }, 1000);
    return () => clearInterval(id);
  }, [lockSec]);

  const finishSuccess = (extra: typeof pendingStepUpdate) => {
    clearFailedAuthAttempts();
    const mutator = (d: HostelState) => {
      if (d.security) {
        if (extra.lastTotpStep !== undefined) {
          d.security.lastTotpStep = extra.lastTotpStep;
        }
        if (extra.remainingRecoveryHashes !== undefined) {
          d.security.recoveryCodeHashes = extra.remainingRecoveryHashes;
        }
        d.security.updatedAt = new Date().toISOString();
      }
      d.log.push({
        t: new Date().toISOString(),
        m: extra.usedRecovery
          ? `Owner signed in using ${totalFactors}-way verification (one-time recovery code consumed)`
          : `Owner passed ${totalFactors}-way verification gate`,
        actor: 'Administrator',
        cat: 'Security',
      });
    };
    onSuccess(totalFactors, mutator);
  };

  const handleFail = (message: string) => {
    const res = recordFailedAuthAttempt();
    if (res.locked) {
      setLockSec(res.remainingSeconds);
      setError(
        `Too many failed attempts. Portal locked for ${Math.ceil(res.remainingSeconds / 60)} minutes.`
      );
    } else {
      setError(`${message} (${res.attemptsLeft} attempts left before lockout.)`);
    }
  };

  const handleTotpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (getLockoutStatus().locked) {
      setLockSec(getLockoutStatus().remainingSeconds);
      return;
    }
    setBusy(true);
    try {
      if (useRecovery) {
        const hashes = security.recoveryCodeHashes || [];
        const res = await verifyAndConsumeRecoveryCode(recoveryInput, hashes);
        if (!res.valid) {
          handleFail('Invalid or already-used recovery code.');
          return;
        }
        const nextExtra = {
          ...pendingStepUpdate,
          remainingRecoveryHashes: res.remaining,
          usedRecovery: true,
        };
        setPendingStepUpdate(nextExtra);
        notify(
          `Recovery code accepted (${res.remaining.length} left).`,
          'info'
        );
        if (needsFactor3) {
          setStep('factor3');
        } else {
          finishSuccess(nextExtra);
        }
        return;
      }

      const res = await verifyTotpCode(
        security.totpSecret || '',
        totpCode,
        security.lastTotpStep
      );
      if (!res.valid) {
        handleFail('Incorrect or expired 6-digit authenticator code.');
        return;
      }
      const nextExtra = { ...pendingStepUpdate, lastTotpStep: res.step };
      setPendingStepUpdate(nextExtra);
      if (needsFactor3) {
        setStep('factor3');
      } else {
        finishSuccess(nextExtra);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleFactor3Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (getLockoutStatus().locked) {
      setLockSec(getLockoutStatus().remainingSeconds);
      return;
    }
    setBusy(true);
    try {
      const ok = await verifySecretPbkdf2(
        passphrase,
        security.factor3Hash || ''
      );
      if (!ok) {
        handleFail('Master security passphrase is incorrect.');
        return;
      }
      finishSuccess(pendingStepUpdate);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--ui-sidebar)] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-[var(--ui-surface)] text-[var(--ui-ink)] rounded-2xl border border-[var(--ui-secondary)]/50 shadow-2xl p-7 animate-modal-in">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center bg-white rounded-xl p-2 border border-[var(--ui-border)] mb-3">
            <BrandLogo className="h-10 w-auto" />
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8F7030] dark:text-[#F4C46B] bg-[#FCF7EC] dark:bg-[#3A2B12] border border-[#E6D5AE] dark:border-[#6E5322] rounded-lg px-2.5 py-1 mb-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            {totalFactors}-Way Owner Verification
          </div>
          <h2 className="text-xl font-bold text-[var(--ui-heading)] tracking-tight">
            {step === 'totp'
              ? useRecovery
                ? 'Enter one-time recovery code'
                : 'Verify with Authenticator app'
              : 'Verify Master Security Passphrase'}
          </h2>
          <p className="text-xs text-[var(--ui-muted)] mt-1">
            {step === 'totp'
              ? `Step 2 of ${totalFactors} · Protects ${hostelName} against unauthorized access.`
              : `Step ${totalFactors} of ${totalFactors} · Final owner identity confirmation.`}
          </p>
        </div>

        {/* Factor progress bar */}
        <div className="flex items-center gap-1.5 mb-5">
          {Array.from({ length: totalFactors }).map((_, idx) => {
            const active =
              idx === 0 ||
              (step === 'totp' && idx === 1) ||
              step === 'factor3';
            return (
              <div
                key={idx}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  active ? 'bg-[var(--ui-accent)]' : 'bg-[var(--ui-border)]'
                }`}
              />
            );
          })}
        </div>

        {lockSec > 0 && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3.5 py-2.5 text-xs font-medium text-[#A23B36] dark:text-[#F49B96]"
          >
            Security lockout active. Please wait{' '}
            <span className="font-mono font-bold">
              {Math.floor(lockSec / 60)}:{String(lockSec % 60).padStart(2, '0')}
            </span>{' '}
            before trying again.
          </div>
        )}

        {step === 'totp' ? (
          <form onSubmit={handleTotpSubmit} className="space-y-4">
            {!useRecovery ? (
              <Field label="6-digit code from Authenticator app">
                <div className="relative">
                  <input
                    inputMode="numeric"
                    autoFocus
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) =>
                      setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="000000"
                    disabled={lockSec > 0 || busy}
                    className={`${inputCls} font-mono tracking-[0.35em] text-center text-lg pr-10`}
                  />
                  <Smartphone className="w-4 h-4 text-[var(--ui-subtle)] absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </Field>
            ) : (
              <Field label="8-character emergency recovery code (e.g. ABCD-EFGH)">
                <input
                  autoFocus
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value.toUpperCase())}
                  placeholder="XXXX-XXXX"
                  disabled={lockSec > 0 || busy}
                  className={`${inputCls} font-mono tracking-widest text-center uppercase`}
                />
              </Field>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs font-medium text-[#A23B36] dark:text-[#F49B96]"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={busy || lockSec > 0}
              className="w-full"
            >
              <Lock className="w-4 h-4" />
              {busy ? 'Verifying...' : needsFactor3 ? 'Verify & continue' : 'Unlock Admin Portal'}
            </Button>

            {(security.recoveryCodeHashes?.length || 0) > 0 && (
              <button
                type="button"
                onClick={() => {
                  setUseRecovery((v) => !v);
                  setError('');
                }}
                className="w-full text-center text-xs font-medium text-[var(--ui-accent)] hover:underline cursor-pointer"
              >
                {useRecovery
                  ? 'Use 6-digit Authenticator code instead'
                  : 'Lost your phone? Use a one-time recovery code'}
              </button>
            )}
          </form>
        ) : (
          <form onSubmit={handleFactor3Submit} className="space-y-4">
            <Field label="Master Security Passphrase (Factor 3)">
              <div className="relative">
                <input
                  type="password"
                  autoFocus
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Enter your secret owner passphrase"
                  disabled={lockSec > 0 || busy}
                  className={`${inputCls} pr-10`}
                />
                <KeyRound className="w-4 h-4 text-[var(--ui-subtle)] absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </Field>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs font-medium text-[#A23B36] dark:text-[#F49B96]"
              >
                {error}
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={busy || lockSec > 0}
              className="w-full"
            >
              <ShieldCheck className="w-4 h-4" />
              {busy ? 'Verifying...' : 'Confirm & unlock Admin Portal'}
            </Button>
          </form>
        )}

        <div className="mt-5 pt-4 border-t border-[var(--ui-border)] flex justify-center">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 text-xs text-[var(--ui-muted)] hover:text-[var(--ui-heading)] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Cancel & sign out
          </button>
        </div>
      </div>
    </div>
  );
};

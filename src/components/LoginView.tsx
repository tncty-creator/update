import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  ShieldCheck,
  UserCheck,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  Cloud,
  Compass,
} from 'lucide-react';
import {
  EDU_LEVELS,
  FUNDING_SOURCES,
  ID_TYPES,
  STUDY_STAGES,
  hashPw,
  isPwStrong,
  parseAcademicYearFromStage,
  today,
  uid,
} from '../lib/constants';
import {
  clearFailedAuthAttempts,
  getLockoutStatus,
  recordFailedAuthAttempt,
} from '../lib/security';
import type { AuthSession, HostelState, Resident, SyncOutcome } from '../types';
import { normalizeReferralCode } from '../lib/showcase';
import { CloudStatusBadge, PWAInstallButton, type CloudSyncState } from './PWAControls';
import { BackButton, BrandLogo, Button, Field, Modal, inputCls } from './ui';
import { triggerConfetti } from '../lib/celebrate';

interface LoginViewProps {
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  updateStateAndSync?: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  onLogin: (session: AuthSession) => void;
  onGoogleSignIn?: () => void;
  onVerifyGoogleReset?: () => Promise<{
    resident?: Resident;
    email?: string;
    error?: string;
  }>;
  authReady?: boolean;
  syncState?: CloudSyncState;
  onStartCheckIn?: () => void;
  onOpenShowcase?: (referralCode?: string | null) => void;
  initialReferralCode?: string | null;
  initialOpenReg?: boolean;
  onLoadSample: () => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  state,
  updateState,
  updateStateAndSync,
  onLogin,
  onGoogleSignIn,
  onVerifyGoogleReset,
  authReady = true,
  syncState = 'local',
  onStartCheckIn,
  onOpenShowcase,
  initialReferralCode = null,
  initialOpenReg = false,
  onLoadSample,
  notify,
}) => {
  const hasSample = state.students.some((s) => s.email?.endsWith('@example.com'));

  const [roleTab, setRoleTab] = useState<'admin' | 'student'>('admin');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');

  // Public self-registration modal state (Admin-approval workflow — no simulated OTP)
  const [regOpen, setRegOpen] = useState(false);
  const [regStep, setRegStep] = useState(1);
  const [regData, setRegData] = useState({
    name: '',
    preferredName: '',
    dob: '',
    address: '',
    email: '',
    wa: '',
    pref: 'WhatsApp' as 'WhatsApp' | 'Email',
    cat: 'Student' as 'Student' | 'Non-student resident',
    inst: '',
    prog: '',
    lvl: 'Undergraduate',
    stg: 'Year 1',
    reg: '',
    idt: 'Student ID',
    idn: '',
    idimg: '',
    sn: '',
    srel: 'Parent',
    sp1: '',
    sp2: '',
    se: '',
    fund: 'Parent',
    sorg: '',
    nn: '',
    nrel: '',
    np1: '',
    np2: '',
    ne: '',
    consent: 'No' as 'Yes' | 'No',
    referralCode: normalizeReferralCode(initialReferralCode) || '',
  });
  const [regError, setRegError] = useState('');

  // Account activation modal (secure activation code / link flow)
  const [actOpen, setActOpen] = useState(false);
  const [actIdentifier, setActIdentifier] = useState('');
  const [actCode, setActCode] = useState('');
  const [actPw, setActPw] = useState('');
  const [actPw2, setActPw2] = useState('');
  const [actBusy, setActBusy] = useState(false);
  const [actError, setActError] = useState('');

  // Secure Google-verified Forgot Password modal
  const [fpOpen, setFpOpen] = useState(false);
  const [fpStage, setFpStage] = useState<'lookup' | 'verify'>('lookup');
  const [fpTargetId, setFpTargetId] = useState('');
  const [fpVerifiedResident, setFpVerifiedResident] = useState<Resident | null>(null);
  const [fpVerifiedEmail, setFpVerifiedEmail] = useState('');
  const [fpNewPw, setFpNewPw] = useState('');
  const [fpNewPw2, setFpNewPw2] = useState('');
  const [fpBusy, setFpBusy] = useState(false);
  const [fpError, setFpError] = useState('');

  // Auto-open activation modal if user visited an activation link (?activate=...&u=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('activate');
    const u = params.get('u');
    if (code) {
      setRoleTab('student');
      setActCode(code.trim().toUpperCase());
      if (u) setActIdentifier(u.trim());
      setActError('');
      setActOpen(true);
    }
    const cleanRef = normalizeReferralCode(initialReferralCode);
    if (cleanRef) {
      setRegData((prev) => ({ ...prev, referralCode: cleanRef }));
    }
    if (initialOpenReg) {
      setRoleTab('student');
      setRegStep(1);
      setRegOpen(true);
    }
  }, [initialReferralCode, initialOpenReg]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (getLockoutStatus().locked) {
      const secs = getLockoutStatus().remainingSeconds;
      setError(
        `Too many failed attempts. Sign-in is locked for ${Math.ceil(secs / 60)} minute(s).`
      );
      return;
    }

    if (roleTab === 'admin') {
      if (!state.cfg.ah) {
        setError(
          "No offline administrator password is set on this device yet. Click 'Continue with Google' below to sign in, then set an offline password in Settings if needed."
        );
        return;
      }
      if (hashPw(password) !== state.cfg.ah) {
        const res = recordFailedAuthAttempt();
        updateState((d) => {
          d.log.push({
            t: new Date().toISOString(),
            m: res.locked
              ? 'Admin sign-in locked out after 5 failed password attempts'
              : 'Failed administrator password attempt',
            actor: 'Unknown',
            cat: 'Security',
          });
        });
        setError(
          res.locked
            ? 'Too many failed attempts. Sign-in is locked for 5 minutes.'
            : `Incorrect administrator password. (${res.attemptsLeft} attempts left before lockout.)`
        );
        return;
      }
      clearFailedAuthAttempts();
      onLogin({ role: 'admin', verifiedFactors: 1 });
      return;
    }

    const u = identifier.trim().toLowerCase();
    const digits = u.replace(/\D/g, '');
    if (!u || !password) {
      setError('Enter your username, WhatsApp number, or email and your password.');
      return;
    }

    const byIdentifier = state.students.find((s) => {
      const sDigits = (s.phone || '').replace(/\D/g, '');
      return (
        (digits && sDigits === digits) ||
        (s.email || '').toLowerCase() === u ||
        (s.un || '').toLowerCase() === u
      );
    });

    if (byIdentifier && byIdentifier.activated === false) {
      setError(
        'This approved account is not activated yet. Click "Activate approved account" below and enter the activation code sent by the administrator (or tap "Continue with Google").'
      );
      return;
    }

    const match = state.students.find((s) => {
      if (!s.pin || hashPw(password) !== s.pin) return false;
      const sDigits = (s.phone || '').replace(/\D/g, '');
      return (
        (digits && sDigits === digits) ||
        (s.email || '').toLowerCase() === u ||
        (s.un || '').toLowerCase() === u
      );
    });

    if (!match) {
      const res = recordFailedAuthAttempt();
      setError(
        res.locked
          ? 'Too many failed attempts. Sign-in is locked for 5 minutes.'
          : `Those sign-in details or the password are incorrect. (${res.attemptsLeft} attempts left.)`
      );
      return;
    }

    if (match.suspended) {
      setError(
        'Your portal access is currently suspended. Contact the hostel administrator.'
      );
      return;
    }

    if (match.must && match.tmpExp && today() > match.tmpExp) {
      setError(
        'Your temporary password has expired. Ask the administrator to issue a new one.'
      );
      return;
    }

    clearFailedAuthAttempts();
    onLogin({ role: 'student', id: match.id, verifiedFactors: 1 });
  };

  const openRegModal = () => {
    setRegStep(1);
    setRegError('');
    setRegOpen(true);
  };

  const handleIdFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 900 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        setRegData((prev) => ({ ...prev, idimg: canvas.toDataURL('image/jpeg', 0.7) }));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const nextRegStep = () => {
    setRegError('');
    if (regStep === 1) {
      if (!regData.name.trim()) {
        setRegError('Enter your full name.');
        return;
      }
      setRegStep(2);
    } else if (regStep === 2) {
      const em = regData.email.trim().toLowerCase();
      const ph = regData.wa.replace(/\D/g, '');
      if (!/^\S+@\S+\.\S+$/.test(em)) {
        setRegError('Enter a valid email address.');
        return;
      }
      if (ph.length < 9) {
        setRegError('Enter a valid WhatsApp phone number.');
        return;
      }
      // Strict uniqueness check across ALL resident records (active, former, suspended) & pending regs
      const existingEmailStudent = state.students.find(
        (s) => (s.email || '').toLowerCase() === em
      );
      if (existingEmailStudent) {
        setRegError(
          existingEmailStudent.former || existingEmailStudent.suspended
            ? 'This email belongs to a previous or suspended resident record. Contact the hostel administrator to reactivate or restore your permanent account instead of creating a duplicate.'
            : 'An account already exists with this email address. Please sign in or reset your password.'
        );
        return;
      }
      const existingPhoneStudent = state.students.find(
        (s) => (s.phone || '').replace(/\D/g, '') === ph
      );
      if (existingPhoneStudent) {
        setRegError(
          'A resident profile already exists with this phone number. Sign in or contact the administrator.'
        );
        return;
      }
      const dupReg = state.regs.some(
        (r) =>
          (r.st === 'Awaiting approval' || r.st === 'Info requested') &&
          (r.wa.replace(/\D/g, '') === ph || r.email.toLowerCase() === em)
      );
      if (dupReg) {
        setRegError(
          'An application is already awaiting administrator review for these contact details.'
        );
        return;
      }
      setRegStep(3);
    } else if (regStep === 3) {
      if (regData.cat === 'Student' && !regData.inst.trim()) {
        setRegError('Enter your institution name.');
        return;
      }
      setRegStep(4);
    } else if (regStep === 4) {
      if (!regData.idn.trim()) {
        setRegError('Enter your identity document number.');
        return;
      }
      setRegStep(5);
    } else if (regStep === 5) {
      if (!regData.sn.trim() || !regData.sp1.trim()) {
        setRegError('Enter sponsor full name and primary phone number.');
        return;
      }
      if (!regData.nn.trim() || !regData.np1.trim()) {
        setRegError('Enter next of kin full name and primary phone number.');
        return;
      }
      if (regData.consent !== 'Yes') {
        setRegError('Confirm you have permission to share next of kin details.');
        return;
      }
      setRegStep(6);
    }
  };

  const submitRegistration = () => {
    const cleanEmail = regData.email.trim().toLowerCase();
    const cleanName = regData.name.trim();
    const nowIso = new Date().toISOString();
    const academicYear =
      regData.cat === 'Student'
        ? parseAcademicYearFromStage(regData.stg)
        : undefined;
    const cleanRef = normalizeReferralCode(regData.referralCode);
    const ok = updateState((d) => {
      d.regs.push({
        id: `reg_${uid()}`,
        ...regData,
        referralCode: cleanRef || undefined,
        name: cleanName,
        preferredName: regData.preferredName.trim() || undefined,
        email: cleanEmail,
        academicYear,
        date: today(),
        st: 'Awaiting approval',
        history: [
          {
            at: nowIso,
            by: cleanName,
            action: 'Submitted',
            note: cleanRef
              ? `Self-registration submitted with referral code ${cleanRef}.`
              : 'Self-registration submitted for administrator review.',
          },
        ],
      });
      d.log.push({
        t: nowIso,
        m: `Self-registration submitted for review: ${cleanName} (${regData.cat})`,
        actor: cleanName,
        cat: 'Resident',
      });
    });
    if (ok) {
      setRegOpen(false);
      triggerConfetti();
      notify(
        `Application submitted for administrator review. Once approved and assigned a room, your activation details will be sent via ${regData.pref}.`,
        'success'
      );
    }
  };

  const handleActivateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actBusy) return;
    setActError('');
    const u = actIdentifier.trim().toLowerCase();
    const digits = u.replace(/\D/g, '');
    const code = actCode.trim().toUpperCase();
    if (!u || !code) {
      setActError('Enter your username or email and your activation code.');
      return;
    }

    const match = state.students.find((s) => {
      const sDigits = (s.phone || '').replace(/\D/g, '');
      return (
        (s.un || '').toLowerCase() === u ||
        (s.email || '').toLowerCase() === u ||
        (digits && sDigits === digits)
      );
    });

    if (!match) {
      setActError(
        'No approved resident profile matches those details on this device. Ensure the administrator has approved your account or tap "Continue with Google".'
      );
      return;
    }
    if (match.suspended || match.former) {
      setActError(
        'This account is not eligible for activation. Contact the hostel administrator.'
      );
      return;
    }
    if (match.activated !== false) {
      setActError('This account is already active. Please sign in with your password.');
      return;
    }
    if (!match.actTokenHash || hashPw(code) !== match.actTokenHash) {
      setActError('Invalid activation code. Double-check the code sent by the administrator.');
      return;
    }
    if (match.actExp && today() > match.actExp) {
      setActError('This activation code has expired. Ask the administrator to issue a fresh activation link.');
      return;
    }
    if (!isPwStrong(actPw)) {
      setActError('Use at least 8 characters with both letters and numbers.');
      return;
    }
    if (actPw !== actPw2) {
      setActError('The new passwords do not match.');
      return;
    }

    setActBusy(true);
    try {
      const mutate = (d: HostelState) => {
        const target = d.students.find((x) => x.id === match.id);
        if (target) {
          target.pin = hashPw(actPw);
          target.activated = true;
          target.must = false;
          delete target.actTokenHash;
          delete target.actExp;
          d.log.push({
            t: new Date().toISOString(),
            m: `Resident account activated by ${target.name} (${target.un})`,
            actor: target.name,
            cat: 'Security',
          });
        }
      };

      const outcome = updateStateAndSync
        ? await updateStateAndSync(mutate)
        : {
            localOk: updateState(mutate),
            cloudStatus: 'local_only' as const,
            message: 'Activated locally.',
          };

      if (!outcome.localOk) {
        setActError(outcome.message || 'Could not activate account.');
        return;
      }

      if (typeof window !== 'undefined' && window.location.search.includes('activate=')) {
        const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
        window.history.replaceState({}, '', cleanUrl);
      }
      setActOpen(false);
      clearFailedAuthAttempts();
      triggerConfetti();
      notify(`Welcome, ${match.preferredName || match.name}! Account activated.`, 'success');
      onLogin({ role: 'student', id: match.id, verifiedFactors: 1 });
    } finally {
      setActBusy(false);
    }
  };

  const handleGoogleVerifyReset = async () => {
    if (!onVerifyGoogleReset || fpBusy) return;
    setFpError('');
    setFpBusy(true);
    try {
      const res = await onVerifyGoogleReset();
      if (res.error || !res.resident) {
        setFpError(
          res.error ||
            'Could not verify a matching resident account with Google.'
        );
        return;
      }
      setFpTargetId(res.resident.id);
      setFpVerifiedResident(res.resident);
      setFpVerifiedEmail(res.email || res.resident.email || '');
      setFpNewPw('');
      setFpNewPw2('');
      setFpStage('verify');
    } finally {
      setFpBusy(false);
    }
  };

  const handleFpReset = async () => {
    if (fpBusy) return;
    setFpError('');
    if (!fpTargetId) {
      setFpError('Please verify your identity with Google first.');
      return;
    }
    if (!isPwStrong(fpNewPw)) {
      setFpError('Use at least 8 characters with both letters and numbers.');
      return;
    }
    if (fpNewPw !== fpNewPw2) {
      setFpError('The new passwords do not match.');
      return;
    }
    setFpBusy(true);
    try {
      const applyReset = (d: HostelState) => {
        const target = d.students.find((x) => x.id === fpTargetId);
        if (target) {
          target.pin = hashPw(fpNewPw);
          target.must = false;
          d.log.push({
            t: new Date().toISOString(),
            m: `Password reset via verified Google account: ${target.name}`,
            actor: target.name,
            cat: 'Security',
          });
        }
      };

      const outcome = updateStateAndSync
        ? await updateStateAndSync(applyReset)
        : {
            localOk: updateState(applyReset),
            cloudStatus: 'local_only' as const,
            message: 'Saved locally.',
          };

      if (!outcome.localOk) {
        setFpError(outcome.message || 'Could not reset password.');
        return;
      }

      if (outcome.cloudStatus === 'error') {
        setFpError(
          outcome.message || 'Could not confirm password update in the cloud.'
        );
        return;
      }

      setFpOpen(false);
      if (fpVerifiedResident) {
        setIdentifier(fpVerifiedResident.un);
      }
      notify(
        outcome.cloudStatus === 'synced'
          ? 'Password reset and confirmed in the cloud. You can sign in now.'
          : outcome.cloudStatus === 'queued'
            ? 'Password saved locally and queued to sync when online.'
            : outcome.message,
        outcome.cloudStatus === 'synced' ? 'success' : 'info'
      );
    } finally {
      setFpBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex flex-col justify-center items-center px-4 py-8 sm:p-6">
      <main className="w-full max-w-[420px] animate-view-in">
        <div className="bg-[var(--ui-surface)] rounded-2xl border border-[var(--ui-border)] shadow-[0_12px_36px_-12px_rgba(16,63,61,0.12)] overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[var(--ui-sidebar)] via-[var(--ui-accent)] to-[var(--ui-secondary)]" />

          <div className="p-6 sm:p-8">
            <div className="mb-6 text-center">
              <div className="inline-flex items-center justify-center mb-3 dark:bg-white dark:rounded-xl dark:p-2">
                <BrandLogo className="h-16 w-auto" />
              </div>
              <h1 className="text-xl font-bold text-[var(--ui-heading)] tracking-tight">
                {state.cfg.name}
              </h1>
              <p className="text-xs text-[var(--ui-muted)] mt-1">
                Sign in to your hostel portal
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Choose account type"
              className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] mb-5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={roleTab === 'admin'}
                onClick={() => {
                  setRoleTab('admin');
                  setError('');
                  setPassword('');
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer ${
                  roleTab === 'admin'
                    ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-sm border border-[var(--ui-border)]'
                    : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)] border border-transparent'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Admin</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={roleTab === 'student'}
                onClick={() => {
                  setRoleTab('student');
                  setError('');
                  setPassword('');
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm font-medium transition-all duration-150 cursor-pointer ${
                  roleTab === 'student'
                    ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-sm border border-[var(--ui-border)]'
                    : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)] border border-transparent'
                }`}
              >
                <UserCheck className="w-4 h-4 shrink-0" />
                <span>Resident</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {roleTab === 'student' && (
                <Field label="Username, WhatsApp number, or email">
                  <input
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="TNC-0001 or phone/email"
                    className={inputCls}
                  />
                </Field>
              )}

              <Field label="Password">
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className={`${inputCls} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ui-muted)] hover:text-[var(--ui-heading)] cursor-pointer"
                  >
                    {showPw ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </Field>

              {roleTab === 'admin' && !state.cfg.ah && (
                <p className="text-[11px] text-[var(--ui-muted)] leading-relaxed">
                  First time on this device? Use <strong className="text-[var(--ui-heading)]">Continue with Google</strong> below to sign in and sync your records, or set an offline password in Settings.
                </p>
              )}

              {roleTab === 'student' && state.students.length === 0 && (
                <p className="text-[11px] text-[var(--ui-muted)] leading-relaxed">
                  New device? Use <strong className="text-[var(--ui-heading)]">Continue with Google</strong> below to sync your resident profile, or apply via <strong className="text-[var(--ui-heading)]">Create account</strong>.
                </p>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3.5 py-2.5 text-xs font-medium text-[#A23B36] dark:text-[#F49B96]"
                >
                  {error}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
              >
                <Lock className="w-4 h-4" />
                <span>Sign in</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </form>

            {onGoogleSignIn && (
              <div className="mt-4 space-y-3">
                <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-[var(--ui-muted)]">
                  <span className="h-px flex-1 bg-[var(--ui-border)]" />
                  <span>or</span>
                  <span className="h-px flex-1 bg-[var(--ui-border)]" />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  disabled={!authReady}
                  onClick={onGoogleSignIn}
                  className="w-full"
                >
                  <Cloud className="w-4 h-4 text-[var(--ui-accent)]" />
                  <span>Continue with Google</span>
                </Button>
                <p className="text-center text-[11px] text-[var(--ui-muted)] leading-snug">
                  Staff &amp; security guards: tap <span className="font-medium text-[var(--ui-heading)]">Continue with Google</span> using your linked Gmail.
                </p>
              </div>
            )}

            {roleTab === 'student' && (
              <div className="mt-5 pt-4 border-t border-[var(--ui-border)] space-y-3">
                <Button
                  type="button"
                  variant="gold"
                  size="md"
                  onClick={() => (onStartCheckIn ? onStartCheckIn() : openRegModal())}
                  className="w-full"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>New resident? Start 3-step check-in</span>
                </Button>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={openRegModal}
                    className="font-semibold text-[var(--ui-accent)] hover:underline cursor-pointer"
                  >
                    Create account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActIdentifier(identifier);
                      setActError('');
                      setActOpen(true);
                    }}
                    className="font-semibold text-[var(--ui-heading)] hover:text-[var(--ui-accent)] hover:underline cursor-pointer"
                  >
                    Activate account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFpStage('lookup');
                      setFpError('');
                      setFpOpen(true);
                    }}
                    className="text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              </div>
            )}

            {!state.cfg.ah && state.students.length === 0 && (
              <div className="mt-4 text-center">
                <button
                  type="button"
                  onClick={onLoadSample}
                  className="text-xs text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:underline cursor-pointer"
                >
                  Load demo sample data
                </button>
              </div>
            )}
          </div>
        </div>

        {onOpenShowcase && (
          <button
            type="button"
            onClick={() => onOpenShowcase(regData.referralCode || initialReferralCode)}
            className="mt-4 w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] hover:border-[var(--ui-accent)] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Compass className="w-4 h-4 text-[var(--ui-accent)] shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--ui-heading)] truncate">
                  Explore Life at {state.cfg.shortName || 'TNCTY'}
                </div>
                <div className="text-xs text-[var(--ui-muted)] truncate">
                  Photos, services, verified reviews &amp; room booking
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[var(--ui-muted)] shrink-0" />
          </button>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <CloudStatusBadge syncState={syncState} />
          <PWAInstallButton variant="light" />
        </div>
      </main>

      {/* 6-Stage Public Resident Self-Registration Modal */}
      <Modal
        open={regOpen}
        onClose={() => setRegOpen(false)}
        title={`Resident registration · Step ${regStep} of 6`}
        subtitle={
          [
            'Personal information',
            'Contact details & approval notice',
            'Student or non-student details',
            'Identity document verification',
            'Sponsor & next of kin',
            'Review & submit application',
          ][regStep - 1]
        }
        maxWidth="max-w-xl"
      >
        {/* Stepper bar */}
        <div className="flex items-center gap-1.5 mb-5">
          {[1, 2, 3, 4, 5, 6].map((st) => (
            <div
              key={st}
              className={`h-1.5 flex-1 rounded-full transition-colors duration-200 ${
                st <= regStep ? 'bg-[var(--ui-accent)]' : 'bg-[var(--ui-border)]'
              }`}
            />
          ))}
        </div>

        <div key={regStep} className="space-y-4 animate-view-in">
          {regStep === 1 && (
            <>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Full legal name *">
                  <input
                    value={regData.name}
                    onChange={(e) => setRegData({ ...regData, name: e.target.value })}
                    placeholder="Enter your full legal name"
                    className={inputCls}
                  />
                </Field>
                <Field label="Preferred first name (for greetings)">
                  <input
                    value={regData.preferredName}
                    onChange={(e) => setRegData({ ...regData, preferredName: e.target.value })}
                    placeholder="e.g. Chiko (optional)"
                    className={inputCls}
                  />
                </Field>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Date of birth">
                  <input
                    type="date"
                    value={regData.dob}
                    onChange={(e) => setRegData({ ...regData, dob: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Resident category">
                  <select
                    value={regData.cat}
                    onChange={(e) =>
                      setRegData({
                        ...regData,
                        cat: e.target.value as 'Student' | 'Non-student resident',
                      })
                    }
                    className={inputCls}
                  >
                    <option value="Student">Student</option>
                    <option value="Non-student resident">Non-student resident</option>
                  </select>
                </Field>
              </div>
              <Field label="Home address">
                <input
                  value={regData.address}
                  onChange={(e) =>
                    setRegData({ ...regData, address: e.target.value })
                  }
                  placeholder="District / area / residential address"
                  className={inputCls}
                />
              </Field>
              <Field label="Referral code (optional)">
                <input
                  value={regData.referralCode}
                  onChange={(e) =>
                    setRegData({ ...regData, referralCode: e.target.value.toUpperCase() })
                  }
                  placeholder="e.g. TNC-0001"
                  maxLength={24}
                  className={`${inputCls} font-mono uppercase`}
                />
              </Field>
            </>
          )}

          {regStep === 2 && (
            <>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Email address *">
                  <input
                    type="email"
                    value={regData.email}
                    onChange={(e) => {
                      setRegData({ ...regData, email: e.target.value });
                    }}
                    placeholder="name@email.com"
                    className={inputCls}
                  />
                </Field>
                <Field label="WhatsApp phone number *">
                  <input
                    type="tel"
                    value={regData.wa}
                    onChange={(e) => {
                      setRegData({ ...regData, wa: e.target.value });
                    }}
                    placeholder="0991234567"
                    className={inputCls}
                  />
                </Field>
              </div>

              <div className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface-subtle)] p-3.5 text-xs text-[var(--ui-muted)] leading-relaxed space-y-1">
                <div className="font-semibold text-[var(--ui-heading)]">
                  Administrator approval required
                </div>
                <p>
                  Your contact details and identity document will be reviewed directly by the hostel administrator. Your account remains pending until approved, after which you will receive a 7-day activation link/code to set your own password (or you may sign in with your matching Google email).
                </p>
              </div>

              <Field label="Preferred channel for login & account alerts">
                <select
                  value={regData.pref}
                  onChange={(e) =>
                    setRegData({
                      ...regData,
                      pref: e.target.value as 'WhatsApp' | 'Email',
                    })
                  }
                  className={inputCls}
                >
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Email">Email</option>
                </select>
              </Field>
            </>
          )}

          {regStep === 3 && (
            <>
              {regData.cat === 'Student' ? (
                <>
                  <Field label="Institution *">
                    <input
                      value={regData.inst}
                      onChange={(e) =>
                        setRegData({ ...regData, inst: e.target.value })
                      }
                      placeholder="e.g. University of Malawi"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Programme of study">
                    <input
                      value={regData.prog}
                      onChange={(e) =>
                        setRegData({ ...regData, prog: e.target.value })
                      }
                      placeholder="e.g. BSc Computer Science"
                      className={inputCls}
                    />
                  </Field>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <Field label="Education level">
                      <select
                        value={regData.lvl}
                        onChange={(e) =>
                          setRegData({ ...regData, lvl: e.target.value })
                        }
                        className={inputCls}
                      >
                        {EDU_LEVELS.map((l) => (
                          <option key={l}>{l}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Year or stage of study">
                      <select
                        value={regData.stg}
                        onChange={(e) =>
                          setRegData({ ...regData, stg: e.target.value })
                        }
                        className={inputCls}
                      >
                        {STUDY_STAGES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <Field label="Student registration number (optional)">
                    <input
                      value={regData.reg}
                      onChange={(e) =>
                        setRegData({ ...regData, reg: e.target.value })
                      }
                      className={inputCls}
                    />
                  </Field>
                </>
              ) : (
                <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-4 text-sm text-[var(--ui-muted)]">
                  You selected <b>Non-student resident</b>. Academic information is
                  not required. Continue to upload your identity document.
                </div>
              )}
            </>
          )}

          {regStep === 4 && (
            <>
              <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
                Students should provide a Student ID where available. Applicants
                without a student ID, including non-student residents, may submit
                a National ID, valid passport, or driver licence.
              </p>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Document type">
                  <select
                    value={regData.idt}
                    onChange={(e) =>
                      setRegData({ ...regData, idt: e.target.value })
                    }
                    className={inputCls}
                  >
                    {ID_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Document number *">
                  <input
                    value={regData.idn}
                    onChange={(e) =>
                      setRegData({ ...regData, idn: e.target.value })
                    }
                    className={inputCls}
                  />
                </Field>
              </div>
              <Field label="Clear photo of identity document (optional in preview)">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleIdFile}
                  className={inputCls}
                />
              </Field>
              {regData.idimg && (
                <img
                  src={regData.idimg}
                  alt="Uploaded ID preview"
                  className="max-h-44 rounded-lg border border-[var(--ui-border)] object-contain"
                />
              )}
            </>
          )}

          {regStep === 5 && (
            <>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                Parent, guardian, or rental sponsor
              </h4>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Full name *">
                  <input
                    value={regData.sn}
                    onChange={(e) => setRegData({ ...regData, sn: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Relationship">
                  <input
                    value={regData.srel}
                    onChange={(e) => setRegData({ ...regData, srel: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Primary phone *">
                  <input
                    value={regData.sp1}
                    onChange={(e) => setRegData({ ...regData, sp1: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Funding source">
                  <select
                    value={regData.fund}
                    onChange={(e) => setRegData({ ...regData, fund: e.target.value })}
                    className={inputCls}
                  >
                    {FUNDING_SOURCES.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="h-px bg-[var(--ui-border)] my-2" />

              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                Next of kin (emergency contact only)
              </h4>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Full name *">
                  <input
                    value={regData.nn}
                    onChange={(e) => setRegData({ ...regData, nn: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Relationship">
                  <input
                    value={regData.nrel}
                    onChange={(e) => setRegData({ ...regData, nrel: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Primary phone *">
                  <input
                    value={regData.np1}
                    onChange={(e) => setRegData({ ...regData, np1: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Permission confirmed *">
                  <select
                    value={regData.consent}
                    onChange={(e) =>
                      setRegData({
                        ...regData,
                        consent: e.target.value as 'Yes' | 'No',
                      })
                    }
                    className={inputCls}
                  >
                    <option value="No">No</option>
                    <option value="Yes">Yes, I have permission</option>
                  </select>
                </Field>
              </div>
            </>
          )}

          {regStep === 6 && (
            <div className="space-y-3 text-sm">
              <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-4 space-y-1.5">
                <div className="font-semibold text-[var(--ui-heading)]">
                  {regData.name}
                  {regData.preferredName.trim() ? ` (${regData.preferredName.trim()})` : ''}
                </div>
                <div className="text-xs text-[var(--ui-muted)]">
                  {regData.cat} · {regData.email} · {regData.wa}
                </div>
                {regData.cat === 'Student' && (
                  <div className="text-xs text-[var(--ui-muted)]">
                    {regData.inst} · {regData.prog || 'Programme not specified'} ·{' '}
                    {regData.lvl} ({regData.stg})
                  </div>
                )}
                <div className="text-xs text-[var(--ui-muted)]">
                  ID: {regData.idt} ({regData.idn}) · Preferred alerts: {regData.pref}
                </div>
                <div className="text-xs text-[var(--ui-muted)]">
                  Sponsor: {regData.sn} ({regData.sp1}) · Next of kin: {regData.nn} ({regData.np1})
                </div>
              </div>
              <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
                Registration does not automatically allocate a room. The administrator
                will review your application, confirm your rental agreement and room,
                and activate your account.
              </p>
            </div>
          )}

          {regError && (
            <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs font-medium text-[#A23B36] dark:text-[#F49B96]">
              {regError}
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-[var(--ui-border)]">
            <BackButton
              onClick={() => (regStep === 1 ? setRegOpen(false) : setRegStep(regStep - 1))}
              label={regStep === 1 ? 'Back to Sign in' : `Back to Step ${regStep - 1}`}
            />
            {regStep < 6 ? (
              <Button variant="primary" onClick={nextRegStep}>
                Continue
              </Button>
            ) : (
              <Button variant="primary" onClick={submitRegistration}>
                Submit registration
              </Button>
            )}
          </div>
        </div>
      </Modal>

      {/* Secure Google-Verified Forgot Password Modal */}
      <Modal
        open={fpOpen}
        onClose={() => !fpBusy && setFpOpen(false)}
        title="Reset resident password"
        subtitle="Verify your Google account to securely update your hostel password."
        maxWidth="max-w-md"
      >
        {fpStage === 'lookup' ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface-subtle)] p-3.5 text-xs text-[var(--ui-ink)] space-y-2 leading-relaxed">
              <div className="font-semibold text-[var(--ui-heading)]">
                Option 1: Instant online verification
              </div>
              <p>
                Sign in with the Google email address linked to your resident profile to
                set a new permanent password that syncs immediately across all devices.
              </p>
            </div>

            {onVerifyGoogleReset && (
              <Button
                type="button"
                variant="primary"
                className="w-full"
                disabled={fpBusy || !authReady}
                onClick={handleGoogleVerifyReset}
              >
                <Cloud className="w-4 h-4" />
                {fpBusy ? 'Verifying Google account...' : 'Verify with Google & reset password'}
              </Button>
            )}

            <div className="rounded-lg border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-3.5 text-xs text-[#7D5E23] dark:text-[#F4C46B] space-y-1 leading-relaxed">
              <div className="font-semibold">
                Option 2: No Google account linked / Offline
              </div>
              <p>
                For account security, password resets cannot be bypassed locally without
                verification. Contact the hostel administrator to issue a 7-day temporary
                password from your resident profile.
              </p>
            </div>

            {fpError && (
              <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]">
                {fpError}
              </div>
            )}

            <div className="flex justify-start pt-1">
              <BackButton onClick={() => setFpOpen(false)} label="Back to Sign in" />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {fpVerifiedResident && (
              <div className="rounded-lg border border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] p-3 text-xs text-[#226B4C] dark:text-[#7AD3A8] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Verified as <b>{fpVerifiedResident.name}</b> ({fpVerifiedResident.un})
                  {fpVerifiedEmail ? ` · ${fpVerifiedEmail}` : ''}
                </span>
              </div>
            )}
            <Field label="New password (8+ chars, letters & numbers)">
              <input
                type="password"
                value={fpNewPw}
                onChange={(e) => setFpNewPw(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Repeat new password">
              <input
                type="password"
                value={fpNewPw2}
                onChange={(e) => setFpNewPw2(e.target.value)}
                className={inputCls}
              />
            </Field>
            {fpError && (
              <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]">
                {fpError}
              </div>
            )}
            <div className="flex justify-between gap-2 pt-2">
              <BackButton
                onClick={() => !fpBusy && setFpStage('lookup')}
                label="Back"
              />
              <Button
                variant="primary"
                disabled={fpBusy}
                onClick={handleFpReset}
              >
                <KeyRound className="w-4 h-4" />
                {fpBusy ? 'Saving & syncing...' : 'Save new password'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Secure Account Activation Modal */}
      <Modal
        open={actOpen}
        onClose={() => !actBusy && setActOpen(false)}
        title="Activate resident account"
        subtitle="Enter the activation code sent after administrator approval and choose your password."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleActivateAccount} className="space-y-4">
          <Field label="Username, WhatsApp number, or email *">
            <input
              value={actIdentifier}
              onChange={(e) => setActIdentifier(e.target.value)}
              placeholder="e.g. TNC-0005 or your email"
              className={inputCls}
            />
          </Field>
          <Field label="Activation code *">
            <input
              value={actCode}
              onChange={(e) => setActCode(e.target.value.toUpperCase())}
              placeholder="ACT-XXXX-XXXX"
              className={`${inputCls} font-mono tracking-wider uppercase`}
            />
          </Field>
          <Field label="Choose your password (8+ chars, letters & numbers) *">
            <input
              type="password"
              value={actPw}
              onChange={(e) => setActPw(e.target.value)}
              placeholder="Create a strong password"
              className={inputCls}
            />
          </Field>
          <Field label="Confirm password *">
            <input
              type="password"
              value={actPw2}
              onChange={(e) => setActPw2(e.target.value)}
              placeholder="Repeat password"
              className={inputCls}
            />
          </Field>
          {actError && (
            <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs font-medium text-[#A23B36] dark:text-[#F49B96]">
              {actError}
            </div>
          )}
          <div className="flex justify-between gap-2 pt-2 border-t border-[var(--ui-border)]">
            <BackButton
              onClick={() => !actBusy && setActOpen(false)}
              label="Back to Sign in"
            />
            <Button type="submit" variant="primary" disabled={actBusy}>
              <KeyRound className="w-4 h-4" />
              {actBusy ? 'Activating...' : 'Activate & sign in'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

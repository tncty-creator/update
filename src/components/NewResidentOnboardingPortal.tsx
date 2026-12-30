import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  EDU_LEVELS,
  FUNDING_SOURCES,
  ID_TYPES,
  STUDY_STAGES,
  parseAcademicYearFromStage,
  today,
  uid,
} from '../lib/constants';
import {
  buildBlankInspectionItems,
  compressPhotoFile,
  getTemplateForRoom,
} from '../lib/inventory';
import type {
  HostelState,
  InspectionDeclaration,
  InspectionItemRecord,
  RegistrationRequest,
  SyncOutcome,
} from '../types';
import { BrandLogo, Button, Field, StatusLabel, inputCls } from './ui';

interface NewResidentOnboardingPortalProps {
  state: HostelState;
  cloudUid?: string | null;
  cloudEmail?: string | null;
  cloudDisplayName?: string | null;
  updateStateAndSync: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  onRefreshStatus?: () => void;
  onSignOut: () => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const DECL_OPTIONS: Array<{
  value: InspectionDeclaration;
  label: string;
  activeCls: string;
}> = [
  {
    value: 'Present and satisfactory',
    label: 'Satisfactory',
    activeCls:
      'border-[#226B4C] bg-[#ECF6F1] text-[#226B4C] dark:border-[#7AD3A8] dark:bg-[#173528] dark:text-[#7AD3A8]',
  },
  {
    value: 'Present but damaged',
    label: 'Damaged',
    activeCls:
      'border-[#C28A28] bg-[#FCF7EC] text-[#7D5E23] dark:border-[#F4C46B] dark:bg-[#3A2B12] dark:text-[#F4C46B]',
  },
  {
    value: 'Missing',
    label: 'Missing',
    activeCls:
      'border-[#B84B46] bg-[#FAE9E8] text-[#A23B36] dark:border-[#F49B96] dark:bg-[#3B1E1D] dark:text-[#F49B96]',
  },
  {
    value: 'Not applicable',
    label: 'N/A',
    activeCls:
      'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]',
  },
];

export const NewResidentOnboardingPortal: React.FC<NewResidentOnboardingPortalProps> = ({
  state,
  cloudUid,
  cloudEmail,
  cloudDisplayName,
  updateStateAndSync,
  onRefreshStatus,
  onSignOut,
  notify,
}) => {
  const emailLower = (cloudEmail || '').trim().toLowerCase();

  // Match any existing submitted registration for this Google account
  const existingReg: RegistrationRequest | undefined = useMemo(() => {
    const list = state.regs || [];
    if (cloudUid) {
      const byUid = list.find((r) => r.ownerUid === cloudUid && r.st !== 'Rejected');
      if (byUid) return byUid;
    }
    if (emailLower) {
      const byEmail = list.find(
        (r) => (r.email || '').toLowerCase() === emailLower && r.st !== 'Rejected'
      );
      if (byEmail) return byEmail;
    }
    return undefined;
  }, [state.regs, cloudUid, emailLower]);

  // Match any submitted check-in checklist tied to this registration
  const existingCheckIn = useMemo(() => {
    if (!existingReg) return undefined;
    return (state.inventoryInspections || []).find(
      (i) =>
        i.type === 'check_in' &&
        (i.sid === existingReg.id || (cloudUid && i.ownerUid === cloudUid))
    );
  }, [state.inventoryInspections, existingReg, cloudUid]);

  const templateInfo = useMemo(
    () => getTemplateForRoom(state, 'default'),
    [state]
  );

  // Determine initial visible step (1 = Terms, 2 = Profile, 3 = Inventory Checklist, 4 = Awaiting Verification)
  const computeInitialStep = (): 1 | 2 | 3 | 4 => {
    if (existingReg && existingCheckIn) return 4;
    if (existingReg && existingReg.st !== 'Info requested') return 3;
    if (existingReg && existingReg.st === 'Info requested') return 2;
    return 1;
  };

  const [step, setStep] = useState<1 | 2 | 3 | 4>(computeInitialStep);
  const [termsChecked, setTermsChecked] = useState(Boolean(existingReg));
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  // Step 2 Profile state
  const [profile, setProfile] = useState({
    name: existingReg?.name || cloudDisplayName || '',
    preferredName: existingReg?.preferredName || '',
    email: existingReg?.email || cloudEmail || '',
    wa: existingReg?.wa || '',
    dob: existingReg?.dob || '',
    address: existingReg?.address || '',
    pref: (existingReg?.pref || 'WhatsApp') as 'WhatsApp' | 'Email',
    cat: (existingReg?.cat || 'Student') as 'Student' | 'Non-student resident',
    inst: existingReg?.inst || '',
    prog: existingReg?.prog || '',
    lvl: existingReg?.lvl || 'Undergraduate',
    stg: existingReg?.stg || 'Year 1',
    reg: existingReg?.reg || '',
    idt: existingReg?.idt || 'Student ID',
    idn: existingReg?.idn || '',
    idimg: existingReg?.idimg || '',
    sn: existingReg?.sn || '',
    srel: existingReg?.srel || 'Parent',
    sp1: existingReg?.sp1 || '',
    fund: existingReg?.fund || 'Parent',
    nn: existingReg?.nn || '',
    nrel: existingReg?.nrel || '',
    np1: existingReg?.np1 || '',
    consent: (existingReg?.consent || 'No') as 'Yes' | 'No',
  });

  const [createdRegId, setCreatedRegId] = useState<string>(existingReg?.id || '');
  const activeRegId = existingReg?.id || createdRegId;

  // Step 3 Check-In Inventory Checklist state (always starts strictly Unchecked)
  const [items, setItems] = useState<InspectionItemRecord[]>(() =>
    buildBlankInspectionItems(templateInfo.items)
  );
  const [invConfirmed, setInvConfirmed] = useState(false);
  const [invSummary, setInvSummary] = useState('');
  const [skippedChecklist, setSkippedChecklist] = useState(false);

  const hostelBrand = state.cfg.shortName?.trim() || 'TNCTY';
  const isHoliday = state.cfg.semesterStatus === 'holiday';

  const handleIdPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void compressPhotoFile(file).then((url) => {
      setProfile((prev) => ({ ...prev, idimg: url }));
    });
  };

  const handleStep1Continue = () => {
    setFormError('');
    if (!termsChecked) {
      setFormError('Please read and agree to the hostel rules & terms to continue.');
      return;
    }
    setStep(2);
  };

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setFormError('');

    const cleanName = profile.name.trim();
    const cleanEmail = (profile.email || cloudEmail || '').trim().toLowerCase();
    const cleanPhone = profile.wa.trim();
    const phoneDigits = cleanPhone.replace(/\D/g, '');

    if (!cleanName) {
      setFormError('Enter your full legal name.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setFormError('Enter a valid email address (your Google account email).');
      return;
    }
    if (phoneDigits.length < 9) {
      setFormError('Enter a valid WhatsApp / phone number.');
      return;
    }
    if (profile.cat === 'Student' && !profile.inst.trim()) {
      setFormError('Enter your institution name.');
      return;
    }
    if (!profile.idn.trim()) {
      setFormError('Enter your Student ID, National ID, or passport number.');
      return;
    }
    if (!profile.sn.trim() || !profile.sp1.trim()) {
      setFormError('Enter your sponsor full name and phone number.');
      return;
    }
    if (!profile.nn.trim() || !profile.np1.trim()) {
      setFormError('Enter your next of kin full name and phone number.');
      return;
    }
    if (profile.consent !== 'Yes') {
      setFormError('Confirm permission to share next of kin contact details.');
      return;
    }

    setBusy(true);
    try {
      const regId = activeRegId || `reg_${uid()}`;
      const nowIso = new Date().toISOString();
      const academicYear =
        profile.cat === 'Student'
          ? parseAcademicYearFromStage(profile.stg)
          : undefined;

      const outcome = await updateStateAndSync((d) => {
        const existingIdx = d.regs.findIndex((r) => r.id === regId);
        const payload: RegistrationRequest = {
          id: regId,
          ...(cloudUid ? { ownerUid: cloudUid } : {}),
          name: cleanName,
          preferredName: profile.preferredName.trim() || undefined,
          email: cleanEmail,
          wa: cleanPhone,
          dob: profile.dob || undefined,
          address: profile.address.trim() || undefined,
          cat: profile.cat,
          inst: profile.inst.trim() || undefined,
          prog: profile.prog.trim() || undefined,
          lvl: profile.lvl,
          stg: profile.stg,
          academicYear,
          reg: profile.reg.trim() || undefined,
          idt: profile.idt,
          idn: profile.idn.trim(),
          idimg: profile.idimg || undefined,
          sn: profile.sn.trim(),
          srel: profile.srel.trim() || undefined,
          sp1: profile.sp1.trim(),
          fund: profile.fund,
          nn: profile.nn.trim(),
          nrel: profile.nrel.trim() || undefined,
          np1: profile.np1.trim(),
          consent: profile.consent,
          pref: profile.pref,
          emailVerified: Boolean(cloudUid),
          date: today(),
          st: 'Awaiting approval',
          history: [
            ...(existingIdx >= 0 ? d.regs[existingIdx].history || [] : []),
            {
              at: nowIso,
              by: cleanName,
              action: 'Submitted',
              note: `3-step check-in Step 2 completed (Terms v${d.cfg.termsV} accepted).`,
            },
          ],
        };
        if (existingIdx >= 0) {
          d.regs[existingIdx] = payload;
        } else {
          d.regs.push(payload);
        }
        d.log.push({
          t: nowIso,
          m: `New resident profile submitted via 3-step check-in: ${cleanName}`,
          actor: cleanName,
          cat: 'Resident',
        });
      });

      if (!outcome.localOk) {
        setFormError(outcome.message || 'Could not save your profile.');
        return;
      }
      setCreatedRegId(regId);
      setStep(3);
      notify(
        outcome.cloudStatus === 'synced'
          ? 'Profile submitted to administrator! Now complete Step 3: Check-In Inventory Checklist.'
          : 'Profile saved! Now complete Step 3: Check-In Inventory Checklist.',
        'success'
      );
    } finally {
      setBusy(false);
    }
  };

  const updateDecl = (idx: number, declaration: InspectionDeclaration) => {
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

  const handleSubmitChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setFormError('');

    const unchecked = items.filter((it) => it.declaration === 'Unchecked');
    if (unchecked.length > 0) {
      setFormError(
        `Please check every room item (${unchecked.length} still unchecked).`
      );
      return;
    }
    if (!invConfirmed) {
      setFormError('Tick the confirmation checkbox before submitting your check-in checklist.');
      return;
    }

    setBusy(true);
    try {
      const nowIso = new Date().toISOString();
      const targetSid = activeRegId || `reg_${uid()}`;
      const outcome = await updateStateAndSync((d) => {
        if (!d.inventoryInspections) d.inventoryInspections = [];
        d.inventoryInspections.unshift({
          id: `insp_${uid()}`,
          type: 'check_in',
          inspectionMode: 'resident_checkin',
          sid: targetSid,
          ...(cloudUid ? { ownerUid: cloudUid } : {}),
          ...(emailLower ? { ownerEmail: emailLower } : {}),
          roomId: 'pending_allocation',
          semId: Math.max(1, Number(d.cfg.sid) || 1),
          templateId: templateInfo.templateId,
          residentConfirmed: true,
          submittedAt: nowIso,
          status: 'Submitted',
          items,
          summaryNote: invSummary.trim() || undefined,
        });
        d.log.push({
          t: nowIso,
          m: `Check-in inventory checklist submitted by ${profile.name || cloudEmail || 'New resident'} (awaiting verification)`,
          actor: profile.name || 'New resident',
          cat: 'Room',
        });
      });

      if (!outcome.localOk) {
        setFormError(outcome.message || 'Could not submit inventory checklist.');
        return;
      }
      setStep(4);
      notify(
        'Check-in complete! Awaiting administrator verification to unlock full portal services.',
        'success'
      );
    } finally {
      setBusy(false);
    }
  };

  const stepsMeta = [
    { num: 1 as const, label: 'Agree to Terms', icon: <FileText className="w-4 h-4" /> },
    { num: 2 as const, label: 'Create Profile', icon: <UserPlus className="w-4 h-4" /> },
    { num: 3 as const, label: 'Room Checklist', icon: <ClipboardCheck className="w-4 h-4" /> },
  ];

  const checkedCount = items.filter((i) => i.declaration !== 'Unchecked').length;
  const flaggedCount = items.filter(
    (i) => i.declaration === 'Present but damaged' || i.declaration === 'Missing'
  ).length;

  return (
    <div className="min-h-screen bg-[var(--ui-canvas)] text-[var(--ui-ink)] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-[var(--ui-surface)] border-b border-[var(--ui-border)] px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="bg-white rounded-lg p-1 border border-[var(--ui-border)] shrink-0">
            <BrandLogo className="h-8 w-auto" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[var(--ui-accent)] truncate">
              {state.cfg.name || `${hostelBrand} Hostel`}
            </div>
            <div className="font-display font-bold text-sm sm:text-base text-[var(--ui-heading)] truncate">
              New Resident 3-Step Check-In
            </div>
          </div>
        </div>
        <Button variant="ghost" size="sm" onClick={onSignOut}>
          <LogOut className="w-4 h-4" />
          <span className="hidden sm:inline">Sign out</span>
        </Button>
      </header>

      {/* Semester / Holiday Status Bar */}
      <div
        className={`px-4 sm:px-6 py-2 text-xs border-b flex flex-wrap items-center justify-between gap-2 ${
          isHoliday
            ? 'border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] text-[#7D5E23] dark:text-[#F4C46B]'
            : 'border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] text-[#226B4C] dark:text-[#7AD3A8]'
        }`}
      >
        <span className="font-medium">
          {isHoliday
            ? `Holiday Period · Between Semesters${state.cfg.holidayNotice ? ` — ${state.cfg.holidayNotice}` : ''}`
            : `${state.cfg.sem} · Active Semester (${state.cfg.start} → ${state.cfg.end})`}
        </span>
        {cloudEmail && <span className="opacity-85">Signed in: {cloudEmail}</span>}
      </div>

      <main className="flex-1 w-full max-w-3xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Visible 3-Step Progress Header */}
        <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-4 sm:p-5">
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {stepsMeta.map((st) => {
              const completed =
                step === 4
                  ? st.num < 3 || (Boolean(existingCheckIn) || !skippedChecklist)
                  : step > st.num;
              const active = step === st.num;
              return (
                <div
                  key={st.num}
                  className={`flex flex-col sm:flex-row items-center gap-2 p-2.5 sm:p-3 rounded-xl border text-center sm:text-left transition-all ${
                    completed
                      ? 'border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] text-[#226B4C] dark:text-[#7AD3A8]'
                      : active
                        ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-heading)]'
                        : 'border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)]'
                  }`}
                >
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                      completed
                        ? 'bg-[#226B4C] text-white'
                        : active
                          ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                          : 'bg-[var(--ui-border)] text-[var(--ui-muted)]'
                    }`}
                  >
                    {completed ? <CheckCircle2 className="w-4 h-4" /> : st.num}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider opacity-75">
                      Step {st.num} of 3
                    </div>
                    <div className="text-xs font-semibold truncate">{st.label}</div>
                  </div>
                </div>
              );
            })}
          </div>
          {step === 4 && (
            <div className="mt-3 pt-3 border-t border-[var(--ui-border)] flex items-center justify-center gap-2 text-xs font-semibold text-[#7D5E23] dark:text-[#F4C46B]">
              <Clock className="w-4 h-4" />
              Status: Awaiting Administrator Verification
            </div>
          )}
        </div>

        {/* STEP 1: Agree to Terms */}
        {step === 1 && (
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-5 sm:p-6 space-y-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                Step 1 of 3
              </div>
              <h2 className="text-lg font-bold text-[var(--ui-heading)] mt-0.5">
                Welcome to {hostelBrand} Hostel — Agree to Rules &amp; Terms
              </h2>
              <p className="text-xs text-[var(--ui-muted)] mt-1">
                Version {state.cfg.termsV} · Published {state.cfg.termsPublishedAt}. Read and accept before creating your resident profile.
              </p>
            </div>

            <div className="rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-4 text-sm text-[var(--ui-ink)] leading-relaxed whitespace-pre-wrap max-h-80 overflow-y-auto">
              {state.cfg.terms}
            </div>

            <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface-subtle)] text-xs sm:text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={termsChecked}
                onChange={(e) => setTermsChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-medium text-[var(--ui-heading)]">
                I have read, understood, and agree to abide by {state.cfg.name} rules, inventory inspection procedures, and rental terms.
              </span>
            </label>

            {formError && (
              <div className="rounded-lg bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96] text-xs px-3 py-2">
                {formError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ui-border)]">
              <Button variant="secondary" onClick={onSignOut}>
                Back to Sign in
              </Button>
              <Button variant="primary" onClick={handleStep1Continue}>
                Agree &amp; Continue to Step 2
              </Button>
            </div>
          </div>
        )}

        {/* STEP 2: Create Profile & Submit to Administrator */}
        {step === 2 && (
          <form
            onSubmit={handleSubmitProfile}
            className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                Step 2 of 3
              </div>
              <h2 className="text-lg font-bold text-[var(--ui-heading)] mt-0.5">
                Create your profile &amp; submit to administrator
              </h2>
              <p className="text-xs text-[var(--ui-muted)] mt-1">
                Complete your personal, identity, sponsor, and emergency contact details directly in the portal.
              </p>
            </div>

            {existingReg?.st === 'Info requested' && existingReg.reason && (
              <div className="rounded-lg border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] p-3 text-xs text-[#7D5E23] dark:text-[#F4C46B]">
                <b>Administrator requested more information:</b> {existingReg.reason}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Full legal name *">
                <input
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                  placeholder="Enter your full legal name"
                  className={inputCls}
                />
              </Field>
              <Field label="Preferred first name">
                <input
                  value={profile.preferredName}
                  onChange={(e) => setProfile({ ...profile, preferredName: e.target.value })}
                  placeholder="What we should call you"
                  className={inputCls}
                />
              </Field>
              <Field label="Google / Email address *">
                <input
                  type="email"
                  value={profile.email}
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                  placeholder="you@gmail.com"
                  className={inputCls}
                />
              </Field>
              <Field label="WhatsApp / Phone number *">
                <input
                  type="tel"
                  value={profile.wa}
                  onChange={(e) => setProfile({ ...profile, wa: e.target.value })}
                  placeholder="0991234567"
                  className={inputCls}
                />
              </Field>
              <Field label="Date of birth">
                <input
                  type="date"
                  value={profile.dob}
                  onChange={(e) => setProfile({ ...profile, dob: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Resident category">
                <select
                  value={profile.cat}
                  onChange={(e) =>
                    setProfile({
                      ...profile,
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
                value={profile.address}
                onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                placeholder="District / area / residential address"
                className={inputCls}
              />
            </Field>

            {profile.cat === 'Student' && (
              <div className="pt-3 border-t border-[var(--ui-border)] space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                  Academic details
                </h3>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label="Institution *">
                    <input
                      value={profile.inst}
                      onChange={(e) => setProfile({ ...profile, inst: e.target.value })}
                      placeholder="e.g. University of Malawi"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Programme of study">
                    <input
                      value={profile.prog}
                      onChange={(e) => setProfile({ ...profile, prog: e.target.value })}
                      placeholder="e.g. BSc Computer Science"
                      className={inputCls}
                    />
                  </Field>
                  <Field label="Education level">
                    <select
                      value={profile.lvl}
                      onChange={(e) => setProfile({ ...profile, lvl: e.target.value })}
                      className={inputCls}
                    >
                      {EDU_LEVELS.map((l) => (
                        <option key={l}>{l}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Year / stage of study">
                    <select
                      value={profile.stg}
                      onChange={(e) => setProfile({ ...profile, stg: e.target.value })}
                      className={inputCls}
                    >
                      {STUDY_STAGES.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[var(--ui-border)] space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                Identity verification
              </h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Document type">
                  <select
                    value={profile.idt}
                    onChange={(e) => setProfile({ ...profile, idt: e.target.value })}
                    className={inputCls}
                  >
                    {ID_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Document number *">
                  <input
                    value={profile.idn}
                    onChange={(e) => setProfile({ ...profile, idn: e.target.value })}
                    className={inputCls}
                  />
                </Field>
              </div>
              <Field label="Photo of identity document (optional)">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleIdPhoto}
                  className={inputCls}
                />
              </Field>
              {profile.idimg && (
                <img
                  src={profile.idimg}
                  alt="ID preview"
                  className="max-h-32 rounded-lg border border-[var(--ui-border)] object-contain"
                />
              )}
            </div>

            <div className="pt-3 border-t border-[var(--ui-border)] space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                Sponsor &amp; Next of Kin
              </h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Sponsor full name *">
                  <input
                    value={profile.sn}
                    onChange={(e) => setProfile({ ...profile, sn: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Sponsor phone *">
                  <input
                    value={profile.sp1}
                    onChange={(e) => setProfile({ ...profile, sp1: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Relationship">
                  <input
                    value={profile.srel}
                    onChange={(e) => setProfile({ ...profile, srel: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Funding source">
                  <select
                    value={profile.fund}
                    onChange={(e) => setProfile({ ...profile, fund: e.target.value })}
                    className={inputCls}
                  >
                    {FUNDING_SOURCES.map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Next of kin full name *">
                  <input
                    value={profile.nn}
                    onChange={(e) => setProfile({ ...profile, nn: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Next of kin phone *">
                  <input
                    value={profile.np1}
                    onChange={(e) => setProfile({ ...profile, np1: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Next of kin relationship">
                  <input
                    value={profile.nrel}
                    onChange={(e) => setProfile({ ...profile, nrel: e.target.value })}
                    className={inputCls}
                  />
                </Field>
                <Field label="Permission to share details *">
                  <select
                    value={profile.consent}
                    onChange={(e) =>
                      setProfile({ ...profile, consent: e.target.value as 'Yes' | 'No' })
                    }
                    className={inputCls}
                  >
                    <option value="No">No</option>
                    <option value="Yes">Yes, I have permission</option>
                  </select>
                </Field>
              </div>
            </div>

            {formError && (
              <div className="rounded-lg bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96] text-xs px-3 py-2">
                {formError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--ui-border)]">
              <Button type="button" variant="secondary" onClick={() => setStep(1)}>
                Back to Terms
              </Button>
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? 'Submitting profile...' : 'Submit Profile & Go to Step 3'}
              </Button>
            </div>
          </form>
        )}

        {/* STEP 3: Check-In Room Inventory Checklist */}
        {step === 3 && (
          <form
            onSubmit={handleSubmitChecklist}
            className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                  Step 3 of 3
                </div>
                <h2 className="text-lg font-bold text-[var(--ui-heading)] mt-0.5">
                  Check-In Room Inventory Checklist
                </h2>
                <p className="text-xs text-[var(--ui-muted)] mt-1">
                  Tap the condition of every item you find in your room so it is saved for easy verification when checking out later.
                </p>
              </div>
              <StatusLabel tone={checkedCount === items.length ? 'green' : 'amber'}>
                {checkedCount}/{items.length} checked
              </StatusLabel>
            </div>

            <div className="divide-y divide-[var(--ui-border)]">
              {items.map((item, idx) => (
                <div key={item.itemId} className="py-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-sm text-[var(--ui-heading)]">
                        {item.itemName}
                      </span>{' '}
                      <span className="text-[var(--ui-muted)]">
                        (Expected ×{item.expectedQty})
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {DECL_OPTIONS.map((opt) => {
                      const active = item.declaration === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => updateDecl(idx, opt.value)}
                          className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                            active
                              ? opt.activeCls
                              : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] hover:bg-[var(--ui-surface-subtle)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={item.comment || ''}
                      onChange={(e) => updateItemField(idx, { comment: e.target.value })}
                      placeholder="Optional note (e.g. scratch on desk corner)"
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
                      className="max-h-24 rounded border border-[var(--ui-border)]"
                    />
                  )}
                </div>
              ))}
            </div>

            {flaggedCount > 0 && (
              <div className="rounded-lg border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] px-3 py-2 text-xs text-[#7D5E23] dark:text-[#F4C46B]">
                {flaggedCount} item(s) noted as damaged or missing at check-in. These will be preserved on your record for checkout comparison.
              </div>
            )}

            <Field label="Overall room notes (optional)">
              <input
                value={invSummary}
                onChange={(e) => setInvSummary(e.target.value)}
                placeholder="Any notes about keys, lighting, or room condition"
                className={inputCls}
              />
            </Field>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={invConfirmed}
                onChange={(e) => setInvConfirmed(e.target.checked)}
                className="mt-0.5"
              />
              <span className="text-[var(--ui-heading)]">
                I confirm I personally checked each item above and this reflects the condition found at check-in.
              </span>
            </label>

            {formError && (
              <div className="rounded-lg bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[#A23B36] dark:text-[#F49B96] text-xs px-3 py-2">
                {formError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--ui-border)]">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setStep(2)}
                >
                  Back to Profile
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSkippedChecklist(true);
                    setStep(4);
                  }}
                >
                  Finish checklist later &amp; await verification
                </Button>
              </div>
              <Button type="submit" variant="primary" disabled={busy}>
                <CheckCircle2 className="w-4 h-4" />
                {busy ? 'Submitting...' : 'Submit Check-In Checklist'}
              </Button>
            </div>
          </form>
        )}

        {/* STEP 4: Awaiting Administrator Verification */}
        {step === 4 && (
          <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-2xl p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-[#FCF7EC] dark:bg-[#3A2B12] border border-[#E6D5AE] dark:border-[#6E5322] text-[#7D5E23] dark:text-[#F4C46B] mx-auto flex items-center justify-center">
              <ShieldCheck className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <StatusLabel tone="amber">Awaiting Verification</StatusLabel>
              <h2 className="text-xl font-bold text-[var(--ui-heading)] pt-1">
                Thank you, {existingReg?.preferredName || profile.preferredName || (existingReg?.name || profile.name).split(' ')[0] || 'Resident'}!
              </h2>
              <p className="text-sm text-[var(--ui-muted)] max-w-md mx-auto leading-relaxed">
                Your registration is submitted and waiting for the {hostelBrand} Hostel administrator to verify your details and assign your room. Once verified, all portal services will unlock automatically when you open the app with your registered Google account.
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 text-left text-xs pt-2">
              <div className="rounded-xl border border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] p-3.5 space-y-1">
                <div className="font-semibold text-[#226B4C] dark:text-[#7AD3A8] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Step 1: Terms
                </div>
                <div className="opacity-85">Accepted rules v{state.cfg.termsV}</div>
              </div>
              <div className="rounded-xl border border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] p-3.5 space-y-1">
                <div className="font-semibold text-[#226B4C] dark:text-[#7AD3A8] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Step 2: Profile
                </div>
                <div className="opacity-85 truncate">
                  {existingReg?.name || profile.name}
                </div>
              </div>
              <div
                className={`rounded-xl border p-3.5 space-y-1 ${
                  existingCheckIn || !skippedChecklist
                    ? 'border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528]'
                    : 'border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12]'
                }`}
              >
                <div
                  className={`font-semibold flex items-center gap-1.5 ${
                    existingCheckIn || !skippedChecklist
                      ? 'text-[#226B4C] dark:text-[#7AD3A8]'
                      : 'text-[#7D5E23] dark:text-[#F4C46B]'
                  }`}
                >
                  {existingCheckIn || !skippedChecklist ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Clock className="w-4 h-4" />
                  )}
                  Step 3: Checklist
                </div>
                <div className="opacity-85">
                  {existingCheckIn || !skippedChecklist
                    ? 'Submitted for verification'
                    : 'Pending room arrival'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-3 border-t border-[var(--ui-border)]">
              {!existingCheckIn && skippedChecklist && (
                <Button variant="secondary" size="sm" onClick={() => setStep(3)}>
                  Complete Room Checklist now
                </Button>
              )}
              {onRefreshStatus && (
                <Button variant="primary" size="sm" onClick={onRefreshStatus}>
                  <RefreshCw className="w-3.5 h-3.5" />
                  Check Verification Status
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={onSignOut}>
                Sign out
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

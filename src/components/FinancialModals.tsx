import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Check, MessageCircle, Mail } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  ID_TYPES,
  PAYMENT_METHODS,
  PLAN_LABELS,
  addDays,
  addMonths,
  fmtMoney,
  genActivationCode,
  genTempPassword,
  getPortalUrl,
  hashPw,
  monthLabel,
  parseAcademicYearFromStage,
  stageFromAcademicYear,
  today,
  uid,
  waLink,
} from '../lib/constants';
import {
  getResidentFinancials,
  getRoomOccupancyCount,
  postJournal,
  residentStayRange,
  reverseJournal,
} from '../lib/ledger';
import { computeNextSemesterDraft } from '../lib/semester';
import type {
  HostelState,
  HolidayStay,
  Payment,
  PaymentAllocation,
  PaymentMethod,
  PaymentPurpose,
  RentalPlan,
  Resident,
  Room,
  StayCharging,
  StayType,
} from '../types';
import { Button, Field, Modal, inputCls } from './ui';

interface BaseProps {
  open: boolean;
  onClose: () => void;
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

/* ---------------- Add / Edit Resident Modal (FIXED SAVE!) ---------------- */
export const ResidentFormModal: React.FC<
  BaseProps & {
    editing?: Resident | null;
    prefill?: {
      name?: string;
      preferredName?: string;
      phone?: string;
      email?: string;
      cat?: 'Student' | 'Non-student resident';
      pref?: 'WhatsApp' | 'Email';
      aid?: string;
      rid?: string;
      extra?: Partial<Resident>;
    } | null;
    onCreated?: (resident: Resident, tempPassword: string, activationCode?: string) => void;
  }
> = ({ open, onClose, state, updateState, notify, editing, prefill, onCreated }) => {
  const isNew = !editing;
  const [name, setName] = useState('');
  const [preferredName, setPreferredName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [dob, setDob] = useState('');
  const [cat, setCat] = useState<'Student' | 'Non-student resident'>('Student');
  const [academicYear, setAcademicYear] = useState<string>('');
  const [roomId, setRoomId] = useState('');
  const [plan, setPlan] = useState<RentalPlan | ''>('monthly');
  const [rentalRate, setRentalRate] = useState('');
  const [since, setSince] = useState(today());
  const [specialNote, setSpecialNote] = useState('');
  const [activationMode, setActivationMode] = useState<'activation_link' | 'temp_password'>(
    'activation_link'
  );
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editing) {
      setName(editing.name);
      setPreferredName(editing.preferredName || '');
      setPhone(editing.phone || '');
      setEmail(editing.email || '');
      setDob(editing.dob || '');
      setCat(editing.cat || 'Student');
      const yr =
        editing.academicYear ?? parseAcademicYearFromStage(editing.stg);
      setAcademicYear(yr ? String(yr) : '');
      setRoomId(editing.room || '');
      setPlan(editing.plan);
      setRentalRate(String(editing.rentalRate || 0));
      setSince(editing.since || today());
      setSpecialNote(editing.specialNote || '');
    } else {
      setName(prefill?.name || '');
      setPreferredName(prefill?.preferredName || prefill?.extra?.preferredName || '');
      setPhone(prefill?.phone || '');
      setEmail(prefill?.email || '');
      setDob(prefill?.extra?.dob || '');
      setCat(prefill?.cat || 'Student');
      const yr =
        prefill?.extra?.academicYear ??
        parseAcademicYearFromStage(prefill?.extra?.stg);
      setAcademicYear(yr ? String(yr) : '1');
      setActivationMode('activation_link');
      const firstOpenRoom = state.rooms.find(
        (r) =>
          getRoomOccupancyCount(state, r.id, state.cfg.start, state.cfg.end) < r.cap
      );
      const chosenRoom = firstOpenRoom?.id || '';
      setRoomId(chosenRoom);
      setPlan('monthly');
      const defaultRate = firstOpenRoom
        ? firstOpenRoom.cap > 1
          ? state.cfg.rD
          : state.cfg.rS
        : state.cfg.rS;
      setRentalRate(defaultRate > 0 ? String(defaultRate) : '');
      setSince(today());
      setSpecialNote('');
    }
  }, [open, editing, prefill, state.rooms, state.cfg.rS, state.cfg.rD, state.cfg.start, state.cfg.end]);

  // Auto-suggest configured room rental rate when switching room or plan on new residents
  const applySuggestedRate = (nextRoomId: string, nextPlan: RentalPlan | '') => {
    if (!isNew) return;
    const r = state.rooms.find((x) => x.id === nextRoomId);
    if (!r) return;
    if (nextPlan === 'strict') {
      if (state.cfg.rM > 0) setRentalRate(String(state.cfg.rM));
    } else if (nextPlan !== 'special') {
      const rate = r.cap > 1 ? state.cfg.rD : state.cfg.rS;
      if (rate > 0) setRentalRate(String(rate));
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter the resident full name.');
      return;
    }

    // Enforce permanent one-email-per-resident uniqueness across ALL residents (active, former, suspended)
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail) {
      const dupRes = state.students.find(
        (s) => s.id !== editing?.id && (s.email || '').toLowerCase() === cleanEmail
      );
      if (dupRes) {
        setError(
          dupRes.former
            ? `Email ${cleanEmail} belongs to former resident ${dupRes.name} (${dupRes.un}). Open their profile and use "Reactivate returning resident" instead of creating a duplicate account.`
            : `Email ${cleanEmail} already belongs to ${dupRes.name} (${dupRes.un}). Each email address maps to one permanent resident identity.`
        );
        return;
      }
    }

    if (!roomId) {
      setError('Choose a room for this resident.');
      return;
    }
    if (!plan) {
      setError('Choose a rental agreement / payment plan.');
      return;
    }

    const room = state.rooms.find((x) => x.id === roomId);
    if (!room) {
      setError('Selected room was not found.');
      return;
    }

    const stayRange = residentStayRange(state, { plan, since });
    const occupied = getRoomOccupancyCount(
      state,
      roomId,
      stayRange.start,
      stayRange.end,
      editing?.id
    );
    if (occupied >= room.cap) {
      setError(`${room.name} is already at full capacity (${occupied}/${room.cap}) for those dates.`);
      return;
    }

    let finalRate = Number(rentalRate);
    if (!(finalRate > 0)) {
      if (plan === 'strict' && state.cfg.rM > 0) finalRate = state.cfg.rM;
      else if (plan !== 'strict') finalRate = room.cap > 1 ? state.cfg.rD : state.cfg.rS;
    }
    if (!(finalRate > 0)) {
      setError(
        'Enter the agreed rental rate (must be greater than 0), or configure default rates in Rooms.'
      );
      return;
    }
    if (plan === 'special' && !specialNote.trim()) {
      setError('Enter a brief note explaining this special negotiated rental agreement.');
      return;
    }

    const parsedYear =
      cat === 'Student' && ['1', '2', '3', '4', '5'].includes(academicYear)
        ? (Number(academicYear) as 1 | 2 | 3 | 4 | 5)
        : undefined;

    if (isNew) {
      const useLink = activationMode === 'activation_link';
      const tempPw = useLink ? '' : genTempPassword();
      const actCode = useLink ? genActivationCode() : undefined;
      let createdResident: Resident | null = null;
      const ok = updateState((d) => {
        d.cfg.un = (d.cfg.un || 0) + 1;
        const id = `s_${uid()}`;
        const un = `TNC-${String(d.cfg.un).padStart(4, '0')}`;
        const res: Resident = {
          ...(prefill?.extra || {}),
          id,
          un,
          name: cleanName,
          preferredName: preferredName.trim() || undefined,
          phone: phone.trim(),
          email: cleanEmail || undefined,
          dob: dob.trim() || undefined,
          pref: prefill?.pref || 'WhatsApp',
          cat,
          academicYear: parsedYear ?? prefill?.extra?.academicYear,
          stg: parsedYear
            ? stageFromAcademicYear(parsedYear)
            : prefill?.extra?.stg,
          academicYearUpdatedAt: parsedYear ? today() : undefined,
          room: roomId,
          rentalRate: finalRate,
          plan,
          specialNote: specialNote.trim() || undefined,
          since: since || today(),
          activated: !useLink,
          actTokenHash: actCode ? hashPw(actCode) : undefined,
          actExp: actCode ? addDays(today(), 7) : undefined,
          pin: tempPw ? hashPw(tempPw) : '',
          must: !useLink,
          tmpExp: !useLink ? addDays(today(), 7) : undefined,
          stayHistory: [
            {
              id: uid(),
              semId: d.cfg.sid,
              semName: d.cfg.sem,
              roomId,
              roomName: room.name,
              plan,
              rentalRate: finalRate,
              startDate: since || today(),
              clearanceStatus: 'Active',
            },
          ],
          createdAt: today(),
        };
        d.students.push(res);

        // Book initial rental receivable in the double-entry ledger for semester agreements
        if (plan !== 'strict') {
          postJournal(d, {
            date: since || today(),
            description: `Rental charge · ${cleanName} (${d.cfg.sem})`,
            sourceType: 'rental_charge',
            sourceId: id,
            postedBy: 'Administrator',
            lines: [
              { accountCode: '1100', debit: finalRate, credit: 0, residentId: id },
              { accountCode: '4000', debit: 0, credit: finalRate, residentId: id },
            ],
          });
        } else {
          // Strictly monthly: book opening month charge in full
          postJournal(d, {
            date: since || today(),
            description: `Opening month rental · ${cleanName}`,
            sourceType: 'rental_charge',
            sourceId: id,
            postedBy: 'Administrator',
            lines: [
              { accountCode: '1100', debit: finalRate, credit: 0, residentId: id },
              { accountCode: '4000', debit: 0, credit: finalRate, residentId: id },
            ],
          });
        }

        if (prefill?.aid) {
          const app = d.apps.find((a) => a.id === prefill.aid);
          if (app) app.st = 'Admitted';
          const bk = (d.publicBookings || []).find((b) => b.id === prefill.aid);
          if (bk) bk.st = 'Admitted';
        }
        if (prefill?.rid) {
          const reg = d.regs.find((r) => r.id === prefill.rid);
          if (reg) {
            const nowIso = new Date().toISOString();
            reg.st = 'Approved';
            reg.reviewedAt = nowIso;
            reg.reviewedBy = 'Administrator';
            reg.history = [
              ...(reg.history || []),
              {
                at: nowIso,
                action: 'Approved',
                by: 'Administrator',
                note: `Admitted to ${room.name} (${un})`,
              },
            ];
            // Re-link any check-in checklist submitted during onboarding to the approved resident & room
            if (Array.isArray(d.inventoryInspections)) {
              d.inventoryInspections.forEach((insp) => {
                if (insp.sid === prefill.rid) {
                  insp.sid = id;
                  insp.roomId = roomId;
                  if (reg.ownerUid && !insp.ownerUid) insp.ownerUid = reg.ownerUid;
                  if (cleanEmail && !insp.ownerEmail) insp.ownerEmail = cleanEmail;
                }
              });
            }
          }
        }

        // Referral attribution: credit referring resident when their referred friend is admitted
        const refCode = (prefill?.extra?.referredByCode || '').trim().toUpperCase();
        if (refCode || prefill?.extra?.referredBySid) {
          const referrer = d.students.find(
            (s) =>
              s.id !== id &&
              ((prefill?.extra?.referredBySid && s.id === prefill.extra.referredBySid) ||
                (refCode && (s.referralCode || s.un || '').toUpperCase() === refCode))
          );
          if (referrer) {
            res.referredByCode = refCode || (referrer.referralCode || referrer.un || '').toUpperCase();
            res.referredBySid = referrer.id;
            referrer.referralAdmittedCount = (referrer.referralAdmittedCount || 0) + 1;
            const autoGrant = d.showcase?.referralPriorityEnabled ?? d.cfg.referralPriorityEnabled ?? true;
            if (autoGrant) {
              referrer.referralPriorityBadge = true;
              if (!referrer.referralRewardNote) {
                referrer.referralRewardNote =
                  d.showcase?.referralRewardText ||
                  d.cfg.referralRewardText ||
                  'Priority room selection badge unlocked for next semester.';
              }
            }
            if (!Array.isArray(d.notifications)) d.notifications = [];
            d.notifications.unshift({
              id: `notif_ref_${uid()}`,
              recipientRole: 'resident',
              sid: referrer.id,
              ...(referrer.ownerUid ? { ownerUid: referrer.ownerUid } : {}),
              title: 'Referral admitted!',
              body: `${cleanName} has been admitted using your referral code.${autoGrant ? ' Your Priority Room Selection badge is now active.' : ''}`,
              category: 'Announcement',
              linkTab: 'home',
              createdAt: new Date().toISOString(),
              read: false,
              dedupeKey: `ref_admitted_${referrer.id}_${cleanName.toLowerCase().replace(/\s+/g, '_')}`,
            });
            d.log.push({
              t: new Date().toISOString(),
              m: `Referral credited to ${referrer.name} for admitting ${cleanName}`,
              actor: 'Administrator',
              cat: 'Resident',
            });
          }
        }

        d.log.push({
          t: new Date().toISOString(),
          m: `Resident admitted: ${cleanName} (${un}) · ${room.name} · ${fmtMoney(finalRate, d.cfg.cur)}`,
          actor: 'Administrator',
          cat: 'Resident',
        });

        createdResident = res;
      });

      if (ok && createdResident) {
        notify(`${cleanName} saved successfully.`, 'success');
        onClose();
        onCreated?.(createdResident, tempPw, actCode);
      }
    } else if (editing) {
      const ok = updateState((d) => {
        const target = d.students.find((x) => x.id === editing.id);
        if (!target) return;
        const oldRate = target.rentalRate;
        target.name = cleanName;
        target.preferredName = preferredName.trim() || undefined;
        target.phone = phone.trim();
        target.email = cleanEmail || undefined;
        target.dob = dob.trim() || undefined;
        target.cat = cat;
        if (cat === 'Student' && parsedYear) {
          if (target.academicYear !== parsedYear) {
            target.academicYearUpdatedAt = today();
          }
          target.academicYear = parsedYear;
          target.stg = stageFromAcademicYear(parsedYear);
        } else if (cat !== 'Student') {
          target.academicYear = undefined;
        }
        target.room = roomId;
        target.plan = plan;
        target.rentalRate = finalRate;
        target.since = since || target.since;
        target.specialNote = specialNote.trim() || undefined;

        // Post ledger adjustment if agreed rental rate changed so accounting stays reconciled
        if (finalRate !== oldRate) {
          const diff = finalRate - oldRate;
          postJournal(d, {
            date: today(),
            description: `Rental rate adjustment · ${cleanName}`,
            sourceType: 'adjustment',
            sourceId: target.id,
            postedBy: 'Administrator',
            lines:
              diff > 0
                ? [
                    { accountCode: '1100', debit: diff, credit: 0, residentId: target.id },
                    { accountCode: '4000', debit: 0, credit: diff, residentId: target.id },
                  ]
                : [
                    { accountCode: '4000', debit: -diff, credit: 0, residentId: target.id },
                    { accountCode: '1100', debit: 0, credit: -diff, residentId: target.id },
                  ],
          });
        }

        d.log.push({
          t: new Date().toISOString(),
          m: `Resident updated: ${cleanName}`,
          actor: 'Administrator',
          cat: 'Resident',
        });
      });
      if (ok) {
        notify(`${cleanName} updated.`, 'success');
        onClose();
      }
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isNew ? 'Add resident & rental agreement' : 'Edit resident'}
      subtitle={
        isNew
          ? 'Saves directly to local storage and posts the opening rental agreement.'
          : editing?.un
      }
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Full legal name *">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Chikondi Banda"
              className={inputCls}
              autoFocus
            />
          </Field>
          <Field label="Preferred first name (greetings)">
            <input
              value={preferredName}
              onChange={(e) => setPreferredName(e.target.value)}
              placeholder="e.g. Chiko (optional)"
              className={inputCls}
            />
          </Field>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Resident category">
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value as 'Student' | 'Non-student resident')}
              className={inputCls}
            >
              <option value="Student">Student</option>
              <option value="Non-student resident">Non-student resident</option>
            </select>
          </Field>
          {cat === 'Student' ? (
            <Field label="Current academic year">
              <select
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className={inputCls}
              >
                <option value="1">Year 1 (FRESHMAN)</option>
                <option value="2">Year 2 (CONTIE)</option>
                <option value="3">Year 3 (ASSOCIATE)</option>
                <option value="4">Year 4 (AMBUYE FINALE)</option>
                <option value="5">Year 5 (GALANTA)</option>
                <option value="">Research / Other stage</option>
              </select>
            </Field>
          ) : (
            <div />
          )}
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <Field label="WhatsApp / phone number">
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="0991234567"
              className={inputCls}
            />
          </Field>
          <Field label="Email address (unique ID)">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="resident@email.com"
              className={inputCls}
            />
          </Field>
          <Field label="Date of birth (birthday wishes)">
            <input
              type="date"
              max={today()}
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>

        <Field label="Room allocation *">
          <select
            value={roomId}
            onChange={(e) => {
              setRoomId(e.target.value);
              applySuggestedRate(e.target.value, plan);
            }}
            className={inputCls}
          >
            <option value="">Choose a room</option>
            {state.rooms.map((r) => {
              const occ = getRoomOccupancyCount(
                state,
                r.id,
                state.cfg.start,
                state.cfg.end,
                editing?.id
              );
              return (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.type} · {occ}/{r.cap} occupied)
                </option>
              );
            })}
          </select>
        </Field>

        <Field label="Rental agreement / payment plan *">
          <select
            value={plan}
            onChange={(e) => {
              const p = e.target.value as RentalPlan;
              setPlan(p);
              applySuggestedRate(roomId, p);
            }}
            className={inputCls}
          >
            <option value="">Choose a rental plan</option>
            {(Object.entries(PLAN_LABELS) as Array<[RentalPlan, string]>).map(
              ([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              )
            )}
          </select>
        </Field>

        <div className="grid sm:grid-cols-2 gap-3">
          <Field
            label={
              plan === 'strict'
                ? `Monthly rental rate (${state.cfg.cur}) *`
                : `Total semester rental (${state.cfg.cur}) *`
            }
            hint={
              plan === 'strict'
                ? `Default monthly: ${fmtMoney(state.cfg.rM, state.cfg.cur)}`
                : `Single: ${fmtMoney(state.cfg.rS, state.cfg.cur)} · Shared: ${fmtMoney(state.cfg.rD, state.cfg.cur)}`
            }
          >
            <input
              type="number"
              min="1"
              step="any"
              value={rentalRate}
              onChange={(e) => setRentalRate(e.target.value)}
              placeholder="e.g. 450000"
              className={`${inputCls} tabular-nums`}
            />
          </Field>
          <Field label="Room secured / start date">
            <input
              type="date"
              value={since}
              onChange={(e) => setSince(e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>

        {plan === 'special' && (
          <Field label="Reason / conditions for special agreement *">
            <input
              value={specialNote}
              onChange={(e) => setSpecialNote(e.target.value)}
              placeholder="Authorised negotiated rate notes"
              className={inputCls}
            />
          </Field>
        )}

        {isNew && (
          <Field label="Account activation method">
            <select
              value={activationMode}
              onChange={(e) =>
                setActivationMode(e.target.value as 'activation_link' | 'temp_password')
              }
              className={inputCls}
            >
              <option value="activation_link">
                Secure 7-day activation link &amp; code (resident chooses own password)
              </option>
              <option value="temp_password">
                Issue 7-day temporary password (for offline hand-off)
              </option>
            </select>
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

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ui-border)]">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            {isNew ? 'Save resident' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

/* ---------------- Activation Credentials Modal ---------------- */
export const CredentialsModal: React.FC<{
  open: boolean;
  onClose: () => void;
  state: HostelState;
  resident: Resident | null;
  tempPassword: string;
  activationCode?: string;
}> = ({ open, onClose, state, resident, tempPassword, activationCode }) => {
  const [copied, setCopied] = useState(false);
  const [portalUrl, setPortalUrl] = useState(() => getPortalUrl());

  useEffect(() => {
    if (open) setPortalUrl(getPortalUrl());
  }, [open]);

  if (!resident) return null;

  const cleanUrl = portalUrl.trim();
  const isActivationFlow = Boolean(activationCode);
  let activationUrl = cleanUrl;
  if (isActivationFlow && cleanUrl && activationCode) {
    try {
      const u = new URL(cleanUrl);
      u.searchParams.set('activate', activationCode);
      u.searchParams.set('u', resident.un);
      activationUrl = u.toString();
    } catch {
      const sep = cleanUrl.includes('?') ? '&' : '?';
      activationUrl = `${cleanUrl}${sep}activate=${encodeURIComponent(activationCode)}&u=${encodeURIComponent(resident.un)}`;
    }
  }

  const greetingName = resident.preferredName?.trim() || resident.name.split(' ')[0];
  const hostelBrand = state.cfg.shortName?.trim() || 'TNCTY';
  const googleLine = resident.email
    ? `Please open the app using your Google account registered with ${hostelBrand}: ${resident.email}`
    : `Please open the app and tap "Continue with Google" using the Google account registered with ${hostelBrand}.`;
  const message = isActivationFlow
    ? [
        `Welcome to ${hostelBrand} Hostel, ${greetingName}! Your resident account is ready.`,
        googleLine,
        cleanUrl ? `Open the ${hostelBrand} Portal here: ${cleanUrl}` : '',
        `Resident ID: ${resident.un}`,
        `If you prefer offline password sign-in, use activation code: ${activationCode} (valid 7 days)`,
        activationUrl ? `Activation link: ${activationUrl}` : '',
        state.cfg.slogan ? `${state.cfg.slogan}.` : '',
      ]
        .filter(Boolean)
        .join('\n')
    : [
        `Welcome to ${hostelBrand} Hostel, ${greetingName}! Your resident account has been created.`,
        googleLine,
        cleanUrl ? `Open the ${hostelBrand} Portal here: ${cleanUrl}` : '',
        `Resident ID: ${resident.un}`,
        tempPassword
          ? `Offline backup password (optional, valid 7 days): ${tempPassword}`
          : '',
        state.cfg.slogan ? `${state.cfg.slogan}.` : '',
      ]
        .filter(Boolean)
        .join('\n');

  const copyText = () => {
    navigator.clipboard?.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isActivationFlow ? 'Account approved · Activation link' : 'Resident account credentials'}
      subtitle={`Send ${isActivationFlow ? 'activation details' : 'sign-in details'} to ${resident.name}`}
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div className="rounded-lg bg-[var(--ui-accent-soft)] p-4 grid grid-cols-2 gap-3 text-xs">
          <div>
            <div className="text-[var(--ui-muted)]">Username</div>
            <div className="font-mono font-bold text-sm text-[var(--ui-heading)] mt-0.5">
              {resident.un}
            </div>
          </div>
          <div>
            <div className="text-[var(--ui-muted)]">
              {isActivationFlow ? '7-day activation code' : 'Temporary password'}
            </div>
            <div className="font-mono font-bold text-sm text-[var(--ui-heading)] mt-0.5">
              {isActivationFlow ? activationCode : tempPassword}
            </div>
          </div>
        </div>
        <Field label="Portal URL included in activation/sign-in link">
          <input
            type="url"
            value={portalUrl}
            onChange={(e) => setPortalUrl(e.target.value)}
            placeholder="https://..."
            className={inputCls}
          />
        </Field>
        <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 text-xs text-[var(--ui-muted)] leading-relaxed whitespace-pre-wrap break-all">
          {message}
        </div>
        {portalUrl.includes('ais-dev-') && (
          <div className="rounded-lg border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] px-3 py-2 text-[11px] text-[#7D5E23] dark:text-[#F4C46B]">
            That link is your private dev preview. Replace it with your published or shared app link before sending.
          </div>
        )}
        <p className="text-xs text-[var(--ui-subtle)] leading-relaxed">
          {isActivationFlow
            ? 'The resident uses the activation link/code to set their own password (it activates immediately and never prompts for a second password change), or signs in with Google using their registered email.'
            : 'Once published, paste your permanent live URL above. Residents signing in from their own phones can also tap Continue with Google using the email saved on their profile.'}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ui-border)]">
          <Button variant="secondary" size="sm" onClick={copyText}>
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
          {resident.phone && (
            <a
              href={waLink(resident.phone, message, state.cfg.cc)}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="primary" size="sm">
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </Button>
            </a>
          )}
          {resident.email && (
            <a
              href={`mailto:${resident.email}?subject=${encodeURIComponent(
                `Your ${state.cfg.name} account`
              )}&body=${encodeURIComponent(message)}`}
            >
              <Button variant="secondary" size="sm">
                <Mail className="w-3.5 h-3.5" />
                Email
              </Button>
            </a>
          )}
          <Button variant="ghost" size="sm" onClick={onClose} className="ml-auto">
            Done
          </Button>
        </div>
      </div>
    </Modal>
  );
};

/* ---------------- Payment Modal (Separate Rental / Advance / Damage / Pending) ---------------- */
export const PaymentModal: React.FC<
  BaseProps & {
    purpose: PaymentPurpose;
    presetResidentId?: string;
    asPending?: boolean;
    onApproved?: (payment: Payment) => void;
  }
> = ({
  open,
  onClose,
  state,
  updateState,
  notify,
  purpose,
  presetResidentId,
  asPending = false,
  onApproved,
}) => {
  const activeResidents = useMemo(
    () => state.students.filter((s) => !s.former),
    [state.students]
  );

  const [sid, setSid] = useState('');
  const [date, setDate] = useState(today());
  const [amt, setAmt] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Airtel Money');
  const [ref, setRef] = useState('');
  const [periodLabel, setPeriodLabel] = useState('');
  const [strictMonth, setStrictMonth] = useState(today().slice(0, 7));
  const [advMonths, setAdvMonths] = useState(1);
  const [advStartMonth, setAdvStartMonth] = useState(addMonths(today(), 1).slice(0, 7));
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    const chosen = presetResidentId || activeResidents[0]?.id || '';
    setSid(chosen);
    setDate(today());
    setAmt('');
    setMethod('Airtel Money');
    setRef('');
    const curYm = today().slice(0, 7);
    setStrictMonth(curYm);
    setAdvMonths(1);
    setAdvStartMonth(addMonths(today(), 1).slice(0, 7));
    if (purpose === 'damage') setPeriodLabel('Damage recovery');
    else if (purpose === 'advance')
      setPeriodLabel(monthLabel(addMonths(today(), 1).slice(0, 7)));
    else if (purpose === 'reservation') {
      const nextSem = computeNextSemesterDraft(state.cfg);
      setPeriodLabel(`Room reservation · ${nextSem.nextSemName}`);
      if ((state.cfg.reservationFeeAmount || 0) > 0) {
        setAmt(String(state.cfg.reservationFeeAmount));
      }
    } else if (purpose === 'refund') setPeriodLabel(`Refund · ${state.cfg.sem}`);
    else setPeriodLabel(monthLabel(curYm));
  }, [open, purpose, presetResidentId, activeResidents, state.cfg]);

  const selectedResident = state.students.find((s) => s.id === sid);
  const isStrictMonthlyRent = selectedResident?.plan === 'strict' && purpose === 'rent';
  const selectedFin = selectedResident
    ? getResidentFinancials(state, selectedResident)
    : null;

  const advanceAllocations: PaymentAllocation[] = useMemo(() => {
    if (purpose !== 'advance') return [];
    const total = Number(amt) || 0;
    const count = Math.max(1, Math.min(12, advMonths));
    const each = Math.floor(total / count);
    return Array.from({ length: count }, (_, i) => {
      const ym = addMonths(`${advStartMonth}-01`, i).slice(0, 7);
      return {
        period: monthLabel(ym),
        amount: i === count - 1 ? total - each * (count - 1) : each,
      };
    });
  }, [purpose, amt, advMonths, advStartMonth]);

  const titleMap: Record<PaymentPurpose, string> = {
    rent: asPending ? 'Mark rental payment pending' : 'Receive rental payment',
    advance: 'Record advance rental payment',
    damage: 'Pay damage charge',
    reservation: 'Receive reservation fee (non-refundable)',
    refund: 'Record rental refund',
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!selectedResident || !selectedFin) {
      setError('Select a resident.');
      return;
    }
    const amount = Number(amt);
    if (!(amount > 0)) {
      setError('Enter a valid amount greater than zero.');
      return;
    }
    const cleanRef = ref.trim() || `REF-${uid().toUpperCase()}`;

    // Duplicate reference guard
    const dupApproved = state.pays.some(
      (p) => !p.rev && p.ref.toLowerCase() === cleanRef.toLowerCase()
    );
    const dupPending = state.pend.some(
      (p) => p.status === 'Pending' && p.ref.toLowerCase() === cleanRef.toLowerCase()
    );
    if ((dupApproved || dupPending) && ref.trim()) {
      setError('That transaction reference has already been recorded.');
      return;
    }

    if (purpose === 'damage' && selectedFin.damageOutstanding <= 0) {
      setError('This resident currently has no outstanding damage charges.');
      return;
    }
    if (purpose === 'damage' && amount > selectedFin.damageOutstanding + 0.01) {
      setError(
        `Damage payment cannot exceed the outstanding damage charge (${fmtMoney(
          selectedFin.damageOutstanding,
          state.cfg.cur
        )}).`
      );
      return;
    }
    if (purpose === 'refund' && amount > selectedFin.totalReceived + 0.01) {
      setError(
        `Refund cannot exceed total refundable receipts (${fmtMoney(
          selectedFin.totalReceived,
          state.cfg.cur
        )}).`
      );
      return;
    }

    if (isStrictMonthlyRent && !strictMonth) {
      setError('Select the specific rental month covered by this strictly monthly payment.');
      return;
    }

    const finalPeriodLabel =
      purpose === 'advance'
        ? advanceAllocations.map((a) => a.period).join(', ')
        : isStrictMonthlyRent
          ? monthLabel(strictMonth)
          : periodLabel.trim() || state.cfg.sem;

    if (asPending) {
      const ok = updateState((d) => {
        d.pend.push({
          id: `pend_${uid()}`,
          sid: selectedResident.id,
          type: purpose,
          date,
          amt: amount,
          method,
          ref: cleanRef,
          note: `${method} · ${cleanRef}`,
          periodLabel: finalPeriodLabel,
          allocations: purpose === 'advance' ? advanceAllocations : undefined,
          by: 'admin',
          status: 'Pending',
          submittedAt: new Date().toISOString(),
        });
        if (purpose === 'reservation') {
          const targetRes = d.students.find((x) => x.id === selectedResident.id);
          if (targetRes) {
            targetRes.ren = { st: 'Reservation fee pending verification', at: date };
            targetRes.leaving = false;
          }
        }
        d.log.push({
          t: new Date().toISOString(),
          m: `Pending payment recorded for ${selectedResident.name}: ${fmtMoney(amount, d.cfg.cur)}`,
          actor: 'Administrator',
          cat: 'Finance',
        });
      });
      if (ok) {
        notify('Payment added to Pending Verification queue.', 'success');
        onClose();
      }
      return;
    }

    let createdPayment: Payment | null = null;
    const ok = updateState((d) => {
      d.cfg.rc = (d.cfg.rc || 0) + 1;
      const rc = `TNCTY-${String(d.cfg.rc).padStart(5, '0')}`;
      const payId = `p_${uid()}`;

      // Balanced double-entry posting!
      const je =
        purpose === 'refund'
          ? postJournal(d, {
              date,
              description: `Refund issued ${rc} · ${selectedResident.name}`,
              sourceType: 'refund',
              sourceId: payId,
              postedBy: 'Administrator',
              lines: [
                { accountCode: '1100', debit: amount, credit: 0, residentId: selectedResident.id },
                { accountCode: '1000', debit: 0, credit: amount, residentId: selectedResident.id },
              ],
            })
          : postJournal(d, {
              date,
              description: `${titleMap[purpose]} ${rc} · ${selectedResident.name}`,
              sourceType:
                purpose === 'damage'
                  ? 'damage_payment'
                  : purpose === 'advance'
                    ? 'advance_payment'
                    : purpose === 'reservation'
                      ? 'reservation_fee'
                      : 'rental_payment',
              sourceId: payId,
              postedBy: 'Administrator',
              lines: [
                {
                  accountCode: '1000',
                  debit: amount,
                  credit: 0,
                  residentId: selectedResident.id,
                  note: cleanRef,
                },
                {
                  accountCode:
                    purpose === 'damage'
                      ? '1200'
                      : purpose === 'advance'
                        ? '2000'
                        : purpose === 'reservation'
                          ? '4300'
                          : '1100',
                  debit: 0,
                  credit: amount,
                  residentId: selectedResident.id,
                  note: finalPeriodLabel,
                },
              ],
            });

      const payment: Payment = {
        id: payId,
        rc,
        sid: selectedResident.id,
        sem: d.cfg.sid,
        type: purpose,
        date,
        amt: amount,
        method,
        ref: cleanRef,
        note: `${method} · ${cleanRef}`,
        periodLabel: finalPeriodLabel,
        allocations: purpose === 'advance' ? advanceAllocations : undefined,
        journalId: je.id,
        by: 'Administrator',
      };
      d.pays.push(payment);
      if (purpose === 'reservation') {
        const resTarget = d.students.find((x) => x.id === selectedResident.id);
        if (resTarget) {
          const targetSemId = (Number(d.cfg.sid) || 1) + 1;
          resTarget.ren = { st: 'Space reserved', at: date };
          resTarget.leaving = false;
          resTarget.reservationFeePaidSemId = targetSemId;
          resTarget.reservationFeeAmount = amount;
          resTarget.reservationFeePaidAt = date;
        }
      }
      d.log.push({
        t: new Date().toISOString(),
        m: `${titleMap[purpose]} ${rc}: ${fmtMoney(amount, d.cfg.cur)} (${selectedResident.name})`,
        actor: 'Administrator',
        cat: 'Finance',
      });
      createdPayment = payment;
    });

    if (ok && createdPayment) {
      notify(`${titleMap[purpose]} posted & receipt generated.`, 'success');
      onClose();
      onApproved?.(createdPayment);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titleMap[purpose]}
      subtitle={
        purpose === 'damage'
          ? 'Strictly separate from rentals — does not reduce rental balance.'
          : purpose === 'advance'
            ? 'Recorded as unearned advance rental liability covering future months.'
            : purpose === 'reservation'
              ? 'Non-refundable booking fee recorded separately — does not reduce semester rental balance.'
              : asPending
                ? 'Will not affect balances or income until verified.'
                : 'Atomically updates the balanced ledger and issues an official receipt.'
      }
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Resident *">
          <select
            value={sid}
            onChange={(e) => setSid(e.target.value)}
            className={inputCls}
            disabled={Boolean(presetResidentId)}
          >
            <option value="">Select resident</option>
            {activeResidents.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.un})
              </option>
            ))}
          </select>
        </Field>

        {selectedFin && (
          <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3.5 py-2.5 grid grid-cols-3 gap-2 text-xs">
            <div>
              <div className="text-[var(--ui-muted)]">Rental balance</div>
              <div className="font-semibold tabular-nums text-[var(--ui-heading)]">
                {fmtMoney(selectedFin.outstandingBalance, state.cfg.cur)}
              </div>
            </div>
            <div>
              <div className="text-[var(--ui-muted)]">Received</div>
              <div className="font-semibold tabular-nums text-[#226B4C] dark:text-[#7AD3A8]">
                {fmtMoney(selectedFin.totalReceived, state.cfg.cur)}
              </div>
            </div>
            <div>
              <div className="text-[var(--ui-muted)]">Damages owed</div>
              <div className="font-semibold tabular-nums text-[#9A631A] dark:text-[#F4C46B]">
                {fmtMoney(selectedFin.damageOutstanding, state.cfg.cur)}
              </div>
            </div>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Transaction date *">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label={`Amount (${state.cfg.cur}) *`}>
            <input
              type="number"
              min="1"
              step="any"
              value={amt}
              onChange={(e) => setAmt(e.target.value)}
              placeholder="e.g. 200000"
              className={`${inputCls} tabular-nums`}
            />
          </Field>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Payment method">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className={inputCls}
            >
              {(state.cfg.paymentMethods?.length
                ? state.cfg.paymentMethods
                : PAYMENT_METHODS
              ).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Transaction reference">
            <input
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              placeholder="e.g. AM-99102"
              className={inputCls}
            />
          </Field>
        </div>

        {purpose === 'advance' ? (
          <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3.5 space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Starting month covered">
                <input
                  type="month"
                  value={advStartMonth}
                  onChange={(e) => setAdvStartMonth(e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="Number of months covered">
                <input
                  type="number"
                  min="1"
                  max="12"
                  value={advMonths}
                  onChange={(e) => setAdvMonths(Number(e.target.value) || 1)}
                  className={inputCls}
                />
              </Field>
            </div>
            {Number(amt) > 0 && (
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-[var(--ui-heading)]">
                  Allocation preview (shown on receipt):
                </div>
                {advanceAllocations.map((a) => (
                  <div key={a.period} className="flex justify-between text-[var(--ui-muted)]">
                    <span>{a.period}</span>
                    <span className="font-mono tabular-nums">
                      {fmtMoney(a.amount, state.cfg.cur)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : isStrictMonthlyRent ? (
          <Field label="Specific rental month covered (Strictly monthly) *">
            <div className="space-y-1.5">
              <input
                type="month"
                value={strictMonth}
                onChange={(e) => {
                  setStrictMonth(e.target.value);
                  if (e.target.value) setPeriodLabel(monthLabel(e.target.value));
                }}
                className={inputCls}
                required
              />
              <div className="text-[11px] text-[var(--ui-muted)]">
                Receipt will explicitly record: <b>{strictMonth ? monthLabel(strictMonth) : 'Select month'}</b>
              </div>
            </div>
          </Field>
        ) : (
          <Field
            label={
              purpose === 'reservation'
                ? 'Reservation semester / description'
                : 'Rental period / payment description'
            }
          >
            <input
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              placeholder="e.g. January 2027 or Instalment 1 of 2"
              className={inputCls}
            />
          </Field>
        )}

        {error && (
          <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs font-medium text-[#A23B36] dark:text-[#F49B96]">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--ui-border)]">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            {asPending ? 'Save as pending' : 'Post & issue receipt'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

/* ---------------- Reverse Payment Modal ---------------- */
export const ReversePaymentModal: React.FC<
  BaseProps & { payment: Payment | null }
> = ({ open, onClose, state, updateState, notify, payment }) => {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
    }
  }, [open]);

  if (!payment) return null;

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('A reversal reason is required for the audit trail.');
      return;
    }
    const ok = updateState((d) => {
      const target = d.pays.find((p) => p.id === payment.id);
      if (!target || target.rev) return;
      const revJe = reverseJournal(
        d,
        target.journalId,
        today(),
        reason.trim(),
        'Administrator'
      );
      target.rev = {
        date: today(),
        why: reason.trim(),
        by: 'Administrator',
        reversalJournalId: revJe?.id,
      };
      if (target.type === 'reservation') {
        const resTarget = d.students.find((s) => s.id === target.sid);
        const hasOtherResPay = d.pays.some(
          (p) =>
            p.id !== target.id &&
            p.sid === target.sid &&
            p.type === 'reservation' &&
            !p.rev &&
            p.sem >= d.cfg.sid
        );
        if (resTarget && !hasOtherResPay) {
          delete resTarget.reservationFeePaidSemId;
          delete resTarget.reservationFeeAmount;
          delete resTarget.reservationFeePaidAt;
          if (resTarget.ren?.st === 'Space reserved') {
            delete resTarget.ren;
          }
        }
      }
      d.log.push({
        t: new Date().toISOString(),
        m: `Payment REVERSED ${target.rc} (${fmtMoney(target.amt, d.cfg.cur)}): ${reason.trim()}`,
        actor: 'Administrator',
        cat: 'Finance',
      });
    });
    if (ok) {
      notify(`Payment ${payment.rc} reversed with audit entry.`, 'success');
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Reverse payment ${payment.rc}`}
      subtitle="Original record is preserved. A balancing reversal entry will be posted."
      maxWidth="max-w-md"
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        <div className="rounded-lg bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3 text-xs space-y-1">
          <div>
            Amount: <b className="font-mono">{fmtMoney(payment.amt, state.cfg.cur)}</b>
          </div>
          <div>Period: {payment.periodLabel}</div>
          <div>Reference: {payment.ref}</div>
        </div>
        <Field label="Reason for reversal *">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Duplicate entry or bounced transfer"
            className={inputCls}
            autoFocus
          />
        </Field>
        {error && (
          <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="danger">
            Post reversal
          </Button>
        </div>
      </form>
    </Modal>
  );
};

/* ---------------- Damage Charge Modal ---------------- */
export const DamageFormModal: React.FC<
  BaseProps & {
    presetResidentId?: string;
    presetDesc?: string;
    presetEvidence?: string;
  }
> = ({
  open,
  onClose,
  state,
  updateState,
  notify,
  presetResidentId,
  presetDesc,
  presetEvidence,
}) => {
  const residents = useMemo(
    () => state.students.filter((s) => !s.former || s.id === presetResidentId),
    [state.students, presetResidentId]
  );
  const [sid, setSid] = useState('');
  const [date, setDate] = useState(today());
  const [desc, setDesc] = useState('');
  const [amt, setAmt] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setSid(presetResidentId || residents[0]?.id || '');
    setDate(today());
    setDesc(presetDesc || '');
    setAmt('');
    setEvidenceNote(presetEvidence || '');
    setError('');
  }, [open, presetResidentId, presetDesc, presetEvidence, residents]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(amt);
    if (!sid || !desc.trim() || !(amount > 0)) {
      setError('Select a resident, describe the damage, and enter a valid cost.');
      return;
    }
    const resident = state.students.find((s) => s.id === sid);
    const ok = updateState((d) => {
      const id = `dmg_${uid()}`;
      const je = postJournal(d, {
        date,
        description: `Damage charge · ${desc.trim()} (${resident?.name || ''})`,
        sourceType: 'damage_charge',
        sourceId: id,
        postedBy: 'Administrator',
        lines: [
          { accountCode: '1200', debit: amount, credit: 0, residentId: sid },
          { accountCode: '4100', debit: 0, credit: amount, residentId: sid },
        ],
      });
      d.dmg.push({
        id,
        sid,
        date,
        desc: desc.trim(),
        amt: amount,
        evidenceNote: evidenceNote.trim() || undefined,
        journalId: je.id,
        recordedBy: 'Administrator',
      });
      d.log.push({
        t: new Date().toISOString(),
        m: `Damage charged ${fmtMoney(amount, d.cfg.cur)} to ${resident?.name || ''}: ${desc.trim()}`,
        actor: 'Administrator',
        cat: 'Finance',
      });
    });
    if (ok) {
      notify('Damage charge recorded separately from rentals.', 'success');
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add damage charge"
      subtitle="Tracked separately in the damage register and triggers a resident notification."
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <Field label="Resident *">
          <select
            value={sid}
            onChange={(e) => setSid(e.target.value)}
            className={inputCls}
            disabled={Boolean(presetResidentId)}
          >
            <option value="">Select resident</option>
            {residents.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.un})
              </option>
            ))}
          </select>
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Date *">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label={`Cost charged (${state.cfg.cur}) *`}>
            <input
              type="number"
              min="1"
              step="any"
              value={amt}
              onChange={(e) => setAmt(e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </Field>
        </div>
        <Field label="What was damaged *">
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="e.g. Broken window pane in Room 02"
            className={inputCls}
          />
        </Field>
        <Field label="Evidence / inspection notes (optional)">
          <input
            value={evidenceNote}
            onChange={(e) => setEvidenceNote(e.target.value)}
            placeholder="e.g. Photo taken during room inspection"
            className={inputCls}
          />
        </Field>
        {error && (
          <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Save damage charge
          </Button>
        </div>
      </form>
    </Modal>
  );
};

/* ---------------- Expense Modal ---------------- */
export const ExpenseFormModal: React.FC<BaseProps> = ({
  open,
  onClose,
  state,
  updateState,
  notify,
}) => {
  const [date, setDate] = useState(today());
  const [cat, setCat] = useState<string>(
    state.cfg.expenseCategories?.[0] || EXPENSE_CATEGORIES[0]
  );
  const [desc, setDesc] = useState('');
  const [amt, setAmt] = useState('');
  const [method, setMethod] = useState<PaymentMethod>(
    state.cfg.paymentMethods?.[0] || 'Bank transfer'
  );
  const [ref, setRef] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setDate(today());
    setCat(state.cfg.expenseCategories?.[0] || EXPENSE_CATEGORIES[0]);
    setDesc('');
    setAmt('');
    setMethod(state.cfg.paymentMethods?.[0] || 'Bank transfer');
    setRef('');
    setError('');
  }, [open, state.cfg.expenseCategories, state.cfg.paymentMethods]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(amt);
    if (!(amount > 0) || !desc.trim()) {
      setError('Enter a description and valid amount.');
      return;
    }
    const ok = updateState((d) => {
      const id = `exp_${uid()}`;
      const je = postJournal(d, {
        date,
        description: `Expense · ${cat}: ${desc.trim()}`,
        sourceType: 'expense',
        sourceId: id,
        postedBy: 'Administrator',
        lines: [
          { accountCode: '5000', debit: amount, credit: 0 },
          { accountCode: '1000', debit: 0, credit: amount },
        ],
      });
      d.exp.push({
        id,
        date,
        cat,
        desc: desc.trim(),
        amt: amount,
        method,
        ref: ref.trim() || undefined,
        by: 'Administrator',
        journalId: je.id,
      });
      d.log.push({
        t: new Date().toISOString(),
        m: `Expense paid (${cat}): ${fmtMoney(amount, d.cfg.cur)} · ${desc.trim()}`,
        actor: 'Administrator',
        cat: 'Finance',
      });
    });
    if (ok) {
      notify('Paid expense recorded in the ledger.', 'success');
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record paid expense"
      subtitle="Only expenses actually paid reduce the net cash position."
      maxWidth="max-w-md"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Date *">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Category">
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value)}
              className={inputCls}
            >
              {(state.cfg.expenseCategories?.length
                ? state.cfg.expenseCategories
                : EXPENSE_CATEGORIES
              ).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Description *">
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="e.g. Guard salary for December"
            className={inputCls}
          />
        </Field>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={`Amount (${state.cfg.cur}) *`}>
            <input
              type="number"
              min="1"
              step="any"
              value={amt}
              onChange={(e) => setAmt(e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </Field>
          <Field label="Payment method">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className={inputCls}
            >
              {(state.cfg.paymentMethods?.length
                ? state.cfg.paymentMethods
                : PAYMENT_METHODS
              ).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Reference / receipt number (optional)">
          <input
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            className={inputCls}
          />
        </Field>
        {error && (
          <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Save expense
          </Button>
        </div>
      </form>
    </Modal>
  );
};

/* ---------------- Room Add/Edit Modal ---------------- */
export const RoomFormModal: React.FC<BaseProps & { editing?: Room | null }> = ({
  open,
  onClose,
  state,
  updateState,
  notify,
  editing,
}) => {
  const [name, setName] = useState('');
  const [cap, setCap] = useState('1');
  const [type, setType] = useState<'Single' | 'Shared'>('Single');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName(editing?.name || '');
    setCap(String(editing?.cap || 1));
    setType(editing?.type || 'Single');
    setError('');
  }, [open, editing]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const capacity = Math.max(1, Number(cap) || 1);
    if (!name.trim()) {
      setError('Enter a room name.');
      return;
    }
    const ok = updateState((d) => {
      if (editing) {
        const target = d.rooms.find((r) => r.id === editing.id);
        if (target) {
          target.name = name.trim();
          target.cap = capacity;
          target.type = capacity > 1 ? 'Shared' : type;
        }
        d.log.push({
          t: new Date().toISOString(),
          m: `Room updated: ${name.trim()} (capacity ${capacity})`,
          actor: 'Administrator',
          cat: 'Room',
        });
      } else {
        d.rooms.push({
          id: `room_${uid()}`,
          name: name.trim(),
          cap: capacity,
          type: capacity > 1 ? 'Shared' : type,
        });
        d.log.push({
          t: new Date().toISOString(),
          m: `Room added: ${name.trim()} (capacity ${capacity})`,
          actor: 'Administrator',
          cat: 'Room',
        });
      }
    });
    if (ok) {
      notify(editing ? 'Room updated.' : 'Room added.', 'success');
      onClose();
    }
  };

  const handleDelete = () => {
    if (!editing) return;
    const active = state.students.some((s) => !s.former && s.room === editing.id);
    if (active) {
      setError('Cannot delete a room with active residents assigned.');
      return;
    }
    const ok = updateState((d) => {
      d.rooms = d.rooms.filter((r) => r.id !== editing.id);
      d.log.push({
        t: new Date().toISOString(),
        m: `Room removed: ${editing.name}`,
        actor: 'Administrator',
        cat: 'Room',
      });
    });
    if (ok) {
      notify('Room deleted.', 'info');
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${editing.name}` : 'Add room'}
      maxWidth="max-w-sm"
    >
      <form onSubmit={handleSave} className="space-y-4">
        <Field label="Room name *">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Room 09"
            className={inputCls}
            autoFocus
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Capacity (beds)">
            <input
              type="number"
              min="1"
              value={cap}
              onChange={(e) => setCap(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Room type">
            <select
              value={Number(cap) > 1 ? 'Shared' : type}
              onChange={(e) => setType(e.target.value as 'Single' | 'Shared')}
              className={inputCls}
            >
              <option value="Single">Single</option>
              <option value="Shared">Shared</option>
            </select>
          </Field>
        </div>
        {error && (
          <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]">
            {error}
          </div>
        )}
        <div className="flex items-center justify-between pt-2 border-t border-[var(--ui-border)]">
          {editing ? (
            <Button variant="danger" size="sm" onClick={handleDelete}>
              Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};

/* ---------------- Holiday / Short Stay Modal ---------------- */
export const StayFormModal: React.FC<BaseProps> = ({
  open,
  onClose,
  state,
  updateState,
  notify,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [idt, setIdt] = useState('National ID');
  const [idn, setIdn] = useState('');
  const [stayType, setStayType] = useState<StayType>('Holiday accommodation');
  const [charging, setCharging] = useState<StayCharging>('Fixed');
  const [arr, setArr] = useState(today());
  const [dep, setDep] = useState(addDays(today(), 14));
  const [room, setRoom] = useState('');
  const [acc, setAcc] = useState('');
  const [depo, setDepo] = useState('');
  const [wr, setWr] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Airtel Money');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setName('');
    setPhone('');
    setIdt('National ID');
    setIdn('');
    setStayType('Holiday accommodation');
    setCharging('Fixed');
    setArr(today());
    setDep(addDays(today(), 14));
    setRoom('');
    setAcc('');
    setDepo('');
    setWr('');
    setMethod('Airtel Money');
    setError('');
  }, [open]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Guest full name is required.');
      return;
    }
    if (dep < arr) {
      setError('Departure date cannot be before arrival date.');
      return;
    }
    if (room) {
      const rm = state.rooms.find((r) => r.id === room);
      const occ = getRoomOccupancyCount(state, room, arr, dep);
      if (rm && occ >= rm.cap) {
        setError(`${rm.name} is not free for those dates (${occ}/${rm.cap} occupied).`);
        return;
      }
    }
    const accAmt = Math.max(0, Number(acc) || 0);
    const depAmt = Math.max(0, Number(depo) || 0);
    if (depAmt === 0 && !wr.trim()) {
      setError('A security deposit is required by default, or enter a reason for waiving it.');
      return;
    }

    const ok = updateState((d) => {
      const id = `hol_${uid()}`;
      const ref = `HOL-${String(d.stays.length + 1).padStart(3, '0')}`;
      d.stays.push({
        id,
        ref,
        name: name.trim(),
        phone: phone.trim(),
        idt,
        idn: idn.trim(),
        stayType,
        charging,
        arr,
        dep,
        room,
        acc: accAmt,
        depo: depAmt,
        wr: depAmt === 0 ? wr.trim() : undefined,
        method,
      });

      if (accAmt > 0) {
        postJournal(d, {
          date: arr,
          description: `${stayType} ${ref} · ${name.trim()}`,
          sourceType: 'stay_accommodation',
          sourceId: id,
          postedBy: 'Administrator',
          lines: [
            { accountCode: '1000', debit: accAmt, credit: 0, stayId: id },
            { accountCode: '4200', debit: 0, credit: accAmt, stayId: id },
          ],
        });
      }
      if (depAmt > 0) {
        postJournal(d, {
          date: arr,
          description: `Refundable deposit held ${ref} · ${name.trim()}`,
          sourceType: 'stay_deposit',
          sourceId: id,
          postedBy: 'Administrator',
          lines: [
            { accountCode: '1000', debit: depAmt, credit: 0, stayId: id },
            { accountCode: '2100', debit: 0, credit: depAmt, stayId: id },
          ],
        });
      }

      d.log.push({
        t: new Date().toISOString(),
        m: `Short stay ${ref} registered: ${name.trim()} · rental ${fmtMoney(accAmt, d.cfg.cur)}, deposit ${fmtMoney(depAmt, d.cfg.cur)}`,
        actor: 'Administrator',
        cat: 'Finance',
      });
    });

    if (ok) {
      notify('Short stay saved. Deposit recorded as liability (not income).', 'success');
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New holiday / short stay"
      subtitle="Security deposits are posted as refundable liabilities, separate from income."
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSave} className="space-y-3.5">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Full name *">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Phone">
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="ID type">
            <select value={idt} onChange={(e) => setIdt(e.target.value)} className={inputCls}>
              {ID_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Field>
          <Field label="ID number">
            <input
              value={idn}
              onChange={(e) => setIdn(e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Arrangement type">
            <select
              value={stayType}
              onChange={(e) => setStayType(e.target.value as StayType)}
              className={inputCls}
            >
              <option>Holiday accommodation</option>
              <option>Supplementary exams</option>
              <option>Short stay</option>
            </select>
          </Field>
          <Field label="Charging method">
            <select
              value={charging}
              onChange={(e) => setCharging(e.target.value as StayCharging)}
              className={inputCls}
            >
              <option>Fixed</option>
              <option>Daily</option>
              <option>Weekly</option>
              <option>Monthly</option>
              <option>Negotiated</option>
            </select>
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Arrival date">
            <input
              type="date"
              value={arr}
              onChange={(e) => setArr(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Departure date">
            <input
              type="date"
              value={dep}
              onChange={(e) => setDep(e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Room allocation">
            <select value={room} onChange={(e) => setRoom(e.target.value)} className={inputCls}>
              <option value="">Not allocated</option>
              {state.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({getRoomOccupancyCount(state, r.id, arr, dep)}/{r.cap})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Payment method">
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className={inputCls}
            >
              {(state.cfg.paymentMethods?.length
                ? state.cfg.paymentMethods
                : PAYMENT_METHODS
              ).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label={`Accommodation rental (${state.cfg.cur})`}>
            <input
              type="number"
              min="0"
              value={acc}
              onChange={(e) => setAcc(e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </Field>
          <Field label={`Security deposit (${state.cfg.cur})`}>
            <input
              type="number"
              min="0"
              value={depo}
              onChange={(e) => setDepo(e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </Field>
        </div>
        {!(Number(depo) > 0) && (
          <Field label="Deposit waiver reason (required if deposit is 0)">
            <input
              value={wr}
              onChange={(e) => setWr(e.target.value)}
              placeholder="Explain why deposit was waived"
              className={inputCls}
            />
          </Field>
        )}
        {error && (
          <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Register short stay
          </Button>
        </div>
      </form>
    </Modal>
  );
};

/* ---------------- Short Stay Checkout & Deposit Settlement Modal ---------------- */
export const StayCheckoutModal: React.FC<
  BaseProps & { stay: HolidayStay | null }
> = ({ open, onClose, state, updateState, notify, stay }) => {
  const [outDate, setOutDate] = useState(today());
  const [ded, setDed] = useState('0');
  const [dedWhy, setDedWhy] = useState('');
  const [inspectionNote, setInspectionNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setOutDate(today());
      setDed('0');
      setDedWhy('');
      setInspectionNote('');
      setError('');
    }
  }, [open]);

  if (!stay) return null;
  const dedAmt = Math.max(0, Number(ded) || 0);
  const refundAmt = Math.max(0, stay.depo - dedAmt);

  const handleCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (dedAmt > stay.depo) {
      setError('Damage deduction cannot exceed the held security deposit.');
      return;
    }
    if (dedAmt > 0 && !dedWhy.trim()) {
      setError('Enter the verified reason for the deposit deduction.');
      return;
    }
    const ok = updateState((d) => {
      const target = d.stays.find((x) => x.id === stay.id);
      if (!target || target.out) return;
      target.out = outDate;
      target.ded = dedAmt;
      target.dedWhy = dedWhy.trim() || undefined;
      target.refunded = refundAmt;
      target.inspectionNote = inspectionNote.trim() || undefined;

      if (dedAmt > 0) {
        postJournal(d, {
          date: outDate,
          description: `Deposit deduction ${target.ref} · ${dedWhy.trim()}`,
          sourceType: 'stay_deposit_deduction',
          sourceId: target.id,
          postedBy: 'Administrator',
          lines: [
            { accountCode: '2100', debit: dedAmt, credit: 0, stayId: target.id },
            { accountCode: '4100', debit: 0, credit: dedAmt, stayId: target.id },
          ],
        });
      }
      if (refundAmt > 0) {
        postJournal(d, {
          date: outDate,
          description: `Deposit refunded ${target.ref} · ${target.name}`,
          sourceType: 'stay_deposit_refund',
          sourceId: target.id,
          postedBy: 'Administrator',
          lines: [
            { accountCode: '2100', debit: refundAmt, credit: 0, stayId: target.id },
            { accountCode: '1000', debit: 0, credit: refundAmt, stayId: target.id },
          ],
        });
      }

      d.log.push({
        t: new Date().toISOString(),
        m: `Short stay ${target.ref} checked out. Deduction: ${fmtMoney(dedAmt, d.cfg.cur)}. Refunded: ${fmtMoney(refundAmt, d.cfg.cur)}.`,
        actor: 'Administrator',
        cat: 'Finance',
      });
    });

    if (ok) {
      notify(
        `Checkout complete. Deposit refund due: ${fmtMoney(refundAmt, state.cfg.cur)}.`,
        'success'
      );
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Check out ${stay.name}`}
      subtitle={`${stay.ref} · Deposit held: ${fmtMoney(stay.depo, state.cfg.cur)}`}
      maxWidth="max-w-md"
    >
      <form onSubmit={handleCheckout} className="space-y-4">
        <Field label="Check-out date">
          <input
            type="date"
            value={outDate}
            onChange={(e) => setOutDate(e.target.value)}
            className={inputCls}
          />
        </Field>
        <Field label={`Verified damage deduction (${state.cfg.cur})`}>
          <input
            type="number"
            min="0"
            max={stay.depo}
            value={ded}
            onChange={(e) => setDed(e.target.value)}
            className={`${inputCls} tabular-nums`}
          />
        </Field>
        {dedAmt > 0 && (
          <Field label="Reason / evidence for deduction *">
            <input
              value={dedWhy}
              onChange={(e) => setDedWhy(e.target.value)}
              placeholder="e.g. Damaged bedside lamp"
              className={inputCls}
            />
          </Field>
        )}
        <Field label="Room inspection note">
          <input
            value={inspectionNote}
            onChange={(e) => setInspectionNote(e.target.value)}
            placeholder="e.g. Room keys returned, condition checked"
            className={inputCls}
          />
        </Field>
        <div className="rounded-lg bg-[var(--ui-accent-soft)] px-4 py-3 flex justify-between items-center text-sm">
          <span className="font-medium text-[var(--ui-accent)]">Net deposit refund due</span>
          <span className="font-bold font-mono tabular-nums text-[var(--ui-heading)]">
            {fmtMoney(refundAmt, state.cfg.cur)}
          </span>
        </div>
        {error && (
          <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-xs text-[#A23B36] dark:text-[#F49B96]">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Complete checkout
          </Button>
        </div>
      </form>
    </Modal>
  );
};

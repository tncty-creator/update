import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Coins,
  GraduationCap,
  Landmark,
  MessageSquareText,
  RefreshCw,
  Sparkles,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import { getResidentSemesterStayDetails } from '../lib/awards';
import { fmtMoney, today, uid } from '../lib/constants';
import { getResidentFinancials } from '../lib/ledger';
import {
  computeNextSemesterDraft,
  executeSemesterRollover,
  getDefaultRolloverDecision,
  getResidentUnallocatedAdvance2000,
  incrementAcademicYearLabel,
  isEligibleForAnnualAcademicPromotion,
  resolveCurrentTermInfo,
  type RolloverResidentDecision,
} from '../lib/semester';
import type { AppNotification, HostelState, SyncOutcome } from '../types';
import { Button, Field, Modal, StatusLabel, inputCls } from './ui';

interface SemesterManagerModalProps {
  open: boolean;
  onClose: () => void;
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  updateStateAndSync?: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  initialMode?: 'edit' | 'rollover';
  onInspectCheckout?: (residentId: string) => void;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export const SemesterManagerModal: React.FC<SemesterManagerModalProps> = ({
  open,
  onClose,
  state,
  updateState,
  updateStateAndSync,
  notify,
  initialMode = 'edit',
  onInspectCheckout,
}) => {
  const cur = state.cfg.cur || 'MWK';
  const curTerm = useMemo(() => resolveCurrentTermInfo(state.cfg), [state.cfg]);
  const nextDraft = useMemo(() => computeNextSemesterDraft(state.cfg), [state.cfg]);

  const [mode, setMode] = useState<'edit' | 'rollover'>(initialMode);

  // Edit Current Term & Rates state
  const [academicYearLabel, setAcademicYearLabel] = useState(curTerm.academicYearLabel);
  const [semNumInYear, setSemNumInYear] = useState<1 | 2>(curTerm.semesterNumberInYear);
  const [semName, setSemName] = useState(state.cfg.sem);
  const [semStart, setSemStart] = useState(state.cfg.start);
  const [semEnd, setSemEnd] = useState(state.cfg.end);
  const [semStatus, setSemStatus] = useState<'active' | 'holiday'>(
    state.cfg.semesterStatus === 'holiday' ? 'holiday' : 'active'
  );
  const [holidayNotice, setHolidayNotice] = useState(state.cfg.holidayNotice || '');
  const [rateS, setRateS] = useState(String(state.cfg.rS));
  const [rateD, setRateD] = useState(String(state.cfg.rD));
  const [rateM, setRateM] = useState(String(state.cfg.rM));
  const [applyRatesToActive, setApplyRatesToActive] = useState(false);
  const [adjustmentMsg, setAdjustmentMsg] = useState(
    state.cfg.rentalAdjustmentNotice || ''
  );
  const [notifyResidents, setNotifyResidents] = useState(false);
  const [resGraceDays, setResGraceDays] = useState(
    String(state.cfg.reservationGraceDays ?? 20)
  );
  const [resFeeAmt, setResFeeAmt] = useState(
    String(state.cfg.reservationFeeAmount ?? 20000)
  );

  // Rollover state (year-based cycle + automatic 1-Year+ + accounts sync)
  const [rollYearLabel, setRollYearLabel] = useState(nextDraft.nextAcademicYearLabel);
  const [rollSemNum, setRollSemNum] = useState<1 | 2>(nextDraft.nextSemesterNumberInYear);
  const [rollSemName, setRollSemName] = useState(nextDraft.nextSemName);
  const [rollSemNameTouched, setRollSemNameTouched] = useState(false);
  const [rollStart, setRollStart] = useState(nextDraft.nextStart);
  const [rollEnd, setRollEnd] = useState(nextDraft.nextEnd);
  const [rollStatus, setRollStatus] = useState<'active' | 'holiday'>('active');
  const [rollHolidayNotice, setRollHolidayNotice] = useState('');
  const [rollResGraceDays, setRollResGraceDays] = useState(
    String(state.cfg.reservationGraceDays ?? 20)
  );
  const [rollResFeeAmt, setRollResFeeAmt] = useState(
    String(state.cfg.reservationFeeAmount ?? 20000)
  );
  const [rollRateS, setRollRateS] = useState(String(state.cfg.rS));
  const [rollRateD, setRollRateD] = useState(String(state.cfg.rD));
  const [rollRateM, setRollRateM] = useState(String(state.cfg.rM));
  const [rollAdjMsg, setRollAdjMsg] = useState('');
  const [rollNotify, setRollNotify] = useState(true);
  const [promoteAcademicYears, setPromoteAcademicYears] = useState(
    nextDraft.advancesAcademicYear
  );
  const [decisions, setDecisions] = useState<Record<string, RolloverResidentDecision>>({});
  const [promoteIds, setPromoteIds] = useState<Record<string, boolean>>({});

  const [saving, setSaving] = useState(false);

  const activeResidents = useMemo(
    () => state.students.filter((s) => !s.former),
    [state.students]
  );

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);

    const resolved = resolveCurrentTermInfo(state.cfg);
    const draft = computeNextSemesterDraft(state.cfg);

    setAcademicYearLabel(resolved.academicYearLabel);
    setSemNumInYear(resolved.semesterNumberInYear);
    setSemName(state.cfg.sem);
    setSemStart(state.cfg.start);
    setSemEnd(state.cfg.end);
    setSemStatus(state.cfg.semesterStatus === 'holiday' ? 'holiday' : 'active');
    setHolidayNotice(state.cfg.holidayNotice || '');
    setRateS(String(state.cfg.rS));
    setRateD(String(state.cfg.rD));
    setRateM(String(state.cfg.rM));
    setApplyRatesToActive(false);
    setAdjustmentMsg(state.cfg.rentalAdjustmentNotice || '');
    setNotifyResidents(false);
    setResGraceDays(String(state.cfg.reservationGraceDays ?? 20));
    setResFeeAmt(String(state.cfg.reservationFeeAmount ?? 20000));

    setRollYearLabel(draft.nextAcademicYearLabel);
    setRollSemNum(draft.nextSemesterNumberInYear);
    setRollSemName(draft.nextSemName);
    setRollSemNameTouched(false);
    setRollStart(draft.nextStart);
    setRollEnd(draft.nextEnd);
    setRollStatus('active');
    setRollHolidayNotice('');
    setRollResGraceDays(String(state.cfg.reservationGraceDays ?? 20));
    setRollResFeeAmt(String(state.cfg.reservationFeeAmount ?? 20000));
    setRollRateS(String(state.cfg.rS));
    setRollRateD(String(state.cfg.rD));
    setRollRateM(String(state.cfg.rM));
    setRollAdjMsg('');
    setRollNotify(true);
    setPromoteAcademicYears(draft.advancesAcademicYear);

    const initialDecisions: Record<string, RolloverResidentDecision> = {};
    const initialPromotes: Record<string, boolean> = {};
    for (const s of state.students.filter((x) => !x.former)) {
      initialDecisions[s.id] = getDefaultRolloverDecision(s, state.cfg);
      initialPromotes[s.id] = isEligibleForAnnualAcademicPromotion(s).eligible;
    }
    setDecisions(initialDecisions);
    setPromoteIds(initialPromotes);
  }, [open, initialMode, state.cfg, state.students]);

  const numS = Number(rateS) || 0;
  const numD = Number(rateD) || 0;
  const numM = Number(rateM) || 0;
  const ratesChanged =
    numS !== state.cfg.rS || numD !== state.cfg.rD || numM !== state.cfg.rM;

  const rNumS = Number(rollRateS) || 0;
  const rNumD = Number(rollRateD) || 0;
  const rNumM = Number(rollRateM) || 0;
  const rollRatesChanged =
    rNumS !== state.cfg.rS || rNumD !== state.cfg.rD || rNumM !== state.cfg.rM;

  const handleRollSemNumberSwitch = (nextNum: 1 | 2) => {
    setRollSemNum(nextNum);
    const autoYear =
      nextNum === 1
        ? incrementAcademicYearLabel(curTerm.academicYearLabel, semEnd)
        : curTerm.academicYearLabel;
    setRollYearLabel(autoYear);
    setPromoteAcademicYears(nextNum === 1 && curTerm.semesterNumberInYear === 2);
    if (!rollSemNameTouched) {
      setRollSemName(`${autoYear} · Semester ${nextNum}`);
    }
  };

  const handleAutoDraftMessage = (targetMode: 'edit' | 'rollover') => {
    const cleanSem =
      targetMode === 'rollover'
        ? rollSemName.trim() || nextDraft.nextSemName
        : semName.trim() || state.cfg.sem;
    const eff = targetMode === 'rollover' ? rollStart || today() : today();
    const sRate = targetMode === 'rollover' ? rNumS : numS;
    const dRate = targetMode === 'rollover' ? rNumD : numD;
    const mRate = targetMode === 'rollover' ? rNumM : numM;
    const statusTarget = targetMode === 'rollover' ? rollStatus : semStatus;

    const prefix =
      statusTarget === 'holiday'
        ? `Holiday & upcoming ${cleanSem} rental update`
        : `${cleanSem} rental update`;
    const parts = [
      `${prefix} (effective ${eff}):`,
      `Single room ${fmtMoney(sRate, cur)}, Shared room ${fmtMoney(dRate, cur)} per semester, Monthly plan ${fmtMoney(mRate, cur)}.`,
      targetMode === 'rollover'
        ? 'Continuing accounts carry any remaining arrears or advance credit into the new semester automatically.'
        : applyRatesToActive
          ? 'Updated semester rates apply to active room allocations.'
          : 'Existing signed agreements remain unchanged; new or renewing agreements use the updated rates.',
    ];
    const drafted = parts.join(' ').slice(0, 600);
    if (targetMode === 'rollover') {
      setRollAdjMsg(drafted);
      setRollNotify(true);
    } else {
      setAdjustmentMsg(drafted);
      setNotifyResidents(true);
    }
  };

  // Live preview metrics for Rollover tab (accounts + 1-Year+ + promotions)
  const rolloverPreview = useMemo(() => {
    let continuingCount = 0;
    let leavingCount = 0;
    let promotedCount = 0;
    let newYearPlusCount = 0;
    let totalBilled = 0;
    let totalAdvanceApplied = 0;
    let totalCarryArrears = 0;
    let totalCarryCredit = 0;

    const rows = activeResidents.map((s) => {
      const fin = getResidentFinancials(state, s);
      const rm = state.rooms.find((r) => r.id === s.room);
      const stayDetails = getResidentSemesterStayDetails(s, state);
      const decision: RolloverResidentDecision =
        decisions[s.id] || getDefaultRolloverDecision(s, state.cfg);
      const promo = isEligibleForAnnualAcademicPromotion(s);
      const willPromote =
        decision === 'continue' &&
        promoteAcademicYears &&
        promo.eligible &&
        promoteIds[s.id] !== false;

      const curSems = stayDetails.semestersStayed;
      const nextSems = decision === 'continue' ? curSems + 1 : curSems;
      const becomesYearPlus = !s.suspended && curSems < 2 && nextSems >= 2;
      const staysYearPlus = !s.suspended && nextSems >= 2;

      const nextRate =
        s.plan === 'strict' || s.plan === 'special'
          ? s.rentalRate
          : rm && rm.cap > 1
            ? rNumD
            : rNumS;

      if (decision === 'continue') {
        continuingCount += 1;
        if (willPromote) promotedCount += 1;
        if (staysYearPlus) newYearPlusCount += 1;
        if (nextRate > 0) totalBilled = round2(totalBilled + nextRate);
        if (fin.outstandingBalance > 0.01) {
          totalCarryArrears = round2(totalCarryArrears + fin.outstandingBalance);
        }
        if (fin.creditBalance > 0.01) {
          totalCarryCredit = round2(totalCarryCredit + fin.creditBalance);
          const adv2000 = getResidentUnallocatedAdvance2000(state, s.id);
          const alloc = round2(
            Math.min(
              adv2000,
              fin.creditBalance,
              nextRate > 0 ? nextRate : fin.creditBalance
            )
          );
          if (alloc > 0.01) {
            totalAdvanceApplied = round2(totalAdvanceApplied + alloc);
          }
        }
      } else {
        leavingCount += 1;
      }

      return {
        resident: s,
        roomName: rm?.name || s.room || 'Unassigned',
        fin,
        curSems,
        nextSems,
        becomesYearPlus,
        staysYearPlus,
        decision,
        promo,
        willPromote,
        nextRate,
      };
    });

    return {
      rows,
      continuingCount,
      leavingCount,
      promotedCount,
      newYearPlusCount,
      totalBilled,
      totalAdvanceApplied,
      totalCarryArrears,
      totalCarryCredit,
    };
  }, [activeResidents, state, decisions, promoteAcademicYears, promoteIds, rNumS, rNumD]);

  const handleSaveCurrentTerm = async () => {
    const cleanSem = semName.trim();
    const cleanYear = academicYearLabel.trim() || curTerm.academicYearLabel;
    if (!cleanSem) {
      notify('Please enter a semester name.', 'error');
      return;
    }
    if (!semStart || !semEnd || semEnd <= semStart) {
      notify('Semester end date must be after the start date.', 'error');
      return;
    }
    if (numS <= 0 || numD <= 0 || numM <= 0) {
      notify('All rental amounts must be greater than zero.', 'error');
      return;
    }
    const parsedGraceDays = Number(resGraceDays);
    const parsedResFee = Number(resFeeAmt);
    if (!Number.isFinite(parsedGraceDays) || parsedGraceDays < 1 || parsedGraceDays > 90) {
      notify('Reservation grace period must be between 1 and 90 days.', 'error');
      return;
    }
    if (!Number.isFinite(parsedResFee) || parsedResFee < 0) {
      notify('Reservation fee cannot be negative (enter 0 to waive).', 'error');
      return;
    }
    const cleanGraceDays = Math.max(1, Math.min(90, Math.round(parsedGraceDays)));
    const cleanResFee = Math.max(0, round2(parsedResFee));

    const cleanHolidayNotice = holidayNotice.trim().slice(0, 300);
    const cleanAdjustmentMsg = adjustmentMsg.trim().slice(0, 600);
    const statusChanged =
      semStatus !== (state.cfg.semesterStatus === 'holiday' ? 'holiday' : 'active');
    const shouldBroadcast =
      notifyResidents && (cleanAdjustmentMsg.length > 0 || ratesChanged || statusChanged);

    setSaving(true);
    try {
      let updatedResidentsCount = 0;
      let sentNotificationsCount = 0;

      const mutate = (d: HostelState) => {
        d.cfg.sem = cleanSem.slice(0, 80);
        d.cfg.academicYearLabel = cleanYear.slice(0, 32);
        d.cfg.semesterNumberInYear = semNumInYear;
        d.cfg.start = semStart;
        d.cfg.end = semEnd;
        d.cfg.semesterStatus = semStatus;
        if (semStatus === 'holiday') {
          if (statusChanged || !d.cfg.holidayActivatedAt) {
            d.cfg.holidayActivatedAt = today();
          }
        } else {
          delete d.cfg.holidayActivatedAt;
        }
        d.cfg.reservationGraceDays = cleanGraceDays;
        d.cfg.reservationFeeAmount = cleanResFee;
        d.cfg.holidayNotice = cleanHolidayNotice;
        d.cfg.rentalAdjustmentNotice = cleanAdjustmentMsg;

        const prevRS = d.cfg.rS;
        const prevRD = d.cfg.rD;
        const prevRM = d.cfg.rM;
        const hasRateChange = numS !== prevRS || numD !== prevRD || numM !== prevRM;

        if (hasRateChange) {
          d.cfg.rS = numS;
          d.cfg.rD = numD;
          d.cfg.rM = numM;
          d.cfg.rateEffectiveDate = today();
          d.rateHistory.unshift({
            id: uid(),
            effectiveDate: today(),
            sem: d.cfg.sem,
            rS: numS,
            rD: numD,
            rM: numM,
            changedBy: 'Administrator',
            note:
              cleanAdjustmentMsg ||
              (applyRatesToActive
                ? 'Updated via Semester Manager (applied to active semester residents).'
                : 'Updated via Semester Manager (existing agreements preserved).'),
          });
        }

        if (applyRatesToActive) {
          d.students
            .filter((s) => !s.former && !s.leaving && s.plan !== 'strict' && s.plan !== 'special')
            .forEach((s) => {
              const rm = d.rooms.find((r) => r.id === s.room);
              const nextRate = rm && rm.cap > 1 ? numD : numS;
              if (s.rentalRate !== nextRate) {
                s.rentalRate = nextRate;
                if (Array.isArray(s.stayHistory)) {
                  const activeStayIdx = s.stayHistory.findIndex(
                    (h) => h.semId === d.cfg.sid && !h.departureDate
                  );
                  if (activeStayIdx >= 0) {
                    s.stayHistory[activeStayIdx] = {
                      ...s.stayHistory[activeStayIdx],
                      rentalRate: nextRate,
                    };
                  }
                }
                updatedResidentsCount += 1;
              }
            });
        }

        if (shouldBroadcast) {
          const batchTag = Date.now().toString(36);
          const notifTitle =
            cleanAdjustmentMsg.length > 0
              ? `Rental & Semester Update · ${d.cfg.sem}`
              : semStatus === 'holiday'
                ? 'Holiday Mode Active · Hostel Update'
                : `${d.cfg.sem} Active · Rental Update`;
          const notifBody =
            cleanAdjustmentMsg ||
            `${d.cfg.sem} (${semStart} to ${semEnd}) is ${
              semStatus === 'holiday' ? 'in Holiday Mode' : 'Active'
            }. Rates: Single ${fmtMoney(numS, d.cfg.cur)}, Shared ${fmtMoney(numD, d.cfg.cur)}, Monthly ${fmtMoney(numM, d.cfg.cur)}.`;

          const activeTargets = d.students.filter((s) => !s.former);
          const createdNotifs: AppNotification[] = activeTargets.map((s) => ({
            id: uid(),
            recipientRole: 'resident',
            sid: s.id,
            ...(s.ownerUid ? { ownerUid: s.ownerUid } : {}),
            ...(s.email ? { ownerEmail: s.email } : {}),
            title: notifTitle.slice(0, 200),
            body: notifBody.slice(0, 600),
            category: 'System',
            linkTab: 'payments',
            read: false,
            createdAt: new Date().toISOString(),
            dedupeKey: `sem_upd_${today()}_${batchTag}_${s.id}`.slice(0, 180),
          }));
          d.notifications = [...(d.notifications || []), ...createdNotifs];
          sentNotificationsCount = createdNotifs.length;
        }

        const logParts = [
          `Semester settings updated: ${d.cfg.sem} (${cleanYear} · Sem ${semNumInYear}, ${semStart} to ${semEnd})`,
          `status ${semStatus === 'holiday' ? 'Holiday' : 'Active'}`,
          `rates Single ${fmtMoney(numS, d.cfg.cur)} / Shared ${fmtMoney(numD, d.cfg.cur)} / Monthly ${fmtMoney(numM, d.cfg.cur)}`,
        ];
        if (updatedResidentsCount > 0) {
          logParts.push(`adjusted ${updatedResidentsCount} active resident rate(s)`);
        }
        if (cleanAdjustmentMsg) {
          logParts.push('rental adjustment message posted');
        }
        d.log.push({
          t: new Date().toISOString(),
          m: logParts.join(' · ').slice(0, 500),
          actor: 'Administrator',
          cat: 'System',
        });
      };

      if (updateStateAndSync) {
        const outcome = await updateStateAndSync(mutate);
        if (!outcome.localOk) {
          notify('Could not save semester updates.', 'error');
          return;
        }
        const extras: string[] = [];
        if (updatedResidentsCount > 0) {
          extras.push(`${updatedResidentsCount} resident rate(s) adjusted`);
        }
        if (sentNotificationsCount > 0) {
          extras.push(`notified ${sentNotificationsCount} resident(s)`);
        }
        const summary = extras.length > 0 ? ` (${extras.join(', ')})` : '';
        notify(
          outcome.cloudStatus === 'synced'
            ? `Semester, holiday status, and rental rates saved${summary}.`
            : `${outcome.message}${summary}`,
          outcome.cloudStatus === 'synced' ? 'success' : 'info'
        );
      } else {
        const ok = updateState(mutate);
        if (!ok) {
          notify('Could not save semester updates.', 'error');
          return;
        }
        notify('Semester, holiday status, and rental rates saved.', 'success');
      }

      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleExecuteRollover = async () => {
    const cleanNextName = rollSemName.trim();
    const cleanYear = rollYearLabel.trim() || nextDraft.nextAcademicYearLabel;
    if (!cleanNextName) {
      notify('Please enter the new semester name.', 'error');
      return;
    }
    if (!rollStart || !rollEnd || rollEnd <= rollStart) {
      notify('New semester end date must be after its start date.', 'error');
      return;
    }
    if (rNumS <= 0 || rNumD <= 0 || rNumM <= 0) {
      notify('All rental amounts must be greater than zero.', 'error');
      return;
    }
    const parsedRollGrace = Number(rollResGraceDays);
    const parsedRollFee = Number(rollResFeeAmt);
    if (!Number.isFinite(parsedRollGrace) || parsedRollGrace < 1 || parsedRollGrace > 90) {
      notify('Reservation grace period must be between 1 and 90 days.', 'error');
      return;
    }
    if (!Number.isFinite(parsedRollFee) || parsedRollFee < 0) {
      notify('Reservation fee cannot be negative (enter 0 to waive).', 'error');
      return;
    }
    const cleanRollGrace = Math.max(1, Math.min(90, Math.round(parsedRollGrace)));
    const cleanRollFee = Math.max(0, round2(parsedRollFee));

    setSaving(true);
    try {
      let summary = {
        continuingCount: 0,
        leavingCount: 0,
        promotedCount: 0,
        newYearPlusCount: 0,
        totalBilled: 0,
        totalAdvanceApplied: 0,
        notifiedCount: 0,
      };

      const mutate = (d: HostelState) => {
        summary = executeSemesterRollover(d, {
          nextSemName: cleanNextName,
          academicYearLabel: cleanYear,
          semesterNumberInYear: rollSemNum,
          start: rollStart,
          end: rollEnd,
          semesterStatus: rollStatus,
          holidayNotice: rollHolidayNotice,
          rS: rNumS,
          rD: rNumD,
          rM: rNumM,
          rentalAdjustmentNotice: rollAdjMsg,
          decisions,
          promoteAcademicYears,
          promoteIds,
          notifyResidents: rollNotify,
          reservationGraceDays: cleanRollGrace,
          reservationFeeAmount: cleanRollFee,
        });
      };

      if (updateStateAndSync) {
        const outcome = await updateStateAndSync(mutate);
        if (!outcome.localOk) {
          notify('Could not complete semester rollover.', 'error');
          return;
        }
        const msg = `Rolled into ${cleanNextName}: ${summary.continuingCount} continuing, ${summary.newYearPlusCount} auto-verified 1 Year+, billed ${fmtMoney(summary.totalBilled, cur)}.`;
        notify(
          outcome.cloudStatus === 'synced' ? msg : `${outcome.message} (${msg})`,
          outcome.cloudStatus === 'synced' ? 'success' : 'info'
        );
      } else {
        const ok = updateState(mutate);
        if (!ok) {
          notify('Could not complete semester rollover.', 'error');
          return;
        }
        notify(
          `Rolled into ${cleanNextName}: ${summary.continuingCount} continuing, ${summary.newYearPlusCount} auto-verified 1 Year+, accounts updated.`,
          'success'
        );
      }

      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        mode === 'rollover'
          ? 'Semester & Academic Year Rollover'
          : 'Active Semester & Term Settings'
      }
      subtitle={
        mode === 'rollover'
          ? 'Transition smoothly between Semester 1 and Semester 2, or close Semester 2 to start a Brand New Academic Year.'
          : 'Manage active semester schedule, holiday mode, room reservation grace, rental rates, and announcements.'
      }
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Clean 2-tab mode switch */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]">
          <button
            type="button"
            onClick={() => setMode('edit')}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              mode === 'edit'
                ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            Active Term &amp; Rates
          </button>
          <button
            type="button"
            onClick={() => setMode('rollover')}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              mode === 'rollover'
                ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
            }`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Semester &amp; Year Rollover
          </button>
        </div>

        {mode === 'edit' ? (
          <>
            {/* Section 1: Activate Semester & Holidays */}
            <section className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)]/50 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[var(--ui-accent)]" />
                  <h4 className="text-sm font-semibold text-[var(--ui-heading)]">
                    1. Activate semester &amp; holiday mode
                  </h4>
                </div>
                <StatusLabel tone={semStatus === 'holiday' ? 'amber' : 'green'}>
                  {semStatus === 'holiday' ? 'Holiday Mode' : 'Active Semester'}
                </StatusLabel>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSemStatus('active')}
                  className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                    semStatus === 'active'
                      ? 'border-[#226B4C] dark:border-[#7AD3A8] bg-[#ECF6F1] dark:bg-[#173528] ring-1 ring-[#226B4C]'
                      : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-subtle)]'
                  }`}
                >
                  <CheckCircle2
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      semStatus === 'active'
                        ? 'text-[#226B4C] dark:text-[#7AD3A8]'
                        : 'text-[var(--ui-muted)]'
                    }`}
                  />
                  <div>
                    <div className="font-semibold text-xs text-[var(--ui-heading)]">
                      Active Semester
                    </div>
                    <div className="text-[11px] text-[var(--ui-muted)] mt-0.5">
                      In-session semester banner, check-in/out dates, and smart phase greetings.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSemStatus('holiday')}
                  className={`p-3 rounded-lg border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                    semStatus === 'holiday'
                      ? 'border-[#C28A28] bg-[#FCF7EC] dark:bg-[#3A2B12] ring-1 ring-[#C28A28]'
                      : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-subtle)]'
                  }`}
                >
                  <Sun
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      semStatus === 'holiday'
                        ? 'text-[#C28A28] dark:text-[#F4C46B]'
                        : 'text-[var(--ui-muted)]'
                    }`}
                  />
                  <div>
                    <div className="font-semibold text-xs text-[var(--ui-heading)]">
                      Holiday / Between Semesters
                    </div>
                    <div className="text-[11px] text-[var(--ui-muted)] mt-0.5">
                      Activates holiday status &amp; greetings across portals while payments remain open.
                    </div>
                  </div>
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Academic year (2 semesters = 1 year)">
                  <input
                    value={academicYearLabel}
                    maxLength={32}
                    onChange={(e) => setAcademicYearLabel(e.target.value)}
                    placeholder="e.g. 2026/2027"
                    className={inputCls}
                  />
                </Field>
                <Field label="Semester in academic year">
                  <div className="grid grid-cols-2 gap-2">
                    {([1, 2] as const).map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setSemNumInYear(num)}
                        className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                          semNumInYear === num
                            ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
                            : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-muted)]'
                        }`}
                      >
                        Semester {num}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <Field label="Semester display name *">
                  <input
                    value={semName}
                    maxLength={80}
                    onChange={(e) => setSemName(e.target.value)}
                    placeholder="e.g. 2026/2027 · Semester 1"
                    className={inputCls}
                  />
                </Field>
                <Field label="Start date *">
                  <input
                    type="date"
                    value={semStart}
                    onChange={(e) => setSemStart(e.target.value)}
                    className={inputCls}
                  />
                </Field>
                <Field label="End date *">
                  <input
                    type="date"
                    value={semEnd}
                    onChange={(e) => setSemEnd(e.target.value)}
                    className={inputCls}
                  />
                </Field>
              </div>

              <Field
                label="Holiday notice message (shown when Holiday Mode is active)"
                hint="Optional short update about holiday break dates or next opening date."
              >
                <input
                  value={holidayNotice}
                  maxLength={300}
                  onChange={(e) => setHolidayNotice(e.target.value)}
                  placeholder="e.g. Holiday break until 15 September. Portals remain open for advance payments & reservations."
                  className={inputCls}
                />
              </Field>

              <div className="grid sm:grid-cols-2 gap-3 pt-1">
                <Field
                  label="Holiday room reservation grace (days)"
                  hint="Days after Holiday Mode starts before unreserved rooms can be released (default 20)."
                >
                  <input
                    type="number"
                    min="1"
                    max="90"
                    value={resGraceDays}
                    onChange={(e) => setResGraceDays(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
                <Field
                  label={`Non-refundable reservation fee (${cur})`}
                  hint="Separate from rental fees (never credited to rent). Set 0 to waive."
                >
                  <input
                    type="number"
                    min="0"
                    value={resFeeAmt}
                    onChange={(e) => setResFeeAmt(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ui-border)]">
                <span className="text-[11px] text-[var(--ui-muted)]">
                  Ready to close {state.cfg.sem} and advance to{' '}
                  <strong className="text-[var(--ui-heading)]">{nextDraft.nextSemName}</strong>?
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setMode('rollover')}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Roll over to next semester
                </Button>
              </div>
            </section>

            {/* Section 2: Equivalent Rental Amounts */}
            <section className="rounded-xl border border-[var(--ui-border)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-[var(--ui-accent)]" />
                  <h4 className="text-sm font-semibold text-[var(--ui-heading)]">
                    2. Equivalent rental amounts ({cur})
                  </h4>
                </div>
                {ratesChanged && <StatusLabel tone="amber">Rates modified</StatusLabel>}
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <Field
                  label={`Single room semester (${cur})`}
                  hint={numS !== state.cfg.rS ? `Was ${fmtMoney(state.cfg.rS, cur)}` : undefined}
                >
                  <input
                    type="number"
                    min="1"
                    value={rateS}
                    onChange={(e) => setRateS(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
                <Field
                  label={`Shared bed semester (${cur})`}
                  hint={numD !== state.cfg.rD ? `Was ${fmtMoney(state.cfg.rD, cur)}` : undefined}
                >
                  <input
                    type="number"
                    min="1"
                    value={rateD}
                    onChange={(e) => setRateD(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
                <Field
                  label={`Strictly monthly rate (${cur})`}
                  hint={numM !== state.cfg.rM ? `Was ${fmtMoney(state.cfg.rM, cur)}` : undefined}
                >
                  <input
                    type="number"
                    min="1"
                    value={rateM}
                    onChange={(e) => setRateM(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[var(--ui-ink)] cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={applyRatesToActive}
                  onChange={(e) => setApplyRatesToActive(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--ui-border-strong)] accent-[var(--ui-accent)]"
                />
                <span>
                  Also update current semester agreed rental rate for active non-monthly residents
                  <span className="block text-[11px] text-[var(--ui-muted)]">
                    Leave unchecked to preserve current signed agreements and apply new rates only to new admissions and next-semester renewals.
                  </span>
                </span>
              </label>
            </section>

            {/* Section 3: Rental Adjustment Message */}
            <section className="rounded-xl border border-[var(--ui-border)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquareText className="w-4 h-4 text-[var(--ui-accent)]" />
                  <h4 className="text-sm font-semibold text-[var(--ui-heading)]">
                    3. Rental adjustment message
                  </h4>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleAutoDraftMessage('edit')}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Auto-draft message
                  </Button>
                  {adjustmentMsg.trim().length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setAdjustmentMsg('');
                        setNotifyResidents(false);
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear
                    </Button>
                  )}
                </div>
              </div>

              <Field
                label="Notice displayed on student portals (Home & Payments)"
                hint={`${adjustmentMsg.length}/600 characters — clearly explains any rental fee adjustments or effective dates to residents.`}
              >
                <textarea
                  rows={3}
                  maxLength={600}
                  value={adjustmentMsg}
                  onChange={(e) => {
                    const next = e.target.value;
                    setAdjustmentMsg(next);
                    if (next.trim().length > 0 && !adjustmentMsg.trim()) {
                      setNotifyResidents(true);
                    }
                  }}
                  placeholder="e.g. Effective Semester 2, single rooms will adjust to MWK 480,000 and shared beds to MWK 320,000 due to utility and maintenance upgrades. Current agreements remain unchanged until renewal."
                  className={inputCls}
                />
              </Field>

              {activeResidents.length > 0 && (
                <label className="flex items-start gap-2.5 text-xs text-[var(--ui-ink)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={notifyResidents}
                    onChange={(e) => setNotifyResidents(e.target.checked)}
                    className="mt-0.5 rounded border-[var(--ui-border-strong)] accent-[var(--ui-accent)]"
                  />
                  <span>
                    Send in-app notification bell alert to all <strong>{activeResidents.length}</strong> active resident(s) when saved
                  </span>
                </label>
              )}
            </section>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
              <Button variant="secondary" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button variant="primary" onClick={handleSaveCurrentTerm} disabled={saving}>
                {saving ? 'Saving updates...' : 'Save semester & rates'}
              </Button>
            </div>
          </>
        ) : (
          <>
            {/* Rollover Banner */}
            <div className="rounded-xl border border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] p-3.5 text-xs space-y-1">
              <div className="flex flex-wrap items-center gap-2 font-semibold text-[#1D5A40] dark:text-[#7AD3A8]">
                <span>{curTerm.academicYearLabel} · Sem {curTerm.semesterNumberInYear}</span>
                <ArrowRight className="w-3.5 h-3.5" />
                <span>{rollYearLabel || nextDraft.nextAcademicYearLabel} · Sem {rollSemNum}</span>
                {rollSemNum === 1 && curTerm.semesterNumberInYear === 2 && (
                  <StatusLabel tone="green">New Academic Year</StatusLabel>
                )}
              </div>
              <p className="text-[#1D5A40]/90 dark:text-[#7AD3A8]/90">
                Semester rollover automatically closes {state.cfg.sem}, records each continuing resident&apos;s new semester, updates <strong>1 Year+</strong> (2+ semesters) status without manual verification, carries forward arrears &amp; advance credits, and posts double-entry accounts.
              </p>
            </div>

            {/* Section 1: Next Semester & Year Cycle */}
            <section className="rounded-xl border border-[var(--ui-border)] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[var(--ui-accent)]" />
                  <h4 className="text-sm font-semibold text-[var(--ui-heading)]">
                    1. Next semester schedule &amp; status
                  </h4>
                </div>
                <StatusLabel tone={rollStatus === 'holiday' ? 'amber' : 'green'}>
                  Starts in {rollStatus === 'holiday' ? 'Holiday Mode' : 'Active Semester'}
                </StatusLabel>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Next academic year">
                  <input
                    value={rollYearLabel}
                    maxLength={32}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRollYearLabel(val);
                      if (!rollSemNameTouched) {
                        setRollSemName(`${val || nextDraft.nextAcademicYearLabel} · Semester ${rollSemNum}`);
                      }
                    }}
                    className={inputCls}
                  />
                </Field>
                <Field label="Semester in year (2 semesters = 1 year)">
                  <div className="grid grid-cols-2 gap-2">
                    {([1, 2] as const).map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => handleRollSemNumberSwitch(num)}
                        className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                          rollSemNum === num
                            ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
                            : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-muted)]'
                        }`}
                      >
                        Semester {num}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <Field label="New semester display name *">
                  <input
                    value={rollSemName}
                    maxLength={80}
                    onChange={(e) => {
                      setRollSemNameTouched(true);
                      setRollSemName(e.target.value);
                    }}
                    className={inputCls}
                  />
                </Field>
                <Field label="Start date *">
                  <input
                    type="date"
                    value={rollStart}
                    onChange={(e) => setRollStart(e.target.value)}
                    className={inputCls}
                  />
                </Field>
                <Field label="End date *">
                  <input
                    type="date"
                    value={rollEnd}
                    onChange={(e) => setRollEnd(e.target.value)}
                    className={inputCls}
                  />
                </Field>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setRollStatus('active')}
                  className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-center gap-2 ${
                    rollStatus === 'active'
                      ? 'border-[#226B4C] dark:border-[#7AD3A8] bg-[#ECF6F1] dark:bg-[#173528]'
                      : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 text-[#226B4C] dark:text-[#7AD3A8] shrink-0" />
                  <span className="text-xs font-semibold text-[var(--ui-heading)]">
                    Start as Active Semester
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setRollStatus('holiday')}
                  className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex items-center gap-2 ${
                    rollStatus === 'holiday'
                      ? 'border-[#C28A28] bg-[#FCF7EC] dark:bg-[#3A2B12]'
                      : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)]'
                  }`}
                >
                  <Sun className="w-4 h-4 text-[#C28A28] dark:text-[#F4C46B] shrink-0" />
                  <span className="text-xs font-semibold text-[var(--ui-heading)]">
                    Start in Holiday Break Mode
                  </span>
                </button>
              </div>

              {rollStatus === 'holiday' && (
                <Field label="Holiday break notice">
                  <input
                    value={rollHolidayNotice}
                    maxLength={300}
                    onChange={(e) => setRollHolidayNotice(e.target.value)}
                    placeholder={`e.g. Returning for ${rollSemName || 'next semester'} on ${rollStart}.`}
                    className={inputCls}
                  />
                </Field>
              )}

              <div className="grid sm:grid-cols-2 gap-3">
                <Field
                  label="Holiday reservation grace (days)"
                  hint="Days after Holiday Mode starts to reserve space (default 20)."
                >
                  <input
                    type="number"
                    min="1"
                    max="90"
                    value={rollResGraceDays}
                    onChange={(e) => setRollResGraceDays(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
                <Field
                  label={`Non-refundable reservation fee (${cur})`}
                  hint="Separate from rental fees (0 to waive)."
                >
                  <input
                    type="number"
                    min="0"
                    value={rollResFeeAmt}
                    onChange={(e) => setRollResFeeAmt(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[var(--ui-ink)] cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={promoteAcademicYears}
                  onChange={(e) => setPromoteAcademicYears(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--ui-border-strong)] accent-[var(--ui-accent)]"
                />
                <span>
                  <span className="font-semibold inline-flex items-center gap-1">
                    <GraduationCap className="w-3.5 h-3.5 text-[var(--ui-accent)]" />
                    Prompt continuing students to confirm academic year change (e.g. Year 1 → Year 2)
                  </span>
                  <span className="block text-[11px] text-[var(--ui-muted)]">
                    Cohort name tags (such as Ambuye Finale) stay hidden until each student confirms whether they moved up a year or are repeating, protecting repeating students. Untick anyone you already know is repeating below.
                  </span>
                </span>
              </label>
            </section>

            {/* Section 2: Next Semester Rental Rates & Notice */}
            <section className="rounded-xl border border-[var(--ui-border)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-[var(--ui-accent)]" />
                  <h4 className="text-sm font-semibold text-[var(--ui-heading)]">
                    2. Next semester rental amounts &amp; notice ({cur})
                  </h4>
                </div>
                <div className="flex items-center gap-2">
                  {rollRatesChanged && <StatusLabel tone="amber">Rates changed</StatusLabel>}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleAutoDraftMessage('rollover')}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Auto-draft notice
                  </Button>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <Field label={`Single room (${cur})`}>
                  <input
                    type="number"
                    min="1"
                    value={rollRateS}
                    onChange={(e) => setRollRateS(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
                <Field label={`Shared bed (${cur})`}>
                  <input
                    type="number"
                    min="1"
                    value={rollRateD}
                    onChange={(e) => setRollRateD(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
                <Field label={`Strictly monthly (${cur})`}>
                  <input
                    type="number"
                    min="1"
                    value={rollRateM}
                    onChange={(e) => setRollRateM(e.target.value)}
                    className={`${inputCls} tabular-nums font-mono`}
                  />
                </Field>
              </div>

              <Field label="Rental adjustment message (optional, shown on Home & Payments)">
                <textarea
                  rows={2}
                  maxLength={600}
                  value={rollAdjMsg}
                  onChange={(e) => setRollAdjMsg(e.target.value)}
                  placeholder="Optional explanation of next-semester rental amounts or fee adjustments."
                  className={inputCls}
                />
              </Field>
            </section>

            {/* Section 3: Resident Rollover, Automatic 1-Year+ & Academic Year Promotion */}
            <section className="rounded-xl border border-[var(--ui-border)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[var(--ui-accent)]" />
                  <h4 className="text-sm font-semibold text-[var(--ui-heading)]">
                    3. Residents rolling over ({activeResidents.length})
                  </h4>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const next: Record<string, RolloverResidentDecision> = {};
                      for (const s of activeResidents) next[s.id] = 'continue';
                      setDecisions(next);
                    }}
                  >
                    Mark all continuing
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const next: Record<string, RolloverResidentDecision> = {};
                      for (const s of activeResidents) {
                        next[s.id] = getDefaultRolloverDecision(s, state.cfg);
                      }
                      setDecisions(next);
                    }}
                  >
                    Use resident responses
                  </Button>
                </div>
              </div>

              {activeResidents.length === 0 ? (
                <p className="text-xs text-[var(--ui-muted)] py-3 text-center">
                  No active residents on record. Rollover will advance the semester calendar and standard rates.
                </p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {rolloverPreview.rows.map(
                    ({
                      resident: s,
                      roomName,
                      fin,
                      curSems,
                      nextSems,
                      becomesYearPlus,
                      staysYearPlus,
                      decision,
                      promo,
                      willPromote,
                    }) => (
                      <div
                        key={s.id}
                        className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)]/40 p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-semibold text-[var(--ui-heading)] flex flex-wrap items-center gap-1.5">
                            <span>{s.name}</span>
                            <span className="text-[11px] font-normal text-[var(--ui-muted)]">
                              · {roomName}
                            </span>
                            {decision === 'continue' && becomesYearPlus && (
                              <StatusLabel tone="green">
                                {curSems} → {nextSems} sems · Auto 1 Year+
                              </StatusLabel>
                            )}
                            {decision === 'continue' && !becomesYearPlus && staysYearPlus && (
                              <StatusLabel tone="teal">
                                {nextSems} sems · 1 Year+
                              </StatusLabel>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--ui-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                            <span>{s.ren?.st || 'No checkout notice'}</span>
                            <span>·</span>
                            {fin.outstandingBalance > 0.01 ? (
                              <span className="text-[#A23B36] dark:text-[#F49B96] font-medium">
                                Arrears carry: {fmtMoney(fin.outstandingBalance, cur)}
                              </span>
                            ) : fin.creditBalance > 0.01 ? (
                              <span className="text-[#226B4C] dark:text-[#7AD3A8] font-medium">
                                Credit carry: {fmtMoney(fin.creditBalance, cur)}
                              </span>
                            ) : (
                              <span>Settled ({fmtMoney(0, cur)})</span>
                            )}
                            {decision === 'continue' &&
                              promoteAcademicYears &&
                              promo.eligible && (
                                <label className="inline-flex items-center gap-1 ml-1 text-[var(--ui-ink)] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={willPromote}
                                    onChange={(e) =>
                                      setPromoteIds((prev) => ({
                                        ...prev,
                                        [s.id]: e.target.checked,
                                      }))
                                    }
                                    className="rounded accent-[var(--ui-accent)]"
                                  />
                                  <span>
                                    Year {promo.fromYear} → {promo.toYear}
                                  </span>
                                </label>
                              )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {onInspectCheckout && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onInspectCheckout(s.id)}
                            >
                              Checkout
                            </Button>
                          )}
                          <div className="inline-flex rounded-lg border border-[var(--ui-border-strong)] overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                setDecisions((prev) => ({ ...prev, [s.id]: 'continue' }))
                              }
                              className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                                decision === 'continue'
                                  ? 'bg-[#226B4C] text-white'
                                  : 'bg-[var(--ui-surface)] text-[var(--ui-muted)]'
                              }`}
                            >
                              Continuing
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDecisions((prev) => ({ ...prev, [s.id]: 'leaving' }))
                              }
                              className={`px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                                decision === 'leaving'
                                  ? 'bg-[#A23B36] text-white'
                                  : 'bg-[var(--ui-surface)] text-[var(--ui-muted)]'
                              }`}
                            >
                              Leaving
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  )}
                </div>
              )}
            </section>

            {/* Section 4: Automatic Accounts & Ledger Impact Preview */}
            <section className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)]/50 p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-[var(--ui-accent)]" />
                <h4 className="text-sm font-semibold text-[var(--ui-heading)]">
                  4. Automatic accounts &amp; ledger update preview
                </h4>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
                <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2.5">
                  <div className="text-[11px] text-[var(--ui-muted)]">Continuing / Leaving</div>
                  <div className="font-bold text-sm text-[var(--ui-heading)] mt-0.5">
                    {rolloverPreview.continuingCount} / {rolloverPreview.leavingCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2.5">
                  <div className="text-[11px] text-[var(--ui-muted)]">Auto 1 Year+ (2+ sems)</div>
                  <div className="font-bold text-sm text-[#226B4C] dark:text-[#7AD3A8] mt-0.5">
                    {rolloverPreview.newYearPlusCount} resident(s)
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2.5">
                  <div className="text-[11px] text-[var(--ui-muted)]">New Billing (1100 / 4000)</div>
                  <div className="font-bold text-sm font-mono text-[var(--ui-heading)] mt-0.5">
                    {fmtMoney(rolloverPreview.totalBilled, cur)}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2.5">
                  <div className="text-[11px] text-[var(--ui-muted)]">Advance Credits Applied</div>
                  <div className="font-bold text-sm font-mono text-[#226B4C] dark:text-[#7AD3A8] mt-0.5">
                    {fmtMoney(rolloverPreview.totalCarryCredit, cur)}
                  </div>
                </div>
              </div>
              {rolloverPreview.totalCarryArrears > 0.01 && (
                <p className="text-[11px] text-[#7D5E23] dark:text-[#F4C46B]">
                  Outstanding prior-semester arrears totaling{' '}
                  <strong className="font-mono">
                    {fmtMoney(rolloverPreview.totalCarryArrears, cur)}
                  </strong>{' '}
                  will carry forward automatically onto continuing resident balances.
                </p>
              )}

              {rolloverPreview.continuingCount > 0 && (
                <label className="flex items-start gap-2.5 text-xs text-[var(--ui-ink)] cursor-pointer select-none pt-1">
                  <input
                    type="checkbox"
                    checked={rollNotify}
                    onChange={(e) => setRollNotify(e.target.checked)}
                    className="mt-0.5 rounded border-[var(--ui-border-strong)] accent-[var(--ui-accent)]"
                  />
                  <span>
                    Send rollover confirmation &amp; account update notice to all{' '}
                    <strong>{rolloverPreview.continuingCount}</strong> continuing resident(s)
                  </span>
                </label>
              )}
            </section>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
              <Button variant="secondary" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button variant="gold" onClick={handleExecuteRollover} disabled={saving}>
                <RefreshCw className="w-4 h-4" />
                {saving ? 'Rolling over accounts...' : 'Roll over & update accounts'}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

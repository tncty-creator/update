import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  RefreshCw,
  X,
  Plus,
  Edit3,
  Eye,
  Trash2,
  CheckCircle2,
  Globe,
  Calendar,
  RotateCcw,
} from 'lucide-react';
import { uid } from '../lib/constants';
import {
  BIBLE_TRANSLATIONS,
  DEFAULT_COHORT_NAMES,
  GREETING_CATEGORIES,
  formatGreetingAttribution,
  formatGreetingText,
  getBlantyreTimeInfo,
  getCohortTagDisplayStatus,
  getMergedGreetings,
  getResidentCohortNickname,
  getSemesterCampaignStatus,
  getSemesterPhase,
  resolveCohortNames,
  selectPersonalizedGreeting,
  type CohortTagMode,
  type SemesterPhase,
} from '../lib/greetings';
import type {
  CohortNamesConfig,
  GreetingCategory,
  GreetingFrequency,
  GreetingLanguage,
  GreetingMessage,
  GreetingPeriod,
  HostelState,
  Resident,
} from '../types';
import { Button, Field, Modal, StatusLabel, inputCls } from './ui';

export const GreetingBanner: React.FC<{
  state: HostelState;
  role: 'admin' | 'student';
  resident?: Resident | null;
}> = ({ state, role, resident }) => {
  const [seedOffset, setSeedOffset] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  const selected = useMemo(
    () =>
      selectPersonalizedGreeting({
        state,
        role,
        resident,
        seedOffset,
      }),
    [state, role, resident, seedOffset]
  );

  if (dismissed || !selected) return null;

  const periodLabel =
    selected.period === 'morning'
      ? 'Morning (Africa/Blantyre)'
      : selected.period === 'afternoon'
        ? 'Afternoon (Africa/Blantyre)'
        : 'Evening (Africa/Blantyre)';

  const isResident = role === 'student';

  return (
    <div
      className={`rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-3.5 shadow-[var(--ui-shadow-card)] flex justify-between gap-3 ${
        isResident ? 'items-center' : 'items-start'
      }`}
    >
      <div className={`flex gap-3 min-w-0 ${isResident ? 'items-center' : 'items-start'}`}>
        <div
          className={`w-9 h-9 rounded-lg bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] flex items-center justify-center shrink-0 ${
            isResident ? '' : 'mt-0.5'
          }`}
        >
          <Sparkles className="w-4 h-4" />
        </div>
        <div className="min-w-0 space-y-1">
          {!isResident && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
                {selected.message.category}
              </span>
              <span className="text-[var(--ui-subtle)]">· {periodLabel}</span>
              {selected.yearNickname && (
                <StatusLabel tone="teal">{selected.yearNickname}</StatusLabel>
              )}
              {selected.campaignActive && selected.message.isCampaign && (
                <StatusLabel tone="green">
                  Semester Welcome · Day {selected.campaignDay}
                </StatusLabel>
              )}
            </div>
          )}
          <p className="text-sm font-medium text-[var(--ui-heading)] leading-relaxed">
            {selected.formattedText}
          </p>
          {selected.formattedAttribution && (
            <div className="text-xs text-[var(--ui-muted)] italic">
              — {selected.formattedAttribution}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setSeedOffset((n) => n + 1)}
          title="Next greeting"
          aria-label="Show another greeting"
          className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:bg-[var(--ui-surface-subtle)] hover:text-[var(--ui-heading)] cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          title="Dismiss greeting"
          aria-label="Dismiss greeting"
          className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:bg-[var(--ui-surface-subtle)] hover:text-[var(--ui-heading)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

type PreviewCohortOption =
  | 'y1'
  | 'y2'
  | 'y3'
  | 'y4'
  | 'y5'
  | 'pgDiploma'
  | 'masters'
  | 'phd'
  | 'staff';

export const GreetingManagerView: React.FC<{
  state: HostelState;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  notify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}> = ({ state, updateState, notify }) => {
  const initialCohorts = useMemo(() => resolveCohortNames(state.cfg), [state.cfg]);
  const [cohorts, setCohorts] = useState<Required<CohortNamesConfig>>(initialCohorts);
  const [bibleTranslation, setBibleTranslation] = useState(
    state.cfg.bibleTranslation || 'NIV'
  );
  const [frequency, setFrequency] = useState<GreetingFrequency>(
    state.cfg.greetingFrequency || 'every_login'
  );
  const [campaignEnabled, setCampaignEnabled] = useState(
    state.cfg.welcomeCampaignEnabled !== false
  );
  const [campaignDays, setCampaignDays] = useState(
    String(state.cfg.semesterWelcomeDays || 14)
  );
  const [semStart, setSemStart] = useState(state.cfg.start || '');
  const [cohortTagMode, setCohortTagMode] = useState<CohortTagMode>(
    state.cfg.cohortTagMode === 'always' || state.cfg.cohortTagMode === 'off'
      ? state.cfg.cohortTagMode
      : 'auto'
  );

  const [catFilter, setCatFilter] = useState<string>('All');
  const [langFilter, setLangFilter] = useState<string>('All');
  const [cohortFilter, setCohortFilter] = useState<string>('All');
  const [search, setSearch] = useState('');

  // Live Preview Controls
  const [previewCohort, setPreviewCohort] = useState<PreviewCohortOption>('y4');
  const [previewPhase, setPreviewPhase] = useState<'live' | SemesterPhase>('live');
  const [previewName, setPreviewName] = useState('Chisomo');
  const [previewOffset, setPreviewOffset] = useState(0);

  // Add / Edit Greeting Modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingMsg, setEditingMsg] = useState<GreetingMessage | null>(null);
  const [mText, setMText] = useState('');
  const [mCat, setMCat] = useState<GreetingCategory>('Daily');
  const [mLang, setMLang] = useState<GreetingLanguage>('English');
  const [mPeriod, setMPeriod] = useState<GreetingPeriod>('any');
  const [mTarget, setMTarget] = useState<string>('');
  const [mAttr, setMAttr] = useState('');
  const [mIsCampaign, setMIsCampaign] = useState(false);
  const [mStart, setMStart] = useState('');
  const [mEnd, setMEnd] = useState('');

  const allMessages = useMemo(() => getMergedGreetings(state), [state]);
  const blantyre = useMemo(() => getBlantyreTimeInfo(), []);
  const livePhaseInfo = useMemo(
    () =>
      getSemesterPhase(
        {
          start: semStart || state.cfg.start,
          end: state.cfg.end,
          semesterStatus: state.cfg.semesterStatus,
          holidayNotice: state.cfg.holidayNotice,
          welcomeCampaignEnabled: campaignEnabled,
          semesterWelcomeDays: Number(campaignDays) || 14,
        },
        blantyre.dateStr
      ),
    [
      semStart,
      state.cfg.start,
      state.cfg.end,
      state.cfg.semesterStatus,
      state.cfg.holidayNotice,
      campaignEnabled,
      campaignDays,
      blantyre.dateStr,
    ]
  );
  const campaignStatus = useMemo(
    () =>
      getSemesterCampaignStatus(
        {
          start: semStart || state.cfg.start,
          semesterStatus: state.cfg.semesterStatus,
          welcomeCampaignEnabled: campaignEnabled,
          semesterWelcomeDays: Number(campaignDays) || 14,
        },
        blantyre.dateStr
      ),
    [semStart, state.cfg.start, state.cfg.semesterStatus, campaignEnabled, campaignDays, blantyre.dateStr]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allMessages.filter((g) => {
      if (catFilter !== 'All' && g.category !== catFilter) return false;
      if (langFilter !== 'All' && g.language !== langFilter) return false;
      if (cohortFilter === 'postgraduate') {
        if (g.targetGroup !== 'postgraduate') return false;
      } else if (cohortFilter === 'staff') {
        if (g.targetGroup !== 'staff' && g.category !== 'Staff') return false;
      } else if (cohortFilter !== 'All') {
        if (g.targetGroup === 'postgraduate' || g.targetGroup === 'staff') return false;
        if (String(g.academicYear || '') !== cohortFilter) return false;
      }
      if (
        q &&
        !g.text.toLowerCase().includes(q) &&
        !(g.attribution || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [allMessages, catFilter, langFilter, cohortFilter, search]);

  const previewDummyResident = useMemo((): Resident => {
    const isPg =
      previewCohort === 'pgDiploma' ||
      previewCohort === 'masters' ||
      previewCohort === 'phd';
    const lvl =
      previewCohort === 'pgDiploma'
        ? 'Postgraduate Diploma'
        : previewCohort === 'masters'
          ? "Master's Degree"
          : previewCohort === 'phd'
            ? 'Doctoral Degree (PhD)'
            : 'Undergraduate';
    const yearNum =
      !isPg && previewCohort !== 'staff'
        ? (Number(previewCohort.slice(1)) as 1 | 2 | 3 | 4 | 5)
        : undefined;

    return {
      id: 'preview',
      un: 'TNC-0000',
      name: previewName || 'Chisomo',
      preferredName: previewName || 'Chisomo',
      phone: '',
      room: '',
      rentalRate: 0,
      plan: 'full',
      since: state.cfg.start,
      pin: '',
      createdAt: state.cfg.start,
      cat: 'Student',
      lvl,
      academicYear: yearNum,
    } as Resident;
  }, [previewCohort, previewName, state.cfg.start]);

  const previewCfg = useMemo(() => {
    const todayDate = new Date(`${blantyre.dateStr}T00:00:00Z`);
    const shiftDays = (d: number) =>
      new Date(todayDate.getTime() + d * 86400000).toISOString().slice(0, 10);

    const base = {
      ...state.cfg,
      adminName: previewName || state.cfg.adminName || 'Administrator',
      honoursNickname: cohorts.y5.trim() || DEFAULT_COHORT_NAMES.y5,
      cohortNames: cohorts,
      bibleTranslation,
      cohortTagMode,
    };

    if (previewPhase === 'holiday') {
      return { ...base, semesterStatus: 'holiday' as const };
    }
    if (previewPhase === 'opening') {
      return {
        ...base,
        semesterStatus: 'active' as const,
        welcomeCampaignEnabled: true,
        start: blantyre.dateStr,
        end: shiftDays(120),
        semesterWelcomeDays: 14,
      };
    }
    if (previewPhase === 'exams') {
      return {
        ...base,
        semesterStatus: 'active' as const,
        welcomeCampaignEnabled: true,
        start: shiftDays(-100),
        end: shiftDays(7),
        semesterWelcomeDays: 14,
      };
    }
    if (previewPhase === 'mid_semester') {
      return {
        ...base,
        semesterStatus: 'active' as const,
        welcomeCampaignEnabled: true,
        start: shiftDays(-45),
        end: shiftDays(60),
        semesterWelcomeDays: 14,
      };
    }
    return {
      ...base,
      start: semStart || state.cfg.start,
      welcomeCampaignEnabled: campaignEnabled,
      semesterWelcomeDays: Number(campaignDays) || 14,
    };
  }, [
    state.cfg,
    blantyre.dateStr,
    previewName,
    cohorts,
    bibleTranslation,
    cohortTagMode,
    previewPhase,
    semStart,
    campaignEnabled,
    campaignDays,
  ]);

  const previewSample = useMemo(() => {
    const isAdminPreview = previewCohort === 'staff';
    return selectPersonalizedGreeting({
      state: {
        cfg: previewCfg,
        greetings: state.greetings,
      },
      role: isAdminPreview ? 'admin' : 'student',
      resident: isAdminPreview ? undefined : previewDummyResident,
      userKey: 'preview_admin',
      respectFrequency: false,
      seedOffset: previewOffset,
    });
  }, [previewCfg, state.greetings, previewCohort, previewDummyResident, previewOffset]);

  const previewTagStatus = useMemo(
    () => getCohortTagDisplayStatus(previewCfg, blantyre.dateStr),
    [previewCfg, blantyre.dateStr]
  );

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: Required<CohortNamesConfig> = {
      y1: cohorts.y1.trim() || DEFAULT_COHORT_NAMES.y1,
      y2: cohorts.y2.trim() || DEFAULT_COHORT_NAMES.y2,
      y3: cohorts.y3.trim() || DEFAULT_COHORT_NAMES.y3,
      y4: cohorts.y4.trim() || DEFAULT_COHORT_NAMES.y4,
      y5: cohorts.y5.trim() || DEFAULT_COHORT_NAMES.y5,
      pgDiploma: cohorts.pgDiploma.trim() || DEFAULT_COHORT_NAMES.pgDiploma,
      masters: cohorts.masters.trim() || DEFAULT_COHORT_NAMES.masters,
      phd: cohorts.phd.trim() || DEFAULT_COHORT_NAMES.phd,
    };
    setCohorts(cleaned);

    const ok = updateState((d) => {
      d.cfg.cohortNames = cleaned;
      d.cfg.honoursNickname = cleaned.y5;
      d.cfg.bibleTranslation = bibleTranslation.trim() || 'NIV';
      d.cfg.greetingFrequency = frequency;
      d.cfg.welcomeCampaignEnabled = campaignEnabled;
      d.cfg.semesterWelcomeDays = Math.max(1, Math.min(30, Number(campaignDays) || 14));
      d.cfg.cohortTagMode = cohortTagMode;
      if (semStart && /^\d{4}-\d{2}-\d{2}$/.test(semStart)) {
        d.cfg.start = semStart;
      }
      d.log.push({
        t: new Date().toISOString(),
        m: `Updated greeting, cohort/level names & campaign settings (translation: ${d.cfg.bibleTranslation}, frequency: ${frequency})`,
        actor: 'Administrator',
        cat: 'System',
      });
    });
    if (ok) notify('Greeting & cohort name settings saved.', 'success');
  };

  const resetCohortDefaults = () => {
    setCohorts({ ...DEFAULT_COHORT_NAMES });
    notify('Cohort and postgraduate level names reset to defaults. Click Save to apply.', 'info');
  };

  const openNewModal = () => {
    setEditingMsg(null);
    setMText('');
    setMCat('Daily');
    setMLang('English');
    setMPeriod('any');
    setMTarget('');
    setMAttr('');
    setMIsCampaign(false);
    setMStart('');
    setMEnd('');
    setEditModalOpen(true);
  };

  const openEditModal = (msg: GreetingMessage) => {
    setEditingMsg(msg);
    setMText(msg.text);
    setMCat(msg.category);
    setMLang(msg.language);
    setMPeriod(msg.period);
    setMTarget(
      msg.targetGroup === 'staff' || msg.category === 'Staff'
        ? 'staff'
        : msg.targetGroup === 'postgraduate'
          ? 'postgraduate'
          : msg.academicYear
            ? String(msg.academicYear)
            : ''
    );
    setMAttr(msg.attribution || '');
    setMIsCampaign(Boolean(msg.isCampaign));
    setMStart(msg.scheduledStart || '');
    setMEnd(msg.scheduledEnd || '');
    setEditModalOpen(true);
  };

  const saveMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mText.trim()) {
      notify('Enter the greeting text.', 'error');
      return;
    }
    const isPgTarget = mTarget === 'postgraduate';
    const isStaffTarget = mTarget === 'staff' || mCat === 'Staff';
    const yearVal =
      !isPgTarget && !isStaffTarget && ['1', '2', '3', '4', '5'].includes(mTarget)
        ? (Number(mTarget) as 1 | 2 | 3 | 4 | 5)
        : undefined;
    const id = editingMsg ? editingMsg.id : `g_custom_${uid()}`;
    const updated: GreetingMessage = {
      id,
      text: mText.trim(),
      category: mCat,
      language: mLang,
      period: mPeriod,
      academicYear: yearVal,
      targetGroup: isStaffTarget
        ? 'staff'
        : isPgTarget
          ? 'postgraduate'
          : yearVal
            ? 'undergraduate'
            : undefined,
      attribution: mAttr.trim() || undefined,
      enabled: editingMsg ? editingMsg.enabled : true,
      isCampaign: mIsCampaign || mCat === 'Semester Campaign',
      scheduledStart: mStart || undefined,
      scheduledEnd: mEnd || undefined,
      custom: editingMsg ? editingMsg.custom : true,
    };

    const ok = updateState((d) => {
      const list = [...(d.greetings || [])];
      const idx = list.findIndex((x) => x.id === id);
      if (idx >= 0) list[idx] = updated;
      else list.unshift(updated);
      d.greetings = list;
      d.log.push({
        t: new Date().toISOString(),
        m: `${editingMsg ? 'Edited' : 'Added'} greeting message (${updated.category})`,
        actor: 'Administrator',
        cat: 'System',
      });
    });

    if (ok) {
      setEditModalOpen(false);
      notify(editingMsg ? 'Greeting message updated.' : 'New greeting message added.', 'success');
    }
  };

  const toggleEnabled = (msg: GreetingMessage) => {
    const nextEnabled = !msg.enabled;
    updateState((d) => {
      const disabled = new Set(d.cfg.disabledGreetingIds || []);
      if (nextEnabled) disabled.delete(msg.id);
      else disabled.add(msg.id);
      d.cfg.disabledGreetingIds = Array.from(disabled);
      const list = [...(d.greetings || [])];
      const idx = list.findIndex((x) => x.id === msg.id);
      if (idx >= 0) {
        list[idx] = { ...list[idx], enabled: nextEnabled };
        d.greetings = list;
      }
    });
  };

  const deleteCustomMessage = (id: string) => {
    updateState((d) => {
      d.greetings = (d.greetings || []).filter((g) => g.id !== id);
    });
    notify('Custom greeting removed.', 'info');
  };

  const activeCfgWithDraft = {
    honoursNickname: cohorts.y5,
    cohortNames: cohorts,
    bibleTranslation,
  };

  return (
    <div className="space-y-6 animate-view-in">
      {/* Settings + Editable Cohort Names, Bible Translation & 14-Day Campaign Controls */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Dynamic greetings &amp; semester-smart messages
            </h3>
            <p className="text-xs text-[var(--ui-muted)]">
              {livePhaseInfo.detail} ({blantyre.dateStr}, {blantyre.period})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusLabel
              tone={
                livePhaseInfo.phase === 'holiday'
                  ? 'amber'
                  : livePhaseInfo.phase === 'exams'
                    ? 'teal'
                    : campaignStatus.active
                      ? 'green'
                      : 'neutral'
              }
            >
              {livePhaseInfo.label}
            </StatusLabel>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label="Greeting display frequency">
            <select
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as GreetingFrequency)}
              className={inputCls}
            >
              <option value="every_login">Every login / session</option>
              <option value="once_per_day">Once per day (Blantyre date)</option>
              <option value="off">Off</option>
            </select>
          </Field>
          <Field label="Official semester start date">
            <input
              type="date"
              value={semStart}
              onChange={(e) => setSemStart(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Campaign duration (days)">
            <input
              type="number"
              min="1"
              max="30"
              value={campaignDays}
              onChange={(e) => setCampaignDays(e.target.value)}
              className={inputCls}
            />
          </Field>
          <Field label="Bible verse translation">
            <select
              value={bibleTranslation}
              onChange={(e) => setBibleTranslation(e.target.value)}
              className={inputCls}
            >
              {BIBLE_TRANSLATIONS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {/* Editable Cohort Names by Year of Study + Postgraduate Level Labels */}
        <div className="rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold text-[var(--ui-heading)]">
                Student cohort names by year of study &amp; postgraduate level labels (editable)
              </h4>
              <p className="text-[11px] text-[var(--ui-muted)]">
                Years 1–5 use editable cohort names, while postgraduate students are addressed directly by their type of level.
              </p>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={resetCohortDefaults}>
              <RotateCcw className="w-3.5 h-3.5" /> Reset defaults
            </Button>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ui-muted)]">
              Undergraduate &amp; diploma / certificate years of study
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <Field label="Year 1 cohort">
                <input
                  value={cohorts.y1}
                  maxLength={60}
                  onChange={(e) => setCohorts({ ...cohorts, y1: e.target.value })}
                  placeholder={DEFAULT_COHORT_NAMES.y1}
                  className={inputCls}
                />
              </Field>
              <Field label="Year 2 cohort">
                <input
                  value={cohorts.y2}
                  maxLength={60}
                  onChange={(e) => setCohorts({ ...cohorts, y2: e.target.value })}
                  placeholder={DEFAULT_COHORT_NAMES.y2}
                  className={inputCls}
                />
              </Field>
              <Field label="Year 3 cohort">
                <input
                  value={cohorts.y3}
                  maxLength={60}
                  onChange={(e) => setCohorts({ ...cohorts, y3: e.target.value })}
                  placeholder={DEFAULT_COHORT_NAMES.y3}
                  className={inputCls}
                />
              </Field>
              <Field label="Year 4 cohort">
                <input
                  value={cohorts.y4}
                  maxLength={60}
                  onChange={(e) => setCohorts({ ...cohorts, y4: e.target.value })}
                  placeholder={DEFAULT_COHORT_NAMES.y4}
                  className={inputCls}
                />
              </Field>
              <Field label="Year 5 (Honours) cohort">
                <input
                  value={cohorts.y5}
                  maxLength={60}
                  onChange={(e) => setCohorts({ ...cohorts, y5: e.target.value })}
                  placeholder={DEFAULT_COHORT_NAMES.y5}
                  className={inputCls}
                />
              </Field>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--ui-border)]">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ui-muted)]">
              Postgraduates (addressed by education level type)
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Postgraduate Diploma">
                <input
                  value={cohorts.pgDiploma}
                  maxLength={60}
                  onChange={(e) => setCohorts({ ...cohorts, pgDiploma: e.target.value })}
                  placeholder={DEFAULT_COHORT_NAMES.pgDiploma}
                  className={inputCls}
                />
              </Field>
              <Field label="Master's Degree">
                <input
                  value={cohorts.masters}
                  maxLength={60}
                  onChange={(e) => setCohorts({ ...cohorts, masters: e.target.value })}
                  placeholder={DEFAULT_COHORT_NAMES.masters}
                  className={inputCls}
                />
              </Field>
              <Field label="Doctoral Degree (PhD)">
                <input
                  value={cohorts.phd}
                  maxLength={60}
                  onChange={(e) => setCohorts({ ...cohorts, phd: e.target.value })}
                  placeholder={DEFAULT_COHORT_NAMES.phd}
                  className={inputCls}
                />
              </Field>
            </div>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-[var(--ui-border)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-[var(--ui-heading)]">
                Student header cohort tags
              </div>
              <p className="text-[11px] text-[var(--ui-muted)]">
                Control when tags like <strong>Hello, AMBUYE FINALE Chikondi</strong> appear in
                the student portal top bar.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(() => {
                const tagStatus = getCohortTagDisplayStatus(
                  {
                    start: semStart || state.cfg.start,
                    end: state.cfg.end,
                    semesterStatus: state.cfg.semesterStatus,
                    semesterWelcomeDays: Number(campaignDays) || 14,
                    cohortTagMode,
                  },
                  blantyre.dateStr
                );
                return (
                  <StatusLabel tone={tagStatus.show ? 'green' : 'neutral'}>
                    {tagStatus.label}
                  </StatusLabel>
                );
              })()}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setCohortTagMode('auto')}
              className={`flex items-center justify-between p-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                cohortTagMode === 'auto'
                  ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-heading)] ring-1 ring-[var(--ui-accent)]'
                  : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] hover:bg-[var(--ui-surface-subtle)]'
              }`}
            >
              <span>⚡ Auto (1st &amp; last {Number(campaignDays) || 14} days)</span>
              {cohortTagMode === 'auto' && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ui-accent)]" />}
            </button>
            <button
              type="button"
              onClick={() => setCohortTagMode('always')}
              className={`flex items-center justify-between p-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                cohortTagMode === 'always'
                  ? 'border-[#226B4C] dark:border-[#7AD3A8] bg-[#ECF6F1] dark:bg-[#173528] text-[var(--ui-heading)] ring-1 ring-[#226B4C]'
                  : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] hover:bg-[var(--ui-surface-subtle)]'
              }`}
            >
              <span className="text-[#226B4C] dark:text-[#7AD3A8]">🟢 Always On</span>
              {cohortTagMode === 'always' && <CheckCircle2 className="w-3.5 h-3.5 text-[#226B4C] dark:text-[#7AD3A8]" />}
            </button>
            <button
              type="button"
              onClick={() => setCohortTagMode('off')}
              className={`flex items-center justify-between p-2.5 rounded-lg border text-xs font-semibold transition-all cursor-pointer ${
                cohortTagMode === 'off'
                  ? 'border-[#B84B46] dark:border-[#F28B82] bg-[#FAE9E8] dark:bg-[#3B1E1D] text-[var(--ui-heading)] ring-1 ring-[#B84B46]'
                  : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] hover:bg-[var(--ui-surface-subtle)]'
              }`}
            >
              <span className="text-[#B84B46] dark:text-[#F28B82]">⚪ Off (Plain name)</span>
              {cohortTagMode === 'off' && <CheckCircle2 className="w-3.5 h-3.5 text-[#B84B46] dark:text-[#F28B82]" />}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-[var(--ui-ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={campaignEnabled}
                onChange={(e) => setCampaignEnabled(e.target.checked)}
                className="rounded"
              />
              Activate special cohort welcome messages during the first{' '}
              {Number(campaignDays) || 14} calendar days of the semester
            </label>
            <Button type="submit" variant="primary" size="sm">
              Save campaign &amp; cohort settings
            </Button>
          </div>
        </div>
      </form>

      {/* Live Campaign & Cohort Previewer */}
      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--ui-heading)] flex items-center gap-2">
            <Eye className="w-4 h-4 text-[var(--ui-accent)]" /> Preview semester campaign &amp; greetings
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={previewPhase}
              onChange={(e) => setPreviewPhase(e.target.value as 'live' | SemesterPhase)}
              aria-label="Preview semester phase"
              className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs"
            >
              <option value="live">Live current phase ({livePhaseInfo.shortLabel})</option>
              <option value="opening">First 14 days (Welcome campaign)</option>
              <option value="mid_semester">Mid-semester (Daily rotation)</option>
              <option value="exams">Last 14 days (Exam season)</option>
              <option value="holiday">Holiday mode (Break messages)</option>
            </select>
            <input
              value={previewName}
              onChange={(e) => setPreviewName(e.target.value)}
              placeholder="Preferred name"
              className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs"
            />
            <select
              value={previewCohort}
              onChange={(e) => setPreviewCohort(e.target.value as PreviewCohortOption)}
              className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs"
            >
              <option value="y1">Year 1 ({cohorts.y1 || DEFAULT_COHORT_NAMES.y1})</option>
              <option value="y2">Year 2 ({cohorts.y2 || DEFAULT_COHORT_NAMES.y2})</option>
              <option value="y3">Year 3 ({cohorts.y3 || DEFAULT_COHORT_NAMES.y3})</option>
              <option value="y4">Year 4 ({cohorts.y4 || DEFAULT_COHORT_NAMES.y4})</option>
              <option value="y5">Year 5 ({cohorts.y5 || DEFAULT_COHORT_NAMES.y5})</option>
              <option value="pgDiploma">
                Postgraduate: {cohorts.pgDiploma || DEFAULT_COHORT_NAMES.pgDiploma}
              </option>
              <option value="masters">
                Postgraduate: {cohorts.masters || DEFAULT_COHORT_NAMES.masters}
              </option>
              <option value="phd">
                Postgraduate: {cohorts.phd || DEFAULT_COHORT_NAMES.phd}
              </option>
              <option value="staff">Administrator / Staff dashboard</option>
            </select>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPreviewOffset((n) => n + 1)}
            >
              <RefreshCw className="w-3.5 h-3.5" /> Next variation
            </Button>
          </div>
        </div>
        {previewSample && (
          <div className="rounded-lg bg-[var(--ui-accent-soft)] px-4 py-3 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 font-semibold text-[var(--ui-accent)]">
                <span>{previewSample.message.category}</span>
                <span>· {previewSample.phaseLabel}</span>
                <span>· {previewSample.message.language}</span>
              </div>
              {previewCohort !== 'staff' && (
                <span className="text-[11px] text-[var(--ui-muted)]">
                  Top bar:{' '}
                  <strong className="text-[var(--ui-heading)]">
                    {previewTagStatus.show
                      ? `Hello, ${getResidentCohortNickname(previewDummyResident, activeCfgWithDraft)} ${previewName || 'Chisomo'}`
                      : `Hello, ${previewName || 'Chisomo'}`}
                  </strong>
                </span>
              )}
            </div>
            <div className="text-sm font-medium text-[var(--ui-heading)]">
              {previewSample.formattedText}
            </div>
            {previewSample.formattedAttribution && (
              <div className="text-[11px] text-[var(--ui-muted)] italic">
                — {previewSample.formattedAttribution}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Master Greeting Library */}
      <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ui-heading)]">
              Greeting library ({allMessages.filter((m) => m.enabled).length} enabled /{' '}
              {allMessages.length} total)
            </h3>
            <p className="text-xs text-[var(--ui-muted)]">
              Includes daily, Chichewa/Chitumbuka/Yao, Year 1–5 cohorts, Postgraduate, Bible verses ({bibleTranslation}), holidays, and Staff greetings. Note: review Chichewa, Chitumbuka &amp; Yao phrases here anytime without editing code. Use{' '}
              <code>{'{{name}}'}</code> and <code>{'{{cohort}}'}</code>.
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={openNewModal}>
            <Plus className="w-3.5 h-3.5" /> Add greeting
          </Button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search greeting wording..."
            className={inputCls}
          />
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className={inputCls}
          >
            <option value="All">All categories ({GREETING_CATEGORIES.length})</option>
            {GREETING_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={langFilter}
            onChange={(e) => setLangFilter(e.target.value)}
            className={inputCls}
          >
            <option value="All">All languages</option>
            <option value="English">English</option>
            <option value="Chichewa">Chichewa</option>
            <option value="Chitumbuka">Chitumbuka</option>
            <option value="Yao">Yao</option>
            <option value="Multilingual">Multilingual</option>
          </select>
          <select
            value={cohortFilter}
            onChange={(e) => setCohortFilter(e.target.value)}
            className={inputCls}
          >
            <option value="All">All years, levels &amp; staff</option>
            <option value="1">Year 1 ({cohorts.y1})</option>
            <option value="2">Year 2 ({cohorts.y2})</option>
            <option value="3">Year 3 ({cohorts.y3})</option>
            <option value="4">Year 4 ({cohorts.y4})</option>
            <option value="5">Year 5 ({cohorts.y5})</option>
            <option value="postgraduate">Postgraduate (by level)</option>
            <option value="staff">Administrator &amp; Staff</option>
          </select>
        </div>

        <div className="divide-y divide-[var(--ui-border)] max-h-[520px] overflow-y-auto">
          {filtered.map((g) => {
            const attr = formatGreetingAttribution(g, activeCfgWithDraft);
            return (
              <div
                key={g.id}
                className={`py-3 flex flex-wrap items-start justify-between gap-3 text-xs ${
                  g.enabled ? '' : 'opacity-55'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusLabel tone={g.isCampaign ? 'amber' : 'neutral'}>
                      {g.category}
                    </StatusLabel>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ui-muted)]">
                      <Globe className="w-3 h-3" /> {g.language}
                    </span>
                    <span className="text-[11px] text-[var(--ui-subtle)]">
                      · {g.period === 'any' ? 'Any time' : g.period}
                    </span>
                    {g.targetGroup === 'staff' ? (
                      <StatusLabel tone="neutral">Admin / Staff only</StatusLabel>
                    ) : g.targetGroup === 'postgraduate' ? (
                      <StatusLabel tone="teal">Postgraduate (by level)</StatusLabel>
                    ) : (
                      g.academicYear && <StatusLabel tone="green">Year {g.academicYear}</StatusLabel>
                    )}
                    {(g.scheduledStart || g.scheduledEnd) && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ui-muted)]">
                        <Calendar className="w-3 h-3" /> {g.scheduledStart || '...'} →{' '}
                        {g.scheduledEnd || '...'}
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-[var(--ui-heading)]">
                    {formatGreetingText(g, previewName || 'Resident', activeCfgWithDraft)}
                  </div>
                  {attr && (
                    <div className="text-[11px] text-[var(--ui-muted)] italic">— {attr}</div>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleEnabled(g)}
                    title={g.enabled ? 'Disable message' : 'Enable message'}
                  >
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${
                        g.enabled ? 'text-[#226B4C]' : 'text-[var(--ui-subtle)]'
                      }`}
                    />
                    {g.enabled ? 'Enabled' : 'Disabled'}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => openEditModal(g)}>
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </Button>
                  {g.custom && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => deleteCustomMessage(g.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add / Edit Greeting Modal */}
      <Modal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={editingMsg ? 'Edit greeting message' : 'Add new greeting message'}
        subtitle="Use {{name}} (or {FirstName}) for preferred first name and {{cohort}} for cohort or level."
        maxWidth="max-w-lg"
      >
        <form onSubmit={saveMessage} className="space-y-3.5">
          <Field label="Message text *">
            <textarea
              rows={3}
              value={mText}
              onChange={(e) => setMText(e.target.value)}
              placeholder="e.g. Good morning, {{name}}! Wishing our {{cohort}} a focused week."
              className={inputCls}
              required
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Category">
              <select
                value={mCat}
                onChange={(e) => setMCat(e.target.value as GreetingCategory)}
                className={inputCls}
              >
                {GREETING_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Language">
              <select
                value={mLang}
                onChange={(e) => setMLang(e.target.value as GreetingLanguage)}
                className={inputCls}
              >
                <option value="English">English</option>
                <option value="Chichewa">Chichewa</option>
                <option value="Chitumbuka">Chitumbuka</option>
                <option value="Yao">Yao</option>
                <option value="Multilingual">Multilingual</option>
              </select>
            </Field>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Time period (Africa/Blantyre)">
              <select
                value={mPeriod}
                onChange={(e) => setMPeriod(e.target.value as GreetingPeriod)}
                className={inputCls}
              >
                <option value="any">Any time</option>
                <option value="morning">Morning (05:00 – 11:59)</option>
                <option value="afternoon">Afternoon (12:00 – 16:59)</option>
                <option value="evening">Evening / Night (17:00 – 04:59)</option>
              </select>
            </Field>
            <Field label="Audience / target group">
              <select
                value={mTarget}
                onChange={(e) => setMTarget(e.target.value)}
                className={inputCls}
              >
                <option value="">All residents (General)</option>
                <option value="1">Year 1 ({cohorts.y1})</option>
                <option value="2">Year 2 ({cohorts.y2})</option>
                <option value="3">Year 3 ({cohorts.y3})</option>
                <option value="4">Year 4 ({cohorts.y4})</option>
                <option value="5">Year 5 ({cohorts.y5})</option>
                <option value="postgraduate">Postgraduate (addressed by level)</option>
                <option value="staff">Administrator &amp; Staff only</option>
              </select>
            </Field>
          </div>
          <Field label="Attribution (Bible reference or author, optional)">
            <input
              value={mAttr}
              onChange={(e) => setMAttr(e.target.value)}
              placeholder="e.g. Joshua 1:9 or Nelson Mandela"
              className={inputCls}
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Schedule start date (optional)">
              <input
                type="date"
                value={mStart}
                onChange={(e) => setMStart(e.target.value)}
                className={inputCls}
              />
            </Field>
            <Field label="Schedule end date (optional)">
              <input
                type="date"
                value={mEnd}
                onChange={(e) => setMEnd(e.target.value)}
                className={inputCls}
              />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-xs text-[var(--ui-ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={mIsCampaign}
              onChange={(e) => setMIsCampaign(e.target.checked)}
              className="rounded"
            />
            Show during first 14 days semester welcome campaign
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setEditModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save greeting
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

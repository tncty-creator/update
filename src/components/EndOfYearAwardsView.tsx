import React, { useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Edit3,
  MessageSquareQuote,
  PartyPopper,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Users,
  Vote,
} from 'lucide-react';
import {
  buildAwardNominees,
  buildDefaultWinnerCongrats,
  canResidentVote,
  computeAwardWinnersFromVotes,
  getEffectiveAwardCategories,
  getResidentSemesterStayDetails,
  isSecondSemester,
} from '../lib/awards';
import { DEFAULT_AWARD_CATEGORIES, today, uid } from '../lib/constants';
import type {
  AppNotification,
  AwardCategory,
  AwardWinner,
  HostelState,
  ServiceReview,
} from '../types';
import { Button, EmptyState, Modal, ProfileAvatar, StatusLabel, inputCls } from './ui';

interface EndOfYearAwardsViewProps {
  state: HostelState;
  updateState: (updater: (d: HostelState) => void) => boolean | void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onPullCloud?: () => void;
}

export const EndOfYearAwardsView: React.FC<EndOfYearAwardsViewProps> = ({
  state,
  updateState,
  notify,
  onPullCloud,
}) => {
  const [activeTab, setActiveTab] = useState<
    'board' | 'categories' | 'nominees' | 'reviews'
  >('board');
  const [newCatTitle, setNewCatTitle] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('🏆');

  const [editingCat, setEditingCat] = useState<AwardCategory | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editIcon, setEditIcon] = useState('🏆');

  const [expandedBallots, setExpandedBallots] = useState<Record<string, boolean>>({});
  const [reviewDraftNotes, setReviewDraftNotes] = useState<Record<string, string>>({});
  const [reviewStatusFilter, setReviewStatusFilter] = useState<string>('ALL');

  // Publish & Congratulate modal state
  const [congratsModalOpen, setCongratsModalOpen] = useState(false);
  const [draftWinners, setDraftWinners] = useState<AwardWinner[]>([]);
  const [congratsTarget, setCongratsTarget] = useState<AwardWinner | null>(null);
  const [singleCongratsText, setSingleCongratsText] = useState('');

  const awardsEnabled = state.cfg.awardsEnabled ?? false;
  const serviceReviewsEnabled = state.cfg.serviceReviewsEnabled ?? false;
  const isSem2 = isSecondSemester(state.cfg);

  const categories = useMemo(() => getEffectiveAwardCategories(state), [state]);
  const votes = state.awardVotes || [];
  const publishedWinners = state.awardWinners || [];
  const reviews = state.serviceReviews || [];
  const residents = state.students || [];

  const roomNameMap = useMemo(
    () => new Map((state.rooms || []).map((r) => [r.id, r.name])),
    [state.rooms]
  );

  const residentById = useMemo(
    () => new Map(residents.map((r) => [r.id, r])),
    [residents]
  );

  const nomineeById = useMemo(
    () => new Map((state.awardNominees || []).map((n) => [n.id, n])),
    [state.awardNominees]
  );

  const eligibilityRows = useMemo(() => {
    return residents
      .filter((r) => !r.former)
      .map((r) => ({
        resident: r,
        roomName: roomNameMap.get(r.room) || r.room || 'Unassigned',
        voterEligible: canResidentVote(r),
        details: getResidentSemesterStayDetails(r, state),
      }))
      .sort((a, b) => {
        if (a.details.qualifiedForNomination !== b.details.qualifiedForNomination) {
          return a.details.qualifiedForNomination ? -1 : 1;
        }
        return b.details.semestersStayed - a.details.semestersStayed;
      });
  }, [residents, roomNameMap, state]);

  const eligibleVoterCount = useMemo(
    () => eligibilityRows.filter((r) => r.voterEligible).length,
    [eligibilityRows]
  );
  const qualifiedNomineeCount = useMemo(
    () => eligibilityRows.filter((r) => r.details.qualifiedForNomination).length,
    [eligibilityRows]
  );

  // Tally votes per category -> nomineeSid -> count + reasons + individual voter records
  const tally = useMemo(() => {
    const map = new Map<
      string,
      Map<
        string,
        { count: number; nomineeName: string; nomineeRoom: string; reasons: string[] }
      >
    >();
    categories.forEach((c) => map.set(c.id, new Map()));

    votes.forEach((v) => {
      const catMap = map.get(v.categoryId);
      if (!catMap) return;
      const existing = catMap.get(v.nomineeSid) || {
        count: 0,
        nomineeName: v.nomineeName || 'Unknown Resident',
        nomineeRoom: v.nomineeRoom || '',
        reasons: [],
      };
      existing.count += 1;
      if (v.reason && existing.reasons.length < 3) {
        existing.reasons.push(v.reason);
      }
      catMap.set(v.nomineeSid, existing);
    });

    return map;
  }, [categories, votes]);

  const handleToggleAwards = (enabled: boolean) => {
    updateState((d) => {
      d.cfg.awardsEnabled = enabled;
      if (d.awardCategories === undefined) {
        d.awardCategories = DEFAULT_AWARD_CATEGORIES.map((c) => ({ ...c }));
      }
      d.awardNominees = buildAwardNominees(d, d.awardNominees);
      d.log.push({
        t: new Date().toISOString(),
        m: enabled
          ? 'End-of-Year Awards voting OPENED by Administrator'
          : 'End-of-Year Awards voting CLOSED by Administrator',
        actor: 'Administrator',
        cat: 'System',
      });
    });
    notify(
      enabled
        ? isSem2
          ? 'End-of-Year Awards voting is now OPEN to all registered residents.'
          : 'End-of-Year Awards voting opened (note: current semester is not labeled Second Semester yet).'
        : 'End-of-Year Awards voting has been closed.',
      'success'
    );
  };

  const handleToggleReviews = (enabled: boolean) => {
    updateState((d) => {
      d.cfg.serviceReviewsEnabled = enabled;
      d.log.push({
        t: new Date().toISOString(),
        m: enabled
          ? 'Yearly Hostel Service Reviews OPENED by Administrator'
          : 'Yearly Hostel Service Reviews CLOSED by Administrator',
        actor: 'Administrator',
        cat: 'System',
      });
    });
    notify(
      enabled
        ? 'Yearly Service Reviews are now OPEN in resident portals.'
        : 'Yearly Service Reviews have been closed.',
      'success'
    );
  };

  const handleSyncNominees = () => {
    updateState((d) => {
      d.awardNominees = buildAwardNominees(d, d.awardNominees);
    });
    notify(
      `Nominee roster & profile photos synced (${qualifiedNomineeCount} whole-year 2-semester resident(s) qualified).`,
      'success'
    );
  };

  const handleOpenCongratsModal = () => {
    const computed = computeAwardWinnersFromVotes(
      state,
      state.cfg.adminName || 'Administrator'
    );
    if (computed.length === 0) {
      notify(
        'No votes have been cast yet. Wait for residents to vote before declaring winners.',
        'error'
      );
      return;
    }
    setDraftWinners(computed);
    setCongratsModalOpen(true);
  };

  const buildWinnerNotification = (
    winner: AwardWinner,
    stateSnapshot: HostelState,
    roundToken: string
  ): AppNotification => {
    const resObj = stateSnapshot.students.find((s) => s.id === winner.nomineeSid);
    const nowIso = new Date().toISOString();
    return {
      id: `notif_win_${uid()}`,
      recipientRole: 'resident',
      sid: winner.nomineeSid,
      ...(resObj?.ownerUid ? { ownerUid: resObj.ownerUid } : {}),
      ...(resObj?.email ? { ownerEmail: resObj.email.toLowerCase() } : {}),
      title: `${winner.categoryIcon || '🏆'} Congratulations! You won "${winner.categoryTitle}"`,
      body: winner.congratsMessage,
      category: 'Awards',
      linkTab: 'awards',
      read: false,
      createdAt: nowIso,
      dedupeKey: `award_congrats_${winner.categoryId}_${winner.nomineeSid}_${stateSnapshot.cfg.sid}_${roundToken}`,
    };
  };

  const handleConfirmPublishWinners = (e: React.FormEvent) => {
    e.preventDefault();
    if (draftWinners.length === 0) return;

    const roundToken = String(Date.now());
    const cleanedWinners: AwardWinner[] = draftWinners.map((w) => {
      const hostelName = state.cfg.shortName || state.cfg.name || 'TNCTY Hostel';
      const msg =
        w.congratsMessage.trim() ||
        buildDefaultWinnerCongrats(
          w.nomineeName,
          w.categoryTitle,
          hostelName,
          w.voteCount,
          w.votePercent
        );
      return {
        ...w,
        congratsMessage: msg.slice(0, 1000),
        publishedAt: new Date().toISOString().slice(0, 40),
        publishedBy: (state.cfg.adminName || 'Administrator').slice(0, 120),
      };
    });

    updateState((d) => {
      d.cfg.awardsEnabled = false;
      d.awardNominees = buildAwardNominees(d, d.awardNominees);
      d.awardWinners = cleanedWinners;

      if (!d.notifications) d.notifications = [];
      for (const w of cleanedWinners) {
        d.notifications.push(buildWinnerNotification(w, d, roundToken));
      }

      d.log.push({
        t: new Date().toISOString(),
        m: `Awards voting concluded and ${cleanedWinners.length} winner(s) congratulated`,
        actor: d.cfg.adminName || 'Administrator',
        cat: 'System',
      });
    });

    setCongratsModalOpen(false);
    notify(
      `Voting closed! ${cleanedWinners.length} winner(s) published and congratulatory messages sent to their portals.`,
      'success'
    );
  };

  const handleSendSingleWinnerCongrats = (e: React.FormEvent) => {
    e.preventDefault();
    if (!congratsTarget || !singleCongratsText.trim()) return;
    const cleanMsg = singleCongratsText.trim().slice(0, 1000);
    const roundToken = String(Date.now());
    const updatedWinner: AwardWinner = {
      ...congratsTarget,
      congratsMessage: cleanMsg,
      publishedAt: new Date().toISOString().slice(0, 40),
      publishedBy: (state.cfg.adminName || 'Administrator').slice(0, 120),
    };

    updateState((d) => {
      if (!d.awardWinners) d.awardWinners = [];
      const idx = d.awardWinners.findIndex((w) => w.id === updatedWinner.id);
      if (idx >= 0) d.awardWinners[idx] = updatedWinner;
      else d.awardWinners.push(updatedWinner);

      if (!d.notifications) d.notifications = [];
      d.notifications.push(buildWinnerNotification(updatedWinner, d, roundToken));

      d.log.push({
        t: new Date().toISOString(),
        m: `Congratulatory message sent to ${updatedWinner.nomineeName} for "${updatedWinner.categoryTitle}"`,
        actor: d.cfg.adminName || 'Administrator',
        cat: 'Resident',
      });
    });

    setCongratsTarget(null);
    setSingleCongratsText('');
    notify(
      `Congratulatory message sent directly to ${updatedWinner.nomineeName}'s portal.`,
      'success'
    );
  };

  const handleClearWinners = () => {
    updateState((d) => {
      d.awardWinners = [];
      d.log.push({
        t: new Date().toISOString(),
        m: 'Published award winners showcase cleared by Administrator',
        actor: d.cfg.adminName || 'Administrator',
        cat: 'System',
      });
    });
    notify('Published award winners cleared.', 'info');
  };

  const handleRecordPriorSemester = (residentId: string) => {
    updateState((d) => {
      const target = d.students.find((s) => s.id === residentId);
      if (!target) return;
      const hist = [...(target.stayHistory || [])];
      const priorNum = hist.length + 1;
      const prevSemId = Math.max(1, (d.cfg.sid || 2) - priorNum);
      const rmName =
        d.rooms.find((r) => r.id === target.room)?.name || target.room || 'Assigned room';
      hist.unshift({
        id: `prior_${uid()}`,
        semId: prevSemId === d.cfg.sid ? 0 : prevSemId,
        semName:
          d.cfg.sid >= 2 && !hist.some((h) => h.semId === 1)
            ? 'Semester 1 (Verified)'
            : `Prior Semester ${priorNum} (Verified)`,
        roomId: target.room,
        roomName: rmName,
        plan: target.plan,
        rentalRate: target.rentalRate,
        startDate: target.since || today(),
        endDate: d.cfg.start,
        clearanceStatus: 'Cleared',
      });
      target.stayHistory = hist;
      d.awardNominees = buildAwardNominees(d, d.awardNominees);
      d.log.push({
        t: new Date().toISOString(),
        m: `Prior semester stay recorded for ${target.name} (2-semester awards qualification)`,
        actor: 'Administrator',
        cat: 'Resident',
      });
    });
    notify('Prior semester recorded and nominee eligibility updated.', 'success');
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatTitle.trim()) return;
    const cat: AwardCategory = {
      id: `cat_${Date.now()}_${uid()}`,
      title: newCatTitle.trim().slice(0, 120),
      description:
        newCatDesc.trim().slice(0, 300) ||
        'Special hostel recognition award category.',
      icon: (newCatIcon || '🏆').slice(0, 16),
      active: true,
      order: categories.length + 1,
    };
    updateState((d) => {
      const baseList = getEffectiveAwardCategories(d);
      d.awardCategories = [...baseList, cat];
    });
    setNewCatTitle('');
    setNewCatDesc('');
    setNewCatIcon('🏆');
    notify('New award category added.', 'success');
  };

  const handleToggleCategoryActive = (catId: string) => {
    updateState((d) => {
      const baseList = getEffectiveAwardCategories(d).map((c) =>
        c.id === catId ? { ...c, active: !c.active } : c
      );
      d.awardCategories = baseList;
    });
  };

  const handleSaveCategoryEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCat || !editTitle.trim()) return;
    updateState((d) => {
      const baseList = getEffectiveAwardCategories(d).map((c) =>
        c.id === editingCat.id
          ? {
              ...c,
              title: editTitle.trim().slice(0, 120),
              description: editDesc.trim().slice(0, 300),
              icon: (editIcon || '🏆').slice(0, 16),
            }
          : c
      );
      d.awardCategories = baseList;
    });
    setEditingCat(null);
    notify('Award category updated.', 'success');
  };

  const handleDeleteCategory = (catId: string) => {
    updateState((d) => {
      const baseList = getEffectiveAwardCategories(d);
      d.awardCategories = baseList.filter((c) => c.id !== catId);
    });
    notify('Award category removed.', 'info');
  };

  const handleRestoreDefaults = () => {
    updateState((d) => {
      const existing = getEffectiveAwardCategories(d);
      const existingIds = new Set(existing.map((c) => c.id));
      const restored = [
        ...existing,
        ...DEFAULT_AWARD_CATEGORIES.filter((def) => !existingIds.has(def.id)),
      ];
      d.awardCategories = restored;
    });
    notify('Default award categories restored.', 'success');
  };

  const handleUpdateReviewStatus = (
    revId: string,
    status: ServiceReview['adminStatus'],
    notes?: string
  ) => {
    updateState((d) => {
      const target = (d.serviceReviews || []).find((r) => r.id === revId);
      if (target) {
        target.adminStatus = status;
        if (notes !== undefined) target.adminNotes = notes.slice(0, 500);
        target.updatedAt = new Date().toISOString();
      }
    });
    notify('Service review status updated.', 'success');
  };

  const avgReviewScores = useMemo(() => {
    if (reviews.length === 0)
      return {
        overall: 0,
        wifi: 0,
        cleanliness: 0,
        security: 0,
        powerWater: 0,
        studyEnvironment: 0,
        managementSupport: 0,
        facilities: 0,
        community: 0,
      };
    let sumOv = 0,
      sumW = 0,
      sumC = 0,
      sumSec = 0,
      sumPw = 0,
      sumStudy = 0,
      sumMgmt = 0,
      sumFac = 0,
      sumCom = 0;
    reviews.forEach((r) => {
      sumOv += r.overallScore || 0;
      sumW += r.ratings.wifi || 0;
      sumC += r.ratings.cleanliness || 0;
      sumSec += r.ratings.security || 0;
      sumPw += r.ratings.powerWater || 0;
      sumStudy += r.ratings.studyEnvironment || 0;
      sumMgmt += r.ratings.managementSupport || 0;
      sumFac += r.ratings.facilities || 0;
      sumCom += r.ratings.community || 0;
    });
    const len = reviews.length;
    return {
      overall: Number((sumOv / len).toFixed(1)),
      wifi: Number((sumW / len).toFixed(1)),
      cleanliness: Number((sumC / len).toFixed(1)),
      security: Number((sumSec / len).toFixed(1)),
      powerWater: Number((sumPw / len).toFixed(1)),
      studyEnvironment: Number((sumStudy / len).toFixed(1)),
      managementSupport: Number((sumMgmt / len).toFixed(1)),
      facilities: Number((sumFac / len).toFixed(1)),
      community: Number((sumCom / len).toFixed(1)),
    };
  }, [reviews]);

  const recommendSummary = useMemo(() => {
    const counts = { Definitely: 0, Probably: 0, 'Not sure': 0, No: 0 };
    reviews.forEach((r) => {
      if (r.wouldRecommend in counts) {
        counts[r.wouldRecommend] += 1;
      }
    });
    return counts;
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    const sorted = [...reviews].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    if (reviewStatusFilter === 'ALL') return sorted;
    return sorted.filter((r) => (r.adminStatus || 'New') === reviewStatusFilter);
  }, [reviews, reviewStatusFilter]);

  return (
    <div className="space-y-6">
      {/* Top Controls Bar */}
      <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[var(--ui-heading)] flex items-center gap-2">
            <Trophy className="text-amber-500" size={20} /> End-of-Year Awards &amp; Yearly Service Review
          </h3>
          <p className="text-xs text-[var(--ui-muted)] mt-0.5 max-w-2xl">
            Voting &amp; reviews stay locked in resident portals until activated here. All active registered residents can vote in Second Semester; only residents who have stayed 2+ semesters (whole year) qualify to be nominated with their synced profile photo &amp; name.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Awards Toggle */}
          <div className="flex items-center gap-2 bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3 py-1.5 rounded-xl">
            <span className="text-xs font-medium text-[var(--ui-ink)]">Awards Voting:</span>
            <button
              type="button"
              aria-label="Toggle Awards Voting"
              onClick={() => handleToggleAwards(!awardsEnabled)}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                awardsEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  awardsEnabled ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
            <StatusLabel tone={awardsEnabled ? 'green' : 'neutral'}>
              {awardsEnabled ? 'Active' : 'Closed'}
            </StatusLabel>
          </div>

          {/* Service Reviews Toggle */}
          <div className="flex items-center gap-2 bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3 py-1.5 rounded-xl">
            <span className="text-xs font-medium text-[var(--ui-ink)]">Service Reviews:</span>
            <button
              type="button"
              aria-label="Toggle Yearly Service Reviews"
              onClick={() => handleToggleReviews(!serviceReviewsEnabled)}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                serviceReviewsEnabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  serviceReviewsEnabled ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
            <StatusLabel tone={serviceReviewsEnabled ? 'teal' : 'neutral'}>
              {serviceReviewsEnabled ? 'Open' : 'Closed'}
            </StatusLabel>
          </div>

          {onPullCloud && (
            <Button variant="secondary" size="sm" onClick={onPullCloud}>
              <CloudDownload className="w-3.5 h-3.5" />
              Refresh Cloud Data
            </Button>
          )}
        </div>
      </div>

      {/* Semester & Whole-Year Eligibility Strip */}
      <div
        className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
          isSem2
            ? 'border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528]'
            : 'border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12]'
        }`}
      >
        <div className="flex items-start gap-2.5 text-xs">
          <CalendarCheck2
            className={`w-4 h-4 shrink-0 mt-0.5 ${
              isSem2
                ? 'text-[#226B4C] dark:text-[#7AD3A8]'
                : 'text-[#7D5E23] dark:text-[#F4C46B]'
            }`}
          />
          <div>
            <div
              className={`font-semibold ${
                isSem2
                  ? 'text-[#226B4C] dark:text-[#7AD3A8]'
                  : 'text-[#7D5E23] dark:text-[#F4C46B]'
              }`}
            >
              Current Semester: {state.cfg.sem} (#{state.cfg.sid}){' '}
              {isSem2 ? '— Second Semester (End-of-Year Window)' : '— Not Second Semester Yet'}
            </div>
            <p className="text-[11px] opacity-90 mt-0.5 text-[var(--ui-ink)]">
              <b>{eligibleVoterCount}</b> active registered voter(s) ·{' '}
              <b>{qualifiedNomineeCount}</b> qualified whole-year nominee(s) (2+ semesters stayed).
              {!isSem2 &&
                ' Tip: Roll semester or name current semester "Semester 2" for normal end-of-year timing.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={handleSyncNominees}>
            <RefreshCw className="w-3.5 h-3.5" />
            Sync nominees &amp; photos
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setActiveTab('nominees')}
          >
            <Users className="w-3.5 h-3.5" />
            Review eligibility
          </Button>
          {votes.length > 0 && (
            <Button variant="gold" size="sm" onClick={handleOpenCongratsModal}>
              <PartyPopper className="w-3.5 h-3.5" />
              {awardsEnabled ? 'Conclude Voting & Congratulate' : 'Publish / Update Winners'}
            </Button>
          )}
        </div>
      </div>

      {/* Navigation tabs */}
      <div className="flex flex-wrap border-b border-[var(--ui-border)] gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('board')}
          className={`pb-2.5 px-4 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'board'
              ? 'border-[var(--ui-accent)] text-[var(--ui-accent)]'
              : 'border-transparent text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
          }`}
        >
          <BarChart3 size={15} /> Voting Board &amp; Winners ({votes.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('categories')}
          className={`pb-2.5 px-4 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'categories'
              ? 'border-[var(--ui-accent)] text-[var(--ui-accent)]'
              : 'border-transparent text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
          }`}
        >
          <Award size={15} /> Award Categories ({categories.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('nominees')}
          className={`pb-2.5 px-4 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'nominees'
              ? 'border-[var(--ui-accent)] text-[var(--ui-accent)]'
              : 'border-transparent text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
          }`}
        >
          <Users size={15} /> 2-Semester Nominees ({qualifiedNomineeCount}/{eligibilityRows.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('reviews')}
          className={`pb-2.5 px-4 text-xs font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'reviews'
              ? 'border-[var(--ui-accent)] text-[var(--ui-accent)]'
              : 'border-transparent text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
          }`}
        >
          <MessageSquareQuote size={15} /> Yearly Service Reviews ({reviews.length})
        </button>
      </div>

      {/* BOARD & PERCENTAGES TAB */}
      {activeTab === 'board' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-2">
              <span className="text-[11px] font-semibold text-[var(--ui-muted)] uppercase tracking-wider">
                Total Votes Cast
              </span>
              <div className="text-2xl font-extrabold text-[var(--ui-heading)] flex items-center gap-2">
                <Vote className="text-indigo-500" size={24} /> {votes.length}
              </div>
              <p className="text-xs text-[var(--ui-muted)]">
                Across {categories.filter((c) => c.active).length} active award categories.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-2">
              <span className="text-[11px] font-semibold text-[var(--ui-muted)] uppercase tracking-wider">
                Service Feedbacks
              </span>
              <div className="text-2xl font-extrabold text-[var(--ui-heading)] flex items-center gap-2">
                <MessageSquareQuote className="text-emerald-500" size={24} /> {reviews.length}
              </div>
              <p className="text-xs text-[var(--ui-muted)]">
                Overall service score:{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {avgReviewScores.overall} / 5.0
                </strong>
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-2">
              <span className="text-[11px] font-semibold text-[var(--ui-muted)] uppercase tracking-wider">
                Winners &amp; Congratulatory Status
              </span>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <StatusLabel tone={publishedWinners.length > 0 ? 'green' : 'amber'}>
                  {publishedWinners.length > 0
                    ? `${publishedWinners.length} Winner(s) Published`
                    : 'No Winners Published Yet'}
                </StatusLabel>
              </div>
              <p className="text-xs text-[var(--ui-muted)]">
                {votes.length > 0
                  ? 'Conclude voting when ready to send congrats messages to winners.'
                  : 'Waiting for resident votes.'}
              </p>
            </div>
          </div>

          {/* Published Winners & Congratulatory Messages Panel */}
          {publishedWinners.length > 0 && (
            <div className="rounded-2xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#2F2411] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-[#7D5E23] dark:text-[#F4C46B] flex items-center gap-2">
                    <Sparkles size={16} /> Published Award Winners &amp; Congratulatory Messages ({publishedWinners.length})
                  </h4>
                  <p className="text-xs text-[#7D5E23]/90 dark:text-[#F4C46B]/85 mt-0.5">
                    Each winning resident sees their award &amp; congrats banner inside their Resident Portal and Notifications inbox.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={handleOpenCongratsModal}>
                    <RefreshCw className="w-3.5 h-3.5" /> Re-compute &amp; Edit
                  </Button>
                  <Button variant="ghost" size="sm" onClick={handleClearWinners}>
                    Clear Showcase
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {publishedWinners.map((w) => {
                  const res = residentById.get(w.nomineeSid);
                  const photo = res?.photo || w.nomineePhoto;
                  return (
                    <div
                      key={w.id}
                      className="rounded-xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[var(--ui-surface)] p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <ProfileAvatar photo={photo} name={w.nomineeName} size="md" />
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                              <span>{w.categoryIcon || '🏆'}</span>
                              <span className="truncate">{w.categoryTitle}</span>
                            </div>
                            <div className="text-sm font-bold text-[var(--ui-heading)] truncate">
                              {w.nomineeName}
                            </div>
                            <div className="text-[11px] text-[var(--ui-muted)]">
                              {w.nomineeRoom ? `${w.nomineeRoom} · ` : ''}
                              {w.voteCount} {w.voteCount === 1 ? 'vote' : 'votes'} ({w.votePercent}%)
                            </div>
                          </div>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setCongratsTarget(w);
                            setSingleCongratsText(w.congratsMessage);
                          }}
                        >
                          <Send className="w-3 h-3" /> Send Congrats
                        </Button>
                      </div>
                      <p className="text-xs text-[var(--ui-ink)] bg-[var(--ui-surface-subtle)] rounded-lg p-2.5 italic leading-relaxed">
                        &ldquo;{w.congratsMessage}&rdquo;
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[var(--ui-heading)] flex items-center gap-2">
                <Trophy size={16} className="text-amber-500" /> Leaderboard &amp; Percentage Breakdown per Category
              </h4>
              {votes.length > 0 && (
                <Button variant="gold" size="sm" onClick={handleOpenCongratsModal}>
                  <PartyPopper className="w-3.5 h-3.5" />
                  Conclude Voting &amp; Congratulate Winners
                </Button>
              )}
            </div>

            {categories.length === 0 ? (
              <EmptyState
                title="No award categories configured"
                description="Add categories in the Award Categories tab or restore defaults."
                action={
                  <Button variant="secondary" size="sm" onClick={handleRestoreDefaults}>
                    Restore default categories
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {categories.map((cat) => {
                  const catTallyMap =
                    tally.get(cat.id) ||
                    new Map<
                      string,
                      {
                        count: number;
                        nomineeName: string;
                        nomineeRoom: string;
                        reasons: string[];
                      }
                    >();
                  const catVotes = votes.filter((v) => v.categoryId === cat.id);
                  const totalCatVotes = catVotes.length;
                  const sortedNominees = Array.from(catTallyMap.entries())
                    .map(([nomSid, data]) => {
                      const residentObj = residentById.get(nomSid);
                      const nomObj = nomineeById.get(nomSid);
                      const room =
                        (residentObj && roomNameMap.get(residentObj.room)) ||
                        nomObj?.roomName ||
                        roomNameMap.get(data.nomineeRoom) ||
                        data.nomineeRoom ||
                        '';
                      return {
                        nomSid,
                        name: residentObj ? residentObj.name : data.nomineeName,
                        photo: residentObj?.photo || nomObj?.photo,
                        room,
                        count: data.count,
                        percent:
                          totalCatVotes > 0
                            ? Math.round((data.count / totalCatVotes) * 100)
                            : 0,
                        reasons: data.reasons,
                      };
                    })
                    .sort((a, b) => b.count - a.count);

                  const showBallots = Boolean(expandedBallots[cat.id]);

                  return (
                    <div
                      key={cat.id}
                      className={`rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-3 ${
                        !cat.active ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xl shrink-0">{cat.icon || '🏆'}</span>
                          <div className="min-w-0">
                            <h5 className="text-sm font-bold text-[var(--ui-heading)] truncate flex items-center gap-1.5">
                              {cat.title}
                              {!cat.active && (
                                <StatusLabel tone="neutral">Paused</StatusLabel>
                              )}
                            </h5>
                            <p className="text-[11px] text-[var(--ui-muted)] truncate">
                              {cat.description}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-semibold px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 shrink-0 tabular-nums">
                          {totalCatVotes} {totalCatVotes === 1 ? 'vote' : 'votes'}
                        </span>
                      </div>

                      {sortedNominees.length === 0 ? (
                        <div className="text-xs text-[var(--ui-muted)] italic py-3 text-center bg-[var(--ui-surface-subtle)] rounded-xl">
                          No votes cast yet for this category.
                        </div>
                      ) : (
                        <div className="space-y-3 pt-1">
                          {sortedNominees.map((nom, idx) => (
                            <div key={nom.nomSid} className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="shrink-0 w-4 text-center">
                                    {idx === 0 && <span className="text-amber-500">🥇</span>}
                                    {idx === 1 && <span className="text-slate-400">🥈</span>}
                                    {idx === 2 && <span className="text-amber-700">🥉</span>}
                                    {idx > 2 && (
                                      <span className="text-[var(--ui-muted)]">{idx + 1}.</span>
                                    )}
                                  </span>
                                  <ProfileAvatar photo={nom.photo} name={nom.name} size="xs" />
                                  <span className="font-semibold text-[var(--ui-heading)] truncate">
                                    {nom.name} {nom.room ? `(${nom.room})` : ''}
                                  </span>
                                </div>
                                <span className="font-bold text-indigo-600 dark:text-indigo-400 shrink-0 tabular-nums">
                                  {nom.count} {nom.count === 1 ? 'vote' : 'votes'} ({nom.percent}%)
                                </span>
                              </div>
                              <div className="w-full bg-[var(--ui-surface-subtle)] h-2 rounded-full overflow-hidden">
                                <div
                                  className="bg-gradient-to-r from-indigo-500 to-purple-600 h-full rounded-full transition-all duration-500"
                                  style={{ width: `${nom.percent}%` }}
                                />
                              </div>
                              {nom.reasons[0] && (
                                <p className="text-[11px] text-[var(--ui-muted)] italic pl-6">
                                  &ldquo;{nom.reasons[0]}&rdquo;
                                </p>
                              )}
                            </div>
                          ))}

                          <div className="pt-2 border-t border-[var(--ui-border)]">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedBallots((prev) => ({
                                  ...prev,
                                  [cat.id]: !prev[cat.id],
                                }))
                              }
                              className="text-[11px] font-semibold text-[var(--ui-accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              {showBallots ? (
                                <>
                                  <ChevronUp size={13} /> Hide individual ballots ({catVotes.length})
                                </>
                              ) : (
                                <>
                                  <ChevronDown size={13} /> View individual ballots ({catVotes.length})
                                </>
                              )}
                            </button>
                            {showBallots && (
                              <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto pr-1">
                                {catVotes.map((bv) => {
                                  const voterRes = residentById.get(bv.voterSid);
                                  return (
                                    <div
                                      key={bv.id}
                                      className="rounded-lg bg-[var(--ui-surface-subtle)] px-2.5 py-1.5 text-[11px] flex flex-col gap-0.5"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-medium text-[var(--ui-heading)]">
                                          {voterRes?.name || bv.voterName || bv.voterSid} voted for{' '}
                                          <b>{bv.nomineeName}</b>
                                        </span>
                                        <span className="text-[10px] text-[var(--ui-muted)] tabular-nums shrink-0">
                                          {(bv.updatedAt || bv.createdAt || '').slice(0, 10)}
                                        </span>
                                      </div>
                                      {bv.reason && (
                                        <span className="text-[var(--ui-muted)] italic">
                                          &ldquo;{bv.reason}&rdquo;
                                        </span>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* CATEGORIES CONFIG TAB */}
      {activeTab === 'categories' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[var(--ui-heading)] flex items-center gap-2">
                <Plus size={16} className="text-indigo-500" /> Add Custom Award Category
              </h4>
              <Button variant="ghost" size="sm" onClick={handleRestoreDefaults}>
                <RotateCcw className="w-3.5 h-3.5" /> Restore default categories
              </Button>
            </div>
            <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-3">
                <input
                  type="text"
                  placeholder="Award Title (e.g. Best Room Decor, Master Chef)"
                  value={newCatTitle}
                  onChange={(e) => setNewCatTitle(e.target.value)}
                  className={inputCls}
                  maxLength={120}
                  required
                />
                <input
                  type="text"
                  placeholder="Short description / criteria"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  className={inputCls}
                  maxLength={300}
                />
              </div>
              <div className="flex items-start gap-2">
                <input
                  type="text"
                  value={newCatIcon}
                  onChange={(e) => setNewCatIcon(e.target.value)}
                  className={`${inputCls} w-16 text-center text-lg`}
                  maxLength={8}
                  title="Emoji icon"
                />
                <Button type="submit" variant="primary" className="flex-1">
                  Add Category
                </Button>
              </div>
            </form>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {categories.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className="text-2xl p-2 bg-[var(--ui-surface-subtle)] rounded-xl shrink-0">
                    {c.icon || '🏆'}
                  </span>
                  <div className="min-w-0">
                    <h5 className="text-sm font-bold text-[var(--ui-heading)]">{c.title}</h5>
                    <p className="text-xs text-[var(--ui-muted)] mt-0.5">{c.description}</p>
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <StatusLabel tone={c.active ? 'green' : 'neutral'}>
                        {c.active ? 'Active on ballot' : 'Paused'}
                      </StatusLabel>
                      <button
                        type="button"
                        onClick={() => handleToggleCategoryActive(c.id)}
                        className="text-[11px] font-medium text-[var(--ui-accent)] hover:underline cursor-pointer"
                      >
                        {c.active ? 'Pause category' : 'Activate category'}
                      </button>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(c);
                      setEditTitle(c.title);
                      setEditDesc(c.description || '');
                      setEditIcon(c.icon || '🏆');
                    }}
                    className="text-[var(--ui-muted)] hover:text-[var(--ui-accent)] p-1.5 transition-colors cursor-pointer"
                    title="Edit category"
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCategory(c.id)}
                    className="text-[var(--ui-muted)] hover:text-rose-600 p-1.5 transition-colors cursor-pointer"
                    title="Remove category"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2-SEMESTER NOMINEES TAB */}
      {activeTab === 'nominees' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 space-y-2">
            <h4 className="text-sm font-bold text-[var(--ui-heading)] flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-600" /> Whole-Year Resident Record (2+ Semesters Auto-Verified)
            </h4>
            <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
              Residents who stay at {state.cfg.name} for at least <b>2 semesters</b> qualify automatically—every semester rollover updates each continuing resident&apos;s stay history and marks them <b>1 Year+</b> without manual verification. Use <b>Record prior semester</b> only for legacy residents whose Semester 1 stay predated app setup.
            </p>
          </div>

          {eligibilityRows.length === 0 ? (
            <EmptyState
              title="No active residents on record"
              description="Admit active residents first to track their semester stays and awards eligibility."
            />
          ) : (
            <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)]">
                    <tr>
                      <th className="text-left px-4 py-2.5 font-semibold">Resident</th>
                      <th className="text-left px-4 py-2.5 font-semibold">Room</th>
                      <th className="text-left px-4 py-2.5 font-semibold">Semesters Recorded</th>
                      <th className="text-left px-4 py-2.5 font-semibold">Awards Status</th>
                      <th className="text-right px-4 py-2.5 font-semibold">Record Adjustment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ui-border)]">
                    {eligibilityRows.map(({ resident, roomName, details, voterEligible }) => (
                      <tr key={resident.id}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <ProfileAvatar
                              photo={resident.photo}
                              name={resident.name}
                              size="sm"
                            />
                            <div>
                              <div className="font-semibold text-[var(--ui-heading)]">
                                {resident.name}
                              </div>
                              <div className="text-[11px] text-[var(--ui-muted)] font-mono">
                                {resident.un} · Since {resident.since || '—'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-[var(--ui-ink)]">{roomName}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-[var(--ui-heading)]">
                            {details.semestersStayed} semester{details.semestersStayed === 1 ? '' : 's'}
                          </div>
                          <div className="text-[11px] text-[var(--ui-muted)]">
                            {details.semesterLabels.join(' · ') || state.cfg.sem}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {details.qualifiedForNomination ? (
                            <StatusLabel tone="green">Qualified Nominee &amp; Voter</StatusLabel>
                          ) : voterEligible ? (
                            <StatusLabel tone="amber">Voter Only (&lt; 2 Semesters)</StatusLabel>
                          ) : (
                            <StatusLabel tone="red">Suspended</StatusLabel>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {!details.qualifiedForNomination && voterEligible ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleRecordPriorSemester(resident.id)}
                            >
                              Record prior semester
                            </Button>
                          ) : (
                            <span className="text-[11px] text-[var(--ui-muted)]">
                              Whole-year verified
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SERVICE REVIEWS TAB */}
      {activeTab === 'reviews' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[var(--ui-heading)] flex items-center gap-2">
                <Star size={16} className="text-amber-500" /> Yearly Service Review &amp; Suggestion Summary
              </h4>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <StatusLabel tone="green">Definitely: {recommendSummary.Definitely}</StatusLabel>
                <StatusLabel tone="teal">Probably: {recommendSummary.Probably}</StatusLabel>
                <StatusLabel tone="amber">Not sure: {recommendSummary['Not sure']}</StatusLabel>
                <StatusLabel tone="red">No: {recommendSummary.No}</StatusLabel>
              </div>
            </div>
            <p className="text-xs text-[var(--ui-muted)]">
              Students submit ratings and suggestions on how to make TNCTY a worthwhile home away from home. Review average ratings across 8 pillars below.
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              {[
                { label: 'WiFi Speed', val: avgReviewScores.wifi },
                { label: 'Cleanliness', val: avgReviewScores.cleanliness },
                { label: 'Security', val: avgReviewScores.security },
                { label: 'Power & Water', val: avgReviewScores.powerWater },
                { label: 'Study Environment', val: avgReviewScores.studyEnvironment },
                { label: 'Management', val: avgReviewScores.managementSupport },
                { label: 'Facilities', val: avgReviewScores.facilities },
                { label: 'Community', val: avgReviewScores.community },
              ].map((pillar) => (
                <div
                  key={pillar.label}
                  className="p-3 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] text-center"
                >
                  <span className="text-[11px] text-[var(--ui-muted)] uppercase">
                    {pillar.label}
                  </span>
                  <div className="text-lg font-bold text-[var(--ui-heading)] mt-0.5">
                    {pillar.val} / 5
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[var(--ui-heading)] flex items-center gap-2">
                <MessageSquareQuote size={16} className="text-indigo-500" /> Student Submissions &amp; Suggestions ({filteredReviews.length})
              </h4>
              <select
                value={reviewStatusFilter}
                onChange={(e) => setReviewStatusFilter(e.target.value)}
                className={`${inputCls} w-auto text-xs py-1.5`}
              >
                <option value="ALL">All statuses ({reviews.length})</option>
                <option value="New">New</option>
                <option value="Under Review">Under Review</option>
                <option value="Planned">Planned</option>
                <option value="Implemented">Implemented</option>
              </select>
            </div>

            {filteredReviews.length === 0 ? (
              <EmptyState
                title={
                  reviews.length === 0
                    ? 'No service reviews submitted yet'
                    : 'No reviews match this status filter'
                }
                description="Once you open Service Reviews above, residents can submit ratings and improvement ideas from their portal."
              />
            ) : (
              <div className="space-y-3">
                {filteredReviews.map((rev) => {
                  const noteDraft =
                    reviewDraftNotes[rev.id] !== undefined
                      ? reviewDraftNotes[rev.id]
                      : rev.adminNotes || '';
                  const revRes = !rev.isAnonymous ? residentById.get(rev.sid) : undefined;
                  return (
                    <div
                      key={rev.id}
                      className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ui-border)] pb-2">
                        <div className="flex items-center gap-2.5">
                          <ProfileAvatar
                            photo={revRes?.photo}
                            name={rev.isAnonymous ? 'Anonymous' : rev.residentName}
                            size="xs"
                          />
                          <div>
                            <span className="font-bold text-[var(--ui-heading)] text-sm">
                              {rev.isAnonymous ? 'Anonymous Resident' : rev.residentName}
                            </span>
                            <span className="text-xs text-[var(--ui-muted)] ml-2">
                              {rev.roomName
                                ? roomNameMap.get(rev.roomName) || rev.roomName
                                : ''}{' '}
                              · {rev.semesterLabel ? `${rev.semesterLabel} · ` : ''}
                              {rev.createdAt.slice(0, 10)}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusLabel
                            tone={
                              rev.wouldRecommend === 'Definitely'
                                ? 'green'
                                : rev.wouldRecommend === 'Probably'
                                  ? 'teal'
                                  : 'amber'
                            }
                          >
                            Recommend: {rev.wouldRecommend}
                          </StatusLabel>
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200">
                            Score: {rev.overallScore}/5
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-[var(--ui-ink)]">
                          Improvement Suggestions:
                        </p>
                        <p className="text-xs text-[var(--ui-ink)] bg-[var(--ui-surface-subtle)] p-3 rounded-xl leading-relaxed">
                          &ldquo;{rev.improvementSuggestions}&rdquo;
                        </p>
                      </div>

                      {rev.highlightText && (
                        <div className="space-y-1">
                          <p className="text-[11px] font-semibold text-[var(--ui-muted)]">
                            Highlight / Best Part:
                          </p>
                          <p className="text-xs text-[var(--ui-ink)] italic">
                            &ldquo;{rev.highlightText}&rdquo;
                          </p>
                        </div>
                      )}

                      <div className="pt-2 border-t border-[var(--ui-border)] flex flex-wrap items-center gap-2">
                        <select
                          value={rev.adminStatus || 'New'}
                          onChange={(e) =>
                            handleUpdateReviewStatus(
                              rev.id,
                              e.target.value as ServiceReview['adminStatus'],
                              noteDraft
                            )
                          }
                          className={`${inputCls} w-auto text-xs`}
                        >
                          <option value="New">New</option>
                          <option value="Under Review">Under Review</option>
                          <option value="Planned">Planned</option>
                          <option value="Implemented">Implemented</option>
                        </select>
                        <input
                          type="text"
                          value={noteDraft}
                          onChange={(e) =>
                            setReviewDraftNotes((prev) => ({
                              ...prev,
                              [rev.id]: e.target.value,
                            }))
                          }
                          placeholder="Internal follow-up action note..."
                          maxLength={500}
                          className={`${inputCls} flex-1 min-w-[200px] text-xs`}
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            handleUpdateReviewStatus(
                              rev.id,
                              rev.adminStatus || 'Under Review',
                              noteDraft
                            )
                          }
                        >
                          <Save className="w-3.5 h-3.5" /> Save note
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Conclude Voting & Congratulate All Winners Modal */}
      <Modal
        open={congratsModalOpen}
        onClose={() => setCongratsModalOpen(false)}
        title="Conclude Voting & Congratulate Award Winners"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleConfirmPublishWinners} className="space-y-4">
          <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
            Review the leading resident(s) per category below and customize each congratulatory message. Confirming will close voting, publish these winners, and deliver a personal congratulatory message to each winner&apos;s Resident Portal &amp; Notifications inbox.
          </p>

          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
            {draftWinners.map((w, idx) => {
              const res = residentById.get(w.nomineeSid);
              const photo = res?.photo || w.nomineePhoto;
              return (
                <div
                  key={w.id}
                  className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center gap-3">
                    <ProfileAvatar photo={photo} name={w.nomineeName} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-amber-600 dark:text-amber-400">
                        {w.categoryIcon || '🏆'} {w.categoryTitle}
                      </div>
                      <div className="text-sm font-bold text-[var(--ui-heading)] truncate">
                        {w.nomineeName} {w.nomineeRoom ? `(${w.nomineeRoom})` : ''}
                      </div>
                      <div className="text-[11px] text-[var(--ui-muted)]">
                        {w.voteCount} {w.voteCount === 1 ? 'vote' : 'votes'} out of{' '}
                        {w.totalCategoryVotes} ({w.votePercent}%)
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--ui-heading)] mb-1">
                      Congratulatory Message to {w.nomineeName}:
                    </label>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      required
                      value={w.congratsMessage}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftWinners((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, congratsMessage: val } : item
                          )
                        );
                      }}
                      className={inputCls}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[var(--ui-border)]">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setCongratsModalOpen(false)}
            >
              Cancel
            </Button>
            <Button variant="gold" type="submit">
              <PartyPopper className="w-4 h-4" />
              Close Voting &amp; Send Congratulations
            </Button>
          </div>
        </form>
      </Modal>

      {/* Send / Customize Congrats Modal for Single Winner */}
      <Modal
        open={Boolean(congratsTarget)}
        onClose={() => setCongratsTarget(null)}
        title={`Send Congratulatory Message${congratsTarget ? ` · ${congratsTarget.nomineeName}` : ''}`}
        maxWidth="max-w-md"
      >
        {congratsTarget && (
          <form onSubmit={handleSendSingleWinnerCongrats} className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl bg-[var(--ui-surface-subtle)] p-3 border border-[var(--ui-border)]">
              <ProfileAvatar
                photo={residentById.get(congratsTarget.nomineeSid)?.photo || congratsTarget.nomineePhoto}
                name={congratsTarget.nomineeName}
                size="md"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                  {congratsTarget.categoryIcon || '🏆'} {congratsTarget.categoryTitle}
                </div>
                <div className="text-sm font-bold text-[var(--ui-heading)] truncate">
                  {congratsTarget.nomineeName}
                </div>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
                Personal Congratulatory Message
              </label>
              <textarea
                rows={4}
                maxLength={1000}
                required
                value={singleCongratsText}
                onChange={(e) => setSingleCongratsText(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setCongratsTarget(null)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit">
                <Send className="w-3.5 h-3.5" /> Send to Resident Portal
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Category Modal */}
      <Modal
        open={Boolean(editingCat)}
        onClose={() => setEditingCat(null)}
        title="Edit Award Category"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveCategoryEdit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
              Category title
            </label>
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              className={inputCls}
              maxLength={120}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
              Description / criteria
            </label>
            <input
              type="text"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className={inputCls}
              maxLength={300}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
              Icon / emoji
            </label>
            <input
              type="text"
              value={editIcon}
              onChange={(e) => setEditIcon(e.target.value)}
              className={`${inputCls} w-24 text-center text-lg`}
              maxLength={8}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" type="button" onClick={() => setEditingCat(null)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit">
              Save changes
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

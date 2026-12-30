import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Gift,
  Heart,
  Lock,
  MessageSquareQuote,
  PartyPopper,
  Search,
  Share2,
  Sparkles,
  Trophy,
  Users,
  Vote,
} from 'lucide-react';
import {
  buildAwardNominees,
  canResidentVote,
  getAwardsDeadlineInfo,
  getEffectiveAwardCategories,
  getReleasedAwardWinners,
  getResidentSemesterStayDetails,
  isSecondSemester,
} from '../lib/awards';
import { uid } from '../lib/constants';
import type {
  AwardVote,
  HostelState,
  Resident,
  ServiceReview,
  ServiceReviewRatings,
  SyncOutcome,
} from '../types';
import { BackButton, Button, ProfileAvatar, StatusLabel, inputCls } from './ui';
import { triggerConfetti } from '../lib/celebrate';
import { AwardsTrophy3D } from './AwardsTrophy3D';
import { AwardsCountdownStrip } from './AwardsCountdownStrip';
import { ShareableAwardModal, type ShareableAwardPayload } from './ShareableAwardModal';

interface ResidentAwardsPortalViewProps {
  state: HostelState;
  resident: Resident;
  runSyncedMutation: (mutator: (d: HostelState) => void) => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  initialTab?: 'awards' | 'review';
  initialCategoryId?: string;
}

export const ResidentAwardsPortalView: React.FC<ResidentAwardsPortalViewProps> = ({
  state,
  resident,
  runSyncedMutation,
  notify,
  initialTab = 'awards',
  initialCategoryId,
}) => {
  const [activeTab, setActiveTab] = useState<'awards' | 'review'>(() => {
    if (!state.cfg.awardsEnabled && !(state.cfg.winnersPublished) && state.cfg.serviceReviewsEnabled) {
      return 'review';
    }
    return initialTab;
  });
  const [selectedCatId, setSelectedCatId] = useState<string>(initialCategoryId || '');
  const [nomineeSid, setNomineeSid] = useState<string>('');
  const [nomineeReason, setNomineeReason] = useState<string>('');
  const [nomineeSearch, setNomineeSearch] = useState<string>('');
  const [savingVote, setSavingVote] = useState(false);
  const [sharePayload, setSharePayload] = useState<ShareableAwardPayload | null>(null);

  const awardsEnabled = state.cfg.awardsEnabled ?? false;
  const serviceReviewsEnabled = state.cfg.serviceReviewsEnabled ?? false;
  const isSem2 = isSecondSemester(state.cfg);
  const eligibleVoter = canResidentVote(resident);

  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const deadlineInfo = getAwardsDeadlineInfo(state.cfg, clockTick);
  const votingExpired = awardsEnabled && deadlineInfo.expiredByExplicitDeadline;

  useEffect(() => {
    if (!awardsEnabled || deadlineInfo.targetMs === null || votingExpired) return;
    const msLeft = deadlineInfo.targetMs - Date.now();
    if (msLeft <= 0) {
      setClockTick(Date.now());
      return;
    }
    const timer = window.setTimeout(() => {
      setClockTick(Date.now());
    }, Math.min(msLeft + 50, 2147483647));
    return () => window.clearTimeout(timer);
  }, [awardsEnabled, deadlineInfo.targetMs, votingExpired]);

  const roomNameMap = useMemo(
    () => new Map((state.rooms || []).map((r) => [r.id, r.name])),
    [state.rooms]
  );

  const myStayDetails = useMemo(
    () => getResidentSemesterStayDetails(resident, state),
    [resident, state]
  );

  const categories = useMemo(
    () => getEffectiveAwardCategories(state).filter((c) => c.active),
    [state]
  );

  // Merge PII-free cloud awardNominees (with synced profile photos & names) + local students fallback
  const qualifiedNominees = useMemo(() => {
    const cloudNominees = state.awardNominees || [];
    const studentsById = new Map((state.students || []).map((s) => [s.id, s]));
    const source =
      cloudNominees.length > 0 ? cloudNominees : buildAwardNominees(state);

    return source
      .filter((n) => n.active && n.qualified && n.id !== resident.id)
      .map((n) => {
        const syncedStudent = studentsById.get(n.id);
        return {
          ...n,
          name: syncedStudent?.name || n.name,
          preferredName: syncedStudent?.preferredName || n.preferredName,
          photo: syncedStudent?.photo || n.photo,
          roomName:
            (syncedStudent && (roomNameMap.get(syncedStudent.room) || syncedStudent.room)) ||
            n.roomName ||
            '',
        };
      });
  }, [state, resident.id, roomNameMap]);

  const filteredNominees = useMemo(() => {
    const q = nomineeSearch.trim().toLowerCase();
    if (!q) return qualifiedNominees;
    return qualifiedNominees.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        (n.preferredName || '').toLowerCase().includes(q) ||
        (n.roomName || '').toLowerCase().includes(q) ||
        n.un.toLowerCase().includes(q)
    );
  }, [qualifiedNominees, nomineeSearch]);

  const publishedWinners = getReleasedAwardWinners(state);
  const myWins = useMemo(
    () => publishedWinners.filter((w) => w.nomineeSid === resident.id),
    [publishedWinners, resident.id]
  );

  const myVotes = useMemo(
    () => (state.awardVotes || []).filter((v) => v.voterSid === resident.id),
    [state.awardVotes, resident.id]
  );
  const existingReview = useMemo(
    () => (state.serviceReviews || []).find((r) => r.sid === resident.id),
    [state.serviceReviews, resident.id]
  );

  // Service review form state
  const [wifi, setWifi] = useState(existingReview?.ratings.wifi ?? 4);
  const [cleanliness, setCleanliness] = useState(existingReview?.ratings.cleanliness ?? 4);
  const [security, setSecurity] = useState(existingReview?.ratings.security ?? 4);
  const [powerWater, setPowerWater] = useState(existingReview?.ratings.powerWater ?? 4);
  const [studyEnvironment, setStudyEnvironment] = useState(
    existingReview?.ratings.studyEnvironment ?? 4
  );
  const [managementSupport, setManagementSupport] = useState(
    existingReview?.ratings.managementSupport ?? 4
  );
  const [facilities, setFacilities] = useState(existingReview?.ratings.facilities ?? 4);
  const [community, setCommunity] = useState(existingReview?.ratings.community ?? 5);
  const [highlightText, setHighlightText] = useState(existingReview?.highlightText ?? '');
  const [improvementSuggestions, setImprovementSuggestions] = useState(
    existingReview?.improvementSuggestions ?? ''
  );
  const [wouldRecommend, setWouldRecommend] = useState<
    'Definitely' | 'Probably' | 'Not sure' | 'No'
  >(existingReview?.wouldRecommend ?? 'Definitely');
  const [isAnonymous, setIsAnonymous] = useState(existingReview?.isAnonymous ?? false);
  const [savingReview, setSavingReview] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!initialCategoryId) return;
    setSelectedCatId(initialCategoryId);
    setNomineeSearch('');
    const existingVote = myVotes.find((v) => v.categoryId === initialCategoryId);
    if (existingVote) {
      setNomineeSid(existingVote.nomineeSid);
      setNomineeReason(existingVote.reason || '');
    } else {
      setNomineeSid('');
      setNomineeReason('');
    }
  }, [initialCategoryId]);

  // Sync review form fields if existingReview loads from cloud after mount
  useEffect(() => {
    if (!existingReview) return;
    setWifi(existingReview.ratings.wifi);
    setCleanliness(existingReview.ratings.cleanliness);
    setSecurity(existingReview.ratings.security);
    setPowerWater(existingReview.ratings.powerWater);
    setStudyEnvironment(existingReview.ratings.studyEnvironment);
    setManagementSupport(existingReview.ratings.managementSupport);
    setFacilities(existingReview.ratings.facilities);
    setCommunity(existingReview.ratings.community);
    setHighlightText(existingReview.highlightText || '');
    setImprovementSuggestions(existingReview.improvementSuggestions || '');
    setWouldRecommend(existingReview.wouldRecommend);
    setIsAnonymous(existingReview.isAnonymous);
  }, [existingReview]);

  const handleSelectCategory = (catId: string) => {
    setSelectedCatId(catId);
    setNomineeSearch('');
    const existingVote = myVotes.find((v) => v.categoryId === catId);
    if (existingVote) {
      setNomineeSid(existingVote.nomineeSid);
      setNomineeReason(existingVote.reason || '');
    } else {
      setNomineeSid('');
      setNomineeReason('');
    }
  };

  const handleCastVote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!awardsEnabled) {
      notify('Awards voting is currently closed by the administrator.', 'error');
      return;
    }
    if (getAwardsDeadlineInfo(state.cfg, Date.now()).expiredByExplicitDeadline) {
      setClockTick(Date.now());
      notify('The awards voting countdown has ended. Ballots are now closed.', 'error');
      return;
    }
    if (!eligibleVoter) {
      notify('Only active registered residents can vote.', 'error');
      return;
    }
    if (!selectedCatId || !nomineeSid) {
      notify('Please click an award category and pick a nominee resident card.', 'error');
      return;
    }
    const targetNominee = qualifiedNominees.find((n) => n.id === nomineeSid);
    if (!targetNominee) {
      notify(
        'Selected resident is not eligible (only 2-semester whole-year residents qualify).',
        'error'
      );
      return;
    }

    const existingVote = myVotes.find((v) => v.categoryId === selectedCatId);
    const voteId = existingVote ? existingVote.id : `vote_${uid()}`;
    const nowIso = new Date().toISOString();

    const newVote: AwardVote = {
      id: voteId,
      categoryId: selectedCatId,
      voterSid: resident.id,
      voterUid: resident.ownerUid,
      voterEmail: resident.email || resident.un,
      voterName: resident.name,
      nomineeSid: targetNominee.id,
      nomineeName: targetNominee.name,
      nomineeRoom: targetNominee.roomName || '',
      reason: nomineeReason.trim().slice(0, 500),
      createdAt: existingVote ? existingVote.createdAt : nowIso,
      updatedAt: nowIso,
    };

    setSavingVote(true);
    try {
      const outcome = await runSyncedMutation((d) => {
        if (!d.awardVotes) d.awardVotes = [];
        const idx = d.awardVotes.findIndex((v) => v.id === voteId);
        if (idx >= 0) {
          d.awardVotes[idx] = newVote;
        } else {
          d.awardVotes.push(newVote);
        }
      });
      if (outcome.cloudStatus === 'error') {
        notify(outcome.message || 'Vote saved locally; cloud sync pending.', 'error');
      } else if (outcome.cloudStatus === 'synced') {
        triggerConfetti();
        notify('Your vote has been cast and confirmed!', 'success');
      } else {
        triggerConfetti();
        notify('Your vote has been saved on this device.', 'info');
      }
    } finally {
      setSavingVote(false);
    }
  };

  const handleRemoveVote = async (voteId: string) => {
    setSavingVote(true);
    try {
      const outcome = await runSyncedMutation((d) => {
        if (d.awardVotes) {
          d.awardVotes = d.awardVotes.filter((v) => v.id !== voteId);
        }
      });
      if (outcome.cloudStatus === 'error') {
        notify(outcome.message || 'Could not sync vote withdrawal.', 'error');
      } else {
        setNomineeSid('');
        setNomineeReason('');
        notify('Vote withdrawn.', 'info');
      }
    } finally {
      setSavingVote(false);
    }
  };

  const handleServiceReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!serviceReviewsEnabled) {
      notify('Yearly Service Reviews are currently closed by the administrator.', 'error');
      return;
    }
    if (!improvementSuggestions.trim()) {
      notify(
        'Please share at least one suggestion to help make TNCTY an even better home.',
        'error'
      );
      return;
    }

    const ratings: ServiceReviewRatings = {
      wifi,
      cleanliness,
      security,
      powerWater,
      studyEnvironment,
      managementSupport,
      facilities,
      community,
    };

    const overallScore = Number(
      (
        (wifi +
          cleanliness +
          security +
          powerWater +
          studyEnvironment +
          managementSupport +
          facilities +
          community) /
        8
      ).toFixed(1)
    );

    const reviewId = existingReview ? existingReview.id : `rev_${uid()}`;
    const nowIso = new Date().toISOString();
    const myRoomName = roomNameMap.get(resident.room) || resident.room || '';

    const reviewRecord: ServiceReview = {
      id: reviewId,
      sid: resident.id,
      ownerUid: resident.ownerUid,
      ownerEmail: resident.email,
      residentName: resident.name,
      roomName: myRoomName,
      academicYear: resident.academicYear || 1,
      semesterLabel: state.cfg.sem,
      ratings,
      overallScore,
      highlightText: highlightText.trim().slice(0, 1000),
      improvementSuggestions: improvementSuggestions.trim().slice(0, 2000),
      wouldRecommend,
      isAnonymous,
      adminStatus: existingReview?.adminStatus || 'New',
      ...(existingReview?.adminNotes ? { adminNotes: existingReview.adminNotes } : {}),
      createdAt: existingReview ? existingReview.createdAt : nowIso,
      updatedAt: nowIso,
    };

    setSavingReview(true);
    try {
      const outcome = await runSyncedMutation((d) => {
        if (!d.serviceReviews) d.serviceReviews = [];
        const idx = d.serviceReviews.findIndex((r) => r.id === reviewId);
        if (idx >= 0) {
          d.serviceReviews[idx] = reviewRecord;
        } else {
          d.serviceReviews.push(reviewRecord);
        }
      });
      if (outcome.cloudStatus === 'error') {
        notify(
          outcome.message || 'Review saved locally; cloud sync pending.',
          'error'
        );
      } else if (outcome.cloudStatus === 'synced') {
        notify(
          'Thank you! Your yearly service review and suggestions have been synced.',
          'success'
        );
      } else {
        notify('Your yearly service review has been saved on this device.', 'info');
      }
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Personal Congratulatory Banner for Winning Resident */}
      {myWins.length > 0 && (
        <div className="rounded-3xl border border-[#C6A15B]/70 bg-gradient-to-br from-[#FFFDF7] via-[#FCF3DB] to-[#EAF5F2] dark:from-[#1B2B29] dark:via-[#2C2412] dark:to-[#11312E] p-6 shadow-lg space-y-4 animate-scale-pop animate-glow-gold">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 min-w-0 flex-1">
              <ProfileAvatar
                photo={resident.photo || myWins[0].nomineePhoto}
                name={resident.name}
                size="lg"
                className="ring-2 ring-[#C6A15B] animate-bounce-subtle"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8F7030] dark:text-[#F4C46B]">
                  <PartyPopper size={14} /> Congratulations, {resident.preferredName || resident.name}!
                </div>
                <h3 className="text-lg sm:text-xl font-extrabold text-[var(--ui-heading)]">
                  You Are an Official {state.cfg.shortName || 'TNCTY'} Award Winner!
                </h3>
              </div>
            </div>
            <AwardsTrophy3D size="sm" />
          </div>

          <div className="space-y-2.5">
            {myWins.map((win) => (
              <div
                key={win.id}
                className="rounded-2xl bg-white/90 dark:bg-slate-900/75 border border-[#E6D5AE] dark:border-[#6E5322] p-4 space-y-1.5 card-hover"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--ui-heading)] flex items-center gap-1.5">
                    <span>{win.categoryIcon || '🏆'}</span> {win.categoryTitle}
                  </span>
                  <div className="flex items-center gap-2">
                    <StatusLabel tone="green">
                      {win.voteCount} {win.voteCount === 1 ? 'vote' : 'votes'} ({win.votePercent}%)
                    </StatusLabel>
                    <Button
                      variant="gold"
                      size="sm"
                      onClick={() =>
                        setSharePayload({
                          mode: 'winner',
                          categoryId: win.categoryId,
                          categoryTitle: win.categoryTitle,
                          categoryIcon: win.categoryIcon,
                          residentName: resident.name || win.nomineeName,
                          residentRoom:
                            roomNameMap.get(resident.room) || win.nomineeRoom,
                          residentPhoto: resident.photo || win.nomineePhoto,
                          voteCount: win.voteCount,
                          votePercent: win.votePercent,
                          semesterLabel: win.semesterLabel || state.cfg.sem,
                          congratsMessage: win.congratsMessage,
                          prizeMessage: win.prizeMessage,
                        })
                      }
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Share Card
                    </Button>
                  </div>
                </div>
                <p className="text-xs sm:text-sm text-[var(--ui-ink)] leading-relaxed">
                  {win.congratsMessage}
                </p>
                {win.prizeMessage?.trim() && (
                  <div className="mt-2 rounded-xl border border-[#C6A15B]/55 bg-[#FCF7EC]/90 dark:bg-[#2C2412]/70 p-3 text-xs space-y-1">
                    <div className="font-bold text-[#7D5E23] dark:text-[#F4C46B] flex items-center gap-1.5">
                      <Gift className="w-3.5 h-3.5 shrink-0" />
                      Award / Prize Details (Separate from Card)
                    </div>
                    <p className="text-[var(--ui-ink)] leading-relaxed">{win.prizeMessage}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hero Card — Golden & Emerald-Teal Annual Celebration Stage */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0A2C2A] via-[#124B45] to-[#0D3835] border border-[#C6A15B]/45 p-6 sm:p-8 text-white shadow-xl relative overflow-hidden animate-view-in">
        <div
          aria-hidden="true"
          className="absolute -right-12 -top-12 w-72 h-72 rounded-full pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(245, 208, 107, 0.22) 0%, rgba(35, 148, 136, 0.14) 52%, transparent 74%)',
          }}
        />
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-35"
          viewBox="0 0 800 220"
          fill="none"
          preserveAspectRatio="none"
        >
          <path d="M-20 42 C180 12, 340 96, 560 34 C660 8, 740 44, 830 22" stroke="#F5D06B" strokeWidth="1.25" strokeOpacity="0.55" />
          <path d="M-10 68 C210 112, 390 18, 610 82 C700 108, 760 66, 825 88" stroke="#5EEAD4" strokeWidth="1.15" strokeOpacity="0.5" />
          <path d="M60 198 C260 144, 430 212, 650 150 C720 132, 770 165, 830 148" stroke="#F5D06B" strokeWidth="1.0" strokeOpacity="0.38" />
        </svg>
        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
          <div className="space-y-2.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold tracking-wide text-[#F5D06B]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles size={13} className="shrink-0" />
                {state.cfg.name || 'TENACITY Hostel'}
              </span>
              <span aria-hidden="true" className="text-white/40">·</span>
              <span className="text-[#99F6E4]">Annual Celebration</span>
              <span aria-hidden="true" className="text-white/40">·</span>
              <span className="text-white/85 font-medium">
                {state.cfg.sem}
                {isSem2 ? ' (End-of-Year)' : ''}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[#FFF8E1]">
              {state.cfg.awardsTitle || 'End-of-Year Awards & Yearly Service Review'}
            </h2>
            <p className="text-xs sm:text-sm text-white/90 max-w-2xl leading-relaxed">
              {state.cfg.awardsWelcomeMessage?.trim() ||
                `Welcome to our annual awards and yearly service reviews here at ${state.cfg.name || 'TNCTY Hostel'}! Celebrate fellow residents who have brightened campus life this year and share your thoughts to keep ${state.cfg.shortName || 'TNCTY'} a worthwhile home away from home.`}
            </p>
          </div>
          <AwardsTrophy3D size="lg" className="self-center sm:self-auto" />
        </div>
      </div>

      {/* Voter & Nominee Status Card */}
      <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <Users className="w-4 h-4 text-[var(--ui-accent)] shrink-0" />
          <div>
            <span className="font-semibold text-[var(--ui-heading)]">Your Stay &amp; Participation Status: </span>
            <span className="text-[var(--ui-muted)]">
              {myStayDetails.semestersStayed} semester{myStayDetails.semestersStayed === 1 ? '' : 's'} recorded ({myStayDetails.semesterLabels.join(', ') || state.cfg.sem})
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusLabel tone={eligibleVoter ? 'green' : 'red'}>
            {eligibleVoter ? 'Registered Voter' : 'Voting Unavailable'}
          </StatusLabel>
          <StatusLabel tone={myStayDetails.qualifiedForNomination ? 'teal' : 'neutral'}>
            {myStayDetails.qualifiedForNomination
              ? 'Whole-Year Nominee Qualified (2+ Semesters)'
              : '1 Semester — Eligible to Vote'}
          </StatusLabel>
          {myStayDetails.qualifiedForNomination && categories.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const chosenCat =
                  categories.find((c) => c.id === selectedCatId) || categories[0];
                setSharePayload({
                  mode: 'nominee',
                  categoryId: chosenCat.id,
                  categoryTitle: chosenCat.title,
                  categoryIcon: chosenCat.icon,
                  residentName: resident.name,
                  residentRoom: roomNameMap.get(resident.room) || resident.room,
                  residentPhoto: resident.photo,
                  semesterLabel: state.cfg.sem,
                  semestersStayed: myStayDetails.semestersStayed,
                });
              }}
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Nominee Card
            </Button>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex border-b border-[var(--ui-border)] gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('awards')}
          className={`pb-3 px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'awards'
              ? 'border-[var(--ui-accent)] text-[var(--ui-accent)]'
              : 'border-transparent text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
          }`}
        >
          <Trophy size={16} /> End-of-Year Awards ({myVotes.length} cast)
          {!awardsEnabled && publishedWinners.length === 0 && (
            <Lock size={13} className="opacity-70" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('review')}
          className={`pb-3 px-4 text-xs sm:text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
            activeTab === 'review'
              ? 'border-[var(--ui-accent)] text-[var(--ui-accent)]'
              : 'border-transparent text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
          }`}
        >
          <MessageSquareQuote size={16} /> Yearly Service Review
          {!serviceReviewsEnabled && <Lock size={13} className="opacity-70" />}
        </button>
      </div>

      {/* AWARDS TAB */}
      {activeTab === 'awards' && (
        <div className="space-y-6">
          <AwardsCountdownStrip cfg={state.cfg} variant="resident" />

          {!awardsEnabled || votingExpired ? (
            publishedWinners.length > 0 ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#CBE4D7] dark:border-[#2B5E47] bg-[#ECF6F1] dark:bg-[#173528] p-4 flex items-center gap-3">
                  <Award className="w-5 h-5 text-[#226B4C] dark:text-[#7AD3A8] shrink-0" />
                  <div className="text-xs text-[#226B4C] dark:text-[#7AD3A8]">
                    <b>Voting Has Concluded — Official Roll of Honour!</b> Congratulations to all our {state.cfg.shortName || 'TNCTY'} award winners below.
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {publishedWinners.map((w) => {
                    const isMe = w.nomineeSid === resident.id;
                    const photo = isMe ? resident.photo || w.nomineePhoto : w.nomineePhoto;
                    return (
                      <div
                        key={w.id}
                        className={`rounded-2xl border p-4 space-y-3 card-hover animate-scale-pop ${
                          isMe
                            ? 'border-amber-400 bg-amber-50/70 dark:bg-amber-950/30 shadow-sm animate-glow-gold'
                            : 'border-[var(--ui-border)] bg-[var(--ui-surface)]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <ProfileAvatar photo={photo} name={w.nomineeName} size="lg" />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                <span>{w.categoryIcon || '🏆'}</span>
                                <span className="truncate">{w.categoryTitle}</span>
                              </div>
                              <div className="text-sm font-bold text-[var(--ui-heading)] truncate flex items-center gap-1.5">
                                {w.nomineeName}
                                {isMe && <StatusLabel tone="green">You!</StatusLabel>}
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
                            onClick={() =>
                              setSharePayload({
                                mode: 'winner',
                                categoryId: w.categoryId,
                                categoryTitle: w.categoryTitle,
                                categoryIcon: w.categoryIcon,
                                residentName: isMe ? resident.name || w.nomineeName : w.nomineeName,
                                residentRoom: w.nomineeRoom,
                                residentPhoto: photo,
                                voteCount: w.voteCount,
                                votePercent: w.votePercent,
                                semesterLabel: w.semesterLabel || state.cfg.sem,
                                congratsMessage: w.congratsMessage,
                                prizeMessage: w.prizeMessage,
                              })
                            }
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            Share
                          </Button>
                        </div>
                        <p className="text-xs text-[var(--ui-ink)] bg-[var(--ui-surface-subtle)] rounded-xl p-3 italic leading-relaxed">
                          &ldquo;{w.congratsMessage}&rdquo;
                        </p>
                        {w.prizeMessage?.trim() && (
                          <div className="rounded-xl border border-[#C6A15B]/50 bg-[#FCF7EC]/85 dark:bg-[#2C2412]/65 p-2.5 text-xs space-y-0.5">
                            <div className="font-bold text-[#7D5E23] dark:text-[#F4C46B] flex items-center gap-1.5">
                              <Gift className="w-3.5 h-3.5 shrink-0" />
                              Award / Prize Details
                            </div>
                            <p className="text-[var(--ui-ink)] leading-relaxed">{w.prizeMessage}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : !awardsEnabled ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] flex items-center justify-center mx-auto text-[var(--ui-muted)]">
                    <Lock className="w-6 h-6" />
                  </div>
                  <h4 className="font-bold text-[var(--ui-heading)] text-sm">
                    Awards Voting Inactive
                  </h4>
                  <p className="text-xs text-[var(--ui-muted)] max-w-md mx-auto leading-relaxed">
                    Annual hostel awards and voting are currently switched off by administration. When an awards round is activated, ballots and categories will appear here.
                  </p>
                  {serviceReviewsEnabled && (
                    <div className="pt-2">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setActiveTab('review')}
                      >
                        <MessageSquareQuote className="w-4 h-4" />
                        Open Yearly Service Review
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#2B2415] p-6 text-center space-y-3">
                  <div className="flex justify-center">
                    <AwardsTrophy3D size="sm" />
                  </div>
                  <h4 className="font-bold text-[#7D5E23] dark:text-[#F4C46B] text-sm">
                    Voting Window Closed — Awaiting Official Release
                  </h4>
                  <p className="text-xs text-[#7D5E23]/90 dark:text-[#F4C46B]/90 max-w-lg mx-auto leading-relaxed">
                    The countdown ended ({deadlineInfo.formattedTarget}). All cast ballots are sealed while the administrator finalizes awards and releases the official winner cards.
                  </p>
                </div>
              </div>
            )
          ) : !eligibleVoter ? (
            <div className="rounded-2xl border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] p-6 text-center space-y-2">
              <h4 className="font-bold text-[#A23B36] dark:text-[#F49B96] text-sm">
                Voting Restricted
              </h4>
              <p className="text-xs text-[#A23B36]/90 dark:text-[#F49B96]/90 max-w-md mx-auto">
                Only active, non-suspended registered residents can cast ballots in this election.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Categories list */}
              <div className="md:col-span-1 space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)] px-1">
                  Award Categories ({categories.length})
                </h4>
                {categories.length === 0 ? (
                  <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 text-xs text-[var(--ui-muted)]">
                    No active categories published right now.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {categories.map((cat) => {
                      const hasVoted = myVotes.some((v) => v.categoryId === cat.id);
                      const isSelected = selectedCatId === cat.id;

                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => handleSelectCategory(cat.id)}
                          className={`w-full text-left p-3 rounded-2xl border transition-colors duration-150 flex items-center justify-between gap-2 cursor-pointer ${
                            isSelected
                              ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] shadow-sm'
                              : 'border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-subtle)]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-xl shrink-0">{cat.icon || '🏆'}</span>
                            <div className="min-w-0">
                              <h5 className="text-xs font-bold text-[var(--ui-heading)] truncate">
                                {cat.title}
                              </h5>
                              <p className="text-[11px] text-[var(--ui-muted)] truncate">
                                {cat.description}
                              </p>
                            </div>
                          </div>
                          {hasVoted && (
                            <CheckCircle2
                              size={16}
                              className="text-emerald-600 dark:text-emerald-400 shrink-0"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Visual Photo Nomination List & Voting Form */}
              <div className="md:col-span-2">
                {!selectedCatId ? (
                  <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-8 text-center space-y-3">
                    <Vote size={36} className="mx-auto text-indigo-500" />
                    <h4 className="font-bold text-[var(--ui-heading)] text-sm">
                      Select an Award Category to See Nominees
                    </h4>
                    <p className="text-xs text-[var(--ui-muted)] max-w-sm mx-auto">
                      Click any category on the left to view the nomination list with synced resident photos &amp; names and cast your vote.
                    </p>
                  </div>
                ) : (
                  (() => {
                    const currentCat = categories.find((c) => c.id === selectedCatId);
                    const existingVote = myVotes.find(
                      (v) => v.categoryId === selectedCatId
                    );

                    return (
                      <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-5 sm:p-6 space-y-4">
                        <div className="flex items-start justify-between gap-3 border-b border-[var(--ui-border)] pb-3">
                          <div className="flex items-center gap-3">
                            <span className="text-3xl p-2 bg-[var(--ui-surface-subtle)] rounded-xl">
                              {currentCat?.icon || '🏆'}
                            </span>
                            <div>
                              <h4 className="text-sm font-bold text-[var(--ui-heading)]">
                                {currentCat?.title}
                              </h4>
                              <p className="text-xs text-[var(--ui-muted)]">
                                {currentCat?.description}
                              </p>
                            </div>
                          </div>
                          {existingVote && <StatusLabel tone="green">Voted</StatusLabel>}
                        </div>

                        {qualifiedNominees.length === 0 ? (
                          <div className="rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-4 text-xs text-[var(--ui-muted)] leading-relaxed">
                            No fellow residents currently have 2 semesters of recorded residency to appear on the nomination list yet. Ask the administrator to verify and sync whole-year resident records.
                          </div>
                        ) : (
                          <form onSubmit={handleCastVote} className="space-y-4 pt-1">
                            <div className="space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="text-xs font-semibold text-[var(--ui-heading)]">
                                  Pick a Whole-Year Resident ({qualifiedNominees.length} qualified · 2+ Semesters):
                                </label>
                                {qualifiedNominees.length > 5 && (
                                  <div className="relative w-full sm:w-52">
                                    <Search className="w-3.5 h-3.5 text-[var(--ui-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                                    <input
                                      type="text"
                                      value={nomineeSearch}
                                      onChange={(e) => setNomineeSearch(e.target.value)}
                                      placeholder="Find resident by name..."
                                      className={`${inputCls} pl-8 py-1.5 text-xs`}
                                    />
                                  </div>
                                )}
                              </div>

                              {/* Clickable Synced Photo & Name Nomination Cards */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-80 overflow-y-auto pr-1">
                                {filteredNominees.map((n) => {
                                  const isPicked = nomineeSid === n.id;
                                  const displayTitle = n.preferredName && n.preferredName !== n.name
                                    ? `${n.name} (${n.preferredName})`
                                    : n.name;
                                  return (
                                    <button
                                      key={n.id}
                                      type="button"
                                      onClick={() => setNomineeSid(n.id)}
                                      className={`text-left rounded-2xl border p-3 flex items-center gap-3 transition-all cursor-pointer ${
                                        isPicked
                                          ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] ring-2 ring-[var(--ui-accent)]/35 shadow-sm'
                                          : 'border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] hover:border-[var(--ui-accent)]/60 hover:bg-[var(--ui-surface)]'
                                      }`}
                                    >
                                      <ProfileAvatar
                                        photo={n.photo}
                                        name={n.name}
                                        size="md"
                                        className={isPicked ? 'ring-2 ring-[var(--ui-accent)]' : ''}
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="text-xs font-bold text-[var(--ui-heading)] truncate">
                                          {displayTitle}
                                        </div>
                                        <div className="text-[11px] text-[var(--ui-muted)] truncate">
                                          {n.roomName ? `${n.roomName} · ` : ''}
                                          {n.un}
                                        </div>
                                        <div className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                                          {n.semestersStayed} Semesters · Qualified
                                        </div>
                                      </div>
                                      <div
                                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                                          isPicked
                                            ? 'bg-[var(--ui-accent)] border-[var(--ui-accent)] text-[var(--ui-accent-contrast)]'
                                            : 'border-[var(--ui-border-strong)] bg-[var(--ui-surface)]'
                                        }`}
                                      >
                                        {isPicked && <Check className="w-3 h-3" />}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                              {filteredNominees.length === 0 && (
                                <p className="text-xs text-[var(--ui-muted)] italic text-center py-3">
                                  No qualified resident matches &ldquo;{nomineeSearch}&rdquo;.
                                </p>
                              )}
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1.5">
                                Why do you nominate them? (Optional shoutout):
                              </label>
                              <textarea
                                value={nomineeReason}
                                onChange={(e) => setNomineeReason(e.target.value)}
                                placeholder="e.g. Always keeps everyone smiling and helps out with notes!"
                                rows={3}
                                maxLength={500}
                                className={inputCls}
                              />
                            </div>

                            <div className="flex items-center justify-between pt-2">
                              {existingVote ? (
                                <button
                                  type="button"
                                  disabled={savingVote}
                                  onClick={() => handleRemoveVote(existingVote.id)}
                                  className="text-xs text-rose-600 hover:underline cursor-pointer"
                                >
                                  Withdraw vote
                                </button>
                              ) : (
                                <div />
                              )}
                              <Button
                                type="submit"
                                variant="primary"
                                disabled={savingVote || !nomineeSid}
                              >
                                {savingVote
                                  ? 'Saving vote...'
                                  : existingVote
                                    ? 'Update Vote'
                                    : 'Cast Vote'}
                              </Button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })()
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SERVICE REVIEW TAB */}
      {activeTab === 'review' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-3 animate-slide-left">
            <BackButton onClick={() => setActiveTab('awards')} label="Back to Awards Voting" />
            <span className="text-xs text-[var(--ui-muted)]">
              Yearly Service Review
            </span>
          </div>
          {!serviceReviewsEnabled ? (
            <div className="rounded-2xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#2B2415] p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#17665E]/15 text-[#17665E] dark:text-[#5EEAD4] flex items-center justify-center mx-auto">
                <MessageSquareQuote size={24} />
              </div>
              <h4 className="font-bold text-[#7D5E23] dark:text-[#F4C46B] text-sm">
                Yearly Service Review Window Opening Soon
              </h4>
              <p className="text-xs text-[#7D5E23]/90 dark:text-[#F4C46B]/90 max-w-lg mx-auto leading-relaxed">
                Soon you will be able to rate 8 hostel pillars (WiFi, cleanliness, security, utilities, study environment, management, facilities, and community) and share ideas to keep {state.cfg.name || 'TNCTY Hostel'} an even better home away from home.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-6 sm:p-8 space-y-6">
              <div>
                <h3 className="text-base font-bold text-[var(--ui-heading)] flex items-center gap-2">
                  <Heart className="text-rose-500" size={20} /> Make TNCTY a Worthwhile Home Away from Home
                </h3>
                <p className="text-xs text-[var(--ui-muted)] mt-1">
                  Rate your living experience across 8 hostel pillars and share suggestions for improvement. Your voice directly shapes hostel management and amenities.
                </p>
              </div>

              <form onSubmit={handleServiceReviewSubmit} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[
                    { label: 'WiFi Speed & Reliability', val: wifi, set: setWifi },
                    { label: 'Hostel Cleanliness & Hygiene', val: cleanliness, set: setCleanliness },
                    { label: 'Security & Safety', val: security, set: setSecurity },
                    { label: 'Power & Water Supply', val: powerWater, set: setPowerWater },
                    { label: 'Study Environment & Quietness', val: studyEnvironment, set: setStudyEnvironment },
                    { label: 'Management & Staff Support', val: managementSupport, set: setManagementSupport },
                    { label: 'Facilities & Amenities', val: facilities, set: setFacilities },
                    { label: 'Student Community & Vibe', val: community, set: setCommunity },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="p-3.5 rounded-2xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-[var(--ui-heading)]">
                        <span>{item.label}</span>
                        <span className="px-2 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold">
                          {item.val} / 5
                        </span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="5"
                        value={item.val}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full accent-indigo-600 cursor-pointer"
                      />
                      <div className="flex justify-between text-[10px] text-[var(--ui-muted)]">
                        <span>1 (Poor)</span>
                        <span>3 (Average)</span>
                        <span>5 (Excellent)</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1.5">
                      Would you recommend TNCTY Hostel to a friend?
                    </label>
                    <select
                      value={wouldRecommend}
                      onChange={(e) =>
                        setWouldRecommend(
                          e.target.value as 'Definitely' | 'Probably' | 'Not sure' | 'No'
                        )
                      }
                      className={inputCls}
                    >
                      <option value="Definitely">Definitely yes</option>
                      <option value="Probably">Probably</option>
                      <option value="Not sure">Not sure</option>
                      <option value="No">No</option>
                    </select>
                  </div>

                  <div className="flex items-center pt-6">
                    <label className="flex items-center gap-2.5 text-xs text-[var(--ui-ink)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isAnonymous}
                        onChange={(e) => setIsAnonymous(e.target.checked)}
                        className="rounded h-4 w-4 accent-indigo-600"
                      />
                      <span>Submit review anonymously (hide my name from reports)</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1.5">
                    What are your best highlights or favorite parts of staying at TNCTY? (Optional)
                  </label>
                  <input
                    type="text"
                    value={highlightText}
                    onChange={(e) => setHighlightText(e.target.value)}
                    placeholder="e.g. Great study camaraderie, quick maintenance response"
                    maxLength={1000}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1.5">
                    Suggestions &amp; Ideas to make TNCTY a worthwhile home away from home:{' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    value={improvementSuggestions}
                    onChange={(e) => setImprovementSuggestions(e.target.value)}
                    placeholder="Share your constructive suggestions for amenities, rules, events, or student welfare..."
                    rows={4}
                    maxLength={2000}
                    className={inputCls}
                    required
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" variant="primary" disabled={savingReview}>
                    {savingReview
                      ? 'Saving review...'
                      : existingReview
                        ? 'Update Service Review'
                        : 'Submit Yearly Review'}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      <ShareableAwardModal
        open={Boolean(sharePayload)}
        onClose={() => setSharePayload(null)}
        state={state}
        payload={sharePayload}
        categories={categories}
        notify={notify}
      />
    </div>
  );
};

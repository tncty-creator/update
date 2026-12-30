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
  EyeOff,
  Gift,
  ImagePlus,
  LayoutTemplate,
  Lock,
  MessageSquareQuote,
  Palette,
  PartyPopper,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Share2,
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
  formatDeadlineLocalInput,
  formatDeadlineReadable,
  getEffectiveAwardCategories,
  getResidentSemesterStayDetails,
  isSecondSemester,
} from '../lib/awards';
import { DEFAULT_AWARD_CATEGORIES, today, uid } from '../lib/constants';
import type {
  AppNotification,
  AwardCardDesignStyle,
  AwardCategory,
  AwardWinner,
  CustomTemplateLayout,
  HostelState,
  ServiceReview,
} from '../types';
import { BackButton, Button, EmptyState, Modal, ProfileAvatar, StatusLabel, inputCls } from './ui';
import { triggerConfetti } from '../lib/celebrate';
import { AwardsTrophy3D } from './AwardsTrophy3D';
import { AwardsCountdownStrip } from './AwardsCountdownStrip';
import {
  AWARD_DESIGN_OPTIONS,
  ShareableAwardModal,
  compressAwardTemplateImage,
  type ShareableAwardPayload,
} from './ShareableAwardModal';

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
  const [newCatDesign, setNewCatDesign] = useState<AwardCardDesignStyle>('crystal');
  const [newCatBg, setNewCatBg] = useState('');
  const [newCatLayout, setNewCatLayout] = useState<CustomTemplateLayout>('left');
  const [newCatUploading, setNewCatUploading] = useState(false);

  const [editingCat, setEditingCat] = useState<AwardCategory | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editIcon, setEditIcon] = useState('🏆');
  const [editDesign, setEditDesign] = useState<AwardCardDesignStyle>('crystal');
  const [editBg, setEditBg] = useState('');
  const [editLayout, setEditLayout] = useState<CustomTemplateLayout>('left');
  const [editUploading, setEditUploading] = useState(false);

  const [expandedBallots, setExpandedBallots] = useState<Record<string, boolean>>({});
  const [reviewDraftNotes, setReviewDraftNotes] = useState<Record<string, string>>({});
  const [reviewStatusFilter, setReviewStatusFilter] = useState<string>('ALL');

  // Publish & Congratulate modal state
  const [congratsModalOpen, setCongratsModalOpen] = useState(false);
  const [draftWinners, setDraftWinners] = useState<AwardWinner[]>([]);
  const [congratsTarget, setCongratsTarget] = useState<AwardWinner | null>(null);
  const [singleCongratsText, setSingleCongratsText] = useState('');
  const [singlePrizeText, setSinglePrizeText] = useState('');

  // Editable Welcome Banner & Deadline state
  const [welcomeEditorOpen, setWelcomeEditorOpen] = useState(false);
  const [draftAwardsTitle, setDraftAwardsTitle] = useState('');
  const [draftAwardsWelcome, setDraftAwardsWelcome] = useState('');
  const [draftAwardsDeadline, setDraftAwardsDeadline] = useState('');
  const [sharePayload, setSharePayload] = useState<ShareableAwardPayload | null>(null);

  // Voting open / duration picker modal state
  const [durationModalOpen, setDurationModalOpen] = useState(false);
  const [durationPreset, setDurationPreset] = useState<
    '24h' | '3d' | '7d' | '14d' | 'custom' | 'manual'
  >('7d');
  const [durationCustomValue, setDurationCustomValue] = useState('');

  const defaultWelcomeText = `Welcome to our annual awards and yearly service reviews here at ${state.cfg.name || 'TENACITY Hostel'}! Celebrate fellow residents who have brightened campus life this year and share your thoughts to help us keep ${state.cfg.shortName || 'TNCTY'} a worthwhile home away from home.`;

  const awardsEnabled = state.cfg.awardsEnabled ?? false;
  const winnersReleased = Boolean(state.cfg.winnersPublished);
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

  const handleOpenDurationModal = () => {
    const existingLocal = formatDeadlineLocalInput(state.cfg.awardsDeadline);
    if (existingLocal && awardsEnabled) {
      setDurationPreset('custom');
      setDurationCustomValue(existingLocal);
    } else {
      setDurationPreset('7d');
      setDurationCustomValue(
        formatDeadlineLocalInput(
          new Date(Date.now() + 7 * 86400_000).toISOString()
        )
      );
    }
    setDurationModalOpen(true);
  };

  const handleConfirmOpenOrExtendVoting = (e: React.FormEvent) => {
    e.preventDefault();
    let nextDeadline: string | undefined;
    let summaryText = 'until manually closed';

    if (durationPreset === 'manual') {
      nextDeadline = undefined;
    } else if (durationPreset === 'custom') {
      const val = durationCustomValue.trim().slice(0, 32);
      if (!val || !Number.isFinite(new Date(val).getTime())) {
        notify('Please choose a valid closing date and time.', 'error');
        return;
      }
      nextDeadline = new Date(val).toISOString().slice(0, 24);
      summaryText = `until ${val.replace('T', ' ')}`;
    } else {
      const hoursMap: Record<'24h' | '3d' | '7d' | '14d', number> = {
        '24h': 24,
        '3d': 72,
        '7d': 168,
        '14d': 336,
      };
      const hours = hoursMap[durationPreset];
      nextDeadline = new Date(Date.now() + hours * 3600_000).toISOString().slice(0, 24);
      const labelMap = {
        '24h': 'for 24 hours',
        '3d': 'for 3 days',
        '7d': 'for 7 days',
        '14d': 'for 14 days',
      };
      summaryText = labelMap[durationPreset];
    }

    const wasOpen = awardsEnabled;
    updateState((d) => {
      d.cfg.awardsEnabled = true;
      if (nextDeadline) {
        d.cfg.awardsDeadline = nextDeadline;
      } else {
        delete d.cfg.awardsDeadline;
      }
      if (d.awardCategories === undefined) {
        d.awardCategories = DEFAULT_AWARD_CATEGORIES.map((c) => ({ ...c }));
      }
      d.awardNominees = buildAwardNominees(d, d.awardNominees);
      d.log.push({
        t: new Date().toISOString(),
        m: `${wasOpen ? 'Updated End-of-Year Awards voting duration' : 'End-of-Year Awards voting OPENED by Administrator'} (${summaryText})`,
        actor: 'Administrator',
        cat: 'System',
      });
    });

    setDurationModalOpen(false);
    notify(
      `${wasOpen ? 'Awards voting countdown updated' : 'End-of-Year Awards voting is now OPEN'} (${summaryText}).`,
      'success'
    );
  };

  const handleToggleAwards = (enabled: boolean) => {
    if (enabled) {
      handleOpenDurationModal();
      return;
    }
    updateState((d) => {
      d.cfg.awardsEnabled = false;
      d.log.push({
        t: new Date().toISOString(),
        m: 'End-of-Year Awards voting CLOSED by Administrator',
        actor: 'Administrator',
        cat: 'System',
      });
    });
    notify('End-of-Year Awards voting has been closed.', 'success');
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

  const handlePreviewWinnerCardDesign = () => {
    const existingWin = publishedWinners[0];
    if (existingWin) {
      const res = residentById.get(existingWin.nomineeSid);
      setSharePayload({
        mode: 'winner',
        categoryId: existingWin.categoryId,
        categoryTitle: existingWin.categoryTitle,
        categoryIcon: existingWin.categoryIcon,
        residentName: res?.name || existingWin.nomineeName,
        residentRoom: existingWin.nomineeRoom,
        residentPhoto: res?.photo || existingWin.nomineePhoto,
        voteCount: existingWin.voteCount,
        votePercent: existingWin.votePercent,
        semesterLabel: existingWin.semesterLabel || state.cfg.sem,
        congratsMessage: existingWin.congratsMessage,
        prizeMessage: existingWin.prizeMessage,
      });
      return;
    }

    const firstCat = categories[0] || DEFAULT_AWARD_CATEGORIES[0];
    const sampleNom = eligibilityRows.find((r) => r.details.qualifiedForNomination) || eligibilityRows[0];
    const sampleName = sampleNom?.resident.name || 'Chisomo Banda';
    const sampleRoom = sampleNom?.roomName || 'Room 04 (Single)';
    const samplePhoto = sampleNom?.resident.photo;
    const hostelShort = state.cfg.shortName || state.cfg.name || 'TNCTY Hostel';

    setSharePayload({
      mode: 'winner',
      categoryId: firstCat?.id || 'cat_sample',
      categoryTitle: firstCat?.title || 'Resident of the Year',
      categoryIcon: firstCat?.icon || '🏆',
      residentName: sampleName,
      residentRoom: sampleRoom,
      residentPhoto: samplePhoto,
      voteCount: 42,
      votePercent: 68,
      semesterLabel: state.cfg.sem || 'Semester 2',
      congratsMessage: buildDefaultWinnerCongrats(
        sampleName,
        firstCat?.title || 'Resident of the Year',
        hostelShort,
        42,
        68
      ),
      prizeMessage:
        'Sample Prize Note (separate from card): Engraved TNCTY Gold Trophy + MWK 25,000 textbook voucher — collect at Warden Office during Awards Night.',
    });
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
    const prizeAddon = winner.prizeMessage?.trim()
      ? `\n\nAward / Prize Details: ${winner.prizeMessage.trim()}`
      : '';
    return {
      id: `notif_win_${uid()}`,
      recipientRole: 'resident',
      sid: winner.nomineeSid,
      ...(resObj?.ownerUid ? { ownerUid: resObj.ownerUid } : {}),
      ...(resObj?.email ? { ownerEmail: resObj.email.toLowerCase() } : {}),
      title: `${winner.categoryIcon || '🏆'} Congratulations! You won "${winner.categoryTitle}"`,
      body: `${winner.congratsMessage}${prizeAddon}`.slice(0, 600),
      category: 'Awards',
      linkTab: 'awards',
      read: false,
      createdAt: nowIso,
      dedupeKey: `award_congrats_${winner.categoryId}_${winner.nomineeSid}_${stateSnapshot.cfg.sid}_${roundToken}`,
    };
  };

  const handleSaveWinnersWithReleaseOption = (releaseToResidents: boolean) => {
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
      const cleanPrize = (w.prizeMessage || '').trim().slice(0, 600);
      return {
        ...w,
        congratsMessage: msg.slice(0, 1000),
        ...(cleanPrize ? { prizeMessage: cleanPrize } : {}),
        publishedAt: new Date().toISOString().slice(0, 40),
        publishedBy: (state.cfg.adminName || 'Administrator').slice(0, 120),
      };
    });

    updateState((d) => {
      d.cfg.awardsEnabled = false;
      d.cfg.winnersPublished = releaseToResidents;
      d.awardNominees = buildAwardNominees(d, d.awardNominees);
      d.awardWinners = cleanedWinners;

      if (releaseToResidents) {
        if (!d.notifications) d.notifications = [];
        for (const w of cleanedWinners) {
          d.notifications.push(buildWinnerNotification(w, d, roundToken));
        }
      }

      d.log.push({
        t: new Date().toISOString(),
        m: releaseToResidents
          ? `Awards voting concluded and ${cleanedWinners.length} winner(s) released to residents`
          : `Awards voting closed and ${cleanedWinners.length} winner card(s) prepared (held awaiting Administrator go-ahead)`,
        actor: d.cfg.adminName || 'Administrator',
        cat: 'System',
      });
    });

    setCongratsModalOpen(false);
    if (releaseToResidents) {
      triggerConfetti();
      notify(
        `Results released! ${cleanedWinners.length} winner(s) are now visible to residents and congratulatory notes sent.`,
        'success'
      );
    } else {
      notify(
        `Voting closed and ${cleanedWinners.length} winner card(s) saved in Hold status. Click "Give Go-Ahead & Release Now" when ready for residents to see results.`,
        'info'
      );
    }
  };

  const handleConfirmPublishWinners = (e: React.FormEvent) => {
    e.preventDefault();
    handleSaveWinnersWithReleaseOption(false);
  };

  const handleReleaseResultsNow = () => {
    if (publishedWinners.length === 0) return;
    const roundToken = String(Date.now());
    const nowIso = new Date().toISOString().slice(0, 40);
    updateState((d) => {
      d.cfg.awardsEnabled = false;
      d.cfg.winnersPublished = true;
      const updated = (d.awardWinners || []).map((w) => ({
        ...w,
        publishedAt: nowIso,
      }));
      d.awardWinners = updated;
      if (!d.notifications) d.notifications = [];
      for (const w of updated) {
        d.notifications.push(buildWinnerNotification(w, d, roundToken));
      }
      d.log.push({
        t: new Date().toISOString(),
        m: `Administrator gave go-ahead: released ${updated.length} award winner card(s) & prize notes to residents`,
        actor: d.cfg.adminName || 'Administrator',
        cat: 'System',
      });
    });
    triggerConfetti();
    notify(
      `Go-ahead granted! ${publishedWinners.length} winner card(s) and accompanying award notes are now live for residents.`,
      'success'
    );
  };

  const handleHoldResults = () => {
    updateState((d) => {
      d.cfg.winnersPublished = false;
      d.log.push({
        t: new Date().toISOString(),
        m: 'Administrator placed award results back on Hold (hidden from residents)',
        actor: d.cfg.adminName || 'Administrator',
        cat: 'System',
      });
    });
    notify('Results placed on hold — residents will not see winner cards until you release them again.', 'info');
  };

  const handleSendSingleWinnerCongrats = (e: React.FormEvent) => {
    e.preventDefault();
    if (!congratsTarget || !singleCongratsText.trim()) return;
    const cleanMsg = singleCongratsText.trim().slice(0, 1000);
    const cleanPrize = singlePrizeText.trim().slice(0, 600);
    const roundToken = String(Date.now());
    const updatedWinner: AwardWinner = {
      ...congratsTarget,
      congratsMessage: cleanMsg,
      ...(cleanPrize ? { prizeMessage: cleanPrize } : {}),
      publishedAt: new Date().toISOString().slice(0, 40),
      publishedBy: (state.cfg.adminName || 'Administrator').slice(0, 120),
    };
    if (!cleanPrize) {
      delete updatedWinner.prizeMessage;
    }

    const shouldNotify = winnersReleased;
    updateState((d) => {
      if (!d.awardWinners) d.awardWinners = [];
      const idx = d.awardWinners.findIndex((w) => w.id === updatedWinner.id);
      if (idx >= 0) d.awardWinners[idx] = updatedWinner;
      else d.awardWinners.push(updatedWinner);

      if (shouldNotify) {
        if (!d.notifications) d.notifications = [];
        d.notifications.push(buildWinnerNotification(updatedWinner, d, roundToken));
      }

      d.log.push({
        t: new Date().toISOString(),
        m: shouldNotify
          ? `Updated & sent winner congrats/prize details to ${updatedWinner.nomineeName} for "${updatedWinner.categoryTitle}"`
          : `Updated held winner note/prize details for ${updatedWinner.nomineeName} ("${updatedWinner.categoryTitle}")`,
        actor: d.cfg.adminName || 'Administrator',
        cat: 'Resident',
      });
    });

    setCongratsTarget(null);
    setSingleCongratsText('');
    setSinglePrizeText('');
    if (shouldNotify) {
      triggerConfetti();
      notify(
        `Updated message & prize note sent to ${updatedWinner.nomineeName}'s portal.`,
        'success'
      );
    } else {
      notify(
        `Saved winner card & separate prize note for ${updatedWinner.nomineeName} (still held until you click Give Go-Ahead).`,
        'success'
      );
    }
  };

  const handleClearWinners = () => {
    updateState((d) => {
      d.cfg.winnersPublished = false;
      d.awardWinners = [];
      d.log.push({
        t: new Date().toISOString(),
        m: 'Award winners showcase cleared & release gate reset by Administrator',
        actor: d.cfg.adminName || 'Administrator',
        cat: 'System',
      });
    });
    notify('Award winners showcase cleared.', 'info');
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

  const handleNewCatBgUpload = async (file?: File) => {
    if (!file) return;
    setNewCatUploading(true);
    try {
      const compressed = await compressAwardTemplateImage(file, 56000);
      setNewCatBg(compressed);
      setNewCatDesign('custom');
      notify('Custom award card design uploaded & optimized for cloud sync.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load template image.', 'error');
    } finally {
      setNewCatUploading(false);
    }
  };

  const handleEditCatBgUpload = async (file?: File) => {
    if (!file) return;
    setEditUploading(true);
    try {
      const compressed = await compressAwardTemplateImage(file, 56000);
      setEditBg(compressed);
      setEditDesign('custom');
      notify('Custom award card design uploaded & optimized for cloud sync.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load template image.', 'error');
    } finally {
      setEditUploading(false);
    }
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
      cardDesign: newCatDesign,
      customTemplateLayout: newCatLayout,
      ...(newCatDesign === 'custom' && newCatBg ? { customTemplateBg: newCatBg } : {}),
    };
    updateState((d) => {
      const baseList = getEffectiveAwardCategories(d);
      d.awardCategories = [...baseList, cat];
    });
    setNewCatTitle('');
    setNewCatDesc('');
    setNewCatIcon('🏆');
    setNewCatDesign('crystal');
    setNewCatBg('');
    setNewCatLayout('left');
    notify('New award category & card design saved.', 'success');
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
      const baseList = getEffectiveAwardCategories(d).map((c) => {
        if (c.id !== editingCat.id) return c;
        const next: AwardCategory = {
          ...c,
          title: editTitle.trim().slice(0, 120),
          description: editDesc.trim().slice(0, 300),
          icon: (editIcon || '🏆').slice(0, 16),
          cardDesign: editDesign,
          customTemplateLayout: editLayout,
        };
        if (editDesign === 'custom' && editBg) {
          next.customTemplateBg = editBg;
        } else {
          delete next.customTemplateBg;
        }
        return next;
      });
      d.awardCategories = baseList;
    });
    setEditingCat(null);
    notify('Award category & card design updated.', 'success');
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

  const handleOpenWelcomeEditor = () => {
    setDraftAwardsTitle(state.cfg.awardsTitle || 'TNCTY End-of-Year Awards & Honors');
    setDraftAwardsWelcome(state.cfg.awardsWelcomeMessage || defaultWelcomeText);
    setDraftAwardsDeadline(formatDeadlineLocalInput(state.cfg.awardsDeadline));
    setWelcomeEditorOpen(true);
  };

  const handleSaveWelcomeSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = draftAwardsTitle.trim().slice(0, 120) || 'TNCTY End-of-Year Awards & Honors';
    const cleanWelcome = draftAwardsWelcome.trim().slice(0, 600) || defaultWelcomeText;
    const rawDl = draftAwardsDeadline.trim().slice(0, 32);
    const cleanDeadline =
      rawDl && Number.isFinite(new Date(rawDl).getTime())
        ? new Date(rawDl).toISOString().slice(0, 24)
        : rawDl;
    updateState((d) => {
      d.cfg.awardsTitle = cleanTitle;
      d.cfg.awardsWelcomeMessage = cleanWelcome;
      if (cleanDeadline) {
        d.cfg.awardsDeadline = cleanDeadline;
      } else {
        delete d.cfg.awardsDeadline;
      }
      d.log.push({
        t: new Date().toISOString(),
        m: `Updated Annual Awards & Reviews welcome banner${cleanDeadline ? ` (closing ${formatDeadlineReadable(cleanDeadline)})` : ''}`,
        actor: 'Administrator',
        cat: 'System',
      });
    });
    setWelcomeEditorOpen(false);
    notify('Annual Awards & Service Reviews welcome banner updated.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Celebratory 3D Golden & Teal Welcome Showcase + Quick Edit Controls */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0A2C2A] via-[#124B45] to-[#0D3835] border border-[#C6A15B]/45 p-5 sm:p-6 text-white shadow-lg relative overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -right-10 -top-10 w-64 h-64 rounded-full pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(245, 208, 107, 0.22) 0%, rgba(35, 148, 136, 0.14) 55%, transparent 75%)',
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
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
            <AwardsTrophy3D size="md" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#F5D06B]">
                <span className="inline-flex items-center gap-1">
                  <Sparkles size={13} /> {state.cfg.name || 'TENACITY Hostel'}
                </span>
                <span aria-hidden="true" className="text-white/40">·</span>
                <span className="text-[#99F6E4]">Annual Awards &amp; Reviews</span>
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#FFF8E1] leading-snug">
                {state.cfg.awardsTitle || 'TNCTY End-of-Year Awards & Honors'}
              </h3>
              <p className="text-xs text-white/85 max-w-2xl leading-relaxed">
                {state.cfg.awardsWelcomeMessage?.trim() || defaultWelcomeText}
              </p>
              <div className="text-[11px] font-mono tabular-nums text-[#F5D06B]/95 pt-0.5">
                {state.cfg.awardsDeadline?.trim()
                  ? `Nomination & voting countdown target: ${formatDeadlineReadable(state.cfg.awardsDeadline)}`
                  : `Countdown defaulting to semester end (${state.cfg.end})`}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Button
              variant="gold"
              size="sm"
              onClick={handlePreviewWinnerCardDesign}
            >
              <Award className="w-3.5 h-3.5" />
              Preview Winner Card
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleOpenWelcomeEditor}
              className="bg-white/10 text-white border-white/25 hover:bg-white/20 hover:text-white hover:border-white/40"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Edit Welcome &amp; Deadline
            </Button>
            {onPullCloud && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onPullCloud}
                className="bg-white/10 text-white border-white/25 hover:bg-white/20 hover:text-white hover:border-white/40"
              >
                <CloudDownload className="w-3.5 h-3.5" />
                Refresh Cloud
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Top Controls Bar */}
      <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 sm:p-5 shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h4 className="text-sm font-bold text-[var(--ui-heading)] flex items-center gap-2">
            <Trophy className="text-[#C6A15B]" size={18} /> Voting &amp; Review Window Controls
          </h4>
          <p className="text-xs text-[var(--ui-muted)] mt-0.5 max-w-2xl">
            Manage voting and review availability, award categories, 2-semester resident nominees, and published winner announcements.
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
                serviceReviewsEnabled ? 'bg-[#17665E]' : 'bg-slate-300 dark:bg-slate-700'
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
        </div>
      </div>

      {/* Live Voting Countdown Strip (when voting is open or scheduled) */}
      <AwardsCountdownStrip
        cfg={state.cfg}
        variant="admin"
        onEditDuration={handleOpenDurationModal}
      />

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
              {publishedWinners.length > 0
                ? 'Prepare / Update Winners'
                : awardsEnabled
                  ? 'Conclude Voting & Prepare Winners'
                  : 'Prepare Winners & Prizes'}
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

      {activeTab !== 'board' && (
        <div className="flex items-center justify-between gap-3 animate-slide-left">
          <BackButton onClick={() => setActiveTab('board')} label="Back to Voting Board" />
          <span className="text-xs text-[var(--ui-muted)]">
            Viewing {activeTab === 'categories' ? 'Award Categories' : activeTab === 'nominees' ? 'Eligibility Roster' : 'Service Reviews'}
          </span>
        </div>
      )}

      {/* BOARD & PERCENTAGES TAB */}
      {activeTab === 'board' && (
        <div className="space-y-6 animate-view-in">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-2 card-hover">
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

            <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-2 card-hover">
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

            <div className="rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-4 space-y-2 card-hover">
              <span className="text-[11px] font-semibold text-[var(--ui-muted)] uppercase tracking-wider">
                Winners Release Status
              </span>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <StatusLabel
                  tone={
                    publishedWinners.length === 0
                      ? 'neutral'
                      : winnersReleased
                        ? 'green'
                        : 'amber'
                  }
                >
                  {publishedWinners.length === 0
                    ? 'Not Prepared Yet'
                    : winnersReleased
                      ? `Released (${publishedWinners.length} Live)`
                      : `On Hold (${publishedWinners.length} Prepared)`}
                </StatusLabel>
              </div>
              <p className="text-xs text-[var(--ui-muted)]">
                {publishedWinners.length === 0
                  ? votes.length > 0
                    ? 'Prepare winner cards & prize notes first; residents only see results after your go-ahead.'
                    : 'Waiting for resident votes.'
                  : winnersReleased
                    ? 'Winner cards & separate award/prize notes are live in resident portals.'
                    : 'Waiting for your go-ahead before residents see winners.'}
              </p>
            </div>
          </div>

          {/* Prepared / Published Winners Panel with Explicit Go-Ahead Release Control */}
          {publishedWinners.length > 0 && (
            <div className="rounded-2xl border border-[#C6A15B]/60 bg-gradient-to-br from-[#FCF7EC] via-[#FAF0D7] to-[#EDF6F3] dark:from-[#2F2411] dark:via-[#262013] dark:to-[#132C2A] p-5 space-y-4 animate-scale-pop">
              {/* Go-Ahead Gate Banner */}
              <div
                className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                  winnersReleased
                    ? 'border-emerald-300/80 dark:border-emerald-700/60 bg-emerald-50/90 dark:bg-emerald-950/40'
                    : 'border-amber-400/80 dark:border-amber-600/60 bg-white/90 dark:bg-slate-900/80'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  {winnersReleased ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Lock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs sm:text-sm font-bold text-[var(--ui-heading)]">
                      {winnersReleased
                        ? 'Go-Ahead Granted — Results & Winner Cards Are Live to Residents'
                        : 'Held Pending Administrator Go-Ahead — Hidden from Residents'}
                    </div>
                    <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
                      {winnersReleased
                        ? 'Residents can view all winners, download their golden winner cards, and read their separate award/prize notes.'
                        : 'You can preview cards and customize congratulatory messages or separate award/prize notes below. Residents will not see any winners until you click Release Now.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!winnersReleased ? (
                    <Button variant="gold" size="sm" onClick={handleReleaseResultsNow}>
                      <PartyPopper className="w-4 h-4" />
                      Give Go-Ahead &amp; Release Now
                    </Button>
                  ) : (
                    <Button variant="secondary" size="sm" onClick={handleHoldResults}>
                      <EyeOff className="w-3.5 h-3.5" />
                      Hold / Hide Results
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <AwardsTrophy3D size="sm" />
                  <div>
                    <h4 className="text-sm font-bold text-[#7D5E23] dark:text-[#F4C46B] flex items-center gap-2">
                      <Sparkles size={16} /> Award Winners &amp; Accompanying Award Notes ({publishedWinners.length})
                    </h4>
                    <p className="text-xs text-[#7D5E23]/90 dark:text-[#F4C46B]/85 mt-0.5">
                      Each winner receives a clean golden award card plus a separate accompanying message (e.g. trophy, prize, or handout details).
                    </p>
                  </div>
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
                      className="rounded-xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[var(--ui-surface)] p-4 space-y-2.5 card-hover"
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
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <Button
                            variant="gold"
                            size="sm"
                            onClick={() =>
                              setSharePayload({
                                mode: 'winner',
                                categoryId: w.categoryId,
                                categoryTitle: w.categoryTitle,
                                categoryIcon: w.categoryIcon,
                                residentName: res?.name || w.nomineeName,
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
                            <Share2 className="w-3 h-3" /> Preview Card
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setCongratsTarget(w);
                              setSingleCongratsText(w.congratsMessage);
                              setSinglePrizeText(w.prizeMessage || '');
                            }}
                          >
                            <Send className="w-3 h-3" /> Edit / Note
                          </Button>
                        </div>
                      </div>
                      <p className="text-xs text-[var(--ui-ink)] bg-[var(--ui-surface-subtle)] rounded-lg p-2.5 italic leading-relaxed">
                        &ldquo;{w.congratsMessage}&rdquo;
                      </p>
                      {w.prizeMessage?.trim() && (
                        <div className="rounded-lg border border-[#C6A15B]/45 bg-[#FCF7EC]/80 dark:bg-[#2C2412]/60 p-2.5 text-xs space-y-1">
                          <div className="font-semibold text-[#7D5E23] dark:text-[#F4C46B] flex items-center gap-1.5">
                            <Gift className="w-3.5 h-3.5 shrink-0" />
                            Separate Award / Prize Message
                          </div>
                          <p className="text-[var(--ui-ink)] leading-relaxed">{w.prizeMessage}</p>
                        </div>
                      )}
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
                  {publishedWinners.length > 0
                    ? 'Edit Prepared Winners & Prizes'
                    : 'Prepare Winner Cards & Prizes'}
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
            <form onSubmit={handleAddCategory} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              </div>

              <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--ui-heading)] inline-flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-[#C6A15B]" />
                    Assigned Winner Card Design for this Award
                  </span>
                  <span className="text-[11px] text-[var(--ui-muted)]">
                    Different categories can carry different card styles
                  </span>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  {AWARD_DESIGN_OPTIONS.map((opt) => {
                    const active = newCatDesign === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setNewCatDesign(opt.id)}
                        className={`text-left rounded-lg border px-2.5 py-2 transition-colors cursor-pointer ${
                          active
                            ? 'border-[#C6A15B] bg-[#C6A15B]/15 text-[var(--ui-heading)]'
                            : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                        }`}
                      >
                        <div className="text-[11px] font-bold leading-tight">{opt.title}</div>
                        <div className="text-[10px] opacity-80 line-clamp-1 mt-0.5">{opt.shortDesc}</div>
                      </button>
                    );
                  })}
                </div>

                {newCatDesign === 'custom' && (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C6A15B]/60 bg-[var(--ui-surface)] text-xs font-semibold text-[var(--ui-heading)] hover:bg-[#C6A15B]/10 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5 text-[#C6A15B]" />
                      {newCatUploading ? 'Optimizing…' : newCatBg ? 'Replace Template Image' : 'Upload Design Image'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={(e) => {
                          void handleNewCatBgUpload(e.target.files?.[0]);
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                    {newCatBg && (
                      <button
                        type="button"
                        onClick={() => setNewCatBg('')}
                        className="text-xs text-rose-600 hover:underline cursor-pointer"
                      >
                        Clear template
                      </button>
                    )}
                    <div className="inline-flex items-center gap-1 text-[11px] text-[var(--ui-muted)]">
                      <LayoutTemplate className="w-3.5 h-3.5" />
                      <span>Photo placement:</span>
                      {(['left', 'center', 'right'] as const).map((pos) => (
                        <button
                          key={pos}
                          type="button"
                          onClick={() => setNewCatLayout(pos)}
                          className={`px-2 py-0.5 rounded capitalize cursor-pointer border ${
                            newCatLayout === pos
                              ? 'border-[#C6A15B] bg-[#C6A15B]/15 text-[var(--ui-heading)] font-semibold'
                              : 'border-[var(--ui-border)] bg-[var(--ui-surface)]'
                          }`}
                        >
                          {pos}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </form>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {categories.map((c) => {
              const designOpt =
                AWARD_DESIGN_OPTIONS.find((opt) => opt.id === (c.cardDesign || 'crystal')) ||
                AWARD_DESIGN_OPTIONS[0];
              return (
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
                      <StatusLabel tone={c.cardDesign === 'custom' ? 'teal' : 'amber'}>
                        {designOpt.title}
                        {c.cardDesign === 'custom' && c.customTemplateBg ? ' (Saved)' : ''}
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
                      setEditDesign(c.cardDesign || 'crystal');
                      setEditBg(c.customTemplateBg || '');
                      setEditLayout(c.customTemplateLayout || 'left');
                    }}
                    className="text-[var(--ui-muted)] hover:text-[var(--ui-accent)] p-1.5 transition-colors cursor-pointer"
                    title="Edit category & card design"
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
              );
            })}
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

      {/* Prepare Winners, Separate Prize Notes & Release Gate Modal */}
      <Modal
        open={congratsModalOpen}
        onClose={() => setCongratsModalOpen(false)}
        title="Prepare Winners, Prize Details & Release Timing"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleConfirmPublishWinners} className="space-y-4">
          <p className="text-xs text-[var(--ui-muted)] leading-relaxed">
            Review the leading resident(s) per category. You can save winner cards on <b>Hold</b> while preparing for an announcement ceremony (residents won&apos;t see results yet), or give the <b>Go-Ahead &amp; Release Immediately</b>. Award/prize details are delivered separately from the winner card image.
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
                      Card Citation / Congratulatory Message:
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
                  <div>
                    <label className="block text-[11px] font-semibold text-[#7D5E23] dark:text-[#F4C46B] mb-1">
                      Separate Award / Prize Message (e.g. trophy, gift voucher, collection time — NOT on PNG card):
                    </label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      placeholder="e.g. Awarded an engraved TNCTY Gold Trophy + MWK 25,000 textbook voucher. Collect at Warden's Office Friday 4:00 PM."
                      value={w.prizeMessage || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftWinners((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, prizeMessage: val } : item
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

          <div className="flex flex-wrap justify-between items-center gap-2 pt-3 border-t border-[var(--ui-border)]">
            <Button
              variant="secondary"
              type="button"
              onClick={() => setCongratsModalOpen(false)}
            >
              Cancel
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" type="submit">
                <Lock className="w-3.5 h-3.5" />
                Save &amp; Hold for Go-Ahead
              </Button>
              <Button
                variant="gold"
                type="button"
                onClick={() => handleSaveWinnersWithReleaseOption(true)}
              >
                <PartyPopper className="w-4 h-4" />
                Give Go-Ahead &amp; Release Now
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Edit Winner Citation & Separate Prize Message Modal */}
      <Modal
        open={Boolean(congratsTarget)}
        onClose={() => setCongratsTarget(null)}
        title={`Edit Winner Message & Prize Note${congratsTarget ? ` · ${congratsTarget.nomineeName}` : ''}`}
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
                Personal Congratulatory Message (Appears on Card &amp; Banner)
              </label>
              <textarea
                rows={3}
                maxLength={1000}
                required
                value={singleCongratsText}
                onChange={(e) => setSingleCongratsText(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#7D5E23] dark:text-[#F4C46B] mb-1">
                Separate Award / Prize Note (Sent separately from the card)
              </label>
              <textarea
                rows={3}
                maxLength={600}
                placeholder="Describe the trophy, cash/voucher prize, certificate, or presentation schedule..."
                value={singlePrizeText}
                onChange={(e) => setSinglePrizeText(e.target.value)}
                className={inputCls}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" type="button" onClick={() => setCongratsTarget(null)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit">
                <Send className="w-3.5 h-3.5" />
                {winnersReleased ? 'Save & Send to Portal' : 'Save Note (Held)'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Category Modal */}
      <Modal
        open={Boolean(editingCat)}
        onClose={() => setEditingCat(null)}
        title="Edit Award Category & Card Design"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveCategoryEdit} className="space-y-3.5">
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
          <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 space-y-2.5">
            <div className="text-xs font-semibold text-[var(--ui-heading)] flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-[#C6A15B]" />
              Award Card Design Style
            </div>
            <div className="grid grid-cols-2 gap-2">
              {AWARD_DESIGN_OPTIONS.map((opt) => {
                const active = editDesign === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEditDesign(opt.id)}
                    className={`text-left rounded-lg border px-2.5 py-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#C6A15B] bg-[#C6A15B]/15 text-[var(--ui-heading)]'
                        : 'border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">{opt.title}</div>
                    <div className="text-[10px] opacity-80 line-clamp-1 mt-0.5">{opt.shortDesc}</div>
                  </button>
                );
              })}
            </div>

            {editDesign === 'custom' && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C6A15B]/60 bg-[var(--ui-surface)] text-xs font-semibold text-[var(--ui-heading)] hover:bg-[#C6A15B]/10 cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-[#C6A15B]" />
                    {editUploading ? 'Optimizing…' : editBg ? 'Change Template Image' : 'Upload Design Image'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        void handleEditCatBgUpload(e.target.files?.[0]);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  {editBg && (
                    <button
                      type="button"
                      onClick={() => setEditBg('')}
                      className="text-xs text-rose-600 hover:underline cursor-pointer"
                    >
                      Remove image
                    </button>
                  )}
                </div>
                {editBg && (
                  <div className="rounded-lg border border-[var(--ui-border)] overflow-hidden bg-black/20 h-20 flex items-center justify-center">
                    <img src={editBg} alt="Custom award template preview" className="h-full w-auto object-contain" />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ui-muted)]">
                  <LayoutTemplate className="w-3.5 h-3.5" />
                  <span>Photo safe-zone:</span>
                  {(['left', 'center', 'right'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setEditLayout(pos)}
                      className={`px-2 py-0.5 rounded capitalize cursor-pointer border ${
                        editLayout === pos
                          ? 'border-[#C6A15B] bg-[#C6A15B]/15 text-[var(--ui-heading)] font-semibold'
                          : 'border-[var(--ui-border)] bg-[var(--ui-surface)]'
                      }`}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              </div>
            )}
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

      {/* Edit Welcome Title & Message Modal */}
      <Modal
        open={welcomeEditorOpen}
        onClose={() => setWelcomeEditorOpen(false)}
        title="Customize Annual Awards & Reviews Welcome Banner"
        subtitle="Set the welcoming headline and message displayed to residents on the Awards & Service Reviews dashboard."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveWelcomeSettings} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
              Banner title
            </label>
            <input
              type="text"
              value={draftAwardsTitle}
              onChange={(e) => setDraftAwardsTitle(e.target.value)}
              placeholder="TNCTY End-of-Year Awards & Honors"
              maxLength={120}
              required
              className={inputCls}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
              Welcome message ({draftAwardsWelcome.length}/600)
            </label>
            <textarea
              rows={4}
              value={draftAwardsWelcome}
              onChange={(e) => setDraftAwardsWelcome(e.target.value)}
              placeholder={defaultWelcomeText}
              maxLength={600}
              required
              className={inputCls}
            />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-xs font-semibold text-[var(--ui-heading)]">
                Nomination &amp; voting countdown deadline (optional)
              </label>
              {draftAwardsDeadline && (
                <button
                  type="button"
                  onClick={() => setDraftAwardsDeadline('')}
                  className="text-[11px] font-medium text-[var(--ui-accent)] hover:underline cursor-pointer"
                >
                  Use semester end ({state.cfg.end})
                </button>
              )}
            </div>
            <input
              type="datetime-local"
              value={draftAwardsDeadline}
              onChange={(e) => setDraftAwardsDeadline(e.target.value)}
              className={inputCls}
            />
            <p className="text-[11px] text-[var(--ui-muted)] mt-1">
              Powers the live ticker countdown on the resident dashboard. Leave blank to automatically count down to semester end ({state.cfg.end}).
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraftAwardsTitle('TNCTY End-of-Year Awards & Honors');
                setDraftAwardsWelcome(defaultWelcomeText);
                setDraftAwardsDeadline('');
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset default
            </Button>
            <div className="flex items-center gap-2">
              <Button variant="secondary" type="button" onClick={() => setWelcomeEditorOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" type="submit">
                <Save className="w-3.5 h-3.5" /> Save welcome banner
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <ShareableAwardModal
        open={Boolean(sharePayload)}
        onClose={() => setSharePayload(null)}
        state={state}
        payload={sharePayload}
        categories={categories}
        notify={notify}
      />

      {/* Open Voting & Choose Duration Modal */}
      <Modal
        open={durationModalOpen}
        onClose={() => setDurationModalOpen(false)}
        title={awardsEnabled ? 'Update Awards Voting Countdown' : 'Open Awards Voting & Set Countdown'}
        subtitle="Choose how long voting should stay open. Residents see a live countdown banner and ballots lock automatically when time runs out."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleConfirmOpenOrExtendVoting} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {(
              [
                { id: '24h', label: '24 Hours', sub: '1-day sprint' },
                { id: '3d', label: '3 Days', sub: 'Weekend round' },
                { id: '7d', label: '7 Days', sub: 'Recommended' },
                { id: '14d', label: '14 Days', sub: 'Two weeks' },
                { id: 'custom', label: 'Custom Date', sub: 'Pick exact end' },
                { id: 'manual', label: 'No Timer', sub: 'Close manually' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDurationPreset(opt.id)}
                className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                  durationPreset === opt.id
                    ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-heading)] shadow-xs'
                    : 'border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-subtle)]'
                }`}
              >
                <div className="text-xs font-bold">{opt.label}</div>
                <div className="text-[11px] text-[var(--ui-muted)] mt-0.5">{opt.sub}</div>
              </button>
            ))}
          </div>

          {durationPreset === 'custom' && (
            <div>
              <label className="block text-xs font-semibold text-[var(--ui-heading)] mb-1">
                Closing date &amp; time
              </label>
              <input
                type="datetime-local"
                value={durationCustomValue}
                onChange={(e) => setDurationCustomValue(e.target.value)}
                required
                className={inputCls}
              />
            </div>
          )}

          {durationPreset !== 'custom' && durationPreset !== 'manual' && (
            <div className="rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] p-3 text-xs text-[var(--ui-muted)]">
              Voting will stay open{' '}
              <strong className="text-[var(--ui-heading)]">
                {durationPreset === '24h'
                  ? 'for 24 hours'
                  : durationPreset === '3d'
                    ? 'for 3 days'
                    : durationPreset === '7d'
                      ? 'for 7 days'
                      : 'for 14 days'}
              </strong>{' '}
              starting now, then lock automatically when the countdown hits zero.
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDurationModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="gold">
              <Trophy className="w-3.5 h-3.5" />
              {awardsEnabled ? 'Update Countdown' : 'Open Voting Now'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

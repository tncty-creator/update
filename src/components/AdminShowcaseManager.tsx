import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { uid, waLink } from '../lib/constants';
import {
  DEFAULT_REFERRAL_REWARD_TEXT,
  DEFAULT_SHOWCASE_SERVICES,
  DEFAULT_SHOWCASE_SLIDE_IDS,
  SHOWCASE_RATING_METRICS,
  buildReferralUrl,
  buildShowcaseSnapshotFromState,
  compressShowcaseImage,
  compressShowcaseImageFromUrl,
  computeReviewSummary,
  deletePublicBooking,
  deletePublicSlide,
  fetchPublicBookings,
  fetchPublicShowcase,
  fetchPublicSlides,
  findReferrerByCode,
  getResidentReferralCode,
  isBuiltInShowcaseSlideId,
  isSafeShowcaseImageUrl,
  mergeShowcaseSlides,
  publishPublicShowcase,
  savePublicSlide,
  updatePublicBooking,
} from '../lib/showcase';
import type {
  HostelState,
  PublicBookingInquiry,
  Resident,
  ShowcaseRatingMetricKey,
  ShowcaseServiceItem,
  ShowcaseSlide,
  SyncOutcome,
} from '../types';
import { Button, EmptyState, Field, Modal, inputCls } from './ui';

interface AdminShowcaseManagerProps {
  state: HostelState;
  cloudLinked: boolean;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  updateStateAndSync?: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onPreviewShowcase: () => void;
  onAdmitFromBooking: (booking: PublicBookingInquiry, referrer?: Resident) => void;
  onPendingBookingsChange?: (count: number) => void;
}

type ManagerSubTab = 'showcase' | 'bookings' | 'referrals';

export const AdminShowcaseManager: React.FC<AdminShowcaseManagerProps> = ({
  state,
  cloudLinked,
  updateState,
  updateStateAndSync,
  notify,
  onPreviewShowcase,
  onAdmitFromBooking,
  onPendingBookingsChange,
}) => {
  const [subTab, setSubTab] = useState<ManagerSubTab>('showcase');
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [loadingCloud, setLoadingCloud] = useState(false);

  // Content drafts
  const existing = state.showcase;
  const [headline, setHeadline] = useState(
    existing?.headline || 'Quiet rooms, steady utilities, and a community built for your degree'
  );
  const [subheadline, setSubheadline] = useState(
    existing?.subheadline ||
      'Browse verified yearly resident scores, explore our spaces and services, and reserve a room before the next semester begins.'
  );
  const [contactWa, setContactWa] = useState(
    existing?.contactWa || state.cfg.showcaseContactWa || ''
  );
  const [referralEnabled, setReferralEnabled] = useState(
    existing?.referralEnabled ?? true
  );
  const [referralPriorityEnabled, setReferralPriorityEnabled] = useState(
    existing?.referralPriorityEnabled ?? state.cfg.referralPriorityEnabled ?? true
  );
  const [referralRewardText, setReferralRewardText] = useState(
    existing?.referralRewardText || state.cfg.referralRewardText || DEFAULT_REFERRAL_REWARD_TEXT
  );
  const [services, setServices] = useState<ShowcaseServiceItem[]>(
    existing?.services && existing.services.length > 0
      ? existing.services
      : DEFAULT_SHOWCASE_SERVICES
  );
  const [hiddenReviewIds, setHiddenReviewIds] = useState<string[]>(
    existing?.hiddenReviewIds || []
  );
  const [hiddenDefaultSlideIds, setHiddenDefaultSlideIds] = useState<string[]>(
    existing?.hiddenDefaultSlideIds || []
  );
  const [showReviewsSection, setShowReviewsSection] = useState<boolean>(
    existing?.showReviewsSection ?? true
  );
  const [hiddenRatingMetrics, setHiddenRatingMetrics] = useState<ShowcaseRatingMetricKey[]>(
    existing?.hiddenRatingMetrics || []
  );
  const [excludedReviewIds, setExcludedReviewIds] = useState<string[]>(
    existing?.excludedReviewIds || []
  );

  // Slideshow state
  const [cloudSlides, setCloudSlides] = useState<ShowcaseSlide[]>(state.publicSlides || []);
  const [slideModalOpen, setSlideModalOpen] = useState(false);
  const [editingSlide, setEditingSlide] = useState<ShowcaseSlide | null>(null);
  const [slideImage, setSlideImage] = useState('');
  const [slideUrlDraft, setSlideUrlDraft] = useState('');
  const [slideTitle, setSlideTitle] = useState('');
  const [slideSubtitle, setSlideSubtitle] = useState('');
  const [slideTag, setSlideTag] = useState('');
  const [slideActive, setSlideActive] = useState(true);
  const quickUploadRef = useRef<HTMLInputElement | null>(null);
  const singleFileRef = useRef<HTMLInputElement | null>(null);

  // Service editing modal
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ShowcaseServiceItem | null>(null);
  const [srvTitle, setSrvTitle] = useState('');
  const [srvDetail, setSrvDetail] = useState('');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvFeatured, setSrvFeatured] = useState(false);

  // Bookings state
  const [bookings, setBookings] = useState<PublicBookingInquiry[]>(state.publicBookings || []);
  const [copiedSid, setCopiedSid] = useState<string | null>(null);

  const loadCloudData = useCallback(async () => {
    if (!cloudLinked) return;
    setLoadingCloud(true);
    try {
      const [slides, bks, snap] = await Promise.all([
        fetchPublicSlides(true),
        fetchPublicBookings(),
        fetchPublicShowcase(),
      ]);
      setCloudSlides(slides);
      setBookings(bks);
      if (snap?.hiddenDefaultSlideIds) {
        setHiddenDefaultSlideIds(snap.hiddenDefaultSlideIds);
      }
      if (snap) {
        setShowReviewsSection(snap.showReviewsSection ?? true);
        setHiddenRatingMetrics(snap.hiddenRatingMetrics || []);
        setExcludedReviewIds(snap.excludedReviewIds || []);
      }
      updateState((d) => {
        d.publicSlides = slides;
        d.publicBookings = bks;
        if (snap) d.showcase = snap;
      });
    } finally {
      setLoadingCloud(false);
    }
  }, [cloudLinked, updateState]);

  useEffect(() => {
    if (cloudLinked) {
      void loadCloudData();
    } else {
      setCloudSlides(state.publicSlides || []);
      setBookings(state.publicBookings || []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cloudLinked]);

  const sortedSlides = useMemo(
    () => mergeShowcaseSlides(cloudSlides, hiddenDefaultSlideIds, true),
    [cloudSlides, hiddenDefaultSlideIds]
  );

  const visibleBuiltInSlides = useMemo(
    () => sortedSlides.filter((s) => isBuiltInShowcaseSlideId(s.id)),
    [sortedSlides]
  );

  const removedBuiltInCount = useMemo(
    () => DEFAULT_SHOWCASE_SLIDE_IDS.filter((id) => hiddenDefaultSlideIds.includes(id)).length,
    [hiddenDefaultSlideIds]
  );

  const newBookingsCount = useMemo(
    () => bookings.filter((b) => b.st === 'New' || b.st === 'Under Review').length,
    [bookings]
  );

  useEffect(() => {
    onPendingBookingsChange?.(newBookingsCount);
  }, [newBookingsCount, onPendingBookingsChange]);

  const eligibleReviews = useMemo(
    () =>
      (state.serviceReviews || []).filter(
        (r) => typeof r.highlightText === 'string' && r.highlightText.trim().length >= 16 && r.overallScore >= 4
      ),
    [state.serviceReviews]
  );

  const persistSnapshot = async (
    customOverrides?: {
      services?: ShowcaseServiceItem[];
      hiddenReviewIds?: string[];
      hiddenDefaultSlideIds?: string[];
      showReviewsSection?: boolean;
      hiddenRatingMetrics?: ShowcaseRatingMetricKey[];
      excludedReviewIds?: string[];
      referralEnabled?: boolean;
      referralPriorityEnabled?: boolean;
      referralRewardText?: string;
    },
    silent?: boolean
  ) => {
    setPublishing(true);
    try {
      const snap = buildShowcaseSnapshotFromState(state, {
        headline,
        subheadline,
        contactWa,
        referralEnabled: customOverrides?.referralEnabled ?? referralEnabled,
        referralPriorityEnabled:
          customOverrides?.referralPriorityEnabled ?? referralPriorityEnabled,
        referralRewardText: customOverrides?.referralRewardText ?? referralRewardText,
        services: customOverrides?.services ?? services,
        hiddenReviewIds: customOverrides?.hiddenReviewIds ?? hiddenReviewIds,
        hiddenDefaultSlideIds:
          customOverrides?.hiddenDefaultSlideIds ?? hiddenDefaultSlideIds,
        showReviewsSection: customOverrides?.showReviewsSection ?? showReviewsSection,
        hiddenRatingMetrics: customOverrides?.hiddenRatingMetrics ?? hiddenRatingMetrics,
        excludedReviewIds: customOverrides?.excludedReviewIds ?? excludedReviewIds,
      });

      const mutate = (d: HostelState) => {
        d.showcase = snap;
        d.log.push({
          t: new Date().toISOString(),
          m: `Published public Life at TNCTY showcase (${snap.reviewSummary.count} reviews, ${snap.openBeds} open beds)`,
          actor: 'Administrator',
          cat: 'System',
        });
      };

      if (cloudLinked) {
        await publishPublicShowcase(snap);
      }
      if (updateStateAndSync) {
        await updateStateAndSync(mutate);
      } else {
        updateState(mutate);
      }
      if (!silent) {
        notify(
          cloudLinked
            ? 'Public Life at TNCTY showcase published live.'
            : 'Showcase saved locally on this device. Connect Google Admin Sync to publish live.',
          cloudLinked ? 'success' : 'info'
        );
      }
    } catch (err) {
      if (!silent) {
        notify(err instanceof Error ? err.message : 'Could not publish showcase.', 'error');
      }
    } finally {
      setPublishing(false);
    }
  };

  const syncHiddenDefaults = async (nextHiddenIds: string[]) => {
    const clean = Array.from(new Set(nextHiddenIds));
    setHiddenDefaultSlideIds(clean);
    updateState((d) => {
      d.showcase = buildShowcaseSnapshotFromState(d, {
        headline,
        subheadline,
        contactWa,
        referralEnabled,
        referralPriorityEnabled,
        referralRewardText,
        services,
        hiddenReviewIds,
        hiddenDefaultSlideIds: clean,
        showReviewsSection,
        hiddenRatingMetrics,
        excludedReviewIds,
      });
    });
    if (cloudLinked) {
      await persistSnapshot({ hiddenDefaultSlideIds: clean }, true);
    }
  };

  const applyRatingSettings = (next: {
    showReviewsSection?: boolean;
    hiddenRatingMetrics?: ShowcaseRatingMetricKey[];
    excludedReviewIds?: string[];
  }) => {
    const nextShow = next.showReviewsSection ?? showReviewsSection;
    const nextHiddenMetrics = next.hiddenRatingMetrics ?? hiddenRatingMetrics;
    const nextExcluded = next.excludedReviewIds ?? excludedReviewIds;
    setShowReviewsSection(nextShow);
    setHiddenRatingMetrics(nextHiddenMetrics);
    setExcludedReviewIds(nextExcluded);
    updateState((d) => {
      d.showcase = buildShowcaseSnapshotFromState(d, {
        headline,
        subheadline,
        contactWa,
        referralEnabled,
        referralPriorityEnabled,
        referralRewardText,
        services,
        hiddenReviewIds,
        hiddenDefaultSlideIds,
        showReviewsSection: nextShow,
        hiddenRatingMetrics: nextHiddenMetrics,
        excludedReviewIds: nextExcluded,
      });
    });
  };

  const liveReviewPreview = useMemo(
    () =>
      computeReviewSummary(state.serviceReviews || [], {
        hiddenMetrics: hiddenRatingMetrics,
        excludedReviewIds,
      }),
    [state.serviceReviews, hiddenRatingMetrics, excludedReviewIds]
  );

  const allServiceReviews = useMemo(
    () =>
      [...(state.serviceReviews || [])].sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      ),
    [state.serviceReviews]
  );

  const persistSingleSlide = async (slide: ShowcaseSlide): Promise<ShowcaseSlide> => {
    if (!cloudLinked) return slide;
    const isRemoteOrData =
      slide.image.startsWith('https://') || slide.image.startsWith('data:image/');
    const preparedImage = isRemoteOrData
      ? slide.image
      : await compressShowcaseImageFromUrl(slide.image);
    return await savePublicSlide({ ...slide, image: preparedImage });
  };

  const openAddSlide = () => {
    setEditingSlide(null);
    setSlideImage('');
    setSlideUrlDraft('');
    setSlideTitle('');
    setSlideSubtitle('');
    setSlideTag('');
    setSlideActive(true);
    setSlideModalOpen(true);
  };

  const openEditSlide = (slide: ShowcaseSlide) => {
    setEditingSlide(slide);
    setSlideImage(slide.image);
    setSlideUrlDraft(slide.image.startsWith('https://') ? slide.image : '');
    setSlideTitle(slide.title || '');
    setSlideSubtitle(slide.subtitle || '');
    setSlideTag(slide.tag || '');
    setSlideActive(slide.active);
    setSlideModalOpen(true);
  };

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setBusy(true);
    try {
      const added: ShowcaseSlide[] = [];
      let failed = 0;
      for (const file of files) {
        try {
          const compressed = await compressShowcaseImage(file);
          const slide: ShowcaseSlide = {
            id: `ssl_${uid()}`,
            image: compressed,
            title: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 80),
            tag: 'Residence',
            active: true,
            order: sortedSlides.length + added.length,
            updatedAt: new Date().toISOString(),
          };
          if (cloudLinked) {
            added.push(await savePublicSlide(slide));
          } else {
            added.push(slide);
          }
        } catch {
          failed++;
        }
      }
      if (added.length > 0) {
        const nextCustom = [...cloudSlides, ...added];
        setCloudSlides(nextCustom);
        updateState((d) => {
          d.publicSlides = nextCustom;
        });
        notify(
          `Uploaded ${added.length} showcase ${added.length === 1 ? 'photo' : 'photos'}${failed > 0 ? ` (${failed} skipped)` : ''}.`,
          'success'
        );
      } else {
        notify('Could not process selected photo(s). Use JPG, PNG, or WebP.', 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSingleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const compressed = await compressShowcaseImage(file);
      setSlideImage(compressed);
      setSlideUrlDraft('');
      notify('Photo compressed and ready to save.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not compress photo.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveSlideForm = async () => {
    const finalImg = slideImage.trim() || slideUrlDraft.trim();
    if (!isSafeShowcaseImageUrl(finalImg)) {
      notify('Upload a photo or paste a valid https:// image link.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload: ShowcaseSlide = {
        id: editingSlide?.id || `ssl_${uid()}`,
        image: finalImg,
        ...(slideTitle.trim() ? { title: slideTitle.trim().slice(0, 120) } : {}),
        ...(slideSubtitle.trim() ? { subtitle: slideSubtitle.trim().slice(0, 260) } : {}),
        ...(slideTag.trim() ? { tag: slideTag.trim().slice(0, 60) } : {}),
        active: slideActive,
        order: editingSlide ? editingSlide.order : sortedSlides.length,
        updatedAt: new Date().toISOString(),
      };
      const saved = await persistSingleSlide(payload);
      const existsInCustom = cloudSlides.some((s) => s.id === saved.id);
      const nextCustom = existsInCustom
        ? cloudSlides.map((s) => (s.id === saved.id ? saved : s))
        : [...cloudSlides, saved];
      setCloudSlides(nextCustom);
      updateState((d) => {
        d.publicSlides = nextCustom;
      });
      if (isBuiltInShowcaseSlideId(saved.id)) {
        const nextHidden = saved.active
          ? hiddenDefaultSlideIds.filter((id) => id !== saved.id)
          : Array.from(new Set([...hiddenDefaultSlideIds, saved.id]));
        await syncHiddenDefaults(nextHidden);
      }
      setSlideModalOpen(false);
      notify(editingSlide ? 'Showcase slide updated.' : 'Showcase slide added.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save slide.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const moveSlide = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= sortedSlides.length) return;
    setBusy(true);
    try {
      const copy = [...sortedSlides];
      const [item] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, item);
      const reordered = copy.map((s, i) => ({
        ...s,
        order: i,
        updatedAt: new Date().toISOString(),
      }));
      const persistedMap = new Map(cloudSlides.map((s) => [s.id, s]));
      for (const s of reordered) {
        if (persistedMap.has(s.id)) {
          const nextItem = { ...s };
          persistedMap.set(s.id, nextItem);
          if (cloudLinked) {
            await persistSingleSlide(nextItem).catch(() => {});
          }
        } else if (s.id === reordered[idx].id || s.id === reordered[targetIdx].id) {
          const saved = await persistSingleSlide(s);
          persistedMap.set(saved.id, saved);
        }
      }
      const nextCustom = Array.from(persistedMap.values());
      setCloudSlides(nextCustom);
      updateState((d) => {
        d.publicSlides = nextCustom;
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not reorder slides.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleSlideActive = async (slide: ShowcaseSlide) => {
    setBusy(true);
    try {
      const updated: ShowcaseSlide = {
        ...slide,
        active: !slide.active,
        updatedAt: new Date().toISOString(),
      };
      const saved = await persistSingleSlide(updated);
      const existsInCustom = cloudSlides.some((s) => s.id === saved.id);
      const nextCustom = existsInCustom
        ? cloudSlides.map((s) => (s.id === saved.id ? saved : s))
        : [...cloudSlides, saved];
      setCloudSlides(nextCustom);
      updateState((d) => {
        d.publicSlides = nextCustom;
      });
      if (isBuiltInShowcaseSlideId(saved.id)) {
        const nextHidden = saved.active
          ? hiddenDefaultSlideIds.filter((id) => id !== saved.id)
          : Array.from(new Set([...hiddenDefaultSlideIds, saved.id]));
        await syncHiddenDefaults(nextHidden);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update slide visibility.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeSlide = async (slideId: string) => {
    const isBuiltIn = isBuiltInShowcaseSlideId(slideId);
    const existedInCustom = cloudSlides.some((s) => s.id === slideId);
    const nextCustom = cloudSlides.filter((s) => s.id !== slideId);
    setCloudSlides(nextCustom);
    updateState((d) => {
      d.publicSlides = nextCustom;
    });
    if (cloudLinked && existedInCustom) {
      await deletePublicSlide(slideId).catch(() => {});
    }
    if (isBuiltIn) {
      await syncHiddenDefaults([...hiddenDefaultSlideIds, slideId]);
    }
    notify(
      isBuiltIn
        ? 'Built-in photo removed. You can restore built-in photos anytime.'
        : 'Slide removed from public showcase.',
      'info'
    );
  };

  const removeAllBuiltInSlides = async () => {
    setBusy(true);
    try {
      const builtInCustomIds = cloudSlides
        .filter((s) => isBuiltInShowcaseSlideId(s.id))
        .map((s) => s.id);
      const nextCustom = cloudSlides.filter((s) => !isBuiltInShowcaseSlideId(s.id));
      setCloudSlides(nextCustom);
      updateState((d) => {
        d.publicSlides = nextCustom;
      });
      if (cloudLinked && builtInCustomIds.length > 0) {
        await Promise.all(
          builtInCustomIds.map((id) => deletePublicSlide(id).catch(() => {}))
        );
      }
      await syncHiddenDefaults(DEFAULT_SHOWCASE_SLIDE_IDS);
      notify('Removed all built-in placeholder photos.', 'info');
    } finally {
      setBusy(false);
    }
  };

  const restoreBuiltInSlides = async () => {
    setBusy(true);
    try {
      await syncHiddenDefaults([]);
      notify('Built-in placeholder photos restored.', 'success');
    } finally {
      setBusy(false);
    }
  };

  // Service editing
  const openServiceModal = (srv?: ShowcaseServiceItem) => {
    setEditingService(srv || null);
    setSrvTitle(srv?.title || '');
    setSrvDetail(srv?.detail || '');
    setSrvDesc(srv?.description || '');
    setSrvFeatured(Boolean(srv?.featured));
    setServiceModalOpen(true);
  };

  const saveService = () => {
    if (!srvTitle.trim() || !srvDesc.trim()) {
      notify('Enter both a service title and short description.', 'error');
      return;
    }
    const item: ShowcaseServiceItem = {
      id: editingService?.id || `srv_${uid()}`,
      title: srvTitle.trim().slice(0, 90),
      description: srvDesc.trim().slice(0, 260),
      ...(srvDetail.trim() ? { detail: srvDetail.trim().slice(0, 60) } : {}),
      ...(srvFeatured ? { featured: true } : {}),
    };
    const next = editingService
      ? services.map((s) => (s.id === item.id ? item : s))
      : [...services, item].slice(0, 12);
    setServices(next);
    setServiceModalOpen(false);
    notify('Service updated. Click Publish Showcase to make changes live.', 'info');
  };

  const handleBookingStatus = async (
    bk: PublicBookingInquiry,
    st: PublicBookingInquiry['st']
  ) => {
    const updated = { ...bk, st };
    setBookings((prev) => prev.map((x) => (x.id === bk.id ? updated : x)));
    updateState((d) => {
      d.publicBookings = (d.publicBookings || []).map((x) => (x.id === bk.id ? updated : x));
    });
    if (cloudLinked) {
      await updatePublicBooking(updated).catch(() => {});
    }
  };

  const handleDeleteBooking = async (id: string) => {
    setBookings((prev) => prev.filter((x) => x.id !== id));
    updateState((d) => {
      d.publicBookings = (d.publicBookings || []).filter((x) => x.id !== id);
    });
    if (cloudLinked) {
      await deletePublicBooking(id).catch(() => {});
    }
    notify('Booking inquiry deleted.', 'info');
  };

  const togglePriorityBadge = (res: Resident) => {
    const nextBadge = !res.referralPriorityBadge;
    const mutate = (d: HostelState) => {
      const target = d.students.find((s) => s.id === res.id);
      if (target) {
        target.referralPriorityBadge = nextBadge;
        if (nextBadge && !target.referralRewardNote) {
          target.referralRewardNote = referralRewardText.trim() || DEFAULT_REFERRAL_REWARD_TEXT;
        }
        d.log.push({
          t: new Date().toISOString(),
          m: `${nextBadge ? 'Granted' : 'Removed'} Priority Room Selection badge for ${target.name}`,
          actor: 'Administrator',
          cat: 'Resident',
        });
      }
    };
    if (updateStateAndSync) {
      void updateStateAndSync(mutate);
    } else {
      updateState(mutate);
    }
    notify(
      nextBadge
        ? `Priority room badge granted to ${res.preferredName || res.name}.`
        : `Priority room badge removed from ${res.preferredName || res.name}.`,
      'success'
    );
  };

  const activeResidents = useMemo(
    () => (state.students || []).filter((s) => !s.former),
    [state.students]
  );

  const referralStatsByCode = useMemo(() => {
    const inquiries = new Map<string, number>();
    const admitted = new Map<string, number>();
    bookings.forEach((b) => {
      const code = (b.referralCode || '').trim().toUpperCase();
      if (code) inquiries.set(code, (inquiries.get(code) || 0) + 1);
    });
    (state.apps || []).forEach((a) => {
      const code = (a.referralCode || '').trim().toUpperCase();
      if (code) inquiries.set(code, (inquiries.get(code) || 0) + 1);
    });
    (state.students || []).forEach((s) => {
      const code = (s.referredByCode || '').trim().toUpperCase();
      if (code) admitted.set(code, (admitted.get(code) || 0) + 1);
    });
    return { inquiries, admitted };
  }, [bookings, state.apps, state.students]);

  const copyReferralLink = async (res: Resident) => {
    const code = getResidentReferralCode(res);
    const url = buildReferralUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSid(res.id);
      notify(`Copied referral link for ${res.preferredName || res.name}.`, 'success');
      window.setTimeout(() => setCopiedSid(null), 1800);
    } catch {
      notify('Could not copy automatically.', 'info');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Showcase manager sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]"
        >
          {(
            [
              { id: 'showcase', label: 'Slideshow & Services' },
              {
                id: 'bookings',
                label: newBookingsCount > 0 ? `Bookings (${newBookingsCount})` : 'Bookings & Waitlist',
              },
              { id: 'referrals', label: 'Referrals' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={subTab === t.id}
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] font-semibold shadow-sm'
                  : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {cloudLinked && (
            <Button variant="secondary" size="sm" onClick={() => void loadCloudData()} disabled={loadingCloud}>
              <RefreshCw className={`w-3.5 h-3.5 ${loadingCloud ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onPreviewShowcase}>
            <ExternalLink className="w-3.5 h-3.5" />
            Preview Live Page
          </Button>
          <Button variant="primary" size="sm" onClick={() => void persistSnapshot()} disabled={publishing}>
            {publishing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            {publishing ? 'Publishing...' : 'Publish Showcase'}
          </Button>
        </div>
      </div>

      {/* ---------- TAB 1: SLIDESHOW & SERVICES ---------- */}
      {subTab === 'showcase' && (
        <div className="space-y-6">
          {/* Slideshow Gallery Manager */}
          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
                  Public Hostel Slideshow
                </h3>
                <p className="text-xs text-[var(--ui-muted)] mt-0.5">
                  {sortedSlides.length === 0
                    ? 'No photos currently active. Upload real hostel photos or restore the built-in placeholders.'
                    : `${sortedSlides.filter((s) => s.active).length} active · ${sortedSlides.length} total${
                        visibleBuiltInSlides.length > 0
                          ? ` (${visibleBuiltInSlides.length} built-in — edit, replace, or delete any)`
                          : ''
                      }`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {removedBuiltInCount > 0 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void restoreBuiltInSlides()}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restore built-in ({removedBuiltInCount})
                  </Button>
                )}
                {visibleBuiltInSlides.length > 0 && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy}
                    onClick={() => void removeAllBuiltInSlides()}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-[#B84B46]" />
                    Remove built-in
                  </Button>
                )}
                <input
                  ref={quickUploadRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleQuickUpload}
                  className="hidden"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => quickUploadRef.current?.click()}
                >
                  <Upload className="w-3.5 h-3.5" />
                  {busy ? 'Uploading...' : 'Quick upload'}
                </Button>
                <Button variant="primary" size="sm" onClick={openAddSlide}>
                  <Plus className="w-3.5 h-3.5" />
                  Add slide
                </Button>
              </div>
            </div>

            {sortedSlides.length === 0 ? (
              <EmptyState
                title="No showcase photos yet"
                description="Upload real photos of your hostel to showcase rooms and facilities, or restore the built-in sample photos."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => quickUploadRef.current?.click()}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload hostel photos
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void restoreBuiltInSlides()}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore built-in photos
                    </Button>
                  </div>
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {sortedSlides.map((s, idx) => {
                  const isBuiltIn = isBuiltInShowcaseSlideId(s.id);
                  const isCustomized = cloudSlides.some((c) => c.id === s.id);
                  return (
                    <div
                      key={s.id}
                      className={`rounded-xl overflow-hidden border bg-[var(--ui-surface-subtle)] transition-opacity ${
                        s.active ? 'border-[var(--ui-border)]' : 'border-[var(--ui-border)] opacity-60'
                      }`}
                    >
                      <div className="aspect-[16/10] overflow-hidden bg-[#0E2F2D]">
                        <img
                          src={s.image}
                          alt={s.title || 'Showcase photo'}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-3.5 space-y-2.5">
                        <div>
                          <div className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                            Slide {idx + 1}
                            {isBuiltIn ? (isCustomized ? ' · Built-in (edited)' : ' · Built-in') : ''}
                            {s.tag ? ` · ${s.tag}` : ''}
                            {!s.active ? ' · Hidden' : ''}
                          </div>
                          <div className="text-xs font-semibold text-[var(--ui-heading)] truncate mt-0.5">
                            {s.title || 'Untitled photo'}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-1 pt-2 border-t border-[var(--ui-border)]">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void moveSlide(idx, -1)}
                              disabled={idx === 0 || busy}
                              aria-label="Move slide earlier"
                              className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void moveSlide(idx, 1)}
                              disabled={idx === sortedSlides.length - 1 || busy}
                              aria-label="Move slide later"
                              className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleSlideActive(s)}
                              disabled={busy}
                              aria-label={s.active ? 'Hide slide' : 'Show slide'}
                              className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface)] disabled:opacity-30 cursor-pointer"
                            >
                              {s.active ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditSlide(s)}
                              disabled={busy}
                              aria-label="Edit slide"
                              className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface)] disabled:opacity-30 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void removeSlide(s.id)}
                              disabled={busy}
                              aria-label="Delete slide"
                              className="p-1.5 rounded-lg text-[#B84B46] hover:bg-[#FAE9E8] dark:hover:bg-[#3B1E1D] disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Headline & Contact */}
          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
              Headline &amp; Inquiry Contact
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Default showcase headline">
                <input
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  maxLength={160}
                  className={inputCls}
                />
              </Field>
              <Field label="Public WhatsApp inquiry phone (optional)">
                <input
                  value={contactWa}
                  onChange={(e) => setContactWa(e.target.value)}
                  placeholder="e.g. 0991234567"
                  maxLength={32}
                  className={inputCls}
                />
              </Field>
            </div>
            <Field label="Supporting intro text">
              <textarea
                rows={2}
                value={subheadline}
                onChange={(e) => setSubheadline(e.target.value)}
                maxLength={320}
                className={inputCls}
              />
            </Field>
          </section>

          {/* TNCTY Services Manager */}
          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
                  TNCTY Services Section
                </h3>
                <p className="text-xs text-[var(--ui-muted)]">
                  Customize the services shown publicly to prospective students and parents.
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => openServiceModal()}>
                <Plus className="w-3.5 h-3.5" />
                Add service
              </Button>
            </div>

            <div className="divide-y divide-[var(--ui-border)]">
              {services.map((srv, idx) => (
                <div key={srv.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-sm font-semibold text-[var(--ui-heading)]">
                      {String(idx + 1).padStart(2, '0')}. {srv.title}
                      {srv.detail && (
                        <span className="ml-2 text-xs font-normal text-[var(--ui-muted)]">
                          · {srv.detail}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--ui-muted)] leading-relaxed">{srv.description}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => openServiceModal(srv)}>
                      Edit
                    </Button>
                    <button
                      type="button"
                      onClick={() => setServices((prev) => prev.filter((x) => x.id !== srv.id))}
                      aria-label={`Remove ${srv.title}`}
                      className="p-2 rounded-lg text-[#B84B46] hover:bg-[#FAE9E8] dark:hover:bg-[#3B1E1D] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Public Review Ratings Customizer */}
          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
                  Public Review Ratings
                </h3>
                <p className="text-xs text-[var(--ui-muted)] mt-0.5">
                  Hide individual rating categories (for example, Power &amp; Water if backup power is not installed yet), exclude specific reviews, or hide the ratings section entirely. Click Publish Showcase to update the live page.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-heading)] cursor-pointer shrink-0 pt-0.5">
                <input
                  type="checkbox"
                  checked={showReviewsSection}
                  onChange={(e) => applyRatingSettings({ showReviewsSection: e.target.checked })}
                />
                Show ratings section publicly
              </label>
            </div>

            {showReviewsSection && (
              <>
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="text-xs font-semibold text-[var(--ui-heading)]">
                      Rating categories shown publicly
                    </div>
                    <div className="text-xs text-[var(--ui-muted)] tabular-nums">
                      {liveReviewPreview.count > 0
                        ? `Preview overall: ${liveReviewPreview.overallAvg.toFixed(1)} / 5 from ${liveReviewPreview.count} included ${liveReviewPreview.count === 1 ? 'review' : 'reviews'}`
                        : 'No included reviews yet'}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {SHOWCASE_RATING_METRICS.map((metric) => {
                      const isHidden = hiddenRatingMetrics.includes(metric.key);
                      const score = liveReviewPreview[metric.key] || 0;
                      return (
                        <div
                          key={metric.key}
                          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 transition-opacity ${
                            isHidden
                              ? 'border-[var(--ui-border)] bg-[var(--ui-surface-subtle)]/50 opacity-60'
                              : 'border-[var(--ui-border)] bg-[var(--ui-surface-subtle)]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-medium truncate ${
                                isHidden
                                  ? 'line-through text-[var(--ui-muted)]'
                                  : 'text-[var(--ui-heading)]'
                              }`}
                            >
                              {metric.label}
                            </div>
                            <div className="text-[11px] font-mono text-[var(--ui-muted)] tabular-nums">
                              {liveReviewPreview.count > 0 ? `${score.toFixed(1)} / 5` : 'No data yet'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = isHidden
                                ? hiddenRatingMetrics.filter((k) => k !== metric.key)
                                : [...hiddenRatingMetrics, metric.key];
                              applyRatingSettings({ hiddenRatingMetrics: next });
                            }}
                            aria-label={isHidden ? `Show ${metric.label} rating` : `Hide ${metric.label} rating`}
                            className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface)] shrink-0 cursor-pointer"
                          >
                            {isHidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {allServiceReviews.length > 0 && (
                  <div className="space-y-2.5 pt-3 border-t border-[var(--ui-border)]">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="text-xs font-semibold text-[var(--ui-heading)]">
                        Submitted reviews included in public score
                      </div>
                      <div className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                        {allServiceReviews.length - excludedReviewIds.filter((id) => allServiceReviews.some((r) => r.id === id)).length} of {allServiceReviews.length} included
                      </div>
                    </div>
                    <div className="divide-y divide-[var(--ui-border)] max-h-64 overflow-y-auto pr-1">
                      {allServiceReviews.map((r) => {
                        const excluded = excludedReviewIds.includes(r.id);
                        return (
                          <div key={r.id} className="py-2.5 flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <div
                                className={`text-xs font-medium tabular-nums ${
                                  excluded
                                    ? 'text-[var(--ui-muted)] line-through'
                                    : 'text-[var(--ui-heading)]'
                                }`}
                              >
                                {r.isAnonymous ? 'Anonymous Resident' : r.residentName} · {r.overallScore.toFixed(1)} / 5
                                {r.semesterLabel ? ` · ${r.semesterLabel}` : ''}
                              </div>
                              {(r.highlightText || r.improvementSuggestions) && (
                                <p className="text-xs text-[var(--ui-muted)] truncate">
                                  {r.highlightText || r.improvementSuggestions}
                                </p>
                              )}
                            </div>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                const next = excluded
                                  ? excludedReviewIds.filter((id) => id !== r.id)
                                  : [...excludedReviewIds, r.id];
                                applyRatingSettings({ excludedReviewIds: next });
                              }}
                            >
                              {excluded ? 'Include' : 'Exclude'}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Positive Review Highlights Curation */}
          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 sm:p-6 space-y-3">
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
                Featured Resident Highlights
              </h3>
              <p className="text-xs text-[var(--ui-muted)]">
                High-scoring highlights (4.0+ stars) appear on the public page without email addresses or room numbers. Toggle off any quote you prefer to keep internal.
              </p>
            </div>
            {eligibleReviews.length === 0 ? (
              <p className="text-xs text-[var(--ui-muted)] py-3">
                No 4+ star resident highlights submitted yet. Verified highlights will appear here automatically from the Yearly Service Review.
              </p>
            ) : (
              <div className="divide-y divide-[var(--ui-border)]">
                {eligibleReviews.map((r) => {
                  const hidden = hiddenReviewIds.includes(r.id);
                  return (
                    <div key={r.id} className="py-3 flex items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <p className={`text-sm ${hidden ? 'text-[var(--ui-muted)] line-through' : 'text-[var(--ui-ink)]'}`}>
                          &ldquo;{r.highlightText}&rdquo;
                        </p>
                        <div className="text-xs text-[var(--ui-muted)] tabular-nums">
                          {r.isAnonymous ? 'Anonymous Resident' : r.residentName} · {r.overallScore.toFixed(1)} / 5
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          setHiddenReviewIds((prev) =>
                            prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                          )
                        }
                      >
                        {hidden ? 'Show' : 'Hide'}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ---------- TAB 2: BOOKINGS & WAITLIST ---------- */}
      {subTab === 'bookings' && (
        <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] overflow-hidden">
          {bookings.length === 0 ? (
            <EmptyState
              title="No public inquiries yet"
              description="Bookings and waitlist requests submitted from the Life at TNCTY showcase will appear here automatically."
            />
          ) : (
            <div className="divide-y divide-[var(--ui-border)]">
              {bookings.map((bk) => {
                const referrer = bk.referralCode
                  ? findReferrerByCode(state.students, bk.referralCode)
                  : undefined;
                const replyUrl = waLink(
                  bk.phone,
                  state.cfg.cc || '265',
                  `Hello ${bk.name}, thank you for your ${bk.roomPref} inquiry at ${state.cfg.name}. Let's confirm room availability for you.`
                );
                return (
                  <div
                    key={bk.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-[var(--ui-heading)]">
                          {bk.name}
                        </span>
                        <span className="text-xs text-[var(--ui-muted)]">
                          · {bk.roomPref} · {bk.cat} · {bk.date}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--ui-muted)] font-mono">
                        {bk.phone}
                        {bk.email ? ` · ${bk.email}` : ''}
                        {bk.moveInTerm ? ` · Move-in: ${bk.moveInTerm}` : ''}
                      </div>
                      {bk.referralCode && (
                        <div className="text-xs text-[var(--ui-accent)] font-medium">
                          Referred via <span className="font-mono">{bk.referralCode}</span>
                          {referrer ? ` (${referrer.preferredName || referrer.name})` : ''}
                        </div>
                      )}
                      {bk.notes && (
                        <p className="text-xs text-[var(--ui-ink)] max-w-2xl pt-0.5">
                          {bk.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={bk.st}
                        onChange={(e) =>
                          void handleBookingStatus(bk, e.target.value as PublicBookingInquiry['st'])
                        }
                        className="rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-ink)] px-2.5 py-1.5 text-xs"
                      >
                        <option value="New">New</option>
                        <option value="Under Review">Under Review</option>
                        <option value="Approved">Approved</option>
                        <option value="Rejected">Rejected</option>
                        <option value="Admitted">Admitted</option>
                      </select>
                      <a
                        href={replyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#226B4C] hover:bg-[#1B573D] text-white text-xs font-medium px-3 py-1.5 transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                      {bk.st !== 'Admitted' && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => onAdmitFromBooking(bk, referrer)}
                        >
                          Admit
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteBooking(bk.id)}
                        aria-label={`Delete inquiry from ${bk.name}`}
                        className="p-1.5 rounded-lg text-[#B84B46] hover:bg-[#FAE9E8] dark:hover:bg-[#3B1E1D] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ---------- TAB 3: REFERRALS PROGRAMME ---------- */}
      {subTab === 'referrals' && (
        <div className="space-y-6">
          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 sm:p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
              Referral Programme Settings
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="flex items-start gap-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={referralEnabled}
                  onChange={(e) => setReferralEnabled(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--ui-border-strong)]"
                />
                <span>
                  <span className="font-medium text-[var(--ui-heading)] block">
                    Enable Refer a Friend links
                  </span>
                  <span className="text-xs text-[var(--ui-muted)]">
                    Residents share a personal showcase link via WhatsApp.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={referralPriorityEnabled}
                  onChange={(e) => setReferralPriorityEnabled(e.target.checked)}
                  className="mt-0.5 rounded border-[var(--ui-border-strong)]"
                />
                <span>
                  <span className="font-medium text-[var(--ui-heading)] block">
                    Auto-grant Priority Room Selection badge
                  </span>
                  <span className="text-xs text-[var(--ui-muted)]">
                    Unlocks on the referring resident&rsquo;s profile when their friend is admitted.
                  </span>
                </span>
              </label>
            </div>
            <Field label="Reward message displayed to residents">
              <input
                value={referralRewardText}
                onChange={(e) => setReferralRewardText(e.target.value)}
                maxLength={240}
                className={inputCls}
              />
            </Field>
            <div className="flex justify-end">
              <Button variant="primary" size="sm" onClick={() => void persistSnapshot()} disabled={publishing}>
                {publishing ? 'Saving...' : 'Save & Publish Settings'}
              </Button>
            </div>
          </section>

          <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] text-xs font-medium text-[var(--ui-muted)]">
                    <th className="py-3 px-4">Resident</th>
                    <th className="py-3 px-4">Referral code</th>
                    <th className="py-3 px-4 text-right">Inquiries</th>
                    <th className="py-3 px-4 text-right">Admitted</th>
                    <th className="py-3 px-4">Priority badge</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {activeResidents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-[var(--ui-muted)]">
                        No active residents yet.
                      </td>
                    </tr>
                  ) : (
                    activeResidents.map((res) => {
                      const code = getResidentReferralCode(res);
                      const inquiries = Math.max(
                        res.referredCount || 0,
                        referralStatsByCode.inquiries.get(code) || 0
                      );
                      const admitted = Math.max(
                        res.referralAdmittedCount || 0,
                        referralStatsByCode.admitted.get(code) || 0
                      );
                      return (
                        <tr key={res.id} className="hover:bg-[var(--ui-surface-subtle)]/60">
                          <td className="py-3 px-4 font-medium text-[var(--ui-heading)]">
                            {res.name}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-[var(--ui-ink)]">
                            {code}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                            {inquiries}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs tabular-nums font-semibold text-[var(--ui-heading)]">
                            {admitted}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            {res.referralPriorityBadge ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-[#8F7030] dark:text-[#F4C46B]">
                                <Award className="w-3.5 h-3.5" />
                                Priority Room
                              </span>
                            ) : (
                              <span className="text-[var(--ui-muted)]">Standard</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => void copyReferralLink(res)}
                              >
                                {copiedSid === res.id ? (
                                  <Check className="w-3.5 h-3.5 text-[#287B58]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                Link
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => togglePriorityBadge(res)}
                              >
                                {res.referralPriorityBadge ? 'Remove badge' : 'Grant badge'}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Add / Edit Slide Modal */}
      <Modal
        open={slideModalOpen}
        onClose={() => !busy && setSlideModalOpen(false)}
        title={editingSlide ? 'Edit showcase slide' : 'Add showcase slide'}
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          <input
            ref={singleFileRef}
            type="file"
            accept="image/*"
            onChange={handleSingleFile}
            className="hidden"
          />
          {slideImage && (
            <div className="aspect-[16/9] rounded-xl overflow-hidden bg-[#0E2F2D] border border-[var(--ui-border)]">
              <img
                src={slideImage}
                alt="Slide preview"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          )}
          {editingSlide && isBuiltInShowcaseSlideId(editingSlide.id) && (
            <p className="text-xs text-[var(--ui-muted)] rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3.5 py-2.5">
              This is a built-in placeholder photo. Replace it with a real photo of your hostel, update its caption, or delete it.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => singleFileRef.current?.click()}
            >
              <Upload className="w-3.5 h-3.5" />
              {busy ? 'Processing...' : slideImage ? 'Replace photo' : 'Upload photo'}
            </Button>
            <input
              value={slideUrlDraft}
              onChange={(e) => {
                setSlideUrlDraft(e.target.value);
                if (e.target.value.startsWith('https://')) setSlideImage(e.target.value);
              }}
              placeholder="Or paste https:// image URL"
              className={`${inputCls} flex-1 min-w-[200px]`}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Tag (e.g. Study Lounge)">
              <input
                value={slideTag}
                onChange={(e) => setSlideTag(e.target.value)}
                maxLength={60}
                className={inputCls}
              />
            </Field>
            <Field label="Headline (optional)">
              <input
                value={slideTitle}
                onChange={(e) => setSlideTitle(e.target.value)}
                maxLength={120}
                className={inputCls}
              />
            </Field>
          </div>
          <Field label="Caption / subtitle (optional)">
            <textarea
              rows={2}
              value={slideSubtitle}
              onChange={(e) => setSlideSubtitle(e.target.value)}
              maxLength={260}
              className={inputCls}
            />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[var(--ui-ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={slideActive}
              onChange={(e) => setSlideActive(e.target.checked)}
            />
            Visible in public showcase slideshow
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--ui-border)]">
            {editingSlide ? (
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  const id = editingSlide.id;
                  setSlideModalOpen(false);
                  await removeSlide(id);
                }}
              >
                <Trash2 className="w-3.5 h-3.5 text-[#B84B46]" />
                Delete slide
              </Button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setSlideModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => void saveSlideForm()} disabled={busy}>
                Save slide
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Add / Edit Service Modal */}
      <Modal
        open={serviceModalOpen}
        onClose={() => setServiceModalOpen(false)}
        title={editingService ? 'Edit service' : 'Add TNCTY service'}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <Field label="Service title *">
            <input
              value={srvTitle}
              onChange={(e) => setSrvTitle(e.target.value)}
              maxLength={90}
              placeholder="e.g. High-Speed Campus WiFi"
              className={inputCls}
            />
          </Field>
          <Field label="Short detail (e.g. Included in rent)">
            <input
              value={srvDetail}
              onChange={(e) => setSrvDetail(e.target.value)}
              maxLength={60}
              className={inputCls}
            />
          </Field>
          <Field label="Description *">
            <textarea
              rows={3}
              value={srvDesc}
              onChange={(e) => setSrvDesc(e.target.value)}
              maxLength={260}
              className={inputCls}
            />
          </Field>
          <label className="flex items-center gap-2 text-xs text-[var(--ui-ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={srvFeatured}
              onChange={(e) => setSrvFeatured(e.target.checked)}
            />
            Feature as a highlighted service
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--ui-border)]">
            <Button variant="secondary" onClick={() => setServiceModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={saveService}>
              Save service
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

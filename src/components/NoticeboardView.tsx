import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Car,
  CheckCircle2,
  Clock,
  Edit3,
  EyeOff,
  ImagePlus,
  Loader2,
  MapPin,
  MessageCircle,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X,
  XCircle,
  AlertCircle,
} from 'lucide-react';
import { fmtMoney, today, uid, waLink } from '../lib/constants';
import {
  compressNoticeboardImage,
  createCloudNoticeboardPost,
  deleteCloudNoticeboardPost,
  fetchNoticeboardPosts,
  isSafeNoticeboardPhoto,
  sanitizeNoticeboardPost,
  updateCloudNoticeboardPost,
} from '../lib/noticeboard';
import type {
  HostelState,
  NoticeboardCategory,
  NoticeboardModerationStatus,
  NoticeboardPost,
  Resident,
  SyncOutcome,
} from '../types';
import { Button, EmptyState, Field, Modal, inputCls } from './ui';

interface NoticeboardViewProps {
  role: 'admin' | 'resident';
  state: HostelState;
  resident?: Resident;
  cloudLinked: boolean;
  cloudUid?: string | null;
  sampleMode?: boolean;
  updateState: (fn: (draft: HostelState) => void) => boolean;
  updateStateAndSync?: (fn: (draft: HostelState) => void) => Promise<SyncOutcome>;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onPendingCountChange?: (count: number) => void;
}

const CATEGORIES: Array<'ALL' | NoticeboardCategory> = [
  'ALL',
  'Study Group',
  'Rideshare',
  'For Sale',
  'Lost & Found',
];

const categoryIcon = (cat: NoticeboardCategory) => {
  if (cat === 'Study Group') return <BookOpen className="w-3.5 h-3.5 shrink-0" />;
  if (cat === 'Rideshare') return <Car className="w-3.5 h-3.5 shrink-0" />;
  if (cat === 'For Sale') return <ShoppingBag className="w-3.5 h-3.5 shrink-0" />;
  return <AlertCircle className="w-3.5 h-3.5 shrink-0" />;
};

const resolvedLabel = (post: NoticeboardPost): string => {
  if (post.category === 'For Sale') return 'Sold';
  if (post.category === 'Rideshare') return 'Full';
  if (post.category === 'Lost & Found') {
    return post.lostFoundKind === 'Lost' ? 'Found' : 'Returned';
  }
  return 'Closed';
};

export const NoticeboardView: React.FC<NoticeboardViewProps> = ({
  role,
  state,
  resident,
  cloudLinked,
  cloudUid = null,
  sampleMode = false,
  updateState,
  notify,
  onPendingCountChange,
}) => {
  const cur = state.cfg.cur || 'MK';
  const [viewMode, setViewMode] = useState<'board' | 'mine' | 'queue' | 'all'>(
    'board'
  );
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | NoticeboardCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showResolved, setShowResolved] = useState(false);

  const [remotePosts, setRemotePosts] = useState<NoticeboardPost[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Compose / Edit Modal
  const [composeOpen, setComposeOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<NoticeboardPost | null>(null);
  const [fCategory, setFCategory] = useState<NoticeboardCategory>('Study Group');
  const [fLostFoundKind, setFLostFoundKind] = useState<'Lost' | 'Found'>('Lost');
  const [fTitle, setFTitle] = useState('');
  const [fBody, setFBody] = useState('');
  const [fPrice, setFPrice] = useState('');
  const [fEventDate, setFEventDate] = useState(today());
  const [fEventTime, setFEventTime] = useState('');
  const [fLocation, setFLocation] = useState('');
  const [fContactNote, setFContactNote] = useState('');
  const [fShareWa, setFShareWa] = useState(false);
  const [fContactPhone, setFContactPhone] = useState('');
  const [fPhoto, setFPhoto] = useState('');
  const [fPinned, setFPinned] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Moderation reject / hide note modal
  const [modTarget, setModTarget] = useState<{
    post: NoticeboardPost;
    action: 'Rejected' | 'Hidden';
  } | null>(null);
  const [modNote, setModNote] = useState('');

  const useCloud = cloudLinked && !sampleMode;
  const currentUid = cloudUid || resident?.ownerUid || null;
  const room = resident ? state.rooms.find((r) => r.id === resident.room) : undefined;

  const posts = useMemo(() => {
    const source = useCloud && remotePosts !== null ? remotePosts : state.noticeboardPosts || [];
    return [...source].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });
  }, [useCloud, remotePosts, state.noticeboardPosts]);

  const loadPosts = useCallback(async () => {
    if (!useCloud) return;
    setLoading(true);
    try {
      const fetched = await fetchNoticeboardPosts({
        isAdmin: role === 'admin',
        ownerUid: currentUid,
      });
      setRemotePosts(fetched);
      updateState((d) => {
        d.noticeboardPosts = fetched;
      });
    } catch {
      notify('Could not refresh Noticeboard from cloud. Showing cached posts.', 'info');
    } finally {
      setLoading(false);
    }
  }, [useCloud, role, currentUid, updateState, notify]);

  useEffect(() => {
    if (useCloud) {
      void loadPosts();
    }
  }, [useCloud, loadPosts]);

  const pendingCount = useMemo(
    () => posts.filter((p) => p.status === 'Pending').length,
    [posts]
  );

  useEffect(() => {
    onPendingCountChange?.(pendingCount);
  }, [pendingCount, onPendingCountChange]);

  const isMyPost = useCallback(
    (p: NoticeboardPost): boolean => {
      if (role === 'admin') return p.authorRole === 'admin';
      if (currentUid && p.ownerUid && p.ownerUid === currentUid) return true;
      if (resident && p.authorSid && p.authorSid === resident.id) return true;
      return false;
    },
    [role, currentUid, resident]
  );

  const visiblePosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (role === 'admin') {
        if (viewMode === 'board' && p.status !== 'Approved') return false;
        if (viewMode === 'queue' && p.status !== 'Pending') return false;
      } else {
        if (viewMode === 'board') {
          if (p.status !== 'Approved') return false;
        } else {
          if (!isMyPost(p)) return false;
        }
      }

      if (!showResolved && viewMode === 'board' && p.resolved) return false;
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;

      if (q) {
        const hay = `${p.title} ${p.body} ${p.location || ''} ${p.authorName} ${p.category} ${p.lostFoundKind || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, role, viewMode, showResolved, categoryFilter, searchQuery, isMyPost]);

  const myPostsCount = useMemo(
    () => posts.filter((p) => isMyPost(p)).length,
    [posts, isMyPost]
  );

  const openNewPost = (presetCategory?: NoticeboardCategory) => {
    setEditingPost(null);
    setFCategory(presetCategory || (categoryFilter !== 'ALL' ? categoryFilter : 'Study Group'));
    setFLostFoundKind('Lost');
    setFTitle('');
    setFBody('');
    setFPrice('');
    setFEventDate(today());
    setFEventTime('');
    setFLocation('');
    setFContactNote(
      role === 'admin'
        ? 'Contact Hostel Management / Caretaker Desk.'
        : room
          ? `Find me at ${room.name}.`
          : ''
    );
    setFShareWa(false);
    setFContactPhone(role === 'resident' && resident?.phone ? resident.phone : '');
    setFPhoto('');
    setFPinned(false);
    setComposeOpen(true);
  };

  const openEditPost = (post: NoticeboardPost) => {
    setEditingPost(post);
    setFCategory(post.category);
    setFLostFoundKind(post.lostFoundKind || 'Lost');
    setFTitle(post.title);
    setFBody(post.body);
    setFPrice(post.price !== undefined && post.price > 0 ? String(post.price) : '');
    setFEventDate(post.eventDate || '');
    setFEventTime(post.eventTime || '');
    setFLocation(post.location || '');
    setFContactNote(post.contactNote || '');
    setFShareWa(Boolean(post.contactPhone));
    setFContactPhone(post.contactPhone || '');
    setFPhoto(post.photo || '');
    setFPinned(Boolean(post.pinned));
    setComposeOpen(true);
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoLoading(true);
    try {
      const compressed = await compressNoticeboardImage(file);
      setFPhoto(compressed);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not attach image.', 'error');
    } finally {
      setPhotoLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const syncLocalPosts = (updater: (list: NoticeboardPost[]) => NoticeboardPost[]) => {
    setRemotePosts((prev) => (prev !== null ? updater(prev) : null));
    updateState((d) => {
      d.noticeboardPosts = updater(d.noticeboardPosts || []);
    });
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = fTitle.trim().slice(0, 120);
    const cleanBody = fBody.trim().slice(0, 1200);
    if (!cleanTitle || !cleanBody) {
      notify('Enter both a title and description.', 'error');
      return;
    }

    const parsedPrice =
      fPrice.trim() !== '' && Number.isFinite(Number(fPrice)) && Number(fPrice) >= 0
        ? Number(fPrice)
        : fCategory === 'For Sale'
          ? 0
          : undefined;

    const nowIso = new Date().toISOString();
    const isAdmin = role === 'admin';
    const nextStatus: NoticeboardModerationStatus = isAdmin
      ? editingPost?.status || 'Approved'
      : 'Pending';

    setSaving(true);
    try {
      if (editingPost) {
        const cleanEdit = sanitizeNoticeboardPost({
          ...editingPost,
          category: fCategory,
          lostFoundKind: fCategory === 'Lost & Found' ? fLostFoundKind : undefined,
          title: cleanTitle,
          body: cleanBody,
          price: fCategory === 'For Sale' || fCategory === 'Rideshare' ? parsedPrice : undefined,
          currency: fCategory === 'For Sale' || fCategory === 'Rideshare' ? cur : undefined,
          eventDate:
            fCategory === 'Study Group' || fCategory === 'Rideshare' ? fEventDate.trim() || undefined : undefined,
          eventTime:
            fCategory === 'Study Group' || fCategory === 'Rideshare' ? fEventTime.trim() || undefined : undefined,
          location: fLocation.trim() || undefined,
          contactNote: fContactNote.trim() || undefined,
          contactPhone: fShareWa && fContactPhone.trim() ? fContactPhone.trim() : undefined,
          photo: fPhoto || undefined,
          pinned: isAdmin ? fPinned : Boolean(editingPost.pinned),
          status: nextStatus,
          ...(isAdmin ? {} : { moderationNote: undefined, moderatedBy: undefined, moderatedAt: undefined }),
          updatedAt: nowIso,
        });

        if (useCloud) {
          // Residents editing content return to Pending review cleanly
          const patchPayload: Partial<NoticeboardPost> = {
            category: cleanEdit.category,
            lostFoundKind: cleanEdit.lostFoundKind,
            title: cleanEdit.title,
            body: cleanEdit.body,
            price: cleanEdit.price,
            currency: cleanEdit.currency,
            eventDate: cleanEdit.eventDate,
            eventTime: cleanEdit.eventTime,
            location: cleanEdit.location,
            contactNote: cleanEdit.contactNote,
            contactPhone: cleanEdit.contactPhone,
            photo: cleanEdit.photo || '',
            status: nextStatus,
            pinned: cleanEdit.pinned,
          };
          await updateCloudNoticeboardPost(editingPost.id, patchPayload);
        }

        syncLocalPosts((list) => list.map((x) => (x.id === editingPost.id ? cleanEdit : x)));
        setComposeOpen(false);
        notify(
          isAdmin
            ? 'Post updated.'
            : 'Post updated and sent back for administrator review.',
          'success'
        );
        return;
      }

      const newPost = sanitizeNoticeboardPost({
        id: `nb_${Date.now()}_${uid()}`,
        category: fCategory,
        lostFoundKind: fCategory === 'Lost & Found' ? fLostFoundKind : undefined,
        title: cleanTitle,
        body: cleanBody,
        authorRole: isAdmin ? 'admin' : 'resident',
        authorName: isAdmin
          ? state.cfg.adminName || 'Hostel Management'
          : resident?.preferredName || resident?.name || 'Resident',
        authorSid: isAdmin ? undefined : resident?.id,
        authorRoom: isAdmin ? undefined : room?.name,
        ownerUid: currentUid || undefined,
        price: fCategory === 'For Sale' || fCategory === 'Rideshare' ? parsedPrice : undefined,
        currency: fCategory === 'For Sale' || fCategory === 'Rideshare' ? cur : undefined,
        eventDate:
          fCategory === 'Study Group' || fCategory === 'Rideshare' ? fEventDate.trim() || undefined : undefined,
        eventTime:
          fCategory === 'Study Group' || fCategory === 'Rideshare' ? fEventTime.trim() || undefined : undefined,
        location: fLocation.trim() || undefined,
        contactNote: fContactNote.trim() || undefined,
        contactPhone: fShareWa && fContactPhone.trim() ? fContactPhone.trim() : undefined,
        photo: fPhoto || undefined,
        status: isAdmin ? 'Approved' : 'Pending',
        resolved: false,
        pinned: isAdmin ? fPinned : false,
        ...(isAdmin
          ? {
              moderatedBy: state.cfg.adminName || 'Administrator',
              moderatedAt: nowIso,
            }
          : {}),
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      if (useCloud) {
        await createCloudNoticeboardPost(newPost);
      }

      syncLocalPosts((list) => [newPost, ...list]);
      setComposeOpen(false);
      if (!isAdmin) setViewMode('mine');
      notify(
        isAdmin
          ? 'Notice published to the community board.'
          : 'Post submitted! It will appear on the community board once approved by the administrator.',
        'success'
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Could not save post. Please try again.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleResolved = async (post: NoticeboardPost) => {
    const nextResolved = !post.resolved;
    setBusyId(post.id);
    try {
      if (useCloud) {
        await updateCloudNoticeboardPost(post.id, { resolved: nextResolved });
      }
      syncLocalPosts((list) =>
        list.map((x) =>
          x.id === post.id
            ? { ...x, resolved: nextResolved, updatedAt: new Date().toISOString() }
            : x
        )
      );
      notify(
        nextResolved ? `Marked as ${resolvedLabel(post)}.` : 'Post reopened as active.',
        'info'
      );
    } catch {
      notify('Could not update post status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleModerate = async (
    post: NoticeboardPost,
    status: NoticeboardModerationStatus,
    note?: string
  ) => {
    setBusyId(post.id);
    const nowIso = new Date().toISOString();
    const actor = state.cfg.adminName || 'Administrator';
    try {
      const patch: Partial<NoticeboardPost> = {
        status,
        moderatedBy: actor,
        moderatedAt: nowIso,
        ...(note && note.trim() ? { moderationNote: note.trim().slice(0, 300) } : {}),
      };
      if (useCloud) {
        await updateCloudNoticeboardPost(post.id, patch);
      }
      syncLocalPosts((list) =>
        list.map((x) => (x.id === post.id ? { ...x, ...patch, updatedAt: nowIso } : x))
      );
      setModTarget(null);
      setModNote('');
      notify(
        status === 'Approved'
          ? 'Post approved and published to the community board.'
          : status === 'Rejected'
            ? 'Post declined with feedback.'
            : 'Post hidden from the community board.',
        status === 'Approved' ? 'success' : 'info'
      );
    } catch {
      notify('Could not update moderation status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePin = async (post: NoticeboardPost) => {
    const nextPin = !post.pinned;
    setBusyId(post.id);
    try {
      if (useCloud) {
        await updateCloudNoticeboardPost(post.id, { pinned: nextPin });
      }
      syncLocalPosts((list) =>
        list.map((x) =>
          x.id === post.id ? { ...x, pinned: nextPin, updatedAt: new Date().toISOString() } : x
        )
      );
      notify(nextPin ? 'Post pinned to the top.' : 'Post unpinned.', 'info');
    } catch {
      notify('Could not update pin state.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (post: NoticeboardPost) => {
    setBusyId(post.id);
    try {
      if (useCloud) {
        await deleteCloudNoticeboardPost(post.id);
      }
      syncLocalPosts((list) => list.filter((x) => x.id !== post.id));
      notify('Post removed from the Noticeboard.', 'info');
    } catch {
      notify('Could not delete post.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 animate-view-in">
      {/* Admin pending queue alert bar */}
      {role === 'admin' && pendingCount > 0 && viewMode !== 'queue' && (
        <div className="rounded-xl border border-[#E6D5AE] dark:border-[#6E5322] bg-[#FCF7EC] dark:bg-[#3A2B12] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-[#7D5E23] dark:text-[#F4C46B]">
            <span className="font-semibold tabular-nums">{pendingCount}</span> resident post
            {pendingCount === 1 ? '' : 's'} waiting for moderation approval before appearing on the board.
          </div>
          <Button variant="gold" size="sm" onClick={() => setViewMode('queue')}>
            Review queue
          </Button>
        </div>
      )}

      {/* Primary View Tabs & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)]">
          <button
            type="button"
            onClick={() => setViewMode('board')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              viewMode === 'board'
                ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
            }`}
          >
            {role === 'admin' ? 'Published Board' : 'Community Board'} (
            {posts.filter((p) => p.status === 'Approved').length})
          </button>

          {role === 'resident' ? (
            <button
              type="button"
              onClick={() => setViewMode('mine')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                viewMode === 'mine'
                  ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                  : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
              }`}
            >
              My Posts ({myPostsCount})
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setViewMode('queue')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  viewMode === 'queue'
                    ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                    : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                }`}
              >
                Moderation Queue ({pendingCount})
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  viewMode === 'all'
                    ? 'bg-[var(--ui-surface)] text-[var(--ui-heading)] shadow-xs border border-[var(--ui-border)]'
                    : 'text-[var(--ui-muted)] hover:text-[var(--ui-heading)]'
                }`}
              >
                All Posts ({posts.length})
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {useCloud && (
            <Button variant="ghost" size="sm" onClick={() => void loadPosts()} disabled={loading}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => openNewPost()}>
            <Plus className="w-3.5 h-3.5" />
            New post
          </Button>
        </div>
      </div>

      {/* Category Filter Strip + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] border-[var(--ui-accent)]'
                    : 'bg-[var(--ui-surface)] text-[var(--ui-muted)] border-[var(--ui-border)] hover:text-[var(--ui-heading)]'
                }`}
              >
                {cat !== 'ALL' && categoryIcon(cat)}
                <span>{cat === 'ALL' ? 'All topics' : cat}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end min-w-[220px]">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-[var(--ui-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search posts..."
              className={`${inputCls} pl-8 py-1.5 text-xs`}
            />
          </div>
          {viewMode === 'board' && (
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--ui-muted)] cursor-pointer whitespace-nowrap">
              <input
                type="checkbox"
                checked={showResolved}
                onChange={(e) => setShowResolved(e.target.checked)}
                className="rounded border-[var(--ui-border)] accent-[var(--ui-accent)]"
              />
              Show closed
            </label>
          )}
        </div>
      </div>

      {/* Quiet info note for residents */}
      {role === 'resident' && (
        <div className="flex items-center gap-2 text-xs text-[var(--ui-muted)] px-0.5">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--ui-accent)] shrink-0" />
          <span>
            Moderated community board · New posts are reviewed by Hostel Management before going live. Phone numbers are only shared when you opt in.
          </span>
        </div>
      )}

      {/* Posts Grid */}
      {loading && posts.length === 0 ? (
        <div className="py-12 text-center text-sm text-[var(--ui-muted)] flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading noticeboard...
        </div>
      ) : visiblePosts.length === 0 ? (
        <EmptyState
          title={
            viewMode === 'queue'
              ? 'Moderation queue is clear'
              : viewMode === 'mine'
                ? 'You have not posted yet'
                : 'No matching notices yet'
          }
          description={
            viewMode === 'queue'
              ? 'All submitted resident posts have been reviewed.'
              : viewMode === 'mine'
                ? 'Share a study group meetup, rideshare, textbook for sale, or lost-and-found notice.'
                : 'Try changing the category filter or post the first update for fellow residents.'
          }
          action={
            viewMode !== 'queue' ? (
              <Button variant="primary" size="sm" onClick={() => openNewPost()}>
                <Plus className="w-3.5 h-3.5" /> Create first post
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {visiblePosts.map((post) => {
            const mine = isMyPost(post);
            const showPhoto = Boolean(post.photo && isSafeNoticeboardPhoto(post.photo));
            const statusText =
              post.status === 'Pending'
                ? 'Awaiting review'
                : post.status === 'Rejected'
                  ? 'Declined'
                  : post.status === 'Hidden'
                    ? 'Hidden'
                    : null;

            return (
              <article
                key={post.id}
                className={`bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl overflow-hidden flex flex-col ${
                  post.resolved ? 'opacity-80' : ''
                }`}
              >
                {showPhoto && (
                  <div className="aspect-[16/10] bg-[var(--ui-surface-subtle)] overflow-hidden border-b border-[var(--ui-border)]">
                    <img
                      src={post.photo}
                      alt={post.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="p-4 flex-1 flex flex-col gap-3">
                  {/* Unboxed zero-pill metadata line */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ui-muted)]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ui-accent)]">
                      {categoryIcon(post.category)}
                      <span>
                        {post.category === 'Lost & Found' && post.lostFoundKind
                          ? `${post.lostFoundKind} Item`
                          : post.category}
                      </span>
                      {post.pinned && (
                        <>
                          <span aria-hidden="true" className="text-[var(--ui-muted)]">·</span>
                          <span className="inline-flex items-center gap-0.5 text-[#8F7030] dark:text-[#D4B06A]">
                            <Pin className="w-3 h-3" /> Pinned
                          </span>
                        </>
                      )}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {post.resolved && (
                        <span className="font-semibold text-[#226B4C] dark:text-[#7AD3A8]">
                          {resolvedLabel(post)}
                        </span>
                      )}
                      {statusText && (
                        <span
                          className={
                            post.status === 'Pending'
                              ? 'font-semibold text-[#8F5B12] dark:text-[#F4C46B]'
                              : 'font-semibold text-[#A23B36] dark:text-[#F49B96]'
                          }
                        >
                          {statusText}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Title & Price */}
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display font-semibold text-sm text-[var(--ui-heading)] leading-snug">
                        {post.title}
                      </h3>
                      {(post.category === 'For Sale' ||
                        (post.category === 'Rideshare' && post.price !== undefined)) && (
                        <span className="font-mono font-bold text-xs text-[var(--ui-heading)] tabular-nums whitespace-nowrap shrink-0 pt-0.5">
                          {post.price && post.price > 0
                            ? fmtMoney(post.price, post.currency || cur)
                            : post.category === 'For Sale'
                              ? 'Free'
                              : ''}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--ui-ink)] leading-relaxed whitespace-pre-wrap">
                      {post.body}
                    </p>
                  </div>

                  {/* Logistics metadata */}
                  {(post.eventDate || post.eventTime || post.location) && (
                    <div className="space-y-1 text-[11px] text-[var(--ui-muted)]">
                      {(post.eventDate || post.eventTime) && (
                        <div className="flex items-center gap-1.5 tabular-nums">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {[post.eventDate, post.eventTime].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      )}
                      {post.location && (
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{post.location}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Admin Moderation Feedback (only shown on declined/hidden posts) */}
                  {post.moderationNote && (post.status === 'Rejected' || post.status === 'Hidden') && (
                    <div className="rounded-lg border border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D] px-3 py-2 text-[11px] text-[#A23B36] dark:text-[#F49B96]">
                      <span className="font-semibold">Admin note: </span>
                      {post.moderationNote}
                    </div>
                  )}

                  {/* Author & Contact footer */}
                  <div className="mt-auto pt-3 border-t border-[var(--ui-border)] space-y-2.5">
                    <div className="text-[11px] text-[var(--ui-muted)] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-medium text-[var(--ui-heading)]">
                        {post.authorName}
                      </span>
                      {post.authorRoom && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{post.authorRoom}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{(post.createdAt || '').slice(0, 10)}</span>
                    </div>

                    {post.contactNote && (
                      <div className="text-[11px] text-[var(--ui-ink)] leading-snug">
                        {post.contactNote}
                      </div>
                    )}

                    {/* Action Row */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {post.contactPhone && !post.resolved && post.status === 'Approved' && (
                        <a
                          href={waLink(
                            post.contactPhone,
                            `Hi ${post.authorName}, I saw your ${state.cfg.shortName} Noticeboard post: "${post.title}".`,
                            state.cfg.cc
                          )}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <Button variant="secondary" size="sm">
                            <MessageCircle className="w-3.5 h-3.5" />
                            WhatsApp
                          </Button>
                        </a>
                      )}

                      {role === 'admin' && post.status === 'Pending' && (
                        <>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={busyId === post.id}
                            onClick={() => void handleModerate(post, 'Approved')}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busyId === post.id}
                            onClick={() => {
                              setModTarget({ post, action: 'Rejected' });
                              setModNote('');
                            }}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Decline
                          </Button>
                        </>
                      )}

                      {role === 'admin' && post.status === 'Approved' && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busyId === post.id}
                            onClick={() => void handleTogglePin(post)}
                          >
                            <Pin className="w-3.5 h-3.5" />
                            {post.pinned ? 'Unpin' : 'Pin'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busyId === post.id}
                            onClick={() => {
                              setModTarget({ post, action: 'Hidden' });
                              setModNote('');
                            }}
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                            Hide
                          </Button>
                        </>
                      )}

                      {role === 'admin' && (post.status === 'Rejected' || post.status === 'Hidden') && (
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busyId === post.id}
                          onClick={() => void handleModerate(post, 'Approved')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Restore
                        </Button>
                      )}

                      {(mine || role === 'admin') && post.status === 'Approved' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busyId === post.id}
                          onClick={() => void handleToggleResolved(post)}
                        >
                          {post.resolved ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" /> Reopen
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" /> Mark {resolvedLabel(post)}
                            </>
                          )}
                        </Button>
                      )}

                      {(mine || role === 'admin') && (
                        <>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label="Edit post"
                            onClick={() => openEditPost(post)}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label="Delete post"
                            disabled={busyId === post.id}
                            onClick={() => void handleDelete(post)}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-[#A23B36]" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Post Modal */}
      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title={editingPost ? 'Edit noticeboard post' : 'New noticeboard post'}
        subtitle={
          role === 'admin'
            ? 'Published directly to the community board.'
            : 'Submitted posts are reviewed by Hostel Management before appearing to residents.'
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSavePost} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Category *">
              <select
                value={fCategory}
                onChange={(e) => setFCategory(e.target.value as NoticeboardCategory)}
                className={inputCls}
              >
                <option value="Study Group">Study Group Meetup</option>
                <option value="Rideshare">Rideshare to Town</option>
                <option value="For Sale">Textbooks &amp; Items For Sale</option>
                <option value="Lost & Found">Lost &amp; Found</option>
              </select>
            </Field>

            {fCategory === 'Lost & Found' && (
              <Field label="Type *">
                <select
                  value={fLostFoundKind}
                  onChange={(e) => setFLostFoundKind(e.target.value as 'Lost' | 'Found')}
                  className={inputCls}
                >
                  <option value="Lost">Lost item</option>
                  <option value="Found">Found item</option>
                </select>
              </Field>
            )}

            {(fCategory === 'For Sale' || fCategory === 'Rideshare') && (
              <Field
                label={
                  fCategory === 'For Sale'
                    ? `Price (${cur}) · 0 for Free`
                    : `Fuel share per seat (${cur}, optional)`
                }
              >
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={fPrice}
                  onChange={(e) => setFPrice(e.target.value)}
                  placeholder={fCategory === 'For Sale' ? 'e.g. 15000' : 'e.g. 3500'}
                  className={`${inputCls} tabular-nums`}
                />
              </Field>
            )}
          </div>

          <Field label="Title *">
            <input
              required
              maxLength={120}
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder={
                fCategory === 'Study Group'
                  ? 'e.g. Engineering Math Revision Group'
                  : fCategory === 'Rideshare'
                    ? 'e.g. Friday Ride to Blantyre (2 seats)'
                    : fCategory === 'For Sale'
                      ? 'e.g. Desk Fan & Calculus Textbook'
                      : 'e.g. Found Silver Room Keys'
              }
              className={inputCls}
            />
          </Field>

          <Field label="Details *">
            <textarea
              required
              rows={3}
              maxLength={1200}
              value={fBody}
              onChange={(e) => setFBody(e.target.value)}
              placeholder="Include helpful details such as condition, course code, pickup time, or identifying features..."
              className={inputCls}
            />
          </Field>

          {(fCategory === 'Study Group' || fCategory === 'Rideshare') && (
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Date">
                <input
                  type="date"
                  value={fEventDate}
                  onChange={(e) => setFEventDate(e.target.value)}
                  className={inputCls}
                />
              </Field>
              <Field label="Time">
                <input
                  type="time"
                  value={fEventTime}
                  onChange={(e) => setFEventTime(e.target.value)}
                  className={inputCls}
                />
              </Field>
            </div>
          )}

          <Field label={fCategory === 'Rideshare' ? 'Pickup & destination' : 'Location / Room'}>
            <input
              maxLength={120}
              value={fLocation}
              onChange={(e) => setFLocation(e.target.value)}
              placeholder={
                fCategory === 'Rideshare'
                  ? 'e.g. Hostel Gate → Blantyre CBD'
                  : 'e.g. Common Room / Caretaker Desk'
              }
              className={inputCls}
            />
          </Field>

          <Field label="How residents can reach you (optional)">
            <input
              maxLength={140}
              value={fContactNote}
              onChange={(e) => setFContactNote(e.target.value)}
              placeholder="e.g. Knock on Room 04 after 17:00"
              className={inputCls}
            />
          </Field>

          <div className="space-y-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-subtle)] p-3 text-xs">
            <label className="flex items-center gap-2 cursor-pointer text-[var(--ui-ink)]">
              <input
                type="checkbox"
                checked={fShareWa}
                onChange={(e) => setFShareWa(e.target.checked)}
                className="rounded border-[var(--ui-border)] accent-[var(--ui-accent)]"
              />
              <span className="font-medium">Include an opt-in WhatsApp contact button</span>
            </label>
            {fShareWa && (
              <input
                type="tel"
                maxLength={32}
                value={fContactPhone}
                onChange={(e) => setFContactPhone(e.target.value)}
                placeholder="WhatsApp number (e.g. 0991234567)"
                className={`${inputCls} py-1.5 text-xs`}
              />
            )}
          </div>

          {/* Optional photo attachment */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--ui-heading)]">
                Optional photo (book, item, or lost object)
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handlePhotoSelect(e)}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={photoLoading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {photoLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5" />
                  )}
                  {fPhoto ? 'Change photo' : 'Add photo'}
                </Button>
                {fPhoto && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setFPhoto('')}
                    aria-label="Remove photo"
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </div>
            {fPhoto && (
              <div className="rounded-lg border border-[var(--ui-border)] overflow-hidden max-h-44">
                <img
                  src={fPhoto}
                  alt="Attachment preview"
                  className="w-full h-44 object-cover"
                />
              </div>
            )}
          </div>

          {role === 'admin' && (
            <label className="flex items-center gap-2 text-xs cursor-pointer text-[var(--ui-ink)]">
              <input
                type="checkbox"
                checked={fPinned}
                onChange={(e) => setFPinned(e.target.checked)}
                className="rounded border-[var(--ui-border)] accent-[var(--ui-accent)]"
              />
              <span className="font-medium">Pin this post to the top of the board</span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border)]">
            <Button type="button" variant="secondary" size="sm" onClick={() => setComposeOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={saving || photoLoading}>
              {saving ? 'Saving...' : editingPost ? 'Save changes' : role === 'admin' ? 'Publish post' : 'Submit for review'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Moderation Decline / Hide Note Modal */}
      <Modal
        open={Boolean(modTarget)}
        onClose={() => setModTarget(null)}
        title={modTarget?.action === 'Rejected' ? 'Decline post' : 'Hide post'}
        subtitle={modTarget?.post.title}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <Field label="Optional feedback note for the resident">
            <textarea
              rows={3}
              maxLength={300}
              value={modNote}
              onChange={(e) => setModNote(e.target.value)}
              placeholder="e.g. Please remove personal banking info or clarify pickup details before reposting."
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setModTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={!modTarget || busyId === modTarget.post.id}
              onClick={() => modTarget && void handleModerate(modTarget.post, modTarget.action, modNote)}
            >
              {modTarget?.action === 'Rejected' ? 'Confirm decline' : 'Confirm hide'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

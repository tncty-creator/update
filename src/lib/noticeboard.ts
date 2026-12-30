import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { stripUndefined } from './syncStore';
import type { NoticeboardCategory, NoticeboardModerationStatus, NoticeboardPost } from '../types';

const VALID_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_CATEGORIES = new Set<NoticeboardCategory>([
  'Study Group',
  'Rideshare',
  'For Sale',
  'Lost & Found',
]);
const VALID_STATUSES = new Set<NoticeboardModerationStatus>([
  'Pending',
  'Approved',
  'Rejected',
  'Hidden',
]);
const SAFE_PHOTO_PREFIX = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export function isSafeNoticeboardPhoto(photo?: string): boolean {
  if (!photo) return false;
  return photo.length <= 95000 && SAFE_PHOTO_PREFIX.test(photo);
}

/**
 * Compresses a user-selected image file into a small JPEG data URL (<= 90KB)
 * suitable for storing directly on a moderated noticeboard post.
 */
export function compressNoticeboardImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose a JPEG, PNG, or WebP image file.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxDim = 640;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas image compression unavailable.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const attempts = [0.76, 0.62, 0.48, 0.35];
        for (const q of attempts) {
          const out = canvas.toDataURL('image/jpeg', q);
          if (out.length <= 90000 && SAFE_PHOTO_PREFIX.test(out)) {
            resolve(out);
            return;
          }
        }
        reject(new Error('Image is still too large after compression. Try a smaller photo.'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function sanitizeNoticeboardPost(post: NoticeboardPost): NoticeboardPost {
  const safeId = String(post.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const category: NoticeboardCategory = VALID_CATEGORIES.has(post.category)
    ? post.category
    : 'Study Group';
  const status: NoticeboardModerationStatus = VALID_STATUSES.has(post.status)
    ? post.status
    : 'Pending';
  const priceNum = post.price !== undefined && post.price !== null ? Number(post.price) : undefined;
  const cleanPhoto =
    post.photo && isSafeNoticeboardPhoto(post.photo) ? post.photo : undefined;
  const nowIso = new Date().toISOString();

  return stripUndefined({
    id: VALID_ID.test(safeId) ? safeId : `nb_${Date.now()}`,
    category,
    ...(category === 'Lost & Found' && (post.lostFoundKind === 'Lost' || post.lostFoundKind === 'Found')
      ? { lostFoundKind: post.lostFoundKind }
      : {}),
    title: String(post.title || '').trim().slice(0, 120),
    body: String(post.body || '').trim().slice(0, 1200),
    authorRole: post.authorRole === 'admin' ? 'admin' : 'resident',
    authorName: String(post.authorName || 'Resident').trim().slice(0, 120) || 'Resident',
    ...(post.authorSid ? { authorSid: String(post.authorSid).trim().slice(0, 128) } : {}),
    ...(post.authorRoom ? { authorRoom: String(post.authorRoom).trim().slice(0, 60) } : {}),
    ...(post.ownerUid ? { ownerUid: String(post.ownerUid).trim().slice(0, 128) } : {}),
    ...(priceNum !== undefined && Number.isFinite(priceNum) && priceNum >= 0
      ? { price: Math.round(priceNum * 100) / 100 }
      : {}),
    ...(post.currency ? { currency: String(post.currency).trim().slice(0, 16) } : {}),
    ...(post.eventDate ? { eventDate: String(post.eventDate).trim().slice(0, 20) } : {}),
    ...(post.eventTime ? { eventTime: String(post.eventTime).trim().slice(0, 16) } : {}),
    ...(post.location ? { location: String(post.location).trim().slice(0, 120) } : {}),
    ...(post.contactNote ? { contactNote: String(post.contactNote).trim().slice(0, 140) } : {}),
    ...(post.contactPhone ? { contactPhone: String(post.contactPhone).trim().slice(0, 32) } : {}),
    ...(cleanPhoto ? { photo: cleanPhoto } : {}),
    status,
    ...(typeof post.resolved === 'boolean' ? { resolved: post.resolved } : {}),
    ...(typeof post.pinned === 'boolean' ? { pinned: post.pinned } : {}),
    ...(post.moderationNote
      ? { moderationNote: String(post.moderationNote).trim().slice(0, 300) }
      : {}),
    ...(post.moderatedBy
      ? { moderatedBy: String(post.moderatedBy).trim().slice(0, 80) }
      : {}),
    ...(post.moderatedAt
      ? { moderatedAt: String(post.moderatedAt).trim().slice(0, 40) }
      : {}),
    createdAt: String(post.createdAt || nowIso).slice(0, 40),
    updatedAt: String(post.updatedAt || nowIso).slice(0, 40),
  });
}

export async function fetchNoticeboardPosts(params: {
  isAdmin: boolean;
  ownerUid?: string | null;
}): Promise<NoticeboardPost[]> {
  try {
    if (params.isAdmin) {
      const qAll = query(collection(db, 'noticeboardPosts'), limit(200));
      const snap = await getDocs(qAll);
      return snap.docs.map((d) => d.data() as NoticeboardPost);
    }

    const qApproved = query(
      collection(db, 'noticeboardPosts'),
      where('status', '==', 'Approved'),
      limit(150)
    );
    const promises = [getDocs(qApproved)];
    if (params.ownerUid) {
      promises.push(
        getDocs(
          query(
            collection(db, 'noticeboardPosts'),
            where('ownerUid', '==', params.ownerUid),
            limit(60)
          )
        )
      );
    }
    const snaps = await Promise.all(promises);
    const map = new Map<string, NoticeboardPost>();
    for (const s of snaps) {
      s.docs.forEach((d) => {
        const data = d.data() as NoticeboardPost;
        map.set(data.id, data);
      });
    }
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'noticeboardPosts');
    return [];
  }
}

export async function createCloudNoticeboardPost(post: NoticeboardPost): Promise<NoticeboardPost> {
  const clean = sanitizeNoticeboardPost(post);
  try {
    await setDoc(doc(db, 'noticeboardPosts', clean.id), clean);
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `noticeboardPosts/${clean.id}`);
    throw err;
  }
}

export async function updateCloudNoticeboardPost(
  id: string,
  patch: Partial<NoticeboardPost>
): Promise<void> {
  if (!VALID_ID.test(id)) throw new Error('Invalid post ID.');
  const cleanPatch = stripUndefined({ ...patch, updatedAt: new Date().toISOString() });
  try {
    await updateDoc(doc(db, 'noticeboardPosts', id), cleanPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `noticeboardPosts/${id}`);
    throw err;
  }
}

export async function deleteCloudNoticeboardPost(id: string): Promise<void> {
  if (!VALID_ID.test(id)) throw new Error('Invalid post ID.');
  try {
    await deleteDoc(doc(db, 'noticeboardPosts', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `noticeboardPosts/${id}`);
    throw err;
  }
}

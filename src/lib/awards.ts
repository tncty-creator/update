import { DEFAULT_AWARD_CATEGORIES } from './constants';
import type {
  AwardCategory,
  AwardNominee,
  HostelConfig,
  HostelState,
  Resident,
} from '../types';

export interface ResidentSemesterStayDetails {
  semestersStayed: number;
  semesterLabels: string[];
  qualifiedForNomination: boolean;
}

/**
 * Detects whether the current hostel semester represents Second Semester / End of Year.
 * Supports explicit labels (e.g. "Semester 2", "Second Semester") as well as even sid (2, 4, 6...).
 */
export function isSecondSemester(
  cfg: Pick<HostelConfig, 'sem' | 'sid'>
): boolean {
  const sem = (cfg.sem || '').trim();
  if (
    /(semester\s*2\b|sem\s*2\b|second\s*semester|2nd\s*semester|end\s*of\s*year)/i.test(
      sem
    )
  ) {
    return true;
  }
  const sid = Number(cfg.sid);
  return Number.isFinite(sid) && sid >= 2 && sid % 2 === 0;
}

/**
 * Computes the complete list of distinct semesters stayed by a resident using:
 * 1. Recorded stayHistory entries (closed semesters + admitted semesters + admin-verified prior stays)
 * 2. Archived semesters in state.sems overlapping with resident.since / departureDate
 * 3. Current active semester (state.cfg.sid) if the resident is currently active (!former)
 *
 * Whole-year qualification requires staying at least 2 semesters and being an active
 * registered resident (!former && !suspended).
 */
export function getResidentSemesterStayDetails(
  resident: Resident,
  state: Pick<HostelState, 'cfg' | 'sems'>
): ResidentSemesterStayDetails {
  const seenKeys = new Set<string>();
  const semesterLabels: string[] = [];

  const registerSem = (key: string, label: string) => {
    if (!key || seenKeys.has(key)) return;
    seenKeys.add(key);
    semesterLabels.push(label);
  };

  for (const h of resident.stayHistory || []) {
    const hasSid = typeof h.semId === 'number' && Number.isFinite(h.semId) && h.semId > 0;
    const normName = (h.semName || '').trim().toLowerCase();
    const key = hasSid
      ? `sid_${h.semId}`
      : normName
        ? `name_${normName}`
        : `start_${h.startDate || ''}`;
    registerSem(
      key,
      (h.semName || '').trim() || (hasSid ? `Semester ${h.semId}` : h.startDate || 'Recorded semester')
    );
  }

  for (const sem of state.sems || []) {
    const joinedBeforeSemEnd = !resident.since || resident.since <= sem.end;
    const leftBeforeSemStart = Boolean(
      resident.departureDate && resident.departureDate < sem.start
    );
    if (joinedBeforeSemEnd && !leftBeforeSemStart) {
      registerSem(`sid_${sem.sid}`, sem.name || `Semester ${sem.sid}`);
    }
  }

  if (!resident.former) {
    const leftBeforeCurrentStart = Boolean(
      resident.departureDate && resident.departureDate < state.cfg.start
    );
    if (!leftBeforeCurrentStart) {
      registerSem(
        `sid_${state.cfg.sid}`,
        state.cfg.sem || `Semester ${state.cfg.sid}`
      );
    }
  }

  const semestersStayed = seenKeys.size;
  const qualifiedForNomination =
    !resident.former && !resident.suspended && semestersStayed >= 2;

  return {
    semestersStayed,
    semesterLabels,
    qualifiedForNomination,
  };
}

export function canResidentVote(resident: Resident): boolean {
  return !resident.former && !resident.suspended;
}

export function getEffectiveAwardCategories(
  state: Pick<HostelState, 'awardCategories'>
): AwardCategory[] {
  return state.awardCategories !== undefined
    ? state.awardCategories
    : DEFAULT_AWARD_CATEGORIES;
}

/**
 * Builds the PII-free nominee directory used by verified residents in the portal
 * (since residents cannot query other residents' full PII `/residents` docs).
 * Includes synced profile photos & display names while preserving `updatedAt` timestamps when unchanged.
 */
export function buildAwardNominees(
  state: Pick<HostelState, 'cfg' | 'sems' | 'rooms' | 'students'>,
  existingNominees?: AwardNominee[]
): AwardNominee[] {
  const prevMap = new Map((existingNominees || []).map((n) => [n.id, n]));
  const roomNameMap = new Map((state.rooms || []).map((r) => [r.id, r.name]));
  const nowIso = new Date().toISOString().slice(0, 40);

  return (state.students || [])
    .filter((r) => !r.former && !r.suspended)
    .map((r) => {
      const details = getResidentSemesterStayDetails(r, state);
      const roomName = (roomNameMap.get(r.room) || r.room || '').slice(0, 80);
      const preferredName = (r.preferredName || '').trim().slice(0, 80);
      const photo =
        typeof r.photo === 'string' && r.photo.length > 0 && r.photo.length <= 65000
          ? r.photo
          : undefined;
      const prev = prevMap.get(r.id);
      const sameFields =
        prev &&
        prev.name === r.name.slice(0, 140) &&
        (prev.preferredName || '') === preferredName &&
        prev.un === r.un.slice(0, 32) &&
        (prev.roomName || '') === roomName &&
        (prev.photo || undefined) === photo &&
        prev.semestersStayed === details.semestersStayed &&
        prev.qualified === details.qualifiedForNomination &&
        prev.active === true;

      return {
        id: r.id,
        name: r.name.slice(0, 140),
        ...(preferredName ? { preferredName } : {}),
        un: r.un.slice(0, 32),
        ...(roomName ? { roomName } : {}),
        ...(photo ? { photo } : {}),
        semestersStayed: details.semestersStayed,
        qualified: details.qualifiedForNomination,
        active: true,
        updatedAt: sameFields && prev?.updatedAt ? prev.updatedAt : nowIso,
      };
    })
    .sort((a, b) => {
      if (a.qualified !== b.qualified) return a.qualified ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export function haveAwardNomineeListsDiverged(
  derived: AwardNominee[],
  stored: AwardNominee[]
): boolean {
  if (derived.length !== stored.length) return true;
  const storedById = new Map(stored.map((n) => [n.id, n]));
  return derived.some((d) => {
    const s = storedById.get(d.id);
    if (!s) return true;
    return (
      d.name !== s.name ||
      (d.preferredName || '') !== (s.preferredName || '') ||
      d.un !== s.un ||
      (d.roomName || '') !== (s.roomName || '') ||
      (d.photo || '') !== (s.photo || '') ||
      d.semestersStayed !== s.semestersStayed ||
      d.qualified !== s.qualified ||
      d.active !== s.active
    );
  });
}

export function buildDefaultWinnerCongrats(
  nomineeName: string,
  categoryTitle: string,
  hostelName: string,
  voteCount: number,
  votePercent: number
): string {
  const firstName = nomineeName.trim().split(/\s+/)[0] || nomineeName;
  return `Congratulations, ${firstName}! You have won "${categoryTitle}" at ${hostelName} with ${voteCount} ${voteCount === 1 ? 'vote' : 'votes'} (${votePercent}%). Thank you for making our hostel community shine this year!`;
}

/**
 * Computes winning resident(s) per award category (supporting ties) from cast votes,
 * enriched with synced profile photo & room details.
 */
export function computeAwardWinnersFromVotes(
  state: Pick<
    HostelState,
    'cfg' | 'rooms' | 'students' | 'awardCategories' | 'awardNominees' | 'awardVotes' | 'awardWinners'
  >,
  publishedBy = 'Administrator'
): import('../types').AwardWinner[] {
  const categories = getEffectiveAwardCategories(state);
  const votes = state.awardVotes || [];
  const existingMap = new Map(
    (state.awardWinners || []).map((w) => [`${w.categoryId}_${w.nomineeSid}`, w])
  );
  const roomNameMap = new Map((state.rooms || []).map((r) => [r.id, r.name]));
  const studentMap = new Map((state.students || []).map((r) => [r.id, r]));
  const nomineeMap = new Map((state.awardNominees || []).map((n) => [n.id, n]));
  const hostelName = state.cfg.shortName || state.cfg.name || 'TNCTY Hostel';
  const nowIso = new Date().toISOString().slice(0, 40);

  const winners: import('../types').AwardWinner[] = [];

  for (const cat of categories) {
    const catVotes = votes.filter((v) => v.categoryId === cat.id);
    if (catVotes.length === 0) continue;

    const counts = new Map<
      string,
      { count: number; fallbackName: string; fallbackRoom: string }
    >();
    for (const v of catVotes) {
      const cur = counts.get(v.nomineeSid) || {
        count: 0,
        fallbackName: v.nomineeName || 'Resident',
        fallbackRoom: v.nomineeRoom || '',
      };
      cur.count += 1;
      counts.set(v.nomineeSid, cur);
    }

    const maxVotes = Math.max(...Array.from(counts.values()).map((c) => c.count));
    if (maxVotes <= 0) continue;

    const totalCategoryVotes = catVotes.length;
    const votePercent = Math.round((maxVotes / totalCategoryVotes) * 100);

    for (const [nomSid, info] of counts.entries()) {
      if (info.count !== maxVotes) continue;
      const student = studentMap.get(nomSid);
      const nom = nomineeMap.get(nomSid);
      const nomineeName = (student?.name || nom?.name || info.fallbackName).slice(0, 140);
      const nomineeRoom = (
        (student ? roomNameMap.get(student.room) || student.room : '') ||
        nom?.roomName ||
        info.fallbackRoom ||
        ''
      ).slice(0, 80);
      const rawPhoto = student?.photo || nom?.photo;
      const nomineePhoto =
        typeof rawPhoto === 'string' && rawPhoto.length > 0 && rawPhoto.length <= 65000
          ? rawPhoto
          : undefined;

      const prev = existingMap.get(`${cat.id}_${nomSid}`);
      winners.push({
        id: prev?.id || `win_${cat.id}_${nomSid}`.slice(0, 128),
        categoryId: cat.id,
        categoryTitle: cat.title.slice(0, 120),
        ...(cat.icon ? { categoryIcon: cat.icon.slice(0, 16) } : {}),
        nomineeSid: nomSid.slice(0, 32),
        nomineeName,
        ...(nomineeRoom ? { nomineeRoom } : {}),
        ...(nomineePhoto ? { nomineePhoto } : {}),
        voteCount: info.count,
        votePercent,
        totalCategoryVotes,
        congratsMessage:
          prev?.congratsMessage ||
          buildDefaultWinnerCongrats(
            nomineeName,
            cat.title,
            hostelName,
            info.count,
            votePercent
          ).slice(0, 1000),
        ...(prev?.prizeMessage?.trim()
          ? { prizeMessage: prev.prizeMessage.trim().slice(0, 600) }
          : {}),
        ...(state.cfg.sem ? { semesterLabel: state.cfg.sem.slice(0, 80) } : {}),
        publishedAt: nowIso,
        publishedBy: publishedBy.slice(0, 120),
      });
    }
  }

  return winners;
}

export interface AwardsDeadlineInfo {
  targetMs: number | null;
  hasExplicitDeadline: boolean;
  expiredByExplicitDeadline: boolean;
  remainingMs: number | null;
  compact: string;
  full: string;
  isUrgent: boolean;
  formattedTarget: string;
  source: 'custom' | 'semester' | 'none';
}

export function formatDeadlineLocalInput(isoOrLocal?: string): string {
  const raw = (isoOrLocal || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw}T23:59`;
  const d = new Date(raw);
  if (!Number.isFinite(d.getTime())) return raw.slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDeadlineReadable(isoOrLocal?: string): string {
  const raw = (isoOrLocal || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const d = new Date(raw);
  if (!Number.isFinite(d.getTime())) return raw.replace('T', ' ');
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getAwardsDeadlineInfo(
  cfg: Pick<HostelConfig, 'awardsDeadline' | 'end'>,
  nowMs: number = Date.now()
): AwardsDeadlineInfo {
  const custom = (cfg.awardsDeadline || '').trim();
  let targetMs: number | null = null;
  let source: 'custom' | 'semester' | 'none' = 'none';
  let formattedTarget = '';

  if (custom) {
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(custom)
      ? `${custom}T23:59:59`
      : custom;
    const ms = new Date(normalized).getTime();
    if (Number.isFinite(ms)) {
      targetMs = ms;
      source = 'custom';
      formattedTarget = formatDeadlineReadable(custom);
    }
  }

  if (targetMs === null) {
    const end = (cfg.end || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      const ms = new Date(`${end}T23:59:59`).getTime();
      if (Number.isFinite(ms)) {
        targetMs = ms;
        source = 'semester';
        formattedTarget = end;
      }
    }
  }

  const diff = targetMs !== null ? targetMs - nowMs : null;
  const remainingMs = diff !== null ? Math.max(0, diff) : null;
  const hasExplicitDeadline = source === 'custom';
  const expiredByExplicitDeadline =
    hasExplicitDeadline && diff !== null && diff <= 0;

  const totalSec = Math.floor((remainingMs ?? 0) / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  const days = String(d).padStart(2, '0');
  const hours = String(h).padStart(2, '0');
  const minutes = String(m).padStart(2, '0');
  const seconds = String(s).padStart(2, '0');

  return {
    targetMs,
    hasExplicitDeadline,
    expiredByExplicitDeadline,
    remainingMs,
    compact: d > 0 ? `${d}d ${hours}h ${minutes}m` : `${hours}h ${minutes}m ${seconds}s`,
    full: `${days}d : ${hours}h : ${minutes}m : ${seconds}s`,
    isUrgent: remainingMs !== null && remainingMs > 0 && remainingMs <= 48 * 3600 * 1000,
    formattedTarget,
    source,
  };
}

export function areAwardWinnersReleased(
  state: Pick<HostelState, 'cfg' | 'awardWinners'>
): boolean {
  return Boolean(state.cfg.winnersPublished) && (state.awardWinners?.length || 0) > 0;
}

export function getReleasedAwardWinners(
  state: Pick<HostelState, 'cfg' | 'awardWinners'>
): import('../types').AwardWinner[] {
  return areAwardWinnersReleased(state) ? state.awardWinners || [] : [];
}


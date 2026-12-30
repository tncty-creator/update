import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Clock, Pause, Play, Trophy } from 'lucide-react';
import {
  buildAwardNominees,
  getAwardsDeadlineInfo,
  getEffectiveAwardCategories,
  getReleasedAwardWinners,
} from '../lib/awards';
import { today } from '../lib/constants';
import type { HostelState } from '../types';

interface AwardsTickerBannerProps {
  state: HostelState;
  residentId: string;
  onOpenAwards: (categoryId?: string) => void;
}

export const AwardsTickerBanner: React.FC<AwardsTickerBannerProps> = ({
  state,
  residentId,
  onOpenAwards,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const awardsEnabled = state.cfg.awardsEnabled ?? false;
  const publishedWinners = getReleasedAwardWinners(state);

  const categories = useMemo(
    () =>
      getEffectiveAwardCategories(state)
        .filter((c) => c.active)
        .sort((a, b) => (a.order ?? 99) - (b.order ?? 99)),
    [state]
  );

  const qualifiedCount = useMemo(() => {
    const cloudNominees = state.awardNominees || [];
    const list =
      cloudNominees.length > 0 ? cloudNominees : buildAwardNominees(state);
    return list.filter((n) => n.active && n.qualified).length;
  }, [state]);

  const votesByCat = useMemo(() => {
    const counts = new Map<string, number>();
    const myVoted = new Set<string>();
    for (const v of state.awardVotes || []) {
      counts.set(v.categoryId, (counts.get(v.categoryId) || 0) + 1);
      if (v.voterSid === residentId) {
        myVoted.add(v.categoryId);
      }
    }
    return { counts, myVoted };
  }, [state.awardVotes, residentId]);

  const winnerByCat = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of publishedWinners) {
      if (!map.has(w.categoryId)) {
        map.set(w.categoryId, w.nomineeName);
      }
    }
    return map;
  }, [publishedWinners]);

  const deadlineInfo = getAwardsDeadlineInfo(state.cfg, nowMs);
  const votingOpenNow = awardsEnabled && !deadlineInfo.expiredByExplicitDeadline;
  const hasFutureDeadline =
    deadlineInfo.remainingMs !== null && deadlineInfo.remainingMs > 0;
  const countdown = deadlineInfo;
  const formattedDate = deadlineInfo.formattedTarget;
  const source = deadlineInfo.source;

  const upcomingCelebration = useMemo(() => {
    const todayStr = today();
    return (state.hostelEvents || [])
      .filter((e) => e.category === 'Celebration' && e.date >= todayStr)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
  }, [state.hostelEvents]);

  if (categories.length === 0) return null;
  if (!awardsEnabled && publishedWinners.length === 0) return null;

  const statusHeading = awardsEnabled
    ? deadlineInfo.expiredByExplicitDeadline
      ? 'Voting Window Ended'
      : countdown.isUrgent && hasFutureDeadline
        ? 'Final Call · Voting Closing'
        : 'Nominations & Voting Live'
    : publishedWinners.length > 0
      ? 'Winners Announced'
      : 'Upcoming Annual Awards';

  const countdownPrimary = hasFutureDeadline
    ? countdown.full
    : votingOpenNow
      ? 'Ballots Open Now'
      : deadlineInfo.expiredByExplicitDeadline
        ? 'Awaiting Admin Go-Ahead'
        : publishedWinners.length > 0
          ? `${publishedWinners.length} Honouree${publishedWinners.length === 1 ? '' : 's'}`
          : formattedDate
            ? `Target ${formattedDate}`
            : `${categories.length} Categories`;

  const renderTrackItems = (cloneKey: string) => (
    <div
      className={`flex items-stretch shrink-0 ${cloneKey === 'clone' ? 'awards-ticker-clone' : ''}`}
      aria-hidden={cloneKey === 'clone' ? 'true' : undefined}
    >
      {upcomingCelebration && (
        <button
          key={`ev_${cloneKey}_${upcomingCelebration.id}`}
          type="button"
          tabIndex={cloneKey === 'clone' ? -1 : undefined}
          onClick={() => onOpenAwards()}
          className="group flex items-center gap-2.5 px-4 py-2 border-r border-white/15 hover:bg-white/[0.08] transition-colors cursor-pointer text-left whitespace-nowrap shrink-0"
        >
          <span className="text-base leading-none" aria-hidden="true">
            🎉
          </span>
          <div className="leading-tight">
            <div className="text-xs font-semibold text-[#F5D06B] group-hover:text-white transition-colors">
              {upcomingCelebration.title}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[#99F6E4]">
              {upcomingCelebration.date}
              {upcomingCelebration.location ? ` · ${upcomingCelebration.location}` : ''}
            </div>
          </div>
        </button>
      )}

      {categories.map((cat) => {
        const voted = votesByCat.myVoted.has(cat.id);
        const totalVotes = votesByCat.counts.get(cat.id) || 0;
        const winnerName = winnerByCat.get(cat.id);

        let detailLine: string;
        if (winnerName && !votingOpenNow) {
          detailLine = `Winner: ${winnerName}`;
        } else if (votingOpenNow) {
          const voteStatus = voted
            ? 'Vote cast'
            : totalVotes > 0
              ? `${totalVotes} cast`
              : `${qualifiedCount} nominees`;
          detailLine = hasFutureDeadline
            ? `${voteStatus} · ${countdown.compact} left`
            : `${voteStatus} · Open now`;
        } else if (deadlineInfo.expiredByExplicitDeadline) {
          detailLine = `${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'} recorded · Voting ended`;
        } else {
          detailLine = hasFutureDeadline
            ? `${qualifiedCount} eligible · Starts in ${countdown.compact}`
            : `Upcoming · ${qualifiedCount} eligible nominees`;
        }

        return (
          <button
            key={`${cloneKey}_${cat.id}`}
            type="button"
            tabIndex={cloneKey === 'clone' ? -1 : undefined}
            onClick={() => onOpenAwards(cat.id)}
            className="group flex items-center gap-2.5 px-4 py-2 border-r border-white/15 hover:bg-white/[0.08] transition-colors cursor-pointer text-left whitespace-nowrap shrink-0"
          >
            <span className="text-base leading-none" aria-hidden="true">
              {cat.icon || '🏆'}
            </span>
            <div className="leading-tight">
              <div className="text-xs font-semibold text-[#FFF8E1] group-hover:text-[#F5D06B] transition-colors">
                {cat.title}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#99F6E4]/90">
                {detailLine}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <section
      aria-label="Annual awards live categories and nomination countdowns"
      className="rounded-2xl border border-[#C6A15B]/45 bg-gradient-to-r from-[#0A2C2A] via-[#11423E] to-[#0D3331] text-white shadow-[0_8px_24px_-16px_rgba(16,63,61,0.55)] overflow-hidden"
    >
      <div className="flex flex-col md:flex-row md:items-stretch">
        {/* Left Pinned Live Countdown Zone */}
        <div className="flex items-center justify-between md:justify-start gap-3 px-4 py-2.5 md:py-2 bg-black/20 border-b md:border-b-0 md:border-r border-[#C6A15B]/30 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#F5D06B] via-[#D4A64A] to-[#8F7030] text-[#0A2C2A] flex items-center justify-center shrink-0 shadow-xs">
              <Trophy className="w-4 h-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#99F6E4] whitespace-nowrap">
                <Clock className="w-3 h-3 text-[#F5D06B] shrink-0" />
                <span>{statusHeading}</span>
              </div>
              <div className="text-xs sm:text-sm font-bold font-mono tabular-nums text-[#F5D06B] whitespace-nowrap">
                {countdownPrimary}
              </div>
              {hasFutureDeadline && formattedDate && (
                <div className="text-[10px] text-white/65 font-mono tabular-nums whitespace-nowrap">
                  {source === 'custom' ? 'Closes' : 'Term end'}: {formattedDate}
                </div>
              )}
            </div>
          </div>

          {/* Mobile compact controls */}
          <div className="flex items-center gap-1.5 md:hidden shrink-0">
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Resume awards ticker' : 'Pause awards ticker'}
              className="w-9 h-9 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/15 flex items-center justify-center text-white/85 transition-colors cursor-pointer"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onOpenAwards()}
              className="px-3 h-9 rounded-lg bg-[#C6A15B] hover:bg-[#D7B36E] text-[#102E2C] text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{votingOpenNow ? 'Vote' : 'Awards'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center Scrolling Live Ticker Track */}
        <div className="awards-ticker-viewport flex-1 min-w-0 flex items-center">
          <div
            className="awards-ticker-track"
            data-paused={paused ? 'true' : 'false'}
          >
            {renderTrackItems('main')}
            {renderTrackItems('clone')}
          </div>
        </div>

        {/* Desktop Right Controls */}
        <div className="hidden md:flex items-center gap-2 px-3 py-2 bg-black/15 border-l border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? 'Resume awards ticker' : 'Pause awards ticker'}
            title={paused ? 'Resume ticker' : 'Pause ticker'}
            className="w-9 h-9 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/15 flex items-center justify-center text-white/85 transition-colors cursor-pointer shrink-0"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onOpenAwards()}
            className="px-3.5 h-9 rounded-lg bg-gradient-to-r from-[#E6BD63] to-[#C6A15B] hover:from-[#F2CC74] hover:to-[#D4AE66] text-[#0D2E2C] text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>
              {votingOpenNow
                ? 'Vote Now'
                : publishedWinners.length > 0
                  ? 'View Winners'
                  : deadlineInfo.expiredByExplicitDeadline
                    ? 'Voting Ended'
                    : 'Explore Awards'}
            </span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};

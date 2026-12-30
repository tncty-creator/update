import React, { useEffect, useState } from 'react';
import { Clock, Edit3, Lock } from 'lucide-react';
import { getAwardsDeadlineInfo } from '../lib/awards';
import type { HostelConfig } from '../types';
import { Button } from './ui';

interface AwardsCountdownStripProps {
  cfg: Pick<HostelConfig, 'awardsEnabled' | 'awardsDeadline' | 'end'>;
  variant?: 'resident' | 'admin';
  onEditDuration?: () => void;
}

export const AwardsCountdownStrip: React.FC<AwardsCountdownStripProps> = ({
  cfg,
  variant = 'resident',
  onEditDuration,
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const info = getAwardsDeadlineInfo(cfg, nowMs);
  const awardsEnabled = cfg.awardsEnabled ?? false;
  const hasActiveCountdown = info.remainingMs !== null && info.remainingMs > 0;
  const totalSec = Math.floor((info.remainingMs ?? 0) / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (!awardsEnabled && variant === 'resident') {
    return null;
  }

  if (!awardsEnabled && !info.hasExplicitDeadline) {
    return null;
  }

  const isExpired = awardsEnabled && info.expiredByExplicitDeadline;

  return (
    <div
      className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
        isExpired
          ? 'border-[#E7C8C6] dark:border-[#6E3532] bg-[#FAE9E8] dark:bg-[#3B1E1D]'
          : info.isUrgent && awardsEnabled
            ? 'border-[#E6D5AE] dark:border-[#8F7030] bg-[#FCF7EC] dark:bg-[#3A2B12]'
            : 'border-[#C6A15B]/45 bg-gradient-to-r from-[#0A2C2A] via-[#124B45] to-[#0D3835] text-white'
      }`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            isExpired
              ? 'bg-[#A23B36] text-white'
              : info.isUrgent && awardsEnabled
                ? 'bg-[#C6A15B] text-[#102E2C]'
                : 'bg-[#F5D06B]/20 text-[#F5D06B] border border-[#F5D06B]/35'
          }`}
        >
          {isExpired ? <Lock className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
        </div>
        <div className="min-w-0">
          <div
            className={`text-xs font-bold ${
              isExpired
                ? 'text-[#A23B36] dark:text-[#F49B96]'
                : info.isUrgent && awardsEnabled
                  ? 'text-[#7D5E23] dark:text-[#F4C46B]'
                  : 'text-[#F5D06B]'
            }`}
          >
            {isExpired
              ? 'Voting Countdown Ended — Ballots Closed'
              : !awardsEnabled && hasActiveCountdown
                ? 'Upcoming Voting Window Target'
                : info.isUrgent
                  ? 'Final Hours — Voting Closes Soon'
                  : hasActiveCountdown
                    ? 'Voting Live — Time Remaining'
                    : 'Voting Open — Manual Close Mode'}
          </div>
          <p
            className={`text-[11px] mt-0.5 ${
              isExpired
                ? 'text-[#A23B36]/85 dark:text-[#F49B96]/85'
                : info.isUrgent && awardsEnabled
                  ? 'text-[#7D5E23]/90 dark:text-[#F4C46B]/85'
                  : 'text-white/80'
            }`}
          >
            {isExpired
              ? variant === 'admin'
                ? 'Deadline elapsed. Residents can no longer submit votes unless you extend the duration or publish winners.'
                : `Voting closed on ${info.formattedTarget}. Await official winner announcements!`
              : info.formattedTarget
                ? `${info.source === 'custom' ? 'Closes' : 'Term end target'}: ${info.formattedTarget}`
                : 'No automatic closing timer set — remains open until closed by administrator.'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 shrink-0">
        {hasActiveCountdown && (
          <div
            aria-label="Time remaining"
            className={`grid grid-cols-4 gap-1.5 font-mono tabular-nums text-center ${
              info.isUrgent && awardsEnabled ? 'text-[#7D5E23] dark:text-[#F4C46B]' : 'text-white'
            }`}
          >
            {[
              { label: 'Days', value: String(days).padStart(2, '0') },
              { label: 'Hrs', value: String(hours).padStart(2, '0') },
              { label: 'Min', value: String(minutes).padStart(2, '0') },
              { label: 'Sec', value: String(seconds).padStart(2, '0') },
            ].map((unit) => (
              <div
                key={unit.label}
                className={`min-w-[46px] px-2 py-1.5 rounded-lg border ${
                  info.isUrgent && awardsEnabled
                    ? 'bg-white/75 dark:bg-black/25 border-[#C6A15B]/50'
                    : 'bg-black/25 border-white/15'
                }`}
              >
                <div className="text-sm sm:text-base font-extrabold leading-none">
                  {unit.value}
                </div>
                <div className="text-[9px] uppercase tracking-wider opacity-75 mt-0.5">
                  {unit.label}
                </div>
              </div>
            ))}
          </div>
        )}

        {onEditDuration && (
          <Button
            variant={isExpired || (info.isUrgent && awardsEnabled) ? 'gold' : 'secondary'}
            size="sm"
            onClick={onEditDuration}
            className={
              !isExpired && !(info.isUrgent && awardsEnabled)
                ? 'bg-white/10 text-white border-white/25 hover:bg-white/20 hover:text-white'
                : ''
            }
          >
            <Edit3 className="w-3.5 h-3.5" />
            {isExpired ? 'Extend Voting' : 'Set Duration'}
          </Button>
        )}
      </div>
    </div>
  );
};

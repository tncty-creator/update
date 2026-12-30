import React, { useState } from 'react';
import { Award, Check, Copy, ExternalLink, MessageCircle, Share2 } from 'lucide-react';
import {
  DEFAULT_REFERRAL_REWARD_TEXT,
  buildReferralUrl,
  buildReferralWhatsAppUrl,
  getResidentReferralCode,
} from '../lib/showcase';
import type { HostelState, Resident } from '../types';
import { Button } from './ui';

interface ReferFriendCardProps {
  state: HostelState;
  resident: Resident;
  onPreviewShowcase?: () => void;
  notify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const ReferFriendCard: React.FC<ReferFriendCardProps> = ({
  state,
  resident,
  onPreviewShowcase,
  notify,
}) => {
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const code = getResidentReferralCode(resident);
  const referralUrl = buildReferralUrl(code);
  const hostelName = state.cfg.name || 'TNCTY Hostel';
  const rewardText =
    state.showcase?.referralRewardText ||
    state.cfg.referralRewardText ||
    DEFAULT_REFERRAL_REWARD_TEXT;
  const waHref = buildReferralWhatsAppUrl(code, hostelName, rewardText);
  const referredTotal = Math.max(
    resident.referredCount || 0,
    (state.apps || []).filter((a) => (a.referralCode || '').toUpperCase() === code).length
  );
  const admittedTotal = Math.max(
    resident.referralAdmittedCount || 0,
    (state.students || []).filter((s) => (s.referredByCode || '').toUpperCase() === code).length
  );

  const copyText = async (value: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      notify(kind === 'link' ? 'Referral link copied.' : 'Referral code copied.', 'success');
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      notify('Could not copy automatically. Please copy the link manually.', 'info');
    }
  };

  return (
    <section className="rounded-2xl bg-[var(--ui-surface)] border border-[var(--ui-border)] p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[var(--ui-accent)]" />
            <h3 className="font-display text-base font-semibold text-[var(--ui-heading)]">
              Refer a Friend
            </h3>
          </div>
          <p className="text-xs text-[var(--ui-muted)] leading-relaxed max-w-xl">
            Share the Life at TNCTY showcase with prospective students or friends. Anyone who opens your link sees verified reviews, hostel photos, and room options with your code applied.
          </p>
        </div>

        {(resident.referralPriorityBadge || admittedTotal > 0) && (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8F7030] dark:text-[#F4C46B]">
            <Award className="w-4 h-4 shrink-0" />
            <span>
              {resident.referralPriorityBadge
                ? 'Priority room selection unlocked'
                : `${admittedTotal} admitted`}
            </span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
        <div className="sm:col-span-5 flex items-center justify-between gap-2 rounded-xl bg-[var(--ui-surface-subtle)] border border-[var(--ui-border)] px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="text-[11px] text-[var(--ui-muted)]">Your referral code</div>
            <div className="font-mono text-sm font-bold text-[var(--ui-heading)] tracking-wide truncate">
              {code}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void copyText(code, 'code')}
            aria-label="Copy referral code"
            className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface)] transition-colors cursor-pointer shrink-0"
          >
            {copied === 'code' ? <Check className="w-4 h-4 text-[#287B58]" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>

        <div className="sm:col-span-7 flex flex-wrap items-center gap-2">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#226B4C] hover:bg-[#1B573D] text-white text-xs font-semibold px-4 py-2.5 transition-colors whitespace-nowrap min-h-[40px]"
          >
            <MessageCircle className="w-4 h-4" />
            Share on WhatsApp
          </a>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void copyText(referralUrl, 'link')}
            className="min-h-[40px]"
          >
            {copied === 'link' ? <Check className="w-3.5 h-3.5 text-[#287B58]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied === 'link' ? 'Copied link' : 'Copy link'}
          </Button>
          {onPreviewShowcase && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onPreviewShowcase}
              className="min-h-[40px]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Preview page
            </Button>
          )}
        </div>
      </div>

      <div className="pt-3 border-t border-[var(--ui-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ui-muted)] tabular-nums">
        <div>
          <span className="font-semibold text-[var(--ui-heading)]">{referredTotal}</span> referred
          <span className="mx-2" aria-hidden="true">·</span>
          <span className="font-semibold text-[var(--ui-heading)]">{admittedTotal}</span> admitted
        </div>
        <div className="text-[var(--ui-muted)]">
          {resident.referralRewardNote || rewardText}
        </div>
      </div>
    </section>
  );
};

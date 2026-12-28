import React, { useState } from 'react';
import { Cloud, CloudOff, Download, HardDrive, RefreshCw, Share, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Button, Modal } from './ui';

interface PWAInstallButtonProps {
  variant?: 'dark' | 'light';
  compact?: boolean;
  className?: string;
}

export const PWAInstallGuideModal: React.FC<{
  open: boolean;
  onClose: () => void;
  isIOS: boolean;
}> = ({ open, onClose, isIOS }) => (
  <Modal
    open={open}
    onClose={onClose}
    title="Install TENACITY Hostel"
    subtitle="Add the app to your home screen or desktop for faster, offline-ready access."
    maxWidth="max-w-sm"
  >
    {isIOS ? (
      <ol className="text-sm text-[var(--ui-muted)] space-y-2.5 list-decimal list-inside">
        <li>
          Tap the <strong className="text-[var(--ui-heading)]">Share</strong> button in the
          Safari toolbar.
        </li>
        <li>
          Scroll down and tap{' '}
          <strong className="text-[var(--ui-heading)]">Add to Home Screen</strong>.
        </li>
        <li>
          Tap <strong className="text-[var(--ui-heading)]">Add</strong> to launch the app
          directly from your home screen.
        </li>
      </ol>
    ) : (
      <div className="space-y-3 text-sm text-[var(--ui-muted)]">
        <p>
          To install <strong className="text-[var(--ui-heading)]">TENACITY Hostel</strong> on
          this device:
        </p>
        <ul className="space-y-2 list-disc list-inside text-xs leading-relaxed">
          <li>
            <strong className="text-[var(--ui-heading)]">Chrome / Edge (Desktop):</strong> Click
            the install icon on the right side of the address bar, or open the browser menu and
            choose <strong className="text-[var(--ui-heading)]">Install TENACITY Hostel</strong>.
          </li>
          <li>
            <strong className="text-[var(--ui-heading)]">Android (Chrome):</strong> Tap the
            three-dot menu and choose{' '}
            <strong className="text-[var(--ui-heading)]">Install app</strong> or{' '}
            <strong className="text-[var(--ui-heading)]">Add to Home screen</strong>.
          </li>
          <li>
            <strong className="text-[var(--ui-heading)]">Safari (Mac):</strong> Open{' '}
            <strong className="text-[var(--ui-heading)]">File</strong> and choose{' '}
            <strong className="text-[var(--ui-heading)]">Add to Dock</strong>.
          </li>
        </ul>
        <p className="text-[11px] text-[var(--ui-muted)] pt-1">
          Note: Browser install prompts appear when opened directly in a regular browser tab
          (not inside an embedded preview frame).
        </p>
      </div>
    )}
    <div className="mt-5 flex justify-end">
      <Button variant="primary" size="sm" onClick={onClose}>
        Got it
      </Button>
    </div>
  </Modal>
);

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'light',
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const btnClasses =
    variant === 'dark'
      ? 'w-full flex items-center justify-center gap-2 rounded-lg bg-[var(--ui-secondary)]/20 border border-[var(--ui-secondary)]/55 px-3 py-2 text-xs font-semibold text-[#F8EBCB] hover:bg-[var(--ui-secondary)]/30 transition-colors cursor-pointer whitespace-nowrap shrink-0'
      : compact
        ? 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--ui-accent)]/40 bg-[var(--ui-accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ui-accent)] hover:bg-[var(--ui-accent)] hover:text-[var(--ui-accent-contrast)] transition-colors cursor-pointer whitespace-nowrap shrink-0'
        : 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)] transition-colors cursor-pointer whitespace-nowrap shrink-0';

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label="Install app"
        className={`${btnClasses} ${className}`}
      >
        {isIOS ? (
          <Share className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isInstallable
            ? 'Install app'
            : isIOS
              ? 'Install on iPhone'
              : 'Install app'}
        </span>
      </button>

      <PWAInstallGuideModal
        open={showGuide}
        onClose={() => setShowGuide(false)}
        isIOS={isIOS}
      />
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#8F7030] px-3.5 py-2 text-xs font-medium text-white shadow-lg no-print"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode — local & cached data active. Changes sync when back online.</span>
    </div>
  );
};

export type CloudSyncState =
  | 'local'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'queued'
  | 'conflict'
  | 'error';

interface CloudStatusBadgeProps {
  syncState: CloudSyncState;
  cloudEmail?: string | null;
  dark?: boolean;
  pendingCount?: number;
  conflictCount?: number;
  onRetrySync?: () => void;
  onOpenConflicts?: () => void;
}

export const CloudStatusBadge: React.FC<CloudStatusBadgeProps> = ({
  syncState,
  cloudEmail,
  dark = false,
  pendingCount = 0,
  conflictCount = 0,
  onRetrySync,
  onOpenConflicts,
}) => {
  const effectiveState: CloudSyncState =
    conflictCount > 0 ? 'conflict' : pendingCount > 0 && syncState === 'synced' ? 'queued' : syncState;

  const label =
    effectiveState === 'syncing'
      ? 'Syncing...'
      : effectiveState === 'conflict'
        ? `${conflictCount} conflict${conflictCount > 1 ? 's' : ''}`
        : effectiveState === 'queued'
          ? `Queued (${pendingCount})`
          : effectiveState === 'synced'
            ? 'Cloud synced'
            : effectiveState === 'offline'
              ? pendingCount > 0
                ? `Offline (${pendingCount} queued)`
                : 'Offline cache'
              : effectiveState === 'error'
                ? 'Sync paused'
                : 'Local mode';

  const Icon =
    effectiveState === 'syncing'
      ? RefreshCw
      : effectiveState === 'synced'
        ? Cloud
        : effectiveState === 'offline' ||
            effectiveState === 'error' ||
            effectiveState === 'queued' ||
            effectiveState === 'conflict'
          ? CloudOff
          : HardDrive;

  const tone = dark
    ? effectiveState === 'synced'
      ? 'text-[#A8DFC6]'
      : effectiveState === 'offline' ||
          effectiveState === 'error' ||
          effectiveState === 'queued' ||
          effectiveState === 'conflict'
        ? 'text-[#F0C87C]'
        : 'text-[var(--ui-sidebar-muted)]'
    : effectiveState === 'synced'
      ? 'text-[#226B4C] dark:text-[#7AD3A8] bg-[#ECF6F1] dark:bg-[#173528] border-[#CBE4D7] dark:border-[#2B5E47]'
      : effectiveState === 'conflict'
        ? 'text-[#A23B36] dark:text-[#F49B96] bg-[#FAE9E8] dark:bg-[#3B1E1D] border-[#E7C8C6] dark:border-[#6E3532]'
        : effectiveState === 'offline' ||
            effectiveState === 'error' ||
            effectiveState === 'queued'
          ? 'text-[#8F7030] dark:text-[#F4C46B] bg-[#FCF7EC] dark:bg-[#3A2B12] border-[#E6D5AE] dark:border-[#6E5322]'
          : 'text-[var(--ui-muted)] bg-[var(--ui-surface-subtle)] border-[var(--ui-border)]';

  const handleAction =
    effectiveState === 'conflict' && onOpenConflicts
      ? onOpenConflicts
      : (effectiveState === 'queued' || effectiveState === 'error') && onRetrySync
        ? onRetrySync
        : undefined;

  if (dark) {
    return (
      <div className="rounded-lg bg-white/8 px-3 py-2 text-[11px] space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className={`flex items-center gap-1.5 font-semibold ${tone}`}>
            <Icon
              className={`w-3.5 h-3.5 ${effectiveState === 'syncing' ? 'animate-spin' : ''}`}
            />
            <span>{label}</span>
          </div>
          {handleAction && (
            <button
              type="button"
              onClick={handleAction}
              className="text-[10px] font-semibold underline text-[#F4E3B7] hover:text-white cursor-pointer"
            >
              {effectiveState === 'conflict' ? 'Resolve' : 'Retry'}
            </button>
          )}
        </div>
        {cloudEmail && (
          <div className="text-[var(--ui-sidebar-muted)] truncate">{cloudEmail}</div>
        )}
      </div>
    );
  }

  return (
    <span
      onClick={handleAction}
      role={handleAction ? 'button' : undefined}
      tabIndex={handleAction ? 0 : undefined}
      onKeyDown={
        handleAction
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') handleAction();
            }
          : undefined
      }
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${tone} ${
        handleAction ? 'cursor-pointer hover:opacity-90' : ''
      }`}
      title={
        handleAction
          ? effectiveState === 'conflict'
            ? 'Click to resolve sync conflicts'
            : 'Click to retry pending sync'
          : cloudEmail
            ? `Signed in as ${cloudEmail}`
            : label
      }
    >
      <Icon
        className={`w-3 h-3 ${effectiveState === 'syncing' ? 'animate-spin' : ''}`}
      />
      <span>{label}</span>
    </span>
  );
};


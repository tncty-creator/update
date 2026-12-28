import React, { useEffect, useRef, useState } from 'react';
import { Download, MoreVertical, Share } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PWAInstallGuideModal } from './PWAControls';

export interface MobileHeaderAction {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  badge?: number;
  tone?: 'default' | 'accent' | 'danger';
  dividerBefore?: boolean;
}

interface MobileHeaderMenuProps {
  actions: MobileHeaderAction[];
  unreadCount?: number;
  includeInstallApp?: boolean;
  insertInstallBeforeId?: string;
  variant?: 'default' | 'brand';
}

export const MobileHeaderMenu: React.FC<MobileHeaderMenuProps> = ({
  actions,
  unreadCount = 0,
  includeInstallApp = true,
  insertInstallBeforeId,
  variant = 'default',
}) => {
  const [open, setOpen] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleInstallClick = async () => {
    setOpen(false);
    if (isInstallable) {
      await install();
      return;
    }
    setShowInstallGuide(true);
  };

  const installItem: MobileHeaderAction | null =
    includeInstallApp && !isInstalled
      ? {
          id: '__install_app__',
          label: isInstallable
            ? 'Install app'
            : isIOS
              ? 'Install on iPhone'
              : 'Install app',
          icon: isIOS ? (
            <Share className="w-4 h-4 shrink-0" />
          ) : (
            <Download className="w-4 h-4 shrink-0" />
          ),
          onClick: handleInstallClick,
          tone: 'accent',
        }
      : null;

  const finalActions: MobileHeaderAction[] = (() => {
    if (!installItem) return actions;
    if (!insertInstallBeforeId) return [...actions, installItem];
    const idx = actions.findIndex((a) => a.id === insertInstallBeforeId);
    if (idx === -1) return [...actions, installItem];
    return [...actions.slice(0, idx), installItem, ...actions.slice(idx)];
  })();

  return (
    <div ref={menuRef} className="relative sm:hidden shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Open header actions menu"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`relative transition-colors cursor-pointer ${
          variant === 'brand'
            ? open
              ? 'w-10 h-10 rounded-full flex items-center justify-center bg-white/25 border border-white/35 text-white'
              : 'w-10 h-10 rounded-full flex items-center justify-center bg-white/14 hover:bg-white/24 border border-white/20 text-white'
            : open
              ? 'p-2 rounded-lg border border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]'
              : 'p-2 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)]'
        }`}
      >
        <MoreVertical className="w-4 h-4" />
        {unreadCount > 0 && !open && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#B84B46] text-white text-[10px] font-semibold flex items-center justify-center leading-none shadow-xs"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-56 rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] shadow-xl py-1.5 z-50"
        >
          {finalActions.map((action) => {
            const toneCls =
              action.tone === 'danger'
                ? 'text-[#B84B46] dark:text-[#F28B82] hover:bg-[#FAE9E8] dark:hover:bg-[#3B1E1D]'
                : action.tone === 'accent'
                  ? 'text-[var(--ui-accent)] hover:bg-[var(--ui-accent-soft)] font-medium'
                  : 'text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)]';

            return (
              <React.Fragment key={action.id}>
                {action.dividerBefore && (
                  <div className="my-1 border-t border-[var(--ui-border)]" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (action.id !== '__install_app__') {
                      setOpen(false);
                    }
                    action.onClick();
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-sm text-left transition-colors cursor-pointer ${toneCls}`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {action.icon}
                    <span className="truncate">{action.label}</span>
                  </span>
                  {typeof action.badge === 'number' && action.badge > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#B84B46] text-white text-[11px] font-semibold flex items-center justify-center leading-none shrink-0">
                      {action.badge > 99 ? '99+' : action.badge}
                    </span>
                  )}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      )}

      <PWAInstallGuideModal
        open={showInstallGuide}
        onClose={() => setShowInstallGuide(false)}
        isIOS={isIOS}
      />
    </div>
  );
};

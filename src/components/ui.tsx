import React, { useEffect } from 'react';
import { X, AlertTriangle, CheckCircle2, Info, ChevronLeft } from 'lucide-react';
import { LOGO_SRC, initials } from '../lib/constants';

export const BackButton: React.FC<{
  onClick: () => void;
  label?: string;
  className?: string;
  variant?: 'light' | 'dark' | 'ghost';
}> = ({ onClick, label = 'Back', className = '', variant = 'light' }) => {
  const styles =
    variant === 'dark'
      ? 'bg-white/12 hover:bg-white/20 text-white border-white/20 hover:border-white/30'
      : variant === 'ghost'
        ? 'bg-transparent text-[var(--ui-muted)] hover:text-[var(--ui-heading)] hover:bg-[var(--ui-surface-subtle)] border-transparent'
        : 'bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-subtle)] text-[var(--ui-heading)] border-[var(--ui-border)] shadow-xs hover:border-[var(--ui-accent)]';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold tracking-wide transition-[transform,colors,border-color] duration-150 hover:-translate-x-0.5 active:translate-x-0 active:scale-95 cursor-pointer shrink-0 select-none group ${styles} ${className}`}
      title={`Go back (${label})`}
    >
      <ChevronLeft className="w-4 h-4 text-[var(--ui-accent)] group-hover:-translate-x-0.5 transition-transform duration-200 shrink-0" />
      <span>{label}</span>
    </button>
  );
};

export const BrandLogo: React.FC<{
  className?: string;
  alt?: string;
}> = ({ className = 'h-10 w-auto', alt = 'TENACITY Hostel' }) => (
  <img
    src={LOGO_SRC}
    alt={alt}
    referrerPolicy="no-referrer"
    className={`object-contain select-none ${className}`}
  />
);

export const ProfileAvatar: React.FC<{
  photo?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}> = ({ photo, name, size = 'md', className = '' }) => {
  const sizes: Record<string, string> = {
    xs: 'w-7 h-7 text-[10px]',
    sm: 'w-9 h-9 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-14 h-14 text-base',
    xl: 'w-20 h-20 text-xl',
  };

  if (photo) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizes[size]} rounded-full object-cover border border-[var(--ui-border-strong)] shrink-0 bg-[var(--ui-surface-subtle)] ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${sizes[size]} rounded-full flex items-center justify-center font-semibold shrink-0 bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] border border-[var(--ui-border)] select-none ${className}`}
    >
      {initials(name)}
    </div>
  );
};

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'gold' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}) => {
  const base =
    'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 rounded-lg border transition-[transform,colors,border-color,background-color] duration-150 cursor-pointer select-none active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100';

  const sizes: Record<string, string> = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-2.5 text-sm',
  };

  const variants: Record<string, string> = {
    primary:
      'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)] border-[var(--ui-accent)] hover:bg-[var(--ui-accent-hover)] hover:border-[var(--ui-accent-hover)] shadow-xs hover:shadow-sm',
    secondary:
      'bg-[var(--ui-surface)] text-[var(--ui-heading)] border-[var(--ui-border-strong)] hover:border-[var(--ui-accent)] hover:bg-[var(--ui-surface-subtle)]',
    gold:
      'bg-[var(--ui-secondary)] text-[var(--ui-secondary-contrast)] border-[var(--ui-secondary)] hover:brightness-95 shadow-xs',
    danger:
      'bg-[var(--ui-surface)] text-[#B84B46] dark:text-[#F28B82] border-[#E7C8C6] dark:border-[#6E3532] hover:bg-[#FAE9E8] dark:hover:bg-[#3A1E1D] hover:border-[#B84B46]',
    ghost:
      'bg-transparent text-[var(--ui-muted)] border-transparent hover:bg-[var(--ui-surface-subtle)] hover:text-[var(--ui-heading)]',
  };

  return (
    <button
      type={type}
      className={`${base} ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    />
  );
};

export const Field: React.FC<{
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}> = ({ label, hint, error, children }) => (
  <label className="block space-y-1.5">
    <span className="block text-xs font-medium text-[var(--ui-muted)]">{label}</span>
    {children}
    {error ? (
      <span className="block text-xs text-[#B84B46] dark:text-[#F28B82] font-medium">
        {error}
      </span>
    ) : hint ? (
      <span className="block text-xs text-[var(--ui-muted)] opacity-85">{hint}</span>
    ) : null}
  </label>
);

export const inputCls =
  'w-full rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] px-3 py-2 text-sm text-[var(--ui-ink)] placeholder:text-[var(--ui-muted)]/70 transition-colors duration-150 focus:border-[var(--ui-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--ui-accent)]/20';

export const StatusLabel: React.FC<{
  tone: 'green' | 'amber' | 'red' | 'neutral' | 'teal';
  children: React.ReactNode;
}> = ({ tone, children }) => {
  const styles: Record<string, string> = {
    green:
      'bg-[#E6F4ED] text-[#226B4C] dark:bg-[#173528] dark:text-[#7AD3A8]',
    amber:
      'bg-[#FCF2DF] text-[#8E5B16] dark:bg-[#3A2B12] dark:text-[#F4C46B]',
    red:
      'bg-[#FAE9E8] text-[#A23B36] dark:bg-[#3B1E1D] dark:text-[#F49B96]',
    teal:
      'bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]',
    neutral:
      'bg-[var(--ui-surface-subtle)] text-[var(--ui-muted)]',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${styles[tone]}`}
    >
      {children}
    </span>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-lg',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 animate-backdrop-in overflow-y-auto print:static print:bg-white print:p-0 print:overflow-visible"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`w-full ${maxWidth} max-h-[90vh] flex flex-col bg-[var(--ui-surface)] text-[var(--ui-ink)] rounded-xl border border-[var(--ui-border)] shadow-xl animate-modal-in overflow-hidden print-only-area`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[var(--ui-border)] bg-[var(--ui-surface)] no-print">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-[var(--ui-heading)] leading-snug">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-[var(--ui-muted)] mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:bg-[var(--ui-surface-subtle)] hover:text-[var(--ui-heading)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmModal: React.FC<{
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}> = ({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onClose,
}) => (
  <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
    <p className="text-sm text-[var(--ui-ink)] opacity-90 leading-relaxed">{message}</p>
    <div className="flex items-center justify-end gap-2 mt-5 pt-4 border-t border-[var(--ui-border)]">
      <Button variant="secondary" onClick={onClose}>
        Cancel
      </Button>
      <Button
        variant={danger ? 'danger' : 'primary'}
        onClick={() => {
          onConfirm();
          onClose();
        }}
      >
        {confirmLabel}
      </Button>
    </div>
  </Modal>
);

export const Toast: React.FC<{
  message: string;
  tone?: 'info' | 'success' | 'error';
  onDismiss: () => void;
}> = ({ message, tone = 'info', onDismiss }) => {
  const Icon =
    tone === 'error'
      ? AlertTriangle
      : tone === 'success'
        ? CheckCircle2
        : Info;
  const bg =
    tone === 'error'
      ? 'bg-[#B84B46] text-white'
      : tone === 'success'
        ? 'bg-[var(--ui-sidebar)] text-[var(--ui-sidebar-text)]'
        : 'bg-[var(--ui-accent)] text-[var(--ui-accent-contrast)]';

  return (
    <div
      role="status"
      onClick={onDismiss}
      className={`fixed left-1/2 bottom-20 lg:bottom-6 z-[70] flex items-center gap-2.5 px-4 py-2.5 rounded-xl shadow-lg text-sm font-medium cursor-pointer max-w-[92vw] animate-toast-in ${bg}`}
    >
      <Icon className="w-4 h-4 shrink-0" />
      <span>{message}</span>
    </div>
  );
};

export const StatCard: React.FC<{
  label: string;
  value: string;
  meta?: string;
  tone?: 'default' | 'green' | 'amber' | 'red';
  icon?: React.ReactNode;
  onClick?: () => void;
}> = ({ label, value, meta, tone = 'default', icon, onClick }) => {
  const valColor =
    tone === 'red'
      ? 'text-[#B84B46] dark:text-[#F49B96]'
      : tone === 'amber'
        ? 'text-[#9A631A] dark:text-[#F4C46B]'
        : tone === 'green'
          ? 'text-[#226B4C] dark:text-[#7AD3A8]'
          : 'text-[var(--ui-heading)]';

  const interactive = onClick
    ? 'cursor-pointer hover:border-[var(--ui-accent)] hover:bg-[var(--ui-surface-subtle)] active:scale-[0.99] transition-[transform,colors,border-color] duration-150 text-left w-full'
    : 'text-left w-full';

  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-4 flex flex-col justify-between gap-2 card-hover ${interactive}`}
    >
      <div className="flex items-start justify-between gap-2 w-full">
        <span className="text-xs font-medium text-[var(--ui-muted)] leading-snug">
          {label}
        </span>
        {icon && (
          <span className="text-[var(--ui-accent)] bg-[var(--ui-accent-soft)] p-1.5 rounded-lg shrink-0">
            {icon}
          </span>
        )}
      </div>
      <div>
        <div
          className={`text-xl lg:text-2xl font-bold tracking-tight tabular-nums leading-tight ${valColor}`}
        >
          {value}
        </div>
        {meta && (
          <div className="text-xs text-[var(--ui-muted)] opacity-90 mt-1 leading-snug">
            {meta}
          </div>
        )}
      </div>
    </Wrapper>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="bg-[var(--ui-surface)] border border-[var(--ui-border)] rounded-xl p-8 text-center flex flex-col items-center gap-2 animate-view-in">
    <h4 className="text-sm font-semibold text-[var(--ui-heading)]">{title}</h4>
    <p className="text-xs text-[var(--ui-muted)] max-w-sm leading-relaxed">
      {description}
    </p>
    {action && <div className="mt-3">{action}</div>}
  </div>
);

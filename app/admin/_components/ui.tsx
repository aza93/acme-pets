import { ReactNode } from 'react';
import { InfoTip } from './InfoTip';

// Thin, stateless primitives used across the admin. Kept co-located with the
// admin subtree on purpose — these styles diverge from the marketing site and
// we don't want them to leak into the public UI kit.

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  /** ReactNode so a long description can fold its detail into an InfoTip
      (founder 17/08: long paragraphs weighed the admin down). */
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <h1 className="break-words text-2xl font-semibold tracking-tight text-zinc-50">{title}</h1>
        {description && <p className="mt-1 break-words text-sm text-zinc-400">{description}</p>}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function Panel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`relative rounded-xl border border-white/5 bg-zinc-900/50 backdrop-blur-sm overflow-hidden ${className}`}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  info,
  trend,
  footer,
}: {
  label: string;
  value: string | number;
  hint?: string;
  /** Methodology explanation, folded behind a tap-to-open tooltip — data goes
   *  in `hint` (always visible), caveats go here (visible on demand). */
  info?: string;
  trend?: { value: string; positive?: boolean };
  /** Optional trailing element — typically a link to the detail screen. */
  footer?: ReactNode;
}) {
  return (
    <Panel className="p-5">
      <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
        {label}
        {info && <InfoTip text={info} label={`Explication — ${label}`} />}
      </p>
      <div className="mt-3 flex items-baseline gap-2">
        <p className="text-3xl font-semibold tracking-tight tabular-nums text-zinc-50">{value}</p>
        {trend && (
          <span
            className={`text-xs font-medium tabular-nums ${
              trend.positive === false ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {trend.value}
          </span>
        )}
      </div>
      {hint && <p className="mt-2 text-xs text-zinc-500">{hint}</p>}
      {footer && <div className="mt-2">{footer}</div>}
    </Panel>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
}) {
  const tones: Record<string, string> = {
    neutral: 'bg-zinc-800/70 text-zinc-300 border-white/5',
    success: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20',
    warning: 'bg-amber-500/10 text-amber-300 border-amber-500/20',
    danger: 'bg-rose-500/10 text-rose-300 border-rose-500/20',
    info: 'bg-orange-500/10 text-orange-300 border-orange-500/20',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function Button({
  children,
  variant = 'secondary',
  type = 'button',
  disabled,
  onClick,
  className = '',
  asChild,
}: {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  asChild?: boolean;
}) {
  const base =
    'inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
  const variants: Record<string, string> = {
    primary:
      'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-lg shadow-orange-500/20 hover:from-orange-400 hover:to-orange-500',
    secondary: 'bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-100',
    danger:
      'bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 hover:border-rose-500/50',
    ghost: 'text-zinc-300 hover:bg-white/5 hover:text-zinc-100',
  };
  if (asChild) {
    return <span className={`${base} ${variants[variant]} ${className}`}>{children}</span>;
  }
  return (
    <button type={type} disabled={disabled} onClick={onClick} className={`${base} ${variants[variant]} ${className}`}>
      {children}
    </button>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mb-4">
        <div className="w-3 h-3 rounded-full bg-zinc-600" aria-hidden="true" />
      </div>
      <p className="text-sm font-medium text-zinc-200">{title}</p>
      {description && <p className="mt-1 text-xs text-zinc-500 max-w-sm">{description}</p>}
    </div>
  );
}

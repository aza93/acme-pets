import { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { PageHeaderFrame } from './AdminSurface';
export { TableScroll } from './AdminSurface';
import { InfoTip } from './InfoTip';

// Thin, stateless primitives used across the admin. Kept co-located with the
// admin subtree on purpose — these styles diverge from the marketing site and
// we don't want them to leak into the public UI kit.

export function PageHeader({
  title,
  titleContent,
  description,
  info,
  action,
}: {
  title: string;
  /** What the h1 shows instead of the bare `title` (e.g. BreakableEmail);
   *  `title` still names the page for the InfoTip. */
  titleContent?: ReactNode;
  /** ReactNode so a long description can fold its detail into an InfoTip
      (founder 17/08: long paragraphs weighed the admin down). */
  description?: ReactNode;
  /** Compact header: smaller title, the explanation lives in an InfoTip. */
  info?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <PageHeaderFrame compact={Boolean(info)}>
      <div className="min-w-0">
        {info ? (
          <h1 className="admin-page-title admin-page-title--compact">
            {titleContent ?? title} <InfoTip text={info} label={`Explication — ${title}`} />
          </h1>
        ) : (
          <h1 className="admin-page-title">{titleContent ?? title}</h1>
        )}
        {description && <p className="admin-page-description">{description}</p>}
      </div>
      {action ? <div className="admin-page-action">{action}</div> : null}
    </PageHeaderFrame>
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
      className={`admin-panel ${className}`}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  hintClassName = '',
  info,
  trend,
  footer,
}: {
  label: string;
  value: string | number;
  hint?: string;
  hintClassName?: string;
  /** Methodology explanation, folded behind a tap-to-open tooltip — data goes
   *  in `hint` (always visible), caveats go here (visible on demand). */
  info?: string;
  trend?: { value: string; positive?: boolean };
  /** Optional trailing element — typically a link to the detail screen. */
  footer?: ReactNode;
}) {
  const t = useTranslations('adminUi');
  return (
    <Panel className="admin-stat">
      <p className="admin-stat-label">
        {label}
        {info && <InfoTip text={info} label={t('explanation', { label })} />}
      </p>
      <div className="admin-stat-reading">
        <p className="admin-stat-value">{value}</p>
        {trend && (
          <span
            className={`admin-stat-trend ${
              trend.positive === false ? 'admin-trend-down' : 'admin-trend-up'
            }`}
          >
            {trend.value}
          </span>
        )}
      </div>
      {hint && <p className={`admin-stat-hint ${hintClassName}`}>{hint}</p>}
      {footer && <div className="admin-stat-footer">{footer}</div>}
    </Panel>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'blue';
}) {
  const tones: Record<string, string> = {
    neutral: 'bg-zinc-800/70 text-zinc-300 border-white/5',
    success: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20',
    warning: 'bg-amber-500/10 text-amber-300 border-amber-500/20',
    danger: 'bg-rose-500/10 text-rose-300 border-rose-500/20',
    info: 'bg-orange-500/10 text-orange-300 border-orange-500/20',
    blue: 'bg-blue-500/10 text-blue-300 border-blue-500/20',
  };
  return (
    <span
      className={`admin-badge ${tones[tone]}`}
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
  loading = false,
  onClick,
  className = '',
  asChild,
}: {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  type?: 'button' | 'submit';
  disabled?: boolean;
  loading?: boolean;
  onClick?: () => void;
  className?: string;
  asChild?: boolean;
}) {
  const base =
    'admin-button';
  const variants: Record<string, string> = {
    primary:
      'bg-gradient-to-r from-orange-500 to-orange-600 text-white shadow-lg shadow-orange-500/20 hover:from-orange-400 hover:to-orange-500',
    secondary: 'bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-100',
    danger:
      'bg-rose-500/10 border border-rose-500/30 text-rose-300 hover:bg-rose-500/20 hover:border-rose-500/50',
    ghost: 'text-zinc-300 hover:bg-white/5 hover:text-zinc-100',
  };
  if (asChild) {
    return <span data-variant={variant} className={`${base} ${variants[variant]} ${className}`}>{children}</span>;
  }
  return (
    <button data-variant={variant} type={type} disabled={disabled || loading} aria-busy={loading || undefined} onClick={onClick} className={`${base} ${variants[variant]} ${className}`}>
      {loading && <Loader2 aria-hidden="true" className="admin-button-spinner h-4 w-4" />}
      {children}
    </button>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="admin-empty">
      <div className="admin-empty-icon">
        <div className="w-3 h-3 rounded-full bg-zinc-600" aria-hidden="true" />
      </div>
      <p className="text-sm font-medium text-zinc-200">{title}</p>
      {description && <p className="admin-empty-description">{description}</p>}
    </div>
  );
}


export function PanelSkeleton({ rows = 3 }: { rows?: number }) {
  const t = useTranslations('adminUi');
  return (
    <Panel className="admin-panel-skeleton">
      <span className="sr-only" role="status">{t('loading')}</span>
      <div aria-hidden="true" className="admin-skeleton-lines">
        <div className="admin-skeleton admin-skeleton-label" />
        {Array.from({ length: rows }, (_, index) => <div key={index} className="admin-skeleton admin-skeleton-line" />)}
      </div>
    </Panel>
  );
}

export function AdminPageSkeleton({ title, variant = 'overview' }: { title?: string; variant?: 'overview' | 'table' | 'form' | 'detail' }) {
  const t = useTranslations('adminUi');
  return (
    <div className="admin-loading" aria-busy="true">
      <PageHeader title={title ?? t('loading')} />
      {variant === 'overview' && (
        <div className="admin-skeleton-grid">
          {Array.from({ length: 4 }, (_, index) => <PanelSkeleton key={index} rows={2} />)}
        </div>
      )}
      <PanelSkeleton rows={variant === 'form' ? 6 : 4} />
    </div>
  );
}

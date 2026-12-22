import { ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronLeft } from 'lucide-react';
import { PageHeaderFrame } from './AdminSurface';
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
  /** ReactNode so a long description can fold its detail into an InfoTip. */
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
            {titleContent ?? title} <InfoTip text={info} label={`Explanation: ${title}`} />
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

/** Above the title of a page opened from a list. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-zinc-400 hover:text-zinc-100">
      <ChevronLeft aria-hidden="true" className="h-4 w-4" />
      {children}
    </Link>
  );
}

/** On a computer a long table scrolls inside its panel, column names in sight.
 *  Too narrow for its columns, it becomes a list of cards (admin.css). */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="admin-table-frame">
      <div role="region" tabIndex={0} aria-label={label} className="admin-table-scroll">
        {children}
      </div>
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
  info,
  footer,
}: {
  label: string;
  value: string | number;
  hint?: string;
  /** Methodology explanation, folded behind a tap-to-open tooltip — data goes
   *  in `hint` (always visible), caveats go here (visible on demand). */
  info?: string;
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
      <p className="admin-stat-value">{value}</p>
      {hint && <p className="admin-stat-hint">{hint}</p>}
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

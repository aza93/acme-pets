'use client';

import { useState, type SyntheticEvent } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { Bug, Loader2, Send } from 'lucide-react';
import { AppModal } from '@/components/ui/AppModal';
import { BUG_REPORT_LIMITS as LIMITS } from '@/lib/bug-report-constants';
import { emailError } from '@/lib/validation';

const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
const CONTEXT_ITEMS = ['page', 'browser', 'screen', 'theme', 'language', 'timeZone', 'plan'] as const;

const EMPTY_FORM = {
  reporterName: '',
  reporterEmail: '',
  title: '',
  description: '',
  stepsToReproduce: '',
  expectedBehavior: '',
  actualBehavior: '',
  severity: 'medium' as (typeof SEVERITIES)[number],
  contextIncluded: true,
};
type FormState = typeof EMPTY_FORM;

/** What the server refuses a report without, in the order of the screen. */
const REQUIRED_FIELDS = ['reporterEmail', 'title', 'description'] as const;
type RequiredField = (typeof REQUIRED_FIELDS)[number];

const DETAIL_FIELDS = [
  { key: 'expectedBehavior', text: 'expected', className: '' },
  { key: 'actualBehavior', text: 'actual', className: '' },
  { key: 'stepsToReproduce', text: 'steps', className: 'sm:col-span-2' },
] as const;

const INPUT_CLASS = 'auth-input-base app-form-input auth-input-neutral';
const BOX_CLASS = 'rounded-[18px] border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]';

const fieldId = (key: keyof FormState) => `bug-report-${key}`;

function getColorScheme(): 'light' | 'dark' | 'system' {
  const { classList } = document.documentElement;
  if (classList.contains('dark')) return 'dark';
  return classList.contains('light') ? 'light' : 'system';
}

function collectContext() {
  return {
    pageUrl: window.location.href.slice(0, LIMITS.pageUrlMax),
    pathname: window.location.pathname.slice(0, LIMITS.pathnameMax),
    userAgent: window.navigator.userAgent.slice(0, LIMITS.userAgentMax),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    colorScheme: getColorScheme(),
    timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || '').slice(0, LIMITS.timezoneMax),
  };
}

/** One line under a field: its error, or how much is still missing. The line
 *  stays when there is nothing to say, so that the fields below do not move. */
function FieldHelp({ field, error, hint }: { field: RequiredField; error?: string; hint?: string }) {
  return (
    <p
      id={`${fieldId(field)}-help`}
      className={`mt-1.5 min-h-4 text-xs leading-4 ${error ? 'font-medium text-rose-600 dark:text-rose-300' : 'text-slate-500 dark:text-slate-400'}`}
    >
      {error ?? hint}
    </p>
  );
}

export function BugReportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const locale = useLocale();
  const t = useTranslations('bugReport');
  const { status } = useSession();
  // Outlives the window: Escape or a click beside it must not lose the text.
  const [form, setForm] = useState(EMPTY_FORM);
  const [left, setLeft] = useState<Partial<Record<RequiredField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // An account already says who is writing.
  const requiresReporter = status !== 'authenticated';
  const tooShort = {
    title: form.title.trim().length < LIMITS.titleMin,
    description: form.description.trim().length < LIMITS.descriptionMin,
  };
  const errors: Partial<Record<RequiredField, string>> = {
    ...(requiresReporter && emailError(form.reporterEmail) !== null && { reporterEmail: t('errors.reporterEmail') }),
    ...(tooShort.title && { title: t('errors.title', { min: LIMITS.titleMin }) }),
    ...(tooShort.description && { description: t('errors.description', { min: LIMITS.descriptionMin }) }),
  };
  // Not while someone is still typing their first letters.
  const shownError = (field: RequiredField) => (submitted || left[field] ? errors[field] : undefined);
  const alert = failure ?? (submitted && Object.keys(errors).length > 0 ? t('errors.fields') : null);

  const fieldProps = (key: Exclude<keyof FormState, 'severity' | 'contextIncluded'>) => ({
    id: fieldId(key),
    value: form[key],
    onChange: (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value })),
  });
  const requiredProps = (field: RequiredField) => ({
    ...fieldProps(field),
    onBlur: () => setLeft((current) => ({ ...current, [field]: true })),
    required: true,
    'aria-invalid': Boolean(shownError(field)),
    'aria-describedby': `${fieldId(field)}-help`,
  });

  function dismiss() {
    setLeft({});
    setSubmitted(false);
    setFailure(null);
    onClose();
  }
  const close = () => { if (!loading) dismiss(); };

  async function handleSubmit(event: SyntheticEvent) {
    event.preventDefault();
    setSubmitted(true);
    setFailure(null);
    const firstError = REQUIRED_FIELDS.find((field) => errors[field]);
    if (firstError) {
      document.getElementById(fieldId(firstError))?.focus();
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/bug-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // A phone in a tunnel is not offline: without a limit, the window would
        // stay on its spinner, with no way to close it.
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          ...form,
          reporterName: requiresReporter ? form.reporterName : undefined,
          reporterEmail: requiresReporter ? form.reporterEmail : undefined,
          context: form.contextIncluded ? collectContext() : undefined,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        // The API answers with a code, never with a sentence to show.
        setFailure(
          response.status === 429 && typeof body.retryMinutes === 'number'
            ? t('errors.rateLimited', { minutes: body.retryMinutes })
            : t('errors.send'),
        );
        return;
      }
      // Long enough to copy the reference.
      toast.success(t('success', { reference: body.reference }), { duration: 10_000 });
      setForm(EMPTY_FORM);
      dismiss();
    } catch {
      // Connection lost, or too slow: the browser's own message is in English.
      setFailure(t('errors.send'));
    } finally {
      setLoading(false);
    }
  }

  if (!open) return null;

  return (
    <AppModal
      titleId="bug-report-dialog-title"
      title={t('title')}
      description={t('description')}
      icon={<Bug aria-hidden="true" className="h-5 w-5" />}
      closeLabel={t('close')}
      onClose={close}
      onBackdropClick={close}
      size="xl"
      stickyHeader
      footer={
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p role="alert" className="text-sm font-medium text-rose-600 empty:hidden dark:text-rose-300">{alert}</p>
          <div className="ml-auto flex shrink-0 items-center justify-end gap-2">
            <button
              type="button"
              onClick={close}
              disabled={loading}
              className="app-control inline-flex min-h-11 items-center justify-center rounded-[16px] px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:text-slate-200"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              form="bug-report-form"
              disabled={loading}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[16px] bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-[0_18px_34px_-24px_rgba(234,88,12,0.9)] transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : <Send aria-hidden="true" className="h-4 w-4" />}
              {t('submit')}
            </button>
          </div>
        </div>
      }
    >
      <form id="bug-report-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {requiresReporter && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={fieldId('reporterName')} className="app-form-label">{t('fields.reporterName.label')}</label>
              <input {...fieldProps('reporterName')} maxLength={LIMITS.reporterNameMax} autoComplete="name" className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor={fieldId('reporterEmail')} className="app-form-label">{t('fields.reporterEmail.label')}</label>
              <input
                {...requiredProps('reporterEmail')}
                type="email"
                maxLength={200}
                autoComplete="email"
                placeholder={t('fields.reporterEmail.placeholder')}
                className={INPUT_CLASS}
              />
              <FieldHelp field="reporterEmail" error={shownError('reporterEmail')} />
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
          <div>
            <label htmlFor={fieldId('title')} className="app-form-label">{t('fields.title.label')}</label>
            <input
              {...requiredProps('title')}
              maxLength={LIMITS.titleMax}
              placeholder={t('fields.title.placeholder')}
              className={INPUT_CLASS}
            />
            <FieldHelp
              field="title"
              error={shownError('title')}
              hint={tooShort.title ? t('fields.title.hint', { min: LIMITS.titleMin }) : undefined}
            />
          </div>
          <div>
            <label htmlFor={fieldId('severity')} className="app-form-label">{t('fields.severity.label')}</label>
            <select
              id={fieldId('severity')}
              value={form.severity}
              onChange={(event) => setForm((current) => ({ ...current, severity: event.target.value as FormState['severity'] }))}
              className={INPUT_CLASS}
            >
              {SEVERITIES.map((severity) => <option key={severity} value={severity}>{t(`severity.${severity}`)}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor={fieldId('description')} className="app-form-label">{t('fields.description.label')}</label>
          <textarea
            {...requiredProps('description')}
            maxLength={LIMITS.descriptionMax}
            rows={5}
            placeholder={t('fields.description.placeholder')}
            className={`${INPUT_CLASS} min-h-[9rem] resize-y`}
          />
          <FieldHelp
            field="description"
            error={shownError('description')}
            hint={tooShort.description ? t('fields.description.hint', { min: LIMITS.descriptionMin }) : undefined}
          />
        </div>

        <details className={BOX_CLASS}>
          <summary className="cursor-pointer text-sm font-semibold text-slate-950 dark:text-white">{t('details.title')}</summary>
          <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{t('details.description')}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {DETAIL_FIELDS.map(({ key, text, className }) => (
              <div key={key} className={className}>
                <label htmlFor={fieldId(key)} className="app-form-label">{t(`fields.${text}.label`)}</label>
                <textarea
                  {...fieldProps(key)}
                  maxLength={LIMITS.detailMax}
                  rows={3}
                  placeholder={t(`fields.${text}.placeholder`)}
                  className={`${INPUT_CLASS} min-h-[7rem] resize-y`}
                />
              </div>
            ))}
          </div>
        </details>

        <div className={BOX_CLASS}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p id="bug-report-context-label" className="text-sm font-semibold text-slate-950 dark:text-white">{t('context.label')}</p>
              <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{t('context.description')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={form.contextIncluded}
              aria-labelledby="bug-report-context-label"
              onClick={() => setForm((current) => ({ ...current, contextIncluded: !current.contextIncluded }))}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                form.contextIncluded
                  ? 'border-orange-500/30 bg-orange-600'
                  : 'border-slate-300 bg-slate-200 dark:border-white/10 dark:bg-white/10'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${form.contextIncluded ? 'translate-x-5' : 'translate-x-1'}`}
              />
            </button>
          </div>
          {form.contextIncluded ? (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {CONTEXT_ITEMS.filter((item) => item !== 'plan' || !requiresReporter).map((item) => (
                <li
                  key={item}
                  className="rounded-full border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300"
                >
                  {t(`context.items.${item}`, { locale: locale.toUpperCase() })}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs font-semibold text-slate-500 dark:text-slate-400">{t('context.off')}</p>
          )}
        </div>

        <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
          {t('privacy')}{' '}
          <Link
            href={`/${locale}/legal/privacy`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-orange-600 underline-offset-2 hover:underline dark:text-orange-300"
          >
            {t('privacyPolicyLink')}
          </Link>
        </p>
      </form>
    </AppModal>
  );
}

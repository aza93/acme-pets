'use client';

import { useSpaceView } from '@/components/SpaceViewProvider';
import type { ComponentProps } from 'react';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { Bug, CheckCircle2, Loader2, Send, ShieldCheck } from 'lucide-react';
import { AppModal } from '@/components/ui/AppModal';
import { BUG_REPORT_LIMITS } from '@/lib/bug-report-constants';

type Severity = 'low' | 'medium' | 'high' | 'critical';

type FormState = {
  reporterName: string;
  reporterEmail: string;
  title: string;
  description: string;
  stepsToReproduce: string;
  expectedBehavior: string;
  actualBehavior: string;
  severity: Severity;
  contextIncluded: boolean;
};

type FormErrors = Partial<Record<'reporterEmail' | 'title' | 'description', string>>;
type TouchedFields = Partial<Record<'reporterEmail' | 'title' | 'description', boolean>>;

const INITIAL_FORM_STATE: FormState = {
  reporterName: '',
  reporterEmail: '',
  title: '',
  description: '',
  stepsToReproduce: '',
  expectedBehavior: '',
  actualBehavior: '',
  severity: 'medium',
  contextIncluded: true,
};

const SEVERITIES: Severity[] = ['low', 'medium', 'high', 'critical'];

function getColorScheme(): 'light' | 'dark' | 'system' {
  if (typeof document === 'undefined') return 'system';
  if (document.documentElement.classList.contains('dark')) return 'dark';
  if (document.documentElement.classList.contains('light')) return 'light';
  return 'system';
}

function collectContext() {
  if (typeof window === 'undefined') return undefined;

  return {
    pageUrl: window.location.href.slice(0, BUG_REPORT_LIMITS.pageUrlMax),
    pathname: window.location.pathname.slice(0, BUG_REPORT_LIMITS.pathnameMax),
    userAgent: window.navigator.userAgent.slice(0, BUG_REPORT_LIMITS.userAgentMax),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    colorScheme: getColorScheme(),
    timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || '').slice(0, BUG_REPORT_LIMITS.timezoneMax),
  };
}

function BugReportDialogContent({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const readOnly = useSpaceView();
  const locale = useLocale();
  const t = useTranslations('bugReport');
  const { status } = useSession();
  const [form, setForm] = useState<FormState>(INITIAL_FORM_STATE);
  const [touched, setTouched] = useState<TouchedFields>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [loading, setLoading] = useState(false);
  const requiresReporter = status !== 'authenticated';
  const errors = validateForm(form);
  const visibleErrors: FormErrors = {
    reporterEmail: (submitAttempted || touched.reporterEmail) ? errors.reporterEmail : undefined,
    title: (submitAttempted || touched.title) ? errors.title : undefined,
    description: (submitAttempted || touched.description) ? errors.description : undefined,
  };
  const titleLength = form.title.trim().length;
  const descriptionLength = form.description.trim().length;
  const isFormValid = Object.keys(errors).length === 0;

  function updateField<Key extends keyof FormState>(key: Key, value: FormState[Key]) {
    if (readOnly) return;
    setForm((current) => ({ ...current, [key]: value }));
    if (key === 'reporterEmail' || key === 'title' || key === 'description') {
      setTouched((current) => ({ ...current, [key]: true }));
    }
  }

  function validateForm(state: FormState): FormErrors {
    const nextErrors: FormErrors = {};
    const reporterEmail = state.reporterEmail.trim();
    const title = state.title.trim();
    const description = state.description.trim();

    if (requiresReporter && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
      nextErrors.reporterEmail = t('errors.reporterEmail');
    }
    if (title.length < BUG_REPORT_LIMITS.titleMin) {
      nextErrors.title = t('errors.title', { min: BUG_REPORT_LIMITS.titleMin });
    }
    if (description.length < BUG_REPORT_LIMITS.descriptionMin) {
      nextErrors.description = t('errors.description', { min: BUG_REPORT_LIMITS.descriptionMin });
    }

    return nextErrors;
  }

  function closeAndReset() {
    if (loading) return;
    setForm(INITIAL_FORM_STATE);
    setTouched({});
    setSubmitAttempted(false);
    onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    setSubmitAttempted(true);
    const nextErrors = validateForm(form);
    if (Object.keys(nextErrors).length > 0) {
      toast.error(t('toast.formError'));
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/bug-reports', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...form,
          reporterName: requiresReporter ? form.reporterName : undefined,
          reporterEmail: requiresReporter ? form.reporterEmail : undefined,
          context: form.contextIncluded ? collectContext() : undefined,
        }),
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 429 && typeof body.retryMinutes === 'number') {
          throw new Error(t('toast.rateLimited', { minutes: body.retryMinutes }));
        }
        // The API returns machine codes (or Zod validation text), never
        // user-facing copy — always surface the localized generic message so
        // es/it users never see a raw French/English string.
        throw new Error(t('toast.error'));
      }

      toast.success(t('toast.success', { reference: body.reference ?? t('toast.defaultReference') }));
      setForm(INITIAL_FORM_STATE);
      setTouched({});
      setSubmitAttempted(false);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('toast.error'));
    } finally {
      setLoading(false);
    }
  }

  if (!open) {
    return null;
  }

  return (
    <AppModal
      panelClassName={readOnly ? 'space-view-readonly' : undefined}
      titleId="bug-report-dialog-title"
      title={t('title')}
      description={t('description')}
      icon={<Bug aria-hidden="true" className="h-5 w-5" />}
      closeLabel={t('close')}
      onClose={closeAndReset}
      onBackdropClick={closeAndReset}
      size="xl"
      stickyHeader
      footer={
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">
            {t('footerPrivacy')}{' '}
            <Link
              href={`/${locale}/legal/privacy`}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-orange-600 underline-offset-2 hover:underline dark:text-orange-300"
            >
              {t('privacyPolicyLink')}
            </Link>
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={closeAndReset}
              disabled={loading}
              className="app-control inline-flex items-center justify-center rounded-[16px] px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:text-slate-200"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              form="bug-report-form"
              disabled={readOnly || loading || !isFormValid} data-space-view-disabled={(readOnly && !(loading || !isFormValid)) || undefined}
              className="inline-flex items-center justify-center gap-2 rounded-[16px] bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-[0_18px_34px_-24px_rgba(234, 88, 12,0.9)] transition-colors hover:bg-orange-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Send aria-hidden="true" className="h-4 w-4" />
              )}
              {t('submit')}
            </button>
          </div>
        </div>
      }
    >
      <form id="bug-report-form" onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="rounded-[22px] border border-orange-500/15 bg-orange-500/[0.04] p-4 dark:border-orange-400/15 dark:bg-orange-400/[0.06]">
          <div className="flex gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] bg-orange-600 text-white shadow-[0_16px_30px_-22px_rgba(234, 88, 12,0.8)]">
              <ShieldCheck aria-hidden="true" className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-950 dark:text-white">{t('privacyTitle')}</p>
              <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">
                {t(requiresReporter ? 'privacyDescriptionPublic' : 'privacyDescription')}
              </p>
            </div>
          </div>
        </div>

        {requiresReporter ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bug-report-reporter-name" className="app-form-label">
                {t('fields.reporterName.label')}
              </label>
              <input disabled={readOnly} data-space-view-disabled={readOnly || undefined}
                id="bug-report-reporter-name"
                value={form.reporterName}
                onChange={(event) => updateField('reporterName', event.target.value)}
                maxLength={BUG_REPORT_LIMITS.reporterNameMax}
                autoComplete="name"
                placeholder={t('fields.reporterName.placeholder')}
                className="auth-input-base app-form-input auth-input-neutral"
              />
            </div>

            <div>
              <label htmlFor="bug-report-reporter-email" className="app-form-label">
                {t('fields.reporterEmail.label')}
              </label>
              <input disabled={readOnly} data-space-view-disabled={readOnly || undefined}
                id="bug-report-reporter-email"
                type="email"
                value={form.reporterEmail}
                onChange={(event) => updateField('reporterEmail', event.target.value)}
                onBlur={() => { if (readOnly) return; setTouched((current) => ({ ...current, reporterEmail: true })); }}
                maxLength={BUG_REPORT_LIMITS.reporterEmailMax}
                autoComplete="email"
                required
                placeholder={t('fields.reporterEmail.placeholder')}
                aria-invalid={!!visibleErrors.reporterEmail}
                aria-describedby={visibleErrors.reporterEmail ? 'bug-report-reporter-email-error' : undefined}
                className="auth-input-base app-form-input auth-input-neutral"
              />
              {visibleErrors.reporterEmail ? (
                <p id="bug-report-reporter-email-error" className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-300">
                  {visibleErrors.reporterEmail}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
          <div>
            <label htmlFor="bug-report-title" className="app-form-label">
              {t('fields.title.label')}
            </label>
            <input disabled={readOnly} data-space-view-disabled={readOnly || undefined}
              id="bug-report-title"
              value={form.title}
              onChange={(event) => updateField('title', event.target.value)}
              onBlur={() => { if (readOnly) return; setTouched((current) => ({ ...current, title: true })); }}
              minLength={BUG_REPORT_LIMITS.titleMin}
              maxLength={BUG_REPORT_LIMITS.titleMax}
              required
              placeholder={t('fields.title.placeholder')}
              aria-invalid={!!visibleErrors.title}
              aria-describedby="bug-report-title-help"
              className="auth-input-base app-form-input auth-input-neutral"
            />
            <p
              id="bug-report-title-help"
              className={`mt-1.5 text-xs ${visibleErrors.title ? 'font-medium text-rose-600 dark:text-rose-300' : 'text-slate-500 dark:text-slate-400'}`}
            >
              {visibleErrors.title ?? t('fields.title.hint', { count: titleLength, min: BUG_REPORT_LIMITS.titleMin })}
            </p>
          </div>

          <div>
            <label htmlFor="bug-report-severity" className="app-form-label">
              {t('fields.severity.label')}
            </label>
            <select disabled={readOnly} data-space-view-disabled={readOnly || undefined}
              id="bug-report-severity"
              value={form.severity}
              onChange={(event) => updateField('severity', event.target.value as Severity)}
              className="auth-input-base app-form-input auth-input-neutral"
            >
              {SEVERITIES.map((severity) => (
                <option key={severity} value={severity}>
                  {t(`severity.${severity}`)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="bug-report-description" className="app-form-label">
            {t('fields.description.label')}
          </label>
          <textarea disabled={readOnly} data-space-view-disabled={readOnly || undefined}
            id="bug-report-description"
            value={form.description}
            onChange={(event) => updateField('description', event.target.value)}
            onBlur={() => { if (readOnly) return; setTouched((current) => ({ ...current, description: true })); }}
            minLength={BUG_REPORT_LIMITS.descriptionMin}
            maxLength={BUG_REPORT_LIMITS.descriptionMax}
            rows={5}
            required
            placeholder={t('fields.description.placeholder')}
            aria-invalid={!!visibleErrors.description}
            aria-describedby="bug-report-description-help"
            className="auth-input-base app-form-input auth-input-neutral min-h-[9rem] resize-y"
          />
          <p
            id="bug-report-description-help"
            className={`mt-1.5 text-xs ${visibleErrors.description ? 'font-medium text-rose-600 dark:text-rose-300' : 'text-slate-500 dark:text-slate-400'}`}
          >
            {visibleErrors.description ?? t('fields.description.hint', { count: descriptionLength, min: BUG_REPORT_LIMITS.descriptionMin })}
          </p>
        </div>

        <details className="rounded-[18px] border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <summary className="cursor-pointer text-sm font-semibold text-slate-950 dark:text-white">
            {t('details.title')}
          </summary>
          <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">
            {t('details.description')}
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bug-report-expected" className="app-form-label">
                {t('fields.expected.label')}
              </label>
              <textarea disabled={readOnly} data-space-view-disabled={readOnly || undefined}
                id="bug-report-expected"
                value={form.expectedBehavior}
                onChange={(event) => updateField('expectedBehavior', event.target.value)}
                maxLength={BUG_REPORT_LIMITS.detailMax}
                rows={3}
                placeholder={t('fields.expected.placeholder')}
                className="auth-input-base app-form-input auth-input-neutral min-h-[7rem] resize-y"
              />
            </div>

            <div>
              <label htmlFor="bug-report-actual" className="app-form-label">
                {t('fields.actual.label')}
              </label>
              <textarea disabled={readOnly} data-space-view-disabled={readOnly || undefined}
                id="bug-report-actual"
                value={form.actualBehavior}
                onChange={(event) => updateField('actualBehavior', event.target.value)}
                maxLength={BUG_REPORT_LIMITS.detailMax}
                rows={3}
                placeholder={t('fields.actual.placeholder')}
                className="auth-input-base app-form-input auth-input-neutral min-h-[7rem] resize-y"
              />
            </div>
          </div>

          <div className="mt-4">
            <label htmlFor="bug-report-steps" className="app-form-label">
              {t('fields.steps.label')}
            </label>
            <textarea disabled={readOnly} data-space-view-disabled={readOnly || undefined}
              id="bug-report-steps"
              value={form.stepsToReproduce}
              onChange={(event) => updateField('stepsToReproduce', event.target.value)}
              maxLength={BUG_REPORT_LIMITS.detailMax}
              rows={3}
              placeholder={t('fields.steps.placeholder')}
              className="auth-input-base app-form-input auth-input-neutral min-h-[7rem] resize-y"
            />
          </div>
        </details>

        <div className="rounded-[18px] border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p
                id="bug-report-context-label"
                className="flex items-center gap-2 text-sm font-semibold text-slate-950 dark:text-white"
              >
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-emerald-500" />
                {t('context.label')}
              </p>
              <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">
                {t('context.description', { locale: locale.toUpperCase() })}
              </p>
            </div>
            <button disabled={readOnly} data-space-view-disabled={readOnly || undefined}
              type="button"
              role="switch"
              aria-checked={form.contextIncluded}
              aria-labelledby="bug-report-context-label"
              onClick={() => updateField('contextIncluded', !form.contextIncluded)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                form.contextIncluded
                  ? 'border-orange-500/30 bg-orange-600'
                  : 'border-slate-300 bg-slate-200 dark:border-white/10 dark:bg-white/10'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  form.contextIncluded ? 'translate-x-5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
          <div className="mt-3 rounded-[14px] border border-slate-200/80 bg-white/70 p-3 dark:border-white/10 dark:bg-white/[0.03]">
            <p className={`text-xs font-semibold ${form.contextIncluded ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}>
              {form.contextIncluded ? t('context.statusOn') : t('context.statusOff')}
            </p>
            {form.contextIncluded ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {['page', 'browser', 'screen', 'theme', 'language'].map((item) => (
                  <span
                    key={item}
                    className="rounded-full border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300"
                  >
                    {item === 'language'
                      ? t(`context.items.${item}`, { locale: locale.toUpperCase() })
                      : t(`context.items.${item}`)}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </form>
    </AppModal>
  );
}

export function BugReportDialog(props: ComponentProps<typeof BugReportDialogContent>) {
  return <BugReportDialogContent {...props} />;
}

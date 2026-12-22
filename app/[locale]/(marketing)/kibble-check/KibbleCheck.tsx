'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Cat, Check, Dog } from 'lucide-react';
import { asksAdultWeight, readKibbleForm, refusalAsFieldError, type FieldErrors, type KibbleField } from '@/lib/kibble-check/form';
import { formatKibbleNumber } from '@/lib/kibble-check/presentation';
import { EMPTY_KIBBLE_DRAFT, readKibbleAnswer, readKibbleDraft, saveKibbleAnswer, saveKibbleDraft, type KibbleAnswer, type KibbleDraft } from '@/lib/kibble-check/session';
import { KIBBLE_DENSITY_UNCERTAINTY, STANDARD_KIBBLE_DENSITY, type KibbleCheckResult } from '@/lib/kibble-check/types';
import { cardClass, choiceClass, Choices, KibbleHelp, linkClass, NumberField, primaryClass, selectedClass, unselectedClass } from './fields';
import { KibbleResult } from './KibbleResult';

const SPECIES = [{ value: 'dog', Icon: Dog }, { value: 'cat', Icon: Cat }] as const;

/** Changing one answer clears the errors it can have caused. */
const CLEARED_ERRORS: Partial<Record<keyof KibbleDraft, KibbleField[]>> = {
  species: ['weight', 'age', 'adultWeight', 'grams'],
  ageUnit: ['age', 'adultWeight'],
  age: ['age'],
  weight: ['weight', 'adultWeight'],
  adultWeight: ['adultWeight'],
  grams: ['grams'],
  density: ['density'],
};

/** Bring an element to the top of the screen, under the fixed header. */
function revealBelowHeader(target: HTMLElement, focusTarget = target) {
  const header = document.querySelector<HTMLElement>('header.fixed');
  target.style.scrollMarginTop = `${(header?.getBoundingClientRect().bottom ?? 0) + 16}px`;
  focusTarget.focus({ preventScroll: true });
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
}

export default function KibbleCheck({ minAgeMonths }: { minAgeMonths: number }) {
  const t = useTranslations('kibbleCheck');
  const locale = useLocale();
  const [draft, setDraft] = useState<KibbleDraft>(EMPTY_KIBBLE_DRAFT);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [densityOpen, setDensityOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<KibbleAnswer | null>(null);
  const request = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const format = (value: number, digits = 0) => formatKibbleNumber(value, locale, digits);
  const months = draft.ageUnit === 'months';

  // The answers and the result survive a reload and a change of language. They
  // are read after hydration: the server cannot know them.
  useEffect(() => {
    const restored = readKibbleDraft();
    const frame = requestAnimationFrame(() => {
      if (!restored) return;
      setDraft(restored);
      setDensityOpen(restored.density !== '');
      setAnswer(readKibbleAnswer(restored));
    });
    return () => {
      cancelAnimationFrame(frame);
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (answer && resultRef.current) revealBelowHeader(resultRef.current);
  }, [answer]);

  function show(next: KibbleAnswer | null) {
    setAnswer(next);
    saveKibbleAnswer(next);
  }

  function edit() {
    show(null);
    requestAnimationFrame(() => { if (formRef.current) revealBelowHeader(formRef.current); });
  }

  function update(patch: Partial<KibbleDraft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    saveKibbleDraft(next);
    setFormError(null);
    setErrors((previous) => {
      const remaining = { ...previous };
      for (const key of Object.keys(patch) as (keyof KibbleDraft)[]) {
        for (const field of CLEARED_ERRORS[key] ?? []) delete remaining[field];
      }
      return remaining;
    });
  }

  function showErrors(next: FieldErrors) {
    setErrors(next);
    if (next.density) setDensityOpen(true);
    requestAnimationFrame(() => {
      const input = formRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]');
      const field = input?.closest<HTMLElement>('[data-kibble-field]');
      if (input && field) revealBelowHeader(field, input);
    });
  }

  const errorText = (field: KibbleField) => {
    const error = errors[field];
    if (!error) return undefined;
    // 0.5 kg keeps its decimal, 100 kg has none.
    const values = Object.fromEntries(Object.entries(error.values ?? {}).map(([name, value]) => [name, format(value, Number.isInteger(value) ? 0 : 1)]));
    return t(error.key, values);
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const form = readKibbleForm(draft);
    if ('errors' in form) {
      showErrors(form.errors);
      return;
    }

    setErrors({});
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch('/api/kibble-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form.input),
        signal: controller.signal,
      });
      const data = await response.json() as { result?: KibbleCheckResult; code?: string };
      if (data.result) {
        show({ input: form.input, result: data.result });
        return;
      }
      const refused = refusalAsFieldError(data.code ?? '');
      if (refused) showErrors(refused);
      else setFormError(t(data.code === 'rateLimit' ? 'errors.rateLimit' : data.code === 'invalid' ? 'errors.invalid' : 'errors.failed'));
    } catch {
      setFormError(t('errors.failed'));
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-lg px-4 pb-8 pt-4 text-slate-900 sm:pt-6 dark:text-slate-100">
      <header className="mb-5">
        <h1 className="text-balance font-display text-[26px] font-semibold leading-[1.1] tracking-[-0.04em] text-slate-950 min-[375px]:text-[30px] dark:text-white">{t('title')}</h1>
        <p className="mt-2 text-[14px] leading-5 text-slate-600 dark:text-slate-300">{t('subtitle')}</p>
        <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-300">{t('scope', { min: minAgeMonths })}</p>
      </header>

      {answer ? (
        <div ref={resultRef} tabIndex={-1} aria-live="polite" className="outline-none">
          <KibbleResult input={answer.input} result={answer.result} />
          <button type="button" onClick={edit} className={`${linkClass} mt-2`}>{t('edit')}</button>
        </div>
      ) : (
        <form ref={formRef} tabIndex={-1} onSubmit={submit} noValidate aria-busy={busy} className="outline-none">
          <div className={`${cardClass} space-y-6`}>
            <fieldset className="min-w-0">
              <legend className="mb-3 text-[15px] font-bold leading-6">{t('species')}</legend>
              <div className="grid grid-cols-2 gap-3">
                {SPECIES.map(({ value, Icon }) => {
                  const selected = draft.species === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => update({ species: value })}
                      className={`${choiceClass} relative flex min-h-28 flex-col items-center justify-center gap-2 rounded-[22px] text-base ${selected ? selectedClass : unselectedClass}`}
                    >
                      <Icon aria-hidden="true" className="h-9 w-9" strokeWidth={1.5} />
                      <span>{t(value)}</span>
                      {selected && (
                        <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-orange-700 text-white dark:bg-orange-300 dark:text-slate-950">
                          <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <NumberField id="kibble-weight" label={t('weight')} suffix={t('form.weightUnit')} error={errorText('weight')} inputMode="decimal" maxLength={8} value={draft.weight} onChange={(event) => update({ weight: event.target.value })} />

            <div>
              <NumberField id="kibble-age" label={t(months ? 'ageMonths' : 'ageYears')} error={errorText('age')} inputMode={months ? 'numeric' : 'decimal'} maxLength={5} value={draft.age} onChange={(event) => update({ age: event.target.value })} />
              <button type="button" className="mt-1 min-h-11 text-left text-sm underline" onClick={() => update({ ageUnit: months ? 'years' : 'months', age: '' })}>
                {t(months ? 'ageInYears' : 'ageUnderOne')}
              </button>
            </div>

            {asksAdultWeight(draft) && (
              <div>
                <NumberField id="kibble-adult-weight" label={t('form.adultWeightLabel')} suffix={t('form.weightUnit')} error={errorText('adultWeight')} inputMode="decimal" maxLength={8} placeholder={t('form.adultWeightPlaceholder')} value={draft.adultWeight} onChange={(event) => update({ adultWeight: event.target.value })} />
                <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-300">{t('form.adultWeightHint')}</p>
              </div>
            )}

            <Choices
              legend={t('neutered')}
              options={(['yes', 'no'] as const).map((value) => ({ value, label: t(value) }))}
              selected={draft.neutered ? 'yes' : 'no'}
              onSelect={(value) => update({ neutered: value === 'yes' })}
            />
            <Choices
              legend={t('activity')}
              options={(['low', 'moderate', 'high'] as const).map((value) => ({ value, label: t(value) }))}
              selected={draft.activity}
              onSelect={(value) => update({ activity: value })}
            />

            <div className="space-y-3 border-t border-orange-200 pt-6 dark:border-slate-700">
              <NumberField id="kibble-grams" label={t('grams')} suffix={t('gramsUnit')} error={errorText('grams')} inputMode="numeric" maxLength={5} value={draft.grams} onChange={(event) => update({ grams: event.target.value })} />
              <KibbleHelp
                label={(
                  <button type="button" aria-expanded={densityOpen} aria-controls="kibble-density-field" onClick={() => setDensityOpen((value) => !value)} className="min-h-11 py-3 text-left text-[13px] font-semibold leading-5 text-slate-600 underline underline-offset-4 dark:text-slate-300">
                    {t('densityLink')}
                  </button>
                )}
              >
                {t('densityHelp', { density: format(STANDARD_KIBBLE_DENSITY), uncertainty: format(KIBBLE_DENSITY_UNCERTAINTY * 100) })}
              </KibbleHelp>
              <div id="kibble-density-field" hidden={!densityOpen}>
                <NumberField id="kibble-density" label={t('density')} suffix={t('densityUnit')} error={errorText('density')} inputMode="decimal" maxLength={7} value={draft.density} onChange={(event) => update({ density: event.target.value })} />
              </div>
            </div>
          </div>
          {formError && <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-300">{formError}</p>}
          {/* Not `disabled` while it waits: the keyboard would lose its place. */}
          <button type="submit" aria-disabled={busy} className={`${primaryClass} mt-5`}>{t(busy ? 'loading' : 'submit')}</button>
        </form>
      )}

      <p className="mt-6 text-center text-xs leading-5 text-slate-600 dark:text-slate-300">{t('notVetAdvice')}</p>
    </div>
  );
}

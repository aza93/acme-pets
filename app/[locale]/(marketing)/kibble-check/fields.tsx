'use client';

import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';

export const cardClass = 'rounded-[26px] border border-orange-200 bg-[#fffaf3] p-4 shadow-[0_18px_40px_-34px_rgba(15,23,42,0.12)] dark:border-slate-700 dark:bg-slate-900 min-[375px]:p-5';
export const primaryClass = 'flex min-h-14 w-full items-center justify-center rounded-[1.4rem] bg-orange-700 px-4 py-3 text-center text-[15px] font-extrabold leading-6 text-white shadow-[inset_0_2px_0_rgba(255,255,255,0.22),0_12px_26px_-12px_rgba(194,65,12,0.5)] hover:bg-orange-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-orange-700 aria-disabled:cursor-wait dark:bg-orange-300 dark:text-slate-950 dark:hover:bg-orange-200 dark:focus-visible:outline-orange-300 min-[375px]:text-base';
export const choiceClass = 'min-h-14 min-w-0 rounded-2xl border px-3 py-3 text-center text-sm font-semibold leading-5 whitespace-normal break-normal hyphens-none transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700 dark:focus-visible:outline-orange-300';
export const selectedClass = 'border-orange-600 bg-orange-50 text-orange-900 dark:border-orange-300 dark:bg-slate-800 dark:text-orange-100';
export const unselectedClass = 'border-slate-300 bg-white text-slate-800 hover:border-orange-600 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-orange-300';
export const linkClass = 'flex min-h-11 w-full items-center justify-center px-2 text-center text-[13px] font-semibold leading-5 text-slate-600 underline decoration-slate-300 underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-700 dark:text-slate-300 dark:decoration-slate-600 dark:focus-visible:outline-orange-300';

export function NumberField({ id, label, suffix, error, ...props }: ComponentProps<'input'> & { id: string; label: string; suffix?: string; error?: string }) {
  return (
    <div data-kibble-field className="min-w-0">
      <label className="block text-[15px] font-bold leading-6" htmlFor={id}>{label}</label>
      <span className={`mt-2 flex min-w-0 items-center rounded-2xl border bg-white focus-within:outline focus-within:outline-2 dark:bg-slate-900 ${error ? 'border-red-700 focus-within:outline-red-700 dark:border-red-300 dark:focus-within:outline-red-300' : 'border-slate-300 focus-within:outline-orange-700 dark:border-slate-600 dark:focus-within:outline-orange-300'}`}>
        <input
          {...props}
          id={id}
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          className="min-h-14 w-full min-w-0 rounded-2xl bg-white px-4 text-xl font-semibold tabular-nums text-slate-950 outline-none placeholder:text-base placeholder:font-normal placeholder:text-slate-500 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-400"
        />
        {suffix && <span className="shrink-0 pr-4 text-sm font-semibold text-slate-600 dark:text-slate-300">{suffix}</span>}
      </span>
      {error && <p id={`${id}-error`} role="alert" className="mt-2 text-sm leading-5 text-red-700 dark:text-red-300">{error}</p>}
    </div>
  );
}

export function Choices<T extends string>({ legend, options, selected, onSelect }: {
  legend: string;
  options: readonly { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-[15px] font-bold leading-6">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === selected}
            onClick={() => onSelect(value)}
            className={`${choiceClass} flex-1 basis-24 ${value === selected ? selectedClass : unselectedClass}`}
          >
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Inline disclosure: never covers a figure or a button, even at 320 px. */
export function KibbleHelp({ label, children }: { label: ReactNode; children: ReactNode }) {
  const t = useTranslations('kibbleCheck');
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="min-w-0">{label}</div>
        <button
          type="button"
          aria-label={t('details')}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
          onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false); }}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-700 hover:bg-orange-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-700 dark:text-slate-100 dark:hover:bg-slate-800 dark:focus-visible:outline-orange-300"
        >
          <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-500 bg-white text-xs font-bold dark:border-slate-300 dark:bg-slate-800">?</span>
        </button>
      </div>
      <div id={id} hidden={!open} className="mt-2 rounded-2xl border border-slate-300 bg-white p-3 text-sm font-normal leading-6 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
        {children}
      </div>
    </div>
  );
}

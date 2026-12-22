import { ChevronDown } from 'lucide-react';

/** Questions that open one by one, without JavaScript. */
export function FaqList({ items }: { items: { question: string; answer: string }[] }) {
  return (
    <div className="mt-6 space-y-3">
      {items.map(({ question, answer }) => (
        <details key={question} className="group rounded-2xl border border-slate-200/80 bg-white/70 px-5 py-2 dark:border-white/10 dark:bg-white/[0.03] sm:px-6">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-slate-900 dark:text-white [&::-webkit-details-marker]:hidden">
            {question}
            <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
          </summary>
          <p className="pb-3 pt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">{answer}</p>
        </details>
      ))}
    </div>
  );
}

import type { ReactNode } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { authSubmitClass } from './field-class';

/**
 * Never `disabled` while the answer is awaited: that drops the focus, and a
 * keyboard starts again from the top of the page. The forms ignore a second click.
 */
export function SubmitButton({ busy, busyLabel, children }: { busy: boolean; busyLabel: string; children: ReactNode }) {
  return (
    <button type="submit" aria-disabled={busy} className={authSubmitClass}>
      {busy
        ? <><Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" />{busyLabel}</>
        : <>{children}<ArrowRight aria-hidden="true" className="h-5 w-5" /></>}
    </button>
  );
}

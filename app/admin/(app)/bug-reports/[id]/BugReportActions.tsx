'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Clock3, Loader2, Save, type LucideIcon } from 'lucide-react';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import type { BugReportStatus, BugReportSeverity } from '@/lib/generated/prisma/client';
import { keepDraft, readDraft, sameTriage, type Triage } from './triage-draft';

const STATUS_OPTIONS: Array<{ value: BugReportStatus; label: string; description: string }> = [
  { value: 'new', label: 'New', description: 'to be read' },
  { value: 'triaged', label: 'Triaged', description: 'cause known' },
  { value: 'in_progress', label: 'In progress', description: 'being worked on' },
  { value: 'waiting_user', label: 'Waiting', description: 'for the customer' },
  { value: 'fixed', label: 'Fixed', description: 'fix released' },
  { value: 'duplicate', label: 'Duplicate', description: 'already tracked' },
  { value: 'closed', label: 'Closed', description: 'no follow-up' },
];

const SEVERITY_OPTIONS: Array<{ value: BugReportSeverity; label: string; description: string }> = [
  { value: 'low', label: 'Minor', description: 'comfort' },
  { value: 'medium', label: 'Annoying', description: 'harder to use' },
  { value: 'high', label: 'Major', description: 'a task is stuck' },
  { value: 'critical', label: 'Blocking', description: 'cannot use the app' },
];

const QUICK_ACTIONS: Array<{ label: string; status: BugReportStatus; icon: LucideIcon }> = [
  { label: 'Start working on it', status: 'in_progress', icon: Clock3 },
  { label: 'Mark as fixed', status: 'fixed', icon: CheckCircle2 },
];

const STATUS_TONES: Record<BugReportStatus, string> = {
  new: 'border-amber-300/30 bg-amber-300/10 text-amber-100',
  triaged: 'border-orange-300/30 bg-orange-300/10 text-orange-100',
  in_progress: 'border-orange-300/30 bg-orange-300/10 text-orange-100',
  waiting_user: 'border-orange-300/30 bg-orange-300/10 text-orange-100',
  fixed: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-100',
  duplicate: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-200',
  closed: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-200',
};

const SEVERITY_TONES: Record<BugReportSeverity, string> = {
  low: 'border-zinc-500/30 bg-zinc-500/10 text-zinc-200',
  medium: 'border-orange-300/30 bg-orange-300/10 text-orange-100',
  high: 'border-amber-300/30 bg-amber-300/10 text-amber-100',
  critical: 'border-rose-300/30 bg-rose-300/10 text-rose-100',
};

export function BugReportActions({
  reportId,
  initialStatus,
  initialSeverity,
  initialAdminNote,
}: {
  reportId: string;
  initialStatus: BugReportStatus;
  initialSeverity: BugReportSeverity;
  initialAdminNote: string;
}) {
  const router = useRouter();
  // Sent back with each save: the server refuses one made on top of a change
  // this page has not seen.
  const [loaded, setLoaded] = useState<Triage>({ status: initialStatus, severity: initialSeverity, adminNote: initialAdminNote });
  const [triage, setTriage] = useState(loaded);
  // A save answers later: it has to find what was typed in the meantime.
  const latest = useRef(triage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const { status, severity, adminNote } = triage;
  const unsaved = !sameTriage(triage, loaded);

  function show(next: Triage, server: Triage) {
    latest.current = next;
    setTriage(next);
    keepDraft(reportId, server, next);
  }

  function change(next: Partial<Triage>) {
    setSuccess(null);
    show({ ...latest.current, ...next }, loaded);
  }

  // Read once the page is live: the server has no browser to read it from, and
  // both have to draw the same thing first.
  useEffect(() => {
    const draft = readDraft(reportId, loaded);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (draft) show(draft, loaded);
    // On arrival only: later on, this page is what writes the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportId]);

  async function handleSave() {
    const sent = latest.current;
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await fetch(`/api/admin/bug-reports/${reportId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...sent, loaded }),
      });

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.error ?? `Update failed (${response.status})`);
      }

      const saved = { ...sent, adminNote: body.report.adminNote ?? '' };
      setLoaded(saved);
      show(sameTriage(latest.current, sent) ? saved : latest.current, saved);
      setSuccess('Report updated.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {QUICK_ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.status}
              type="button"
              onClick={() => change({ status: action.status })}
              className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/15 hover:bg-white/[0.08]"
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5" />
              {action.label}
            </button>
          );
        })}
      </div>

      <fieldset>
        <legend className="mb-2 block text-[10px] uppercase tracking-wider text-zinc-500">
          Status
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {STATUS_OPTIONS.map((option) => {
            const selected = status === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => change({ status: option.value })}
                aria-pressed={selected}
                className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                  selected
                    ? STATUS_TONES[option.value]
                    : 'border-white/10 bg-white/[0.025] text-zinc-400 hover:border-white/20 hover:bg-white/[0.05] hover:text-zinc-200'
                }`}
              >
                <span className="block text-sm font-semibold">{option.label}</span>
                <span className="mt-0.5 block text-[11px] opacity-70">{option.description}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 block text-[10px] uppercase tracking-wider text-zinc-500">
          Severity
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {SEVERITY_OPTIONS.map((option) => {
            const selected = severity === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => change({ severity: option.value })}
                aria-pressed={selected}
                className={`rounded-xl border px-3 py-2 text-left transition-colors ${
                  selected
                    ? SEVERITY_TONES[option.value]
                    : 'border-white/10 bg-white/[0.025] text-zinc-400 hover:border-white/20 hover:bg-white/[0.05] hover:text-zinc-200'
                }`}
              >
                <span className="block text-sm font-semibold">{option.label}</span>
                <span className="mt-0.5 block text-[11px] opacity-70">{option.description}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div>
        <label htmlFor="bug-admin-note" className="mb-1.5 block text-[10px] uppercase tracking-wider text-zinc-500">
          Internal note
          <InfoTip label="Explanation: internal note" text="Diagnosis, guess, link to a ticket or decision. Only the admin sees this note." />
        </label>
        <textarea
          id="bug-admin-note"
          value={adminNote}
          onChange={(event) => change({ adminNote: event.target.value })}
          rows={7}
          placeholder={"Diagnosis:\nImpact:\nDecision:\nNext step:"}
          className="w-full resize-y rounded-xl border border-white/10 bg-zinc-950/60 px-3 py-2.5 text-sm leading-6 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
        />
      </div>

      <div>
        {error && <p className="mb-3 text-xs leading-5 text-rose-400" role="alert">{error}</p>}
        {!error && unsaved && <p className="mb-3 text-xs leading-5 text-amber-300">Not saved yet.</p>}
        {success && <p className="mb-3 text-xs leading-5 text-emerald-400" role="status">{success}</p>}
        <button type="button" onClick={handleSave} disabled={loading} data-variant="primary" className="admin-button w-full">
          {loading ? (
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          ) : (
            <Save aria-hidden="true" className="h-4 w-4" />
          )}
          Save
        </button>
      </div>
    </div>
  );
}

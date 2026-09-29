'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Clock3, Loader2, Save, type LucideIcon } from 'lucide-react';
import { InfoTip } from '@/app/admin/_components/InfoTip';
import type { BugReportStatus, BugReportSeverity } from '@/lib/generated/prisma/client';

const STATUS_OPTIONS: Array<{ value: BugReportStatus; label: string; description: string }> = [
  { value: 'new', label: 'Nouveau', description: 'à qualifier' },
  { value: 'triaged', label: 'Trié', description: 'diagnostic fait' },
  { value: 'in_progress', label: 'En cours', description: 'pris en charge' },
  { value: 'waiting_user', label: 'Attente', description: 'retour user' },
  { value: 'fixed', label: 'Corrigé', description: 'fix livré' },
  { value: 'duplicate', label: 'Doublon', description: 'déjà suivi' },
  { value: 'closed', label: 'Fermé', description: 'sans suite' },
];

const SEVERITY_OPTIONS: Array<{ value: BugReportSeverity; label: string; description: string }> = [
  { value: 'low', label: 'Mineur', description: 'confort' },
  { value: 'medium', label: 'Gênant', description: 'usage dégradé' },
  { value: 'high', label: 'Important', description: 'workflow bloqué' },
  { value: 'critical', label: 'Bloquant', description: 'prod cassée' },
];

const QUICK_ACTIONS: Array<{ label: string; status: BugReportStatus; icon: LucideIcon }> = [
  { label: 'Prendre en charge', status: 'in_progress', icon: Clock3 },
  { label: 'Marquer corrigé', status: 'fixed', icon: CheckCircle2 },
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
  const [status, setStatus] = useState<BugReportStatus>(initialStatus);
  const [severity, setSeverity] = useState<BugReportSeverity>(initialSeverity);
  const [adminNote, setAdminNote] = useState(initialAdminNote);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSave() {
    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const response = await fetch(`/api/admin/bug-reports/${reportId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status,
          severity,
          adminNote,
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error ?? `Échec de la mise à jour (${response.status})`);
      }

      setSuccess('Signalement mis à jour.');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la mise à jour');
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
              onClick={() => setStatus(action.status)}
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
          Statut
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {STATUS_OPTIONS.map((option) => {
            const selected = status === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setStatus(option.value)}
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
          Gravité
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {SEVERITY_OPTIONS.map((option) => {
            const selected = severity === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setSeverity(option.value)}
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
          Note interne
          <InfoTip label="Explication — note interne" text="Note de triage, hypothèse, lien de ticket ou décision produit. Cette note reste visible uniquement en admin." />
        </label>
        <textarea
          id="bug-admin-note"
          value={adminNote}
          onChange={(event) => setAdminNote(event.target.value)}
          rows={7}
          placeholder={"Diagnostic :\nImpact :\nDécision :\nProchaine action :"}
          className="w-full resize-y rounded-xl border border-white/10 bg-zinc-950/60 px-3 py-2.5 text-sm leading-6 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-h-5">
          {error ? <p className="text-xs text-rose-400" role="alert">{error}</p> : null}
          {success ? <p className="text-xs text-emerald-400">{success}</p> : null}
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3.5 py-2 text-sm font-medium text-zinc-100 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? (
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
          ) : (
            <Save aria-hidden="true" className="h-4 w-4" />
          )}
          Enregistrer
        </button>
      </div>
    </div>
  );
}

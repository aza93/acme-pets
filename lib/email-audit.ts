const REASONS: Record<string, string> = {
  one_time_token: 'The one-time link was taken out before this e-mail was stored.',
  bug_report_contains_user_free_text: 'Not kept: it repeats what the person wrote. Read it under Bug reports.',
};

/** What the audit row of an e-mail kept of its body, and why it is not all of
 *  it (written by buildTrackedContent, lib/email/audit.ts). */
export function getEmailPreview(metadata: unknown): { html: string | null; reason: string | null } {
  const { previewHtml = null, contentRedactionReason: reason = null } = (metadata ?? {}) as {
    previewHtml?: string | null;
    contentRedactionReason?: string | null;
  };
  return { html: previewHtml, reason: reason && (REASONS[reason] ?? reason) };
}

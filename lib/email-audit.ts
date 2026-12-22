export type EmailPreviewMode = 'exact' | 'redacted' | 'hidden';

const SENSITIVE_EMAIL_TYPES = new Set(['verification', 'password_reset']);

function getMetadataValue(metadata: unknown, key: string): unknown {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return null;
  }

  return (metadata as Record<string, unknown>)[key] ?? null;
}

function getMetadataString(metadata: unknown, key: string): string | null {
  const value = getMetadataValue(metadata, key);
  return typeof value === 'string' ? value : null;
}

export function getEmailPreviewState(metadata: unknown): {
  html: string | null;
  mode: EmailPreviewMode;
  reason: string | null;
} {
  const previewHtml = getMetadataString(metadata, 'previewHtml');
  const contentMode = getMetadataString(metadata, 'contentMode');
  const reason = getMetadataString(metadata, 'contentRedactionReason');

  if (previewHtml) {
    return {
      html: previewHtml,
      mode: contentMode === 'redacted' || contentMode === 'hidden' ? contentMode : 'exact',
      reason,
    };
  }

  const emailType = getMetadataString(metadata, 'emailType');
  if (emailType && SENSITIVE_EMAIL_TYPES.has(emailType)) {
    return {
      html: null,
      mode: 'hidden',
      reason: reason ?? 'one_time_token',
    };
  }

  const legacyHtml = getMetadataString(metadata, 'html');
  return {
    html: legacyHtml,
    mode: legacyHtml ? 'exact' : 'hidden',
    reason,
  };
}

export function hasEmailPreview(metadata: unknown): boolean {
  return !!getEmailPreviewState(metadata).html;
}

export function formatEmailPreviewReason(reason: string | null): string | null {
  if (!reason) return null;

  const labels: Record<string, string> = {
    one_time_token: 'The full content was masked because it held a one-time link.',
    bug_report_contains_user_free_text:
      'The content is not kept: it repeats the message the person wrote. Read it under Bug reports.',
    bug_report_metadata_only:
      'Only the details of the report are kept here. Read the message under Bug reports.',
  };

  return labels[reason] ?? reason;
}

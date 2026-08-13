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

export function getEmailPreviewEmailType(metadata: unknown): string | null {
  return getMetadataString(metadata, 'emailType');
}

export function formatEmailPreviewReason(reason: string | null): string | null {
  if (!reason) return null;

  const labels: Record<string, string> = {
    one_time_token: 'Le contenu complet a été masqué car il contenait un lien à usage unique.',
    body_contains_pet_profiles:
      'Le contenu réel n’est pas conservé : il contient les profils des animaux du compte (minimisation RGPD). L’aperçu ci-dessous est un exemple générique du modèle envoyé, avec des données fictives.',
    feedback_contains_user_free_text:
      'Le contenu réel n’est pas conservé : il reprend le message écrit par la personne. Le texte se lit dans Feedback.',
    bug_report_contains_user_free_text:
      'Le contenu réel n’est pas conservé : il reprend le message écrit par la personne. Le texte se lit dans Bugs.',
    bug_report_metadata_only:
      'Seules les métadonnées du signalement sont conservées ici — le message se lit dans Bugs.',
  };

  return labels[reason] ?? reason;
}

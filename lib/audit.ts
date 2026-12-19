import { Prisma } from '@/lib/generated/prisma/client';
import { prisma } from './prisma';
import { logger } from './logger';
import { refreshConversionScore } from './conversion-score-service';

// Canonical action codes. Adding a new code = new line here so we get a
// grep-friendly view of every auditable event in the app.
export type AuditAction =
  | 'account.activated'
  | 'account.logged_in'
  | 'account.login_failed'
  | 'account.google_linked'
  // Verify-before-switch email change: requested = token sent to the new
  // address, changed = the new inbox confirmed and the switch was applied.
  | 'account.email_change_requested'
  | 'account.email_changed'
  | 'gdpr.erasure.requested'
  | 'gdpr.erasure.completed'
  // Automatic erasure triggered by the inactivity-purge cron (no admin actor).
  | 'inactivity.erasure.triggered'
  | 'gdpr.export.requested'
  | 'gdpr.profile.updated'
  | 'user.settings.updated'
  | 'password.reset.requested'
  // A rescue access link was mailed to an account whose activation link had
  // already been consumed (lib/access-link.ts). The row says WHO was handed a
  // one-shot session credential and from which network — never the credential
  // itself. The sign-in that follows is journaled separately as
  // `account.logged_in` with provider `access-link`.
  | 'access_link.requested'
  // The same rescue access, but SENT by an admin from the support sheet
  // (lib/admin/access-link-admin.ts) instead of asked for by the person: the
  // row names the admin who sent it and the life of the link, never the link.
  | 'access_link.sent_by_admin'
  // The owner re-opened an activation link an antispam robot (or a mail
  // client's in-app browser) had already consumed, within minutes and before
  // anyone had ever signed in: the screen signed them in instead of asking for
  // a rescue e-mail (lib/reopened-activation-login.ts). The row is ALSO the
  // marker that this can happen only once per account, so it is written inside
  // the transaction that mints the credential — never after it.
  | 'account.reopened_link_login'
  // First password of an account the calculator wall enrolled WITHOUT one
  // (/choose-password). Never a CHANGE — the route refuses an account that
  // already has a hash — so support can read it as « this account stopped
  // depending on its 7-day session on that day ».
  | 'password.chosen'
  // An address the signup refused, with the address itself and WHY. The
  // browser beacon only reports « rejected » and its detail column accepts no
  // « @ », so the admin timeline printed two identical « adresse envoyée »
  // lines and a tooltip that named no address (founder 15/09). The refusal is
  // decided server-side, so it is recorded server-side, here — the audit is
  // already the identity-carrying table, the funnel stays anonymous.
  | 'signup.rejected'
  // A pending signup moved to another address after the mail provider refused
  // the first one (lib/pending-email-correction): `from`, `to` and the visit.
  // Same reason as above — the funnel line cannot name an address, and the
  // account sheet must still say which address was typed and refused.
  | 'signup.email_corrected'
  | 'checkout.started'
  // `email.sending` is the mark-before-send sentinel written by lifecycle
  // crons (e.g. beta-ending-warning) BEFORE the SMTP call so a retry skips a
  // user already being sent to; the dedup query reads it alongside sent/dlq.
  | 'email.sending'
  | 'email.sent'
  | 'email.failed'
  | 'email.queued_dlq'
  | 'email.retry_skipped'
  | 'email.provider_event'
  | 'email.suppressed'
  | 'email.skipped_suppressed'
  | 'email.skipped_paced'
  // Pausable email skipped during a repeated-transient-bounce backoff window.
  | 'email.skipped_backoff'
  // One row per scheduled-job execution (lib/cron-run.ts). Carries only the
  // cron slug, its counters and its duration — never personal data. It exists
  // so the ABSENCE of a run is visible: a cron dropped from vercel.json throws
  // no error anywhere, it simply stops leaving marks. Read by /admin/sante.
  | 'cron.run'
  | 'stripe.webhook.processed'
  | 'referral.credited'
  // A Stripe event that answered 200 WITHOUT doing the expected work, and
  // whose replay cannot fix it (the payload would be identical). Money or
  // access is affected, so it must not live in a log line: the row is written
  // INSIDE the webhook transaction and shows up in /admin/audit-logs.
  | 'stripe.webhook.attention'
  // Triggered when the user changes plan from the settings (upgrade /
  // downgrade / billing interval swap). Stripe keeps its own ledger, but the
  // app-level audit log captures intent + actor IP so a dispute ("I never
  // asked for this plan") can be traced to the exact UI action.
  | 'subscription.plan_changed'
  | 'cgu.accepted'
  | 'fiche.requested'
  // One-tap answer to "what stopped you?" at the end of a trial.
  | 'trial.feedback'
  | 'bug_report.created'
  // Pet profile lifecycle. `pet.updated` carries a field-level before/after
  // diff so a support dispute ("my menus changed by themselves") can be
  // traced to the exact edit that recomputed them.
  | 'pet.created'
  | 'pet.updated'
  | 'pet.deleted'
  // Menu personalization change (starch days, category exclusions) with the
  // effective week — traces "my menus changed" to the exact preference edit.
  | 'pet.preferences.updated'
  // Backoffice actions (subject = target user, actor = admin via metadata.adminUserId)
  | 'admin.bug_report.updated'
  | 'admin.contact.forwarded'
  | 'admin.contact.domain_blocked'
  | 'admin.contact.domain_unblocked'
  | 'admin.contact.rejected'
  | 'admin.contact.marked_delivered'
  | 'admin.note.added'
  | 'admin.locale.changed'
  | 'admin.welcome.resent'
  | 'admin.ingredient_requests.rediagnosed'
  | 'admin.stripe.resynced'
  | 'admin.erasure.triggered'
  | 'admin.export.triggered'
  // An admin opened a customer's journal photo. Traced because it is someone's
  // private picture: support access to it must be answerable, not silent.
  | 'admin.pet.photo.viewed'
  // Read-only space view of a customer (lib/space-view.ts): who looked at
  // whose space, stamped at intent time.
  | 'admin.space_view'
  | 'admin.verification.resent'
  | 'admin.trial.adjusted'
  // Free-access grants (beta tester / complimentary) and per-user Stripe
  // discounts, plus global config edits. Grants/discount are keyed by the
  // target user; settings by the admin actor (metadata.adminUserId).
  | 'admin.access.granted'
  | 'admin.access.revoked'
  | 'admin.discount.set'
  | 'admin.product_news_sent'
  // An « Email libre » campaign queued, with the accounts the admin added to
  // or removed from its audience by hand (metadata.addedUserIds / removedUserIds).
  | 'admin.free_email_started'
  | 'admin.free_email_sent'
  // « Mettre en pause » / « Reprendre » on an admin email campaign (« Email
  // libre » or « Nouveautés », metadata.kind): the actor is the admin.
  | 'admin.email_campaign_paused'
  | 'admin.email_campaign_resumed'
  | 'admin.email_campaign_stopped'
  // Rehearsal of a home-cooking service reminder, sent by an admin TO HIMSELF
  // to read it in a real inbox (Gmail's Principale/Promotions split cannot be
  // measured locally). Never touches a customer account.
  | 'admin.first_batch_test_email_sent'
  | 'admin.product_news_scheduled'
  | 'admin.product_news_schedule_cancelled'
  // « Pourquoi pas Premium ? » relance programmed, moved or cancelled from the
  // survey page (lib/scheduled-survey-followup).
  | 'admin.survey_followup_scheduled'
  | 'admin.survey_followup_rescheduled'
  | 'admin.survey_followup_schedule_cancelled'
  // An « Email libre » programmed, cancelled, started at its hour or refused
  // at its hour (lib/scheduled-admin-email).
  | 'admin.free_email_scheduled'
  | 'admin.free_email_schedule_cancelled'
  | 'admin.free_email_schedule_started'
  | 'admin.free_email_schedule_refused'
  | 'trial.survey_submitted'
  | 'subscriber.survey_submitted'
  | 'trial.extended'
  | 'admin.announcement_published'
  | 'admin.announcement_activated'
  | 'admin.announcement_deactivated'
  | 'admin.discount.removed'
  | 'admin.settings.updated'
  // The reviewer's mention (/admin/relecture-veterinaire, lib/vet-seal):
  // agreements and switches saved (metadata.changes: before and after), the
  // master switch withdrawn with its reason. Keyed on the admin actor.
  | 'admin.vet_seal.updated'
  | 'admin.vet_seal.withdrawn'
  | 'admin.promo.created'
  | 'admin.promo.updated'
  // Ad spend typed by hand in /admin/rentabilite (TikTok, or an invoice that
  // supersedes the API for a month).
  | 'admin.adspend.saved'
  | 'admin.adspend.deleted'
  | 'admin.visit.deleted'
  | 'admin.pending_signup.deleted'
  // Marking an account (or a bare email, before signup) as excluded from the
  // statistics AND the revenue. Keyed by the target user when it exists;
  // `metadata.email` always carries the identity, since the exclusion outlives
  // the account.
  | 'admin.stats_exclusion.added'
  | 'admin.stats_exclusion.removed'
  // Phase 4.3 — outbound webhook lifecycle events
  | 'webhook.endpoint.created'
  | 'webhook.endpoint.updated'
  | 'webhook.endpoint.deleted'
  // Triggered after a non-first analysis when the diff with the previous
  // statement is meaningful (price change, disappeared sub, or 3+ new
  // services). Used as an idempotency marker so retries of the upload
  // pipeline cannot double-send the recap.
  | 'analysis.recap_email_sent'
  // 2FA lifecycle. Every state change (enable, disable, regen backup codes,
  // trust a device) is logged so a compromise can be traced back. Challenge
  // success/failure events let us spot brute-force attempts before the
  // rate-limiter trips.
  | '2fa.enabled'
  | '2fa.disabled'
  | '2fa.challenge_succeeded'
  | '2fa.challenge_failed'
  | '2fa.backup_code_used'
  | '2fa.backup_codes_regenerated'
  | '2fa.trusted_device_added'
  | '2fa.trusted_device_revoked'
  | '2fa.admin_disable_blocked'
  | '2fa.admin_setup_enforced'
  // Admin governance lifecycle. AdminMembership table operations. Every
  // mutation (invite, accept, revoke, bootstrap) is audited so the
  // backoffice access history is reconstructible. `metadata` always carries
  // `targetUserId` / `targetEmail` when applicable + the actor's truncated IP.
  | 'admin.bootstrapped'
  | 'admin.invited'
  | 'admin.invitation_resent'
  | 'admin.invitation_cancelled'
  | 'admin.invitation_accepted'
  | 'admin.invitation_expired'
  | 'admin.invitations_cascade_erased'
  | 'admin.revoked'
  // Veterinary pro spaces, managed from /admin/cliniques. The subject is a
  // CLINIC, not an account, so the row is keyed on the admin actor and
  // `metadata.clinicId` / `metadata.slug` name the space. `clinic.invited`
  // covers both ways of handing over a magic link (copied by the founder or
  // mailed), told apart by `metadata.mode`.
  | 'clinic.created'
  | 'clinic.invited'
  | 'clinic.disabled'
  | 'clinic.enabled'
  // The exception in this family: keyed on the OWNER, not on an admin. An
  // account that already existed added the animal its vet prepared to its own
  // space (POST /api/v/<code>/claim). `metadata.code` / `metadata.clinicId`
  // name the QR and its practice, `metadata.petId` the animal created.
  | 'clinic.referral_claimed';

// Truncate IP to /24 (IPv4) or /48 (IPv6) before persisting.
// CNIL treats full IP as personal data (CJUE Breyer 2016). Storing a network
// prefix is enough for forensic grouping (same subnet / ISP) without exposing
// the individual device. IPv4 zeroes the last octet; IPv6 keeps the first
// three hextets (= /48, the smallest ISP allocation per RFC 6177).
export function truncateIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const trimmed = ip.trim();
  if (!trimmed) return null;
  if (trimmed.includes('.')) {
    const parts = trimmed.split('.');
    if (parts.length !== 4) return null;
    return `${parts[0]}.${parts[1]}.${parts[2]}.0`;
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    return parts.slice(0, 3).join(':') + '::';
  }
  return null;
}

// Persist a GDPR-relevant action. Best-effort: failures are logged but never
// propagated because an audit-log write must never break the business
// operation it is observing (RGPD rights-of-the-data-subject take priority
// over instrumentation).
//
// Any `metadata.ip` field is truncated automatically before storage so the
// caller does not have to remember. This is enforced here (not at the edge)
// so future callers cannot forget and leak full IPs into the JSONB column.
export async function auditLog(params: {
  userId: string | null;
  action: AuditAction;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  await auditLogConfirmed(params);
}

// Same best-effort write, for the rare caller whose own counter or dedup must
// know whether the row exists: true once persisted, false when it failed (the
// failure is already logged here).
export async function auditLogConfirmed(params: {
  userId: string | null;
  action: AuditAction;
  metadata?: Record<string, unknown>;
}): Promise<boolean> {
  try {
    const metadata = params.metadata ? { ...params.metadata } : undefined;
    if (metadata && typeof metadata.ip === 'string') {
      metadata.ip = truncateIp(metadata.ip);
    }
    await prisma.auditLog.create({
      data: {
        userId: params.userId,
        action: params.action,
        metadata: metadata
          ? (metadata as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
    if (params.userId && params.action === 'account.logged_in') {
      await refreshConversionScore(params.userId);
    }
    return true;
  } catch (err) {
    logger.error(
      'AUDIT',
      `Failed to persist audit log (${params.action})`,
      err instanceof Error ? err : new Error(String(err)),
    );
    return false;
  }
}

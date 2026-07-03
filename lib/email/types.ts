// Tracking metadata attached to every transactional send. The audit row in
// `AuditLog` is keyed by these fields, so adding a new email type means
// extending the `emailType` union here first.

export type EmailTrackingContext = {
  emailType:
    | 'verification'
    | 'password_reset'
    | 'welcome'
    | 'monthly_recap'
    | 'account_deleted'
    | 'upload_reminder'
    | 'first_upload_reminder'
    | 'statement_reminder'
    | 'critical_alert'
    | 'contract_notice_alert'
    | 'useless_reminder'
    | 'trial_ending'
    | 'trial_ended'
    | 'cancellation_confirmed'
    | 'beta_ended'
    | 'beta_ending_warning'
    | 'account_exists'
    | 'inactivity_warning'
    | 'payment_failed'
    | 'subscription_activated'
    | 'analysis_action_plan'
    | 'questions_pending_reminder'
    | 'workspace_invitation'
    | 'workspace_acceptance_owner'
    | 'workspace_acceptance_member'
    | 'business_upgrade_welcome'
    | 'two_factor_enabled'
    | 'two_factor_disabled'
    | 'admin_invitation'
    | 'policy_update_cgu'
    | 'policy_update_pricing'
    | 'policy_update_privacy'
    | 'bug_report'
    | 'bug_report_received'
    | 'payment_method_expiring';
  locale?: string;
  userId?: string | null;
  // Discriminator for emails that are sent more than once per recipient with
  // different anchor points (e.g. beta_ending_warning at J-7 vs J-3). The cron
  // dedup query reads this field, so omitting it makes idempotency a no-op.
  warningDay?: number;
  contentMode?: 'exact' | 'redacted' | 'hidden';
  redactValues?: string[];
  contentRedactionReason?: string;
};

// Tracking metadata attached to every transactional send. The audit row in
// `AuditLog` is keyed by these fields, so adding a new email type means
// extending the `emailType` union here first.

export type EmailTrackingContext = {
  emailType:
    | 'verification'
    | 'verification_reminder'
    | 'password_reset'
    | 'access-link'
    | 'welcome'
    | 'account_deleted'
    | 'trial_ending'
    | 'trial_ended'
    // Card-first trial checkout confirmation: card saved, €0 charged today.
    | 'trial_started'
    // Welcome-offer reservation receipt: card saved, 0 EUR today, date and
    // both possible amounts of the first charge. Sent by the checkout webhook.
    | 'streak_offer_reserved'
    | 'streak_offer_earned'
    | 'streak_offer_failed'
    // « La fiche de {petName} » — the wall's email-first enrolment: the bowl
    // sheet whose CTA is the account's own verification link.
    | 'fiche'
    | 'beta_ending_warning'
    | 'beta_ended'
    | 'win_back'
    // Retention offer sent DURING a trial, on a pricing-page signal.
    | 'pricing_nudge'
    | 'win_back_paid'
    | 'activation_reminder'
    | 'trial_start_reminder'
    | 'pet_follow_up'
    // « Semaine offerte »: « dernier jour demain » (lib/gift-week-reminder).
    | 'gift_week_last_day'
    // « Semaine offerte automatique »: the week just granted (lib/gift-week-auto).
    | 'gift_week_started'
    // « Programme poids de forme »: the weekly weigh-in reminder and the one
    // mail of the program's end (app/api/crons/weight-program).
    | 'weight_program_weigh'
    | 'weight_program_report'
    // « Sa ration vous attend »: J+1 and J+3 of a locked bowl
    // (app/api/crons/locked-bowl-reminder).
    | 'locked_bowl_reminder_j1'
    | 'locked_bowl_reminder_j3'
    // The public photo test (/photo-test): the result asked on
    // the verdict, then the J+1 and J+3 reminders of a verdict 6-7
    // (app/api/crons/test-photo-reminder). An address without an account.
    | 'test_photo_result'
    | 'test_photo_reminder_j1'
    | 'test_photo_reminder_j3'
    // « Pas de photo sous la main ? » (23/10): the one reminder, the next day
    // at 18 h, to take the photo (same cron). An address without an account.
    | 'test_photo_photo_reminder'
    // « Premier calcul payant »: the paid result, PDF attached, with the
    // button that signs the buyer into the space born at settlement.
    | 'first_result_delivery'
    // « Programme poids de forme »: its delivery mail (the program commences).
    | 'weight_program_delivery'
    | 'cancellation_confirmed'
    | 'subscription_reactivated'
    | 'referral_credit'
    | 'account_exists'
    | 'inactivity_warning'
    | 'payment_failed'
    | 'subscription_activated'
    // Plan or billing-cadence change (POST /api/stripe/change-plan): the
    // money moves in the same second, so the receipt is transactional.
    | 'plan_changed'
    | 'subscription_paused'
    | 'subscription_resumed'
    | 'two_factor_enabled'
    | 'two_factor_disabled'
    | 'google_linked'
    | 'admin_invitation'
    // Veterinary pro space (lib/clinic-auth.ts): the first invitation, and
    // the login link a clinic asks for itself. Both carry a magic link, so
    // both are archived REDACTED.
    | 'clinic_invitation'
    | 'clinic_login_link'
    | 'policy_update_cgu'
    | 'policy_update_pricing'
    | 'policy_update_privacy'
    | 'bug_report'
    | 'bug_report_received'
    | 'feedback_admin'
    | 'subscriber_survey_admin'
    | 'payment_method_expiring'
    | 'weekly_menus'
    | 'reminders'
    | 'mealReminder'
    // 18h30 thaw reminder — sent only on evenings where a frozen portion has
    // to reach the fridge for tomorrow.
    | 'meal_reminder_evening'
    // One-shot day-2 nudge: "tomorrow's bowl is ready", the evening after
    // signup. Once per account, ever.
    | 'day_two_nudge'
    // The four service reminders of the first free batch: the cooking
    // evening, the morning of the first served day, the eve of a frozen tray,
    // and the last served day. Once each, ever.
    | 'first_batch_cook_reminder'
    | 'first_batch_first_day_reminder'
    | 'first_batch_thaw_reminder'
    | 'first_batch_ending_reminder'
    | 'productNews'
    | 'email_change_verification'
    | 'email_change_notice'
    // One-time code mailed to a Google account (no password) before erasing
    // it. Was sent through the RAW path, so the single most consequential
    // email of the product left NO trace in the journal at all.
    | 'account_deletion_code'
    // Departure notice to the team when someone deletes their account.
    | 'account_deletion_notice'
    | 'comeback_reminder'
    | 'comeback_reminder_vet_check'
    | 'calculator_nurture';
  // NOTE: the calculator's "email my calculation" send is deliberately
  // untracked (no emailType): its UI promises the address is never kept,
  // and tracking would persist it in AuditLog.
  locale?: string;
  userId?: string | null;
  // Discriminator for emails that are sent more than once per recipient with
  // different anchor points (e.g. beta_ending_warning at J-7 vs J-3). The cron
  // dedup query reads this field, so omitting it makes idempotency a no-op.
  warningDay?: number;
  /** Only the figure actually included by the rendered template. */
  savingsCents?: number | null;
  savingsKind?: 'actual' | 'cheapest' | 'advised' | 'saved' | null;
  savingsBasis?: 'net';
  /** « L'album des ingrédients »: the rendered template printed « Ce soir,
   *  une nouvelle carte peut rejoindre l'album de … » (the daily reminders,
   *  the day-2 nudge, the first-batch day-1 mail). Journaled only when true. */
  albumTonight?: boolean;
  /** The welcome-offer box of a trial without a card that the rendered J-3 /
   *  J-1 printed, in the closed vocabulary of the offer's own display
   *  receipt: `d:<days ticked>,n:<days the series asks>` (never its kibble
   *  days), then `,won:1,pct:<percent>` (« −50 % gagné : posez votre
   *  carte ») or `,left:<bowls>` (« Encore N gamelles maison à cocher »).
   *  Journaled only when printed. */
  streakTrial?: string;
  contentMode?: 'exact' | 'redacted' | 'hidden';
  /** Store a MASKED recipient in the audit row: for mail sent after an
   *  erasure, where the address must not come back into the database. */
  maskRecipient?: boolean;
  redactValues?: string[];
  contentRedactionReason?: string;
};

// Persisted with failed campaign sends so a replay can recheck its audience.
export const EMAIL_DLQ_TRANSIENT_BACKOFF_DEFER_MS = 6 * 60 * 60 * 1000;

export type EmailCampaignRetryContext = {
  /** Identifies the animal named by a culinary campaign; no derived values. */
  kitchenPetId?: string;
  campaignKind: 'free' | 'news';
  campaignRecipientId: string;
  sourceCampaignRef: string | null;
  audience: string;
};

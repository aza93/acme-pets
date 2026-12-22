import type nodemailer from 'nodemailer';
import * as Sentry from '@sentry/nextjs';
import { PRODUCT_NAME } from '@/constants/brand';
import { buildAdminUrl } from './admin-url';
import { auditLog } from './audit';
import { CONTACT_EMAIL_FALLBACK } from './constants';
import { recordEmailSent } from './email-daily-counter';
import { renderAccountExistsMail, renderVerificationMail } from './email-templates/account';
import { escapeHtml } from './email-templates/escape-html';
import { EMAIL_FONT_STACK, EMAIL_FOOTER, renderEmailShell } from './email-templates/layout';
import { htmlToPlainText } from './email-templates/plain-text';
import { getSuppressionState, isInTransientBounceBackoff, isTransientPausableEmailType, trackEmailEvent } from './email/audit';
import { transporter } from './email/transport';
import type { EmailTrackingContext } from './email/types';
import { normalizeAppLocale } from './locales';
import { logger, maskEmail } from './logger';
import { prisma } from './prisma';
import { localizedUrl } from './seo';
import { VERIFICATION_LINK_DAYS } from './signup-link';

// The product sends 74 kinds of email. This file keeps the one function they
// all go through, the raw resend used by the retry job, the two emails of
// sign-up and the two of the bug report feature.

// Mail exempt from the bounce/complaint suppression list (see the check in
// sendEmail). Keep this to what someone needs to get into their account.
const SECURITY_EMAIL_TYPES = new Set<EmailTrackingContext['emailType']>([
  'verification',
  // Sent in its place when the address already has an account: if one of the two
  // were held back, "Check your email" would be true for the other only.
  'account_exists',
  'password_reset',
]);

// `skipDlq` opts out of the dead-letter queue when the caller performs its own
// rollback on failure, or when a late delivery would be worse than none.
async function sendEmail(to: string, subject: string, html: string, options?: { unsubscribeUrl?: string; replyTo?: string; text?: string; skipDlq?: boolean; tracking?: EmailTrackingContext }) {
  const isDev = process.env.NODE_ENV !== 'production';
  const text = options?.text || htmlToPlainText(html);
  const tracking = options?.tracking;

  // Security mail (address proof, password reset) is the account owner's only
  // way back in: a spam complaint on a newsletter must not lock them out of
  // their own account for good. Marketing and product mail keep honouring the
  // list.
  const securityMail = tracking !== undefined && SECURITY_EMAIL_TYPES.has(tracking.emailType);
  const suppression = await getSuppressionState(to);
  if (suppression.suppressed && !securityMail) {
    logger.warn('EMAIL', `Suppressed recipient skipped: to=${maskEmail(to)}, subject=${subject}`);
    await auditLog({
      userId: suppression.userId,
      action: 'email.skipped_suppressed',
      metadata: { emailType: tracking?.emailType ?? null, to, subject },
    });
    // `sent: false` — callers that COUNT deliveries must not count a silently
    // skipped suppressed recipient as a send.
    return { sent: false as const, notSentReason: 'suppressed' as const };
  }

  // Repeated-transient-bounce backoff: a mailbox full for days keeps every
  // reminder bouncing. Comfort emails pause for 72 h after 3 bounces and retry
  // on their own; decisive emails (verification, trial deadlines, security)
  // are never paused. See lib/email/audit.ts for the rationale.
  const emailType = tracking?.emailType ?? null;
  if (isTransientPausableEmailType(emailType)) {
    const backoff = await isInTransientBounceBackoff(to);
    if (backoff) {
      logger.info(
        'EMAIL',
        `Transient-bounce backoff: pausable email skipped, to=${maskEmail(to)}, type=${emailType}`,
      );
      await auditLog({
        userId: suppression.userId,
        action: 'email.skipped_backoff',
        metadata: { emailType, to, subject },
      });
      return { sent: false as const, notSentReason: 'backoff' as const };
    }
  }

  const mailOptions: nodemailer.SendMailOptions = {
    from: process.env.EMAIL_FROM || 'noreply@example.com',
    replyTo: options?.replyTo || process.env.EMAIL_REPLY_TO || CONTACT_EMAIL_FALLBACK,
    to,
    subject,
    html,
    text,
    // Force base64 encoding instead of quoted-printable.
    // Quoted-printable wraps lines at 76 chars by inserting `=\r\n`, which can
    // break a long URL (/verify-email/ and its 43-character token) when
    // some email clients fail to properly unfold the soft line breaks.
    // Base64 encodes the entire body as a single blob and is safer for URLs.
    encoding: 'base64',
    // List-Unsubscribe headers for recurring emails (RFC 8058)
    ...(options?.unsubscribeUrl && {
      headers: {
        'List-Unsubscribe': `<${options.unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      }
    })
  };

  // Up to 3 attempts, waiting 1 s then 3 s, for transient SMTP errors.
  const maxAttempts = 3;
  let lastError: unknown;
  let sentInfo: nodemailer.SentMessageInfo | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      sentInfo = await transporter.sendMail(mailOptions);
      break;
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts) {
        const delayMs = Math.pow(3, attempt - 1) * 1000; // 1000ms, 3000ms
        logger.warn('EMAIL', `Send attempt ${attempt}/${maxAttempts} failed, retrying in ${delayMs}ms`, error instanceof Error ? error : new Error(String(error)));
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  if (sentInfo) {
    logger.info('EMAIL', `Email sent: ${sentInfo.messageId}`);
    if (isDev) {
      logger.info('EMAIL', 'Preview URL: http://localhost:8046');
    }
    await trackEmailEvent({
      tracking,
      to,
      subject,
      html,
      text,
      status: 'sent',
      messageId: sentInfo.messageId,
    });
    // Every accepted send, tracked or not: the day's count the campaign
    // runner compares to the provider's allowance (lib/email-daily-counter).
    await recordEmailSent();
    return { sent: true as const, providerMessageId: sentInfo.messageId as string, subject };
  }

  const lastErrorMessage = lastError instanceof Error ? lastError.message : String(lastError);
  logger.error('EMAIL', `Email sending failed after ${maxAttempts} attempts`, lastError instanceof Error ? lastError : new Error(lastErrorMessage));

  if (options?.skipDlq) {
    await trackEmailEvent({
      tracking,
      to,
      subject,
      html,
      text,
      status: 'failed',
      error: lastErrorMessage,
    });
    throw lastError;
  }

  // Persist to dead-letter queue for the email-dlq cron to retry later.
  // The eligibility timestamp starts ~15 min from now; a daily schedule picks
  // the row up at its next run, a tighter one closer to that target.
  try {
    const entry = await prisma.emailDeadLetter.create({
      data: {
        to,
        subject,
        html,
        text,
        unsubscribeUrl: options?.unsubscribeUrl,
        replyTo: mailOptions.replyTo as string | undefined,
        userId: tracking?.userId ?? null,
        emailType: tracking?.emailType ?? null,
        lastError: lastErrorMessage.slice(0, 2000),
        nextRetryAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    logger.info('EMAIL', `Email queued in DLQ for retry: to=${maskEmail(to)}`);
    await trackEmailEvent({
      tracking,
      to,
      subject,
      html,
      text,
      status: 'queued_dlq',
      error: lastErrorMessage,
      dlqId: entry.id,
    });
    Sentry.captureException(lastError instanceof Error ? lastError : new Error(lastErrorMessage), {
      tags: { component: 'email', phase: 'dlq-enqueue' },
      extra: { to: maskEmail(to), subject },
    });
  } catch (dlqError) {
    logger.error('EMAIL', 'Failed to persist email to DLQ', dlqError instanceof Error ? dlqError : new Error(String(dlqError)));
    Sentry.captureException(dlqError, { tags: { component: 'email', phase: 'dlq-enqueue-failed' } });
  }

  throw lastError;
}

// The retry job's resend: no retry loop and no tracking of its own, the job
// owns both (app/api/crons/email-dlq).
export async function sendRawEmail(options: {
  to: string;
  subject: string;
  html: string;
  text?: string | null;
  replyTo?: string | null;
  unsubscribeUrl?: string | null;
}): Promise<{ sent: boolean; providerMessageId?: string }> {
  const suppression = await getSuppressionState(options.to);
  if (suppression.suppressed) {
    logger.warn('EMAIL', `Suppressed raw recipient skipped: to=${maskEmail(options.to)}, subject=${options.subject}`);
    await auditLog({
      userId: suppression.userId,
      action: 'email.skipped_suppressed',
      metadata: {
        emailType: 'dlq_raw_retry',
        to: options.to,
        subject: options.subject,
      },
    });
    // Same contract as sendEmail: the caller must be able to tell a skipped
    // suppressed recipient from a delivery — the DLQ cron used to count this
    // as a resend AND write a 'sent' analytics event for a mail that never left.
    return { sent: false as const };
  }

  const sentInfo = await transporter.sendMail({
    from: process.env.EMAIL_FROM || 'noreply@example.com',
    replyTo: options.replyTo || process.env.EMAIL_REPLY_TO || CONTACT_EMAIL_FALLBACK,
    to: options.to,
    subject: options.subject,
    html: options.html,
    text: options.text || undefined,
    encoding: 'base64',
    ...(options.unsubscribeUrl && {
      headers: {
        'List-Unsubscribe': `<${options.unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    }),
  });
  return { sent: true as const, providerMessageId: sentInfo.messageId as string };
}

export async function sendVerificationEmail({ to, token, locale }: { to: string; token: string; locale: string }) {
  const lang = normalizeAppLocale(locale);
  const { subject, html } = renderVerificationMail(lang, localizedUrl(lang, `/verify-email/${token}`), VERIFICATION_LINK_DAYS);
  return sendEmail(to, subject, html, {
    // The caller undoes the sign-up when this mail cannot leave, so a late copy
    // would carry a link to nothing.
    skipDlq: true,
    tracking: {
      emailType: 'verification',
      locale: lang,
      contentMode: 'redacted',
      redactValues: [token],
      contentRedactionReason: 'one_time_token',
    },
  });
}

/** What the owner of an account receives when someone signs up with their address. */
export async function sendAccountExistsEmail({ to, locale, userId }: { to: string; locale: string; userId: string }) {
  const lang = normalizeAppLocale(locale);
  const { subject, html } = renderAccountExistsMail(lang, localizedUrl(lang, '/login'));
  return sendEmail(to, subject, html, {
    skipDlq: true,
    tracking: { emailType: 'account_exists', locale: lang, userId, contentMode: 'exact' },
  });
}

export async function sendBugReportEmail(data: {
  id: string;
  title: string;
  description: string;
  severity: string;
  userEmail: string;
  userName?: string | null;
  pageUrl?: string | null;
  pathname?: string | null;
  plan?: string | null;
  subscriptionStatus?: string | null;
  locale?: string | null;
  userId?: string | null;
}) {
  const esc = escapeHtml;
  const reportUrl = buildAdminUrl(`/admin/bug-reports/${data.id}`);
  const reference = `BUG-${data.id.slice(0, 8).toUpperCase()}`;
  const safeSubjectTitle = data.title.replace(/[\r\n]+/g, ' ').slice(0, 140);
  const supportEmail = process.env.CONTACT_EMAIL || CONTACT_EMAIL_FALLBACK;

  const html = `
    <h2>New bug report</h2>
    <p><strong>Reference:</strong> ${reference}</p>
    <p><strong>Severity:</strong> ${esc(data.severity)}</p>
    <p><strong>Customer:</strong> ${esc(data.userEmail)}${data.userName ? ` (${esc(data.userName)})` : ''}</p>
    <p><strong>Plan:</strong> ${esc(data.plan ?? 'n/a')} · ${esc(data.subscriptionStatus ?? 'n/a')}</p>
    <p><strong>Language:</strong> ${esc(data.locale ?? 'n/a')}</p>
    <p><strong>Page:</strong> ${esc(data.pathname ?? data.pageUrl ?? 'n/a')}</p>
    <p><strong>Title:</strong> ${esc(data.title)}</p>
    <p><strong>Description:</strong></p>
    <p>${esc(data.description).replace(/\n/g, '<br>')}</p>
    <p><em>This form never carries an attachment. To answer, write to the customer's address above or use the back office.</em></p>
    <p><a href="${esc(reportUrl)}">Open in the back office</a></p>
  `;

  return sendEmail(
    supportEmail,
    `[Bug] ${reference} - ${safeSubjectTitle}`,
    html,
    {
      replyTo: process.env.EMAIL_REPLY_TO || supportEmail,
      // No skipDlq: when the mail server is down the reporter gets nothing
      // either, so a lost notification would leave the report unread.
      tracking: {
        emailType: 'bug_report',
        locale: data.locale ?? undefined,
        userId: data.userId,
        contentMode: 'hidden',
        contentRedactionReason: 'bug_report_contains_user_free_text',
      },
    },
  );
}

// Reporter-facing acknowledgement. Lightweight and locale-aware. Kept inline
// rather than promoted to lib/email-templates/ because the body is two
// paragraphs — full template scaffolding would weigh more than the content.
export async function sendBugReportReceivedEmail(data: {
  id: string;
  recipientEmail: string;
  recipientName?: string | null;
  /** Left out for a visitor: see app/api/bug-reports. */
  title: string | null;
  locale?: string | null;
}) {
  const esc = escapeHtml;
  const reference = `BUG-${data.id.slice(0, 8).toUpperCase()}`;
  const safeTitle = data.title?.replace(/[\r\n]+/g, ' ').slice(0, 140) ?? '';
  const supportEmail = process.env.CONTACT_EMAIL || CONTACT_EMAIL_FALLBACK;
  const lang = normalizeAppLocale(data.locale);
  const name = data.recipientName ? esc(data.recipientName) : null;

  const copyByLocale = {
    fr: {
      greeting: name ? `Bonjour ${name},` : 'Bonjour,',
      subject: `Signalement reçu — ${reference}`,
      intro: `Nous avons bien reçu votre signalement et vous remercions du temps pris à le décrire.`,
      refLabel: 'Référence :',
      titleLabel: 'Titre :',
      followUp: `Notre équipe revient vers vous dès que possible. Si vous avez d'autres détails à partager, répondez simplement à cet email en mentionnant la référence ${reference}.`,
      noTrack: `Cet email confirme uniquement la réception de votre message. Aucun lien de suivi en ligne ; tout passe par cette adresse.`,
    },
    en: {
      greeting: name ? `Hello ${name},` : 'Hello,',
      subject: `Report received — ${reference}`,
      intro: `We received your bug report and thank you for taking the time to describe it.`,
      refLabel: 'Reference:',
      titleLabel: 'Title:',
      followUp: `Our team will get back to you as soon as possible. If you have additional details to share, simply reply to this email and mention the reference ${reference}.`,
      noTrack: `This email only confirms receipt of your message. There is no online tracking link; everything goes through this address.`,
    },
    es: {
      greeting: name ? `Hola ${name},` : 'Hola,',
      subject: `Informe recibido — ${reference}`,
      intro: `Hemos recibido tu informe y te agradecemos el tiempo dedicado a describirlo.`,
      refLabel: 'Referencia:',
      titleLabel: 'Título:',
      followUp: `Nuestro equipo se pondrá en contacto contigo lo antes posible. Si tienes más detalles que compartir, responde a este correo indicando la referencia ${reference}.`,
      noTrack: `Este correo solo confirma la recepción de tu mensaje. No hay ningún enlace de seguimiento en línea; todo pasa por esta dirección.`,
    },
    it: {
      greeting: name ? `Ciao ${name},` : 'Ciao,',
      subject: `Segnalazione ricevuta — ${reference}`,
      intro: `Abbiamo ricevuto la tua segnalazione e ti ringraziamo per il tempo dedicato a descriverla.`,
      refLabel: 'Riferimento:',
      titleLabel: 'Titolo:',
      followUp: `Il nostro team ti risponderà il prima possibile. Se hai altri dettagli da condividere, rispondi semplicemente a questa email indicando il riferimento ${reference}.`,
      noTrack: `Questa email conferma solo la ricezione del tuo messaggio. Non c'è alcun link di tracciamento online; tutto passa da questo indirizzo.`,
    },
    pt: {
      greeting: name ? `Olá ${name},` : 'Olá,',
      subject: `Relatório recebido — ${reference}`,
      intro: `Recebemos o seu relatório e agradecemos o tempo dedicado a descrevê-lo.`,
      refLabel: 'Referência:',
      titleLabel: 'Título:',
      followUp: `A nossa equipa entrará em contacto consigo o mais rapidamente possível. Se tiver mais detalhes para partilhar, basta responder a este email indicando a referência ${reference}.`,
      noTrack: `Este email confirma apenas a receção da sua mensagem. Não existe nenhuma ligação de acompanhamento online; tudo passa por este endereço.`,
    },
  };

  const { greeting, subject, intro, refLabel, titleLabel, followUp, noTrack } = copyByLocale[lang];
  // Same shell as every other client-facing email.
  const html = renderEmailShell({
    lang,
    title: esc(subject),
    bodyHtml: `
              <h1 style="margin: 0 0 12px 0; color: #16181d; font-family: ${EMAIL_FONT_STACK}; font-size: 21px; font-weight: 650; letter-spacing: -0.2px;">
                ${esc(subject)}
              </h1>
              <p style="margin: 0 0 12px 0; color: #5b6069; font-family: ${EMAIL_FONT_STACK}; font-size: 14.5px; line-height: 1.7;">${greeting}</p>
              <p style="margin: 0; color: #5b6069; font-family: ${EMAIL_FONT_STACK}; font-size: 14.5px; line-height: 1.7;">${intro}</p>
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-top: 20px; background-color: #faf9f6; border: 1px solid #eeece7; border-radius: 12px;">
                <tr>
                  <td align="left" style="padding: 16px 20px; text-align: left; color: #16181d; font-family: ${EMAIL_FONT_STACK}; font-size: 14px; line-height: 1.7;">
                    <strong>${refLabel}</strong> ${reference}${safeTitle ? `<br>
                    <strong>${titleLabel}</strong> ${esc(safeTitle)}` : ''}
                  </td>
                </tr>
              </table>
              <p style="margin: 20px 0 0 0; color: #5b6069; font-family: ${EMAIL_FONT_STACK}; font-size: 14.5px; line-height: 1.7;">${followUp}</p>
              <p style="margin: 14px 0 0 0; color: #6b7280; font-family: ${EMAIL_FONT_STACK}; font-size: 13px; line-height: 1.6;">${noTrack}</p>`,
    footerLines: [
      `${EMAIL_FOOTER[lang].sentBy} <strong style="color: #6b7280;">${PRODUCT_NAME}</strong>`,
      EMAIL_FOOTER[lang].rights,
    ],
  });

  return sendEmail(
    data.recipientEmail,
    subject,
    html,
    {
      replyTo: process.env.EMAIL_REPLY_TO || supportEmail,
      // A courtesy: the form has already shown the reference, and a receipt the
      // next morning is noise.
      skipDlq: true,
      tracking: {
        emailType: 'bug_report_received',
        locale: data.locale ?? undefined,
        contentMode: 'redacted',
        redactValues: [reference, safeTitle],
        contentRedactionReason: 'bug_report_metadata_only',
      },
    },
  );
}

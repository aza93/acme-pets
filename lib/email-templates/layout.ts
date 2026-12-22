// Shared minimal email shell — one place for the chrome every template needs
// (doctype, head, wordmark, footer): white ground, everything centered, ONE
// accent, a thin rule before a quiet footer. Every grey is AA-compliant
// (>= 4.5:1 on white and on the cream ground).
// Email-client rules kept from the previous per-template markup: tables only,
// MSO conditionals, light color-scheme pinned, mobile paddings via a <style>
// the strict clients strip harmlessly.
import { BUTTON_ORANGE, PRODUCT_NAME } from '../../constants/brand';
import { escapeHtml } from './escape-html';

export const EMAIL_FONT_STACK = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const ACCENT = '#ea580c';

const FOOTER = {
  fr: { sentBy: 'Cet email a été envoyé par', rights: 'Tous droits réservés.' },
  en: { sentBy: 'This email was sent by', rights: 'All rights reserved.' },
  es: { sentBy: 'Este correo ha sido enviado por', rights: 'Todos los derechos reservados.' },
  it: { sentBy: 'Questa email è stata inviata da', rights: 'Tutti i diritti riservati.' },
  pt: { sentBy: 'Este email foi enviado por', rights: 'Todos os direitos reservados.' },
} as const;

/** The two lines at the foot of every mail. */
export function emailFooter(lang: keyof typeof FOOTER): string[] {
  return [
    `${FOOTER[lang].sentBy} <strong style="color: #6b7280;">${PRODUCT_NAME}</strong>`,
    `© ${new Date().getFullYear()} ${PRODUCT_NAME}. ${FOOTER[lang].rights}`,
  ];
}

/** A title, as every mail shows it. */
export const emailHeading = (html: string) => `
              <h1 style="margin: 0 0 12px 0; color: #16181d; font-family: ${EMAIL_FONT_STACK}; font-size: 21px; font-weight: 650; letter-spacing: -0.2px;">
                ${html}
              </h1>`;

/** A box of details, aligned left under the centered text. */
export const emailBox = (html: string) => `
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-top: 20px; background-color: #faf9f6; border: 1px solid #eeece7; border-radius: 12px;">
                <tr>
                  <td align="left" style="padding: 16px 20px; text-align: left; color: #16181d; font-family: ${EMAIL_FONT_STACK}; font-size: 14px; line-height: 1.7; word-break: break-word;">
                    ${html}
                  </td>
                </tr>
              </table>`;

// Email clients disagree far more on CSS margins and text alignment than on
// padding and the equivalent presentational HTML attributes. Templates keep
// semantic headings/paragraphs while they are authored; the shared rendering
// boundary emits margin-free text blocks and legacy fallbacks for inboxes.
function renderCompatibleMarkup(markup: string): string {
  const withCompatibleBlocks = markup
    .replace(/<h([1-6])([^>]*)>/gi, (_match, level: string, attributes: string) =>
      `<div role="heading" aria-level="${level}"${replaceMarginWithPadding(attributes)}>`)
    .replace(/<\/h[1-6]>/gi, '</div>')
    .replace(/<p([^>]*)>/gi, (_match, attributes: string) =>
      `<div${replaceMarginWithPadding(attributes)}>`)
    .replace(/<\/p>/gi, '</div>');

  return withCompatibleBlocks.replace(
    /<(td|div)([^>]*)>/gi,
    (_match, tag: string, attributes: string) => {
      const styleMatch = attributes.match(/style="([^"]*)"/i);
      if (!styleMatch) return `<${tag}${attributes}>`;

      let style = styleMatch[1];
      const alignment = style.match(/(?:^|;)\s*text-align:\s*(left|center|right)\s*;?/i)?.[1];
      const nowrap = tag.toLowerCase() === 'td' && /(?:^|;)\s*white-space:\s*nowrap\s*;?/i.test(style);
      style = style
        .replace(/(?:^|;)\s*text-align:\s*(?:left|center|right)\s*;?/i, ';')
        .replace(/(?:^|;)\s*white-space:\s*nowrap\s*;?/i, ';')
        .replace(/;{2,}/g, ';')
        .replace(/^;\s*|;\s*$/g, '')
        .trim();

      let compatibleAttributes = attributes.replace(styleMatch[0], style ? `style="${style};"` : '').trimEnd();
      if (alignment && !/\salign=/i.test(compatibleAttributes)) {
        compatibleAttributes += ` align="${alignment.toLowerCase()}"`;
      }
      if (nowrap && !/\snowrap(?:\s|=|$)/i.test(compatibleAttributes)) {
        compatibleAttributes += ' nowrap';
      }

      return `<${tag}${compatibleAttributes}>`;
    },
  );
}

function replaceMarginWithPadding(attributes: string): string {
  return attributes.replace(/style="([^"]*)"/i, (_match, style: string) =>
    `style="${style.replace(/(?:^|;)\s*margin:\s*([^;]+)\s*;?/i, (_declaration, value: string) => `; padding: ${value.trim()};`).replace(/^;\s*/, '')}"`);
}

/** Bulletproof CTA button (VML fallback for Outlook desktop). */
export function renderEmailCta(href: string, label: string): string {
  // Attribute context: a quote or & in an admin-pasted URL must not leave
  // the href. Callers pass the RAW url.
  const safeHref = escapeHtml(href);
  return `
              <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td align="center" style="padding: 30px 0 4px;">
                    <!--[if mso]>
                    <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeHref}" style="height:50px;v-text-anchor:middle;width:270px;" arcsize="50%" fillcolor="${BUTTON_ORANGE}" stroke="f">
                      <w:anchorlock/>
                      <center style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${label}</center>
                    </v:roundrect>
                    <![endif]-->
                    <!--[if !mso]><!-->
                    <a href="${safeHref}" style="display: inline-block; padding: 14px 42px; background-color: ${BUTTON_ORANGE}; color: #ffffff; text-decoration: none; border-radius: 999px; font-weight: 600; font-family: ${EMAIL_FONT_STACK}; font-size: 15px; letter-spacing: 0.1px;">
                      ${label}
                    </a>
                    <!--<![endif]-->
                  </td>
                </tr>
              </table>`;
}

export function renderEmailShell(options: {
  lang: string;
  /** Fills <title>. Often the header title, sometimes the subject. */
  title: string;
  /** Inner HTML, centered layout (headings, copy, CTA). */
  bodyHtml: string;
  /** Small print under the thin rule (fallback link, expiry…), optional. */
  smallPrintHtml?: string;
  /** Footer lines, already localized (each rendered as one quiet line). */
  footerLines: string[];
}): string {
  const { lang, title, bodyHtml, smallPrintHtml, footerLines } = options;
  const compatibleBodyHtml = renderCompatibleMarkup(bodyHtml);
  const compatibleSmallPrintHtml = smallPrintHtml ? renderCompatibleMarkup(smallPrintHtml) : undefined;
  return `
<!DOCTYPE html>
<html lang="${lang}" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${title}</title>
  <!--[if mso]>
  <style type="text/css">
    table { border-collapse: collapse; }
    td { font-family: Arial, sans-serif; }
  </style>
  <![endif]-->
  <style>
    :root { color-scheme: light; supported-color-schemes: light; }
    @media only screen and (max-width: 480px) {
      .sm-pad { padding: 40px 24px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #faf9f6;">
  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color: #faf9f6;">
    <tr>
      <td align="center" style="padding: 48px 20px 40px;">
        <!--[if mso]><table role="presentation" align="center" width="520" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width: 520px;">

          <!-- Brand wordmark (an image in the product). -->
          <tr>
            <td align="center" style="padding: 0 0 28px;">
              <span style="font-family: ${EMAIL_FONT_STACK}; font-size: 20px; font-weight: 700; color: ${ACCENT};">${PRODUCT_NAME}</span>
            </td>
          </tr>

          <!-- The card: white, soft border, generous padding. -->
          <tr>
            <td align="center" class="sm-pad" style="padding: 46px 46px 42px; background-color: #ffffff; border: 1px solid #eeece7; border-radius: 20px;">
              ${compatibleBodyHtml}
            </td>
          </tr>
${
  compatibleSmallPrintHtml
    ? `
          <tr>
            <td align="center" style="padding: 24px 0 0;">
              ${compatibleSmallPrintHtml}
            </td>
          </tr>`
    : ''
}
          <tr>
            <td align="center" style="padding: 18px 0 0;">
              ${footerLines
                .map(
                  (line) => `
              <div style="padding: 0 0 5px 0; color: #6b7280; font-family: ${EMAIL_FONT_STACK}; font-size: 13px; line-height: 1.7;">${line}</div>`,
                )
                .join('')}
            </td>
          </tr>

        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`;
}
